import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { WorkItemSchema } from "../domain/schemas.js";
import { HashLinkedLedger } from "../evidence/ledger.js";
import { atomicWrite, runLayout } from "../state/store.js";
import { secretValues } from "../workflow/production-adapters.js";
import { parseWatchState } from "./state.js";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

const sha256 = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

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
  let events;
  try {
    const ledger = new HashLinkedLedger(layout.events);
    events = await ledger.read();
  } catch (error) {
    return {
      schema: "nightshift-proof/verify-run-v1",
      runId,
      ok: false,
      ledgerEvents: 0,
      ledgerHead: "INVALID",
      artifactsChecked: 0,
      artifactsOk: 0,
      failures: [
        `Ledger verification failed: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      ],
    };
  }
  const raceDirs = await readdir(join(stateDir, "runs")).catch(() => []);
  const layouts = raceDirs.filter(
    (entry) => entry === runId || entry.startsWith(`${runId}-attempt-`),
  );
  let artifactsChecked = 0;
  let artifactsOk = 0;
  for (const layoutId of layouts) {
    const directory = join(stateDir, "runs", layoutId, "work-items");
    const ids = await readdir(directory).catch(() => []);
    for (const id of ids) {
      const path = join(directory, id, "item.json");
      let item;
      try {
        item = WorkItemSchema.parse(JSON.parse(await readFile(path, "utf8")));
      } catch {
        failures.push(`Work item file is missing or invalid for ${id}`);
        continue;
      }
      for (const check of item.checks) {
        if (check.executor !== "PROCESS") continue;
        artifactsChecked += 1;
        if (!check.outputArtifact || !check.outputSha256) {
          failures.push(`Check ${check.id} has no artifact reference`);
          continue;
        }
        try {
          const contents = await readFile(check.outputArtifact);
          if (sha256(contents) !== check.outputSha256) {
            failures.push(`Check ${check.id} artifact digest mismatch`);
            continue;
          }
          artifactsOk += 1;
        } catch {
          failures.push(`Check ${check.id} artifact is missing`);
        }
      }
    }
  }
  if (await exists(join(layout.run, "watch.json"))) {
    try {
      parseWatchState(
        JSON.parse(await readFile(join(layout.run, "watch.json"), "utf8")),
      );
    } catch {
      failures.push("watch.json is invalid");
    }
  }
  return {
    schema: "nightshift-proof/verify-run-v1",
    runId,
    ok: failures.length === 0,
    ledgerEvents: events.length,
    ledgerHead: events.at(-1)?.eventHash ?? "EMPTY",
    artifactsChecked,
    artifactsOk,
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

function assertSanitized(fileName: string, contents: string): void {
  for (const { label, pattern } of secretPatterns) {
    if (pattern.test(contents)) {
      throw new Error(
        `Refusing to export ${fileName}: ${label} detected (value not printed)`,
      );
    }
  }
  for (const secret of secretValues(process.env)) {
    if (contents.includes(secret)) {
      throw new Error(
        `Refusing to export ${fileName}: loaded secret value detected (value not printed)`,
      );
    }
  }
}

export interface ExportResult {
  readonly outDir: string;
  readonly files: Readonly<Record<string, { sha256: string; bytes: number }>>;
  readonly ledgerHead: string;
}

/**
 * Curated public-safe export of an already-stopped run. Copies only explicit
 * allowlisted artifacts; raw sessions, worktrees, caches, and .env are never
 * copied. Ledger files are copied byte-for-byte so their hash chain remains
 * valid; sanitization must therefore happen at event creation time.
 */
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
  if (await exists(join(layout.run, "watch.json"))) {
    const watch = parseWatchState(
      JSON.parse(await readFile(join(layout.run, "watch.json"), "utf8")),
    );
    if (watch.status !== "COMPLETED") {
      throw new Error(
        `Refusing to export unfinished watch run (${watch.status}); stop the process and complete the run first`,
      );
    }
  }
  const candidates = [
    "report.md",
    "summary.json",
    "run.json",
    "watch.json",
    "events.jsonl",
  ];
  const files: Record<string, { sha256: string; bytes: number }> = {};
  const contents = new Map<string, string>();
  for (const name of candidates) {
    const source = join(layout.run, name);
    if (!(await exists(source))) continue;
    const raw = await readFile(source, "utf8");
    assertSanitized(name, raw);
    if (name === "events.jsonl") {
      const ledger = new HashLinkedLedger(source);
      const events = await ledger.read();
      if (events.at(-1)?.eventHash !== verification.ledgerHead) {
        throw new Error(
          "Ledger head changed while exporting; retry after stop",
        );
      }
    }
    contents.set(name, raw);
    files[name] = {
      sha256: sha256(raw),
      bytes: Buffer.byteLength(raw),
    };
  }
  if (!contents.has("events.jsonl") || !contents.has("report.md")) {
    throw new Error("Run is missing report.md or events.jsonl");
  }
  const manifest = {
    schema: "nightshift-proof/export-manifest-v1",
    runId,
    exportedFiles: files,
    ledgerEvents: verification.ledgerEvents,
    ledgerHead: verification.ledgerHead,
    artifactsChecked: verification.artifactsChecked,
    artifactsOk: verification.artifactsOk,
    note: "Curated public-safe export. Raw sessions, worktrees, caches, and credentials are excluded.",
  };
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
  assertSanitized("export-manifest.json", manifestText);
  const target = resolve(outDir);
  for (const [name, raw] of contents) {
    await atomicWrite(join(target, name), raw);
  }
  await atomicWrite(join(target, "export-manifest.json"), manifestText);
  return { outDir: target, files, ledgerHead: verification.ledgerHead };
}
