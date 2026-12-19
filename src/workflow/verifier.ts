import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { constants as osConstants } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import {
  VerificationCommandSchema,
  type VerificationCommand,
} from "../config/configuration.js";
import {
  CheckReceiptSchema,
  WorkItemSchema,
  WorkOrderSchema,
  type CheckReceipt,
  type WorkItem,
  type WorkOrder,
} from "../domain/schemas.js";
import type { VerifyAdapter } from "./adapters.js";

const execFileAsync = promisify(execFile);
const unsafeEnvironment = new Set([
  "LD_PRELOAD",
  "DYLD_INSERT_LIBRARIES",
  "NODE_OPTIONS",
]);

export const VerifierConfigSchema = z
  .strictObject({
    repositoryRoot: z.string().min(1),
    worktreeRoot: z.string().min(1),
    artifactDir: z.string().min(1),
    install: VerificationCommandSchema,
    commands: z.array(VerificationCommandSchema).min(1),
    gitExecutable: z.string().min(1).default("git"),
    environment: z
      .record(z.string().regex(/^[A-Z_][A-Z0-9_]*$/), z.string())
      .default({})
      .superRefine((environment, context) => {
        for (const name of Object.keys(environment)) {
          if (unsafeEnvironment.has(name)) {
            context.addIssue({
              code: "custom",
              message: `Environment variable ${name} is not allowed`,
            });
          }
        }
      }),
    secrets: z.array(z.string().min(1)).default([]),
    maxOutputBytes: z.int().min(1024).max(1_048_576).default(65_536),
    processGraceMs: z.int().nonnegative().max(60_000).default(1000),
    /**
     * After an abrupt crash the same candidate may need verification again.
     * When true, leftover paths are never reused; a new fresh worktree with a
     * unique suffix is created instead. Defaults to strict refusal.
     */
    freshAttemptOnConflict: z.boolean().default(false),
  })
  .superRefine((config, context) => {
    const ids = [config.install, ...config.commands].map(
      (command) => command.id,
    );
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        message: "Command IDs must be unique",
      });
    }
  });
export type VerifierConfig = z.infer<typeof VerifierConfigSchema>;

export type VerifierErrorCode =
  | "MISSING_CANDIDATE"
  | "INVALID_CANDIDATE"
  | "IDENTITY_MISMATCH"
  | "WORKTREE_PATH_EXISTS"
  | "ARTIFACT_PATH_EXISTS"
  | "WORKTREE_CREATION_FAILED"
  | "INVALID_WORKTREE";

export class VerifierError extends Error {
  override readonly name = "VerifierError";
  constructor(
    message: string,
    readonly code: VerifierErrorCode,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

function within(root: string, path: string): boolean {
  const rel = relative(root, path);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
}

async function realPathWithMissing(path: string): Promise<string> {
  const missing: string[] = [];
  let current = path;
  for (;;) {
    try {
      return resolve(await realpath(current), ...missing);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = dirname(current);
      if (parent === current) throw error;
      missing.unshift(basename(current));
      current = parent;
    }
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

class BoundedStream {
  private readonly chunks: Buffer[] = [];
  private length = 0;
  truncated = false;
  constructor(private readonly limit: number) {}
  append(value: Buffer): void {
    const remaining = this.limit - this.length;
    if (remaining > 0) {
      const kept = value.subarray(0, remaining);
      this.chunks.push(kept);
      this.length += kept.length;
    }
    if (value.length > remaining) this.truncated = true;
  }
  text(): string {
    return Buffer.concat(this.chunks).toString("utf8");
  }
}

function bounded(value: string, limit: number, truncated: boolean): string {
  if (!truncated && Buffer.byteLength(value) <= limit) return value;
  const marker = "\n[TRUNCATED]";
  const budget = limit - Buffer.byteLength(marker);
  let result = "";
  let bytes = 0;
  for (const character of value) {
    const size = Buffer.byteLength(character);
    if (bytes + size > budget) break;
    result += character;
    bytes += size;
  }
  return result + marker;
}

function redact(value: string, secrets: readonly string[]): string {
  let result = value;
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) {
    result = result.split(secret).join("[REDACTED]");
  }
  return result
    .replace(
      /(\bauthorization\s*[:=]\s*)(?:(?:basic|bearer)\s+)?[^\s,;]+/gi,
      "$1[REDACTED]",
    )
    .replace(
      /(\b[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY)\b\s*=\s*)[^\s]+/g,
      "$1[REDACTED]",
    )
    .replace(/(\bhttps?:\/\/)[^\s/:@]+:[^\s/@]+@/gi, "$1[REDACTED]@");
}

interface ProcessOutcome {
  exitCode: number;
  rawExitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  spawnError?: string;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}

export class VerifierAdapter implements VerifyAdapter {
  private readonly config: VerifierConfig;
  private readonly repositoryRoot: string;
  private readonly worktreeRoot: string;
  private readonly artifactDir: string;
  private readonly secrets: string[];

  constructor(configuration: unknown) {
    this.config = VerifierConfigSchema.parse(configuration);
    this.repositoryRoot = resolve(this.config.repositoryRoot);
    this.worktreeRoot = resolve(this.config.worktreeRoot);
    this.artifactDir = resolve(this.config.artifactDir);
    for (const path of [this.worktreeRoot, this.artifactDir]) {
      if (within(this.repositoryRoot, path)) {
        throw new TypeError(
          "Verification worktrees and artifacts must be outside the repository",
        );
      }
    }
    if (
      within(this.worktreeRoot, this.artifactDir) ||
      within(this.artifactDir, this.worktreeRoot)
    ) {
      throw new TypeError(
        "Verification worktree and artifact roots must be disjoint",
      );
    }
    this.secrets = [
      ...new Set([
        ...this.config.secrets,
        ...Object.values(this.config.environment),
      ]),
    ].filter(Boolean);
  }

  async verify(
    itemValue: WorkItem,
    orderValue: WorkOrder,
  ): Promise<CheckReceipt[]> {
    const item = WorkItemSchema.parse(itemValue);
    const order = WorkOrderSchema.parse(orderValue);
    const candidateSha = item.candidateSha;
    if (!candidateSha) {
      throw new VerifierError(
        "An immutable candidate SHA is required",
        "MISSING_CANDIDATE",
      );
    }
    if (
      order.workItemId !== item.workItemId ||
      order.source.baseSha !== item.source.baseSha
    ) {
      throw new VerifierError(
        "Work order and item identities differ",
        "IDENTITY_MISMATCH",
      );
    }
    await this.assertSafeRoots();
    const resolved = await this.git(this.repositoryRoot, [
      "rev-parse",
      "--verify",
      `${candidateSha}^{commit}`,
    ]).catch((error: unknown) => {
      throw new VerifierError(
        "Candidate SHA does not resolve to that exact commit",
        "INVALID_CANDIDATE",
        {
          cause: error,
        },
      );
    });
    if (resolved !== candidateSha) {
      throw new VerifierError(
        "Candidate SHA does not resolve exactly",
        "INVALID_CANDIDATE",
      );
    }

    let leaf = `${item.workItemId}-${candidateSha}`;
    let worktree = resolve(this.worktreeRoot, leaf);
    let artifacts = resolve(this.artifactDir, leaf);
    const conflicts = (await exists(worktree)) || (await exists(artifacts));
    if (conflicts && this.config.freshAttemptOnConflict) {
      leaf = `${leaf}-${randomUUID().slice(0, 8)}`;
      worktree = resolve(this.worktreeRoot, leaf);
      artifacts = resolve(this.artifactDir, leaf);
    }
    if (await exists(worktree)) {
      throw new VerifierError(
        "Existing verification worktree is never reused",
        "WORKTREE_PATH_EXISTS",
      );
    }
    if (await exists(artifacts)) {
      throw new VerifierError(
        "Existing verification artifacts are never overwritten",
        "ARTIFACT_PATH_EXISTS",
      );
    }
    await mkdir(this.worktreeRoot, { recursive: true, mode: 0o700 });
    await mkdir(this.artifactDir, { recursive: true, mode: 0o700 });
    await mkdir(artifacts, { mode: 0o700 });
    try {
      await this.git(this.repositoryRoot, [
        "worktree",
        "add",
        "--detach",
        worktree,
        candidateSha,
      ]);
    } catch (error) {
      throw new VerifierError(
        "Could not create the candidate worktree",
        "WORKTREE_CREATION_FAILED",
        {
          cause: error,
        },
      );
    }
    if (
      (await this.git(worktree, ["rev-parse", "HEAD"])) !== candidateSha ||
      (await this.git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])) !==
        "HEAD" ||
      (await this.git(worktree, [
        "status",
        "--porcelain",
        "--untracked-files=all",
      ])) !== ""
    ) {
      throw new VerifierError(
        "Fresh worktree is not detached, clean, and at the candidate",
        "INVALID_WORKTREE",
      );
    }

    const receipts: CheckReceipt[] = [];
    const commands = [this.config.install, ...this.config.commands];
    for (const [index, command] of commands.entries()) {
      const receipt = await this.runCommand(
        command,
        index,
        item,
        worktree,
        artifacts,
      );
      receipts.push(receipt);
      if (receipt.status !== "PASSED") break;
    }
    return receipts;
  }

  private async assertSafeRoots(): Promise<void> {
    const repository = await realpath(this.repositoryRoot);
    const worktrees = await realPathWithMissing(this.worktreeRoot);
    const artifacts = await realPathWithMissing(this.artifactDir);
    if (within(repository, worktrees) || within(repository, artifacts)) {
      throw new TypeError(
        "Verification paths must resolve outside the repository",
      );
    }
    if (within(worktrees, artifacts) || within(artifacts, worktrees)) {
      throw new TypeError("Verification paths must remain disjoint");
    }
  }

  private environment(): NodeJS.ProcessEnv {
    const environment: NodeJS.ProcessEnv = {
      PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
      CI: "1",
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_NOSYSTEM: "1",
      NO_COLOR: "1",
      ...this.config.environment,
    };
    for (const name of [
      "HOME",
      "SystemRoot",
      "COMSPEC",
      "PATHEXT",
      "TEMP",
      "TMP",
    ]) {
      if (process.env[name]) environment[name] = process.env[name];
    }
    return environment;
  }

  private async git(cwd: string, args: string[]): Promise<string> {
    const { stdout } = await execFileAsync(
      this.config.gitExecutable,
      ["-C", cwd, ...args],
      {
        env: {
          PATH: process.env.PATH ?? "/usr/bin:/bin",
          GIT_TERMINAL_PROMPT: "0",
          GIT_CONFIG_NOSYSTEM: "1",
        },
        timeout: 30_000,
        maxBuffer: 1_048_576,
      },
    );
    return stdout.trimEnd();
  }

  private async runCommand(
    command: VerificationCommand,
    index: number,
    item: WorkItem,
    worktree: string,
    artifacts: string,
  ): Promise<CheckReceipt> {
    const candidateSha = item.candidateSha!;
    const startedAt = new Date().toISOString();
    const outcome = await this.execute(command, worktree);
    const finishedAt = new Date().toISOString();
    const headAfter = await this.git(worktree, ["rev-parse", "HEAD"]).catch(
      () => null,
    );
    const status =
      outcome.exitCode === 0 &&
      !outcome.spawnError &&
      headAfter === candidateSha
        ? "PASSED"
        : "FAILED";
    const artifactPath = resolve(artifacts, `command-${index}.json`);
    const contents = `${JSON.stringify(
      {
        schema: "nightshift-proof/process-check-v1",
        id: command.id,
        commandDisplay: redact(command.display, this.secrets),
        argv: command.argv.map((value) => redact(value, this.secrets)),
        candidateSha,
        worktreePath: worktree,
        initialHeadVerified: true,
        initialClean: true,
        freshDetachedWorktree: true,
        startedAt,
        finishedAt,
        status,
        ...outcome,
        headAfter,
      },
      null,
      2,
    )}\n`;
    await writeFile(artifactPath, contents, { flag: "wx", mode: 0o600 });
    return CheckReceiptSchema.parse({
      schema: "nightshift-proof/check-receipt-v1",
      id: command.id,
      commandDisplay: command.display,
      argv: command.argv,
      candidateSha,
      startedAt,
      finishedAt,
      exitCode: outcome.exitCode,
      status,
      freshWorktree: true,
      executor: "PROCESS",
      outputSha256: createHash("sha256").update(contents).digest("hex"),
      outputArtifact: artifactPath,
    });
  }

  private async execute(
    command: VerificationCommand,
    cwd: string,
  ): Promise<ProcessOutcome> {
    const executable = command.argv[0]!;
    const child = spawn(executable, command.argv.slice(1), {
      cwd,
      env: this.environment(),
      shell: false,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const longestSecret = Math.max(
      0,
      ...this.secrets.map((secret) => secret.length),
    );
    const captureLimit = this.config.maxOutputBytes + longestSecret;
    const stdout = new BoundedStream(captureLimit);
    const stderr = new BoundedStream(captureLimit);
    child.stdout.on("data", (chunk: Buffer) => stdout.append(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.append(chunk));
    return new Promise((resolveOutcome) => {
      let spawned = false;
      let timedOut = false;
      let spawnError: string | undefined;
      let grace: NodeJS.Timeout | undefined;
      const signalProcess = (signal: NodeJS.Signals) => {
        if (!child.pid) return;
        try {
          if (process.platform === "win32") child.kill(signal);
          else process.kill(-child.pid, signal);
        } catch {
          // The process may have exited between the timeout and signal.
        }
      };
      const timeout = setTimeout(() => {
        timedOut = true;
        signalProcess("SIGTERM");
        grace = setTimeout(
          () => signalProcess("SIGKILL"),
          this.config.processGraceMs,
        );
      }, command.timeoutSeconds * 1000);
      const finish = (
        rawExitCode: number | null,
        signal: NodeJS.Signals | null,
      ) => {
        clearTimeout(timeout);
        if (grace) clearTimeout(grace);
        const signalNumber = signal ? (osConstants.signals[signal] ?? 1) : 0;
        const exitCode =
          spawnError && !spawned
            ? 127
            : (rawExitCode ?? (timedOut ? 124 : 128 + signalNumber));
        resolveOutcome({
          exitCode,
          rawExitCode,
          signal,
          timedOut,
          ...(spawnError
            ? { spawnError: redact(spawnError, this.secrets) }
            : {}),
          stdout: bounded(
            redact(stdout.text(), this.secrets),
            this.config.maxOutputBytes,
            stdout.truncated,
          ),
          stderr: bounded(
            redact(stderr.text(), this.secrets),
            this.config.maxOutputBytes,
            stderr.truncated,
          ),
          stdoutTruncated: stdout.truncated,
          stderrTruncated: stderr.truncated,
        });
      };
      child.once("spawn", () => {
        spawned = true;
      });
      child.once("error", (error) => {
        spawnError = error.message;
        if (!spawned) finish(null, null);
      });
      child.once("close", finish);
    });
  }
}
