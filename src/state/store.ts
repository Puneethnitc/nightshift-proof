import {
  appendFile,
  open,
  mkdir,
  readFile,
  rename,
  rm,
  unlink,
} from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  AgentWorkflowCheckpoint,
  AgentWorkflowStepResult,
  JsonObject,
} from "@future-agi/omega-core";
import { digest } from "../domain/identity.js";

export async function atomicWrite(
  path: string,
  contents: string,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(contents);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}
export function stateDirectory(
  cwd: string,
  configured: string | undefined,
): string {
  if (!configured) throw new Error("NIGHTSHIFT_STATE_DIR is required");
  const path = isAbsolute(configured)
    ? resolve(configured)
    : resolve(cwd, configured);
  const rel = relative(cwd, path);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel)))
    throw new Error("Runtime state must be outside the source checkout");
  return path;
}
export const runLayout = (root: string, runId: string) => {
  if (!/^night-[A-Za-z0-9-]+$/.test(runId))
    throw new TypeError("Invalid run ID");
  const run = resolve(root, "runs", runId);
  return {
    run,
    runFile: resolve(run, "run.json"),
    events: resolve(run, "events.jsonl"),
    checkpoint: resolve(run, "checkpoints/latest.json"),
    history: resolve(run, "checkpoints/history.jsonl"),
    workItems: resolve(run, "work-items"),
    report: resolve(run, "report.md"),
    lease: resolve(run, "writer.lease"),
  };
};

function isCheckpoint(value: unknown): value is AgentWorkflowCheckpoint {
  if (typeof value !== "object" || value === null) return false;
  const checkpoint = value as Partial<AgentWorkflowCheckpoint>;
  return (
    typeof checkpoint.id === "string" &&
    typeof checkpoint.superstep === "number" &&
    typeof checkpoint.createdAt === "string" &&
    typeof checkpoint.state === "object" &&
    Array.isArray(checkpoint.completedNodeIds) &&
    Array.isArray(checkpoint.scheduledNodeIds) &&
    Array.isArray(checkpoint.matchedEdgeIds) &&
    Array.isArray(checkpoint.nextNodeIds)
  );
}

const CheckpointEnvelopeSchema = z.strictObject({
  schema: z.literal("nightshift-proof/checkpoint-v1"),
  workflowVersion: z.string().min(1),
  workflowId: z.string().min(1),
  omegaRunId: z.string().min(1),
  savedAt: z.iso.datetime({ offset: true }),
  input: z.custom<JsonObject>(
    (value) =>
      typeof value === "object" && value !== null && !Array.isArray(value),
  ),
  checkpoint: z.custom<AgentWorkflowCheckpoint>(isCheckpoint),
  previousSteps: z
    .array(z.unknown())
    .transform((steps) => steps as AgentWorkflowStepResult[]),
  previousCheckpoints: z.array(z.custom<AgentWorkflowCheckpoint>(isCheckpoint)),
});
export type CheckpointEnvelope = z.infer<typeof CheckpointEnvelopeSchema>;

export class CheckpointStore {
  constructor(
    private readonly path: string,
    private readonly historyPath: string,
  ) {}

  async save(envelope: CheckpointEnvelope): Promise<void> {
    CheckpointEnvelopeSchema.parse(envelope);
    await atomicWrite(this.path, `${JSON.stringify(envelope, null, 2)}\n`);
    const history = {
      id: envelope.checkpoint.id,
      phase: envelope.checkpoint.phase,
      superstep: envelope.checkpoint.superstep,
      savedAt: envelope.savedAt,
      checkpointSha256: digest(envelope.checkpoint),
    };
    await appendFile(this.historyPath, `${JSON.stringify(history)}\n`, {
      mode: 0o600,
    });
  }

  async load(): Promise<CheckpointEnvelope> {
    return CheckpointEnvelopeSchema.parse(
      JSON.parse(await readFile(this.path, "utf8")),
    );
  }
}

const LeaseRecordSchema = z.strictObject({
  owner: z.string().min(1),
  token: z.string().min(1),
  expiresAt: z.number(),
  fencing: z.string().min(1),
});
type LeaseRecord = z.infer<typeof LeaseRecordSchema>;
export class FileSingleWriterLease {
  private record: LeaseRecord | undefined;
  constructor(
    private readonly path: string,
    private readonly owner: string,
    private readonly ttlMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}
  async acquire(): Promise<string> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    const record: LeaseRecord = {
      owner: this.owner,
      token: randomUUID(),
      expiresAt: this.now() + this.ttlMs,
      fencing: randomUUID(),
    };
    try {
      const handle = await open(this.path, "wx", 0o600);
      await handle.writeFile(JSON.stringify(record));
      await handle.close();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const existing = LeaseRecordSchema.parse(
        JSON.parse(await readFile(this.path, "utf8")),
      );
      if (existing.expiresAt > this.now())
        throw new Error("Run is actively leased");
      const stale = `${this.path}.${randomUUID()}.stale`;
      await rename(this.path, stale);
      await unlink(stale);
      return this.acquire();
    }
    this.record = record;
    return record.fencing;
  }
  async renew(): Promise<void> {
    if (!this.record) throw new Error("Lease has not been acquired");
    const current = LeaseRecordSchema.parse(
      JSON.parse(await readFile(this.path, "utf8")),
    );
    if (current.token !== this.record.token)
      throw new Error("Lease ownership changed");
    const renewed: LeaseRecord = {
      ...current,
      expiresAt: this.now() + this.ttlMs,
    };
    await atomicWrite(this.path, JSON.stringify(renewed));
    this.record = renewed;
  }
  async release(): Promise<void> {
    if (!this.record) return;
    const current = LeaseRecordSchema.parse(
      JSON.parse(await readFile(this.path, "utf8")),
    );
    if (current.token !== this.record.token)
      throw new Error("Lease ownership changed");
    await unlink(this.path);
    this.record = undefined;
  }
}
