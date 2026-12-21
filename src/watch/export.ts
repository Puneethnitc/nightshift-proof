import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { WorkItemSchema } from "../domain/schemas.js";
import { HashLinkedLedger } from "../evidence/ledger.js";
import { atomicWrite, runLayout } from "../state/store.js";
import { secretValues } from "../workflow/production-adapters.js";
import { parseWatchState } from "./state.js";

const sha256 = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

type WorkItem = ReturnType<typeof WorkItemSchema.parse>;

type LedgerEvent = { readonly eventHash: string };

async function readLedger(eventsPath: string): Promise<LedgerEvent[]> {
  return new HashLinkedLedger(eventsPath).read();
}

function ledgerErrorMessage(error: unknown): string {
  return `Ledger verification failed: ${
    error instanceof Error ? error.message : "unknown error"
  }`;
}

export interface RunVerification {
  readonly schema: "nightshift-proof/verify-run-v1";
  readonly runId: string;
  readonly ok: boolean;
  readonly ledgerEvents: number;
  readonly ledgerHead: string;
  readonly artifactsChecked: number;
  readonly artifactsOk: number;
  readonly failures: string[];
}

function workItemMissing(itemId: string): string {
  return `Work item file is missing or invalid for ${itemId}`;
}

async function readWorkItem(
  failures: string[],
  itemId: string,
  itemPath: string,
): Promise<WorkItem | null> {
  try {
    return WorkItemSchema.parse(JSON.parse(await readFile(itemPath, "utf8")));
  } catch {
    failures.push(workItemMissing(itemId));
    return null;
  }
}

function artifactReferenceMissing(checkId: string): string {
  return `Check ${checkId} has no artifact reference`;
}

function artifactDigestMismatch(checkId: string): string {
  return `Check ${checkId} artifact digest mismatch`;
}

function artifactMissing(checkId: string): string {
  return `Check ${checkId} artifact is missing`;
}

async function verifyProcessCheck(
  failures: string[],
  counters: { artifactsChecked: number; artifactsOk: number },
  check: WorkItem["checks"][number],
): Promise<void> {
  if (check.executor !== "PROCESS") return;
  counters.artifactsChecked += 1;
  if (!check.outputArtifact || !check.outputSha256) {
    failures.push(artifactReferenceMissing(check.id));
    return;
  }
  try {
    const contents = await readFile(check.outputArtifact);
    if (sha256(contents) !== check.outputSha256) {
      failures.push(artifactDigestMismatch(check.id));
      return;
    }
    counters.artifactsOk += 1;
  } catch {
    failures.push(artifactMissing(check.id));
  }
}

async function validateWatchFile(
  failures: string[],
  runDir: string,
): Promise<void> {
  const watchPath = join(runDir, "watch.json");
  if (!(await exists(watchPath))) return;
  try {
    parseWatchState(JSON.parse(await readFile(watchPath, "utf8")));
  } catch {
    failures.push("watch.json is invalid");
  }
}

/**
 * Verify the local hash chain and every PROCESS check artifact referenced by
 * persisted work-item snapshots. This checks evidence integrity, not code
 * correctness or external authenticity.
 */
export async function verifyRun(
  stateDir: string,
  runId: string,
): Promise<RunVerification> {
  const layout = runLayout(stateDir, runId);
  const failures: string[] = [];

  let ledgerEvents = 0;
  let ledgerHead = "EMPTY";
  try {
    const events = await readLedger(layout.events);
    ledgerEvents = events.length;
    ledgerHead = events.at(-1)?.eventHash ?? "EMPTY";
  } catch (error) {
    return {
      schema: "nightshift-proof/verify-run-v1",
      runId,
      ok: false,
      ledgerEvents: 0,
      ledgerHead: "INVALID",
      artifactsChecked: 0,
      artifactsOk: 0,
      failures: [ledgerErrorMessage(error)],
    };
  }

  const counters = { artifactsChecked: 0, artifactsOk: 0 };
  const runRoot = join(stateDir, "runs");
  const attemptIds = (await readdir(runRoot).catch(() => [])).filter(
    (entry) => entry === runId || entry.startsWith(`${runId}-attempt-`),
  );

  for (const attemptId of attemptIds) {
    const itemsDirectory = join(runRoot, attemptId, "work-items");
    const itemIds = await readdir(itemsDirectory).catch(() => []);
    for (const itemId of itemIds) {
      const itemPath = join(itemsDirectory, itemId, "item.json");
      const item = await readWorkItem(failures, itemId, itemPath);
      if (item === null) continue;
      for (const check of item.checks) {
        await verifyProcessCheck(failures, counters, check);
      }
    }
  }

  await validateWatchFile(failures, layout.run);

  return {
    schema: "nightshift-proof/verify-run-v1",
    runId,
    ok: failures.length === 0,
    ledgerEvents,
    ledgerHead,
    artifactsChecked: counters.artifactsChecked,
    artifactsOk: counters.artifactsOk,
    failures,
  };
}

const secretPatterns: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  {
    label: "GitHub token pattern",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  },
  { label: "API key pattern", pattern: /\bsk-[A-Za-z0-9_-]{16,}\b/ },
  {
    label: "Authorization header",
    pattern: /authorization\s*[:=]\s*(?:bearer|basic)\s+[A-Za-z0-9+/=._-]{8,}/i,
  },
  {
    label: "Secret environment assignment",
    pattern:
      /(?:SONARQUBE_TOKEN|SONAR_TOKEN|GITHUB_TOKEN|GH_TOKEN|NVIDIA_API_KEY|OPENAI_API_KEY)\s*=\s*\S+/,
  },
];

function patternViolation(fileName: string, label: string): string {
  return `Refusing to export ${fileName}: ${label} detected (value not printed)`;
}

function loadedSecretViolation(fileName: string): string {
  return `Refusing to export ${fileName}: loaded secret value detected (value not printed)`;
}

function assertSanitized(fileName: string, contents: string): void {
  for (const { label, pattern } of secretPatterns) {
    if (pattern.test(contents)) {
      throw new Error(patternViolation(fileName, label));
    }
  }
  for (const secret of secretValues(process.env)) {
    if (contents.includes(secret)) {
      throw new Error(loadedSecretViolation(fileName));
    }
  }
}

export interface ExportResult {
  readonly outDir: string;
  readonly files: Readonly<Record<string, { sha256: string; bytes: number }>>;
  readonly ledgerHead: string;
}

type ExportFile = { sha256: string; bytes: number };

function buildExportManifest(
  verification: RunVerification,
  exportedFiles: Record<string, ExportFile>,
) {
  return {
    schema: "nightshift-proof/export-manifest-v1",
    runId: verification.runId,
    exportedFiles,
    ledgerEvents: verification.ledgerEvents,
    ledgerHead: verification.ledgerHead,
    artifactsChecked: verification.artifactsChecked,
    artifactsOk: verification.artifactsOk,
    note: "Curated public-safe export. Raw sessions, worktrees, caches, and credentials are excluded.",
  };
}

async function assertWatchCompleted(runDir: string): Promise<void> {
  const watchPath = join(runDir, "watch.json");
  if (!(await exists(watchPath))) return;
  const watch = parseWatchState(JSON.parse(await readFile(watchPath, "utf8")));
  if (watch.status !== "COMPLETED") {
    throw new Error(
      `Refusing to export unfinished watch run (${watch.status}); stop the process and complete the run first`,
    );
  }
}

export async function exportRun(
  stateDir: string,
  runId: string,
  outDir: string,
): Promise<ExportResult> {
  const verification = await verifyRun(stateDir, runId);
  if (!verification.ok) {
    throw new Error(
      `Refusing to export an unverifiable run: ${verification.failures.join("; ")}`,
    );
  }

  const layout = runLayout(stateDir, runId);
  await assertWatchCompleted(layout.run);

  const candidateNames = [
    "report.md",
    "summary.json",
    "run.json",
    "watch.json",
    "events.jsonl",
  ];
  const files: Record<string, ExportFile> = {};
  const contents = new Map<string, string>();

  for (const name of candidateNames) {
    const source = join(layout.run, name);
    if (!(await exists(source))) continue;
    const raw = await readFile(source, "utf8");
    assertSanitized(name, raw);
    if (name === "events.jsonl") {
      const events = await readLedger(source);
      if (events.at(-1)?.eventHash !== verification.ledgerHead) {
        throw new Error(
          "Ledger head changed while exporting; retry after stop",
        );
      }
    }
    contents.set(name, raw);
    files[name] = { sha256: sha256(raw), bytes: Buffer.byteLength(raw) };
  }

  if (!contents.has("events.jsonl") || !contents.has("report.md")) {
    throw new Error("Run is missing report.md or events.jsonl");
  }

  const manifestText = `${JSON.stringify(
    buildExportManifest(verification, files),
    null,
    2,
  )}\n`;
  assertSanitized("export-manifest.json", manifestText);

  const target = resolve(outDir);
  for (const [name, raw] of contents) {
    await atomicWrite(join(target, name), raw);
  }
  await atomicWrite(join(target, "export-manifest.json"), manifestText);

  return { outDir: target, files, ledgerHead: verification.ledgerHead };
}
