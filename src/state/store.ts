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

// ---------------------------------------------------------------------------
// Atomic writes
// ---------------------------------------------------------------------------

/**
 * Atomically write `contents` to `path`.
 *
 * The data lands in an exclusively created temp file next to the target, is
 * fsynced, and the temp file is renamed over the target. The temp file is
 * removed on every exit path, so a failed rename never leaves a stray file.
 */
export async function atomicWrite(
  path: string,
  contents: string,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  let fileHandle;
  try {
    fileHandle = await open(temporary, "wx", 0o600);
    await fileHandle.writeFile(contents);
    await fileHandle.sync();
  } finally {
    if (fileHandle) {
      await fileHandle.close();
    }
  }
  try {
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

// ---------------------------------------------------------------------------
// State directory
// ---------------------------------------------------------------------------

/**
 * Resolve the configured state directory and require it to live strictly
 * outside the source checkout.
 */
export function stateDirectory(
  cwd: string,
  configured: string | undefined,
): string {
  if (!configured) {
    throw new Error("NIGHTSHIFT_STATE_DIR is required");
  }
  const target = isAbsolute(configured)
    ? resolve(configured)
    : resolve(cwd, configured);
  const rel = relative(cwd, target);
  const isInsideCheckout =
    rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
  if (isInsideCheckout) {
    throw new Error("Runtime state must be outside the source checkout");
  }
  return target;
}

// ---------------------------------------------------------------------------
// Run layout
// ---------------------------------------------------------------------------

const RUN_ID_PATTERN = /^night-[A-Za-z0-9-]+$/;

export type RunLayout = {
  run: string;
  runFile: string;
  events: string;
  checkpoint: string;
  history: string;
  workItems: string;
  report: string;
  lease: string;
};

/**
 * Build every path a single run owns under `root`. Rejects malformed run ids
 * with a `TypeError` before anything is created on disk.
 */
export const runLayout = (root: string, runId: string): RunLayout => {
  if (!RUN_ID_PATTERN.test(runId)) {
    throw new TypeError("Invalid run ID");
  }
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

// ---------------------------------------------------------------------------
// Checkpoint envelope validation
// ---------------------------------------------------------------------------

function isAgentWorkflowCheckpoint(
  value: unknown,
): value is AgentWorkflowCheckpoint {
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

const checkpointEnvelopeSchema = z.strictObject({
  schema: z.literal("nightshift-proof/checkpoint-v1"),
  workflowVersion: z.string().min(1),
  workflowId: z.string().min(1),
  omegaRunId: z.string().min(1),
  savedAt: z.iso.datetime({ offset: true }),
  input: z.custom<JsonObject>(
    (value) =>
      typeof value === "object" && value !== null && !Array.isArray(value),
  ),
  checkpoint: z.custom<AgentWorkflowCheckpoint>(isAgentWorkflowCheckpoint),
  previousSteps: z
    .array(z.unknown())
    .transform((steps) => steps as AgentWorkflowStepResult[]),
  previousCheckpoints: z.array(
    z.custom<AgentWorkflowCheckpoint>(isAgentWorkflowCheckpoint),
  ),
});

export type CheckpointEnvelope = z.infer<typeof checkpointEnvelopeSchema>;

// ---------------------------------------------------------------------------
// Checkpoint store
// ---------------------------------------------------------------------------

export class CheckpointStore {
  #path: string;
  #historyPath: string;

  constructor(path: string, historyPath: string) {
    this.#path = path;
    this.#historyPath = historyPath;
  }

  async save(envelope: CheckpointEnvelope): Promise<void> {
    checkpointEnvelopeSchema.parse(envelope);
    await atomicWrite(this.#path, `${JSON.stringify(envelope, null, 2)}\n`);
    await this.#recordHistory(envelope);
  }

  async load(): Promise<CheckpointEnvelope> {
    return checkpointEnvelopeSchema.parse(
      JSON.parse(await readFile(this.#path, "utf8")),
    );
  }

  async #recordHistory(envelope: CheckpointEnvelope): Promise<void> {
    const history = {
      id: envelope.checkpoint.id,
      phase: envelope.checkpoint.phase,
      superstep: envelope.checkpoint.superstep,
      savedAt: envelope.savedAt,
      checkpointSha256: digest(envelope.checkpoint),
    };
    await appendFile(this.#historyPath, `${JSON.stringify(history)}\n`, {
      mode: 0o600,
    });
  }
}

// ---------------------------------------------------------------------------
// Single-writer lease
// ---------------------------------------------------------------------------

const leaseRecordSchema = z.strictObject({
  owner: z.string().min(1),
  token: z.string().min(1),
  expiresAt: z.number(),
  fencing: z.string().min(1),
});

type LeaseRecord = z.infer<typeof leaseRecordSchema>;

/**
 * File-backed single-writer lease with fencing tokens and expiry-based
 * stale-lock recovery. The lock file is created with "wx" so two writers can
 * never observe a successful acquire at the same time.
 */
export class FileSingleWriterLease {
  #path: string;
  #owner: string;
  #ttlMs: number;
  #now: () => number;
  #record: LeaseRecord | undefined;

  constructor(
    path: string,
    owner: string,
    ttlMs: number = 30_000,
    now: () => number = Date.now,
  ) {
    this.#path = path;
    this.#owner = owner;
    this.#ttlMs = ttlMs;
    this.#now = now;
    this.#record = undefined;
  }

  async acquire(): Promise<string> {
    await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
    const record: LeaseRecord = {
      owner: this.#owner,
      token: randomUUID(),
      expiresAt: this.#now() + this.#ttlMs,
      fencing: randomUUID(),
    };
    try {
      await this.#writeLeaseFile(record);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      return this.#takeOverStaleLease();
    }
    this.#record = record;
    return record.fencing;
  }

  async renew(): Promise<void> {
    if (!this.#record) {
      throw new Error("Lease has not been acquired");
    }
    const current = leaseRecordSchema.parse(
      JSON.parse(await readFile(this.#path, "utf8")),
    );
    if (current.token !== this.#record.token) {
      throw new Error("Lease ownership changed");
    }
    const renewed: LeaseRecord = {
      ...current,
      expiresAt: this.#now() + this.#ttlMs,
    };
    await atomicWrite(this.#path, JSON.stringify(renewed));
    this.#record = renewed;
  }

  async release(): Promise<void> {
    if (!this.#record) {
      return;
    }
    const current = leaseRecordSchema.parse(
      JSON.parse(await readFile(this.#path, "utf8")),
    );
    if (current.token !== this.#record.token) {
      throw new Error("Lease ownership changed");
    }
    await unlink(this.#path);
    this.#record = undefined;
  }

  async #writeLeaseFile(record: LeaseRecord): Promise<void> {
    const handle = await open(this.#path, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify(record));
      await handle.sync();
      await handle.close();
    } catch (error) {
      try {
        await handle.close();
      } catch {
        // Best-effort close; surface the original failure below.
      }
      throw error;
    }
  }

  async #takeOverStaleLease(): Promise<string> {
    const existing = leaseRecordSchema.parse(
      JSON.parse(await readFile(this.#path, "utf8")),
    );
    if (existing.expiresAt > this.#now()) {
      throw new Error("Run is actively leased");
    }
    const stale = `${this.#path}.${randomUUID()}.stale`;
    await rename(this.#path, stale);
    await unlink(stale);
    return this.acquire();
  }
}
