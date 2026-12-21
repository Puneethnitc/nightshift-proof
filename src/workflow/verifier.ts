import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { constants as signalConstants } from "node:os";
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

const runExecutable = promisify(execFile);

const blockedEnvironmentNames = new Set([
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
          if (blockedEnvironmentNames.has(name)) {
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
    freshAttemptOnConflict: z.boolean().default(false),
  })
  .superRefine((config, context) => {
    const commandIds = [config.install, ...config.commands].map(
      (command) => command.id,
    );
    if (new Set(commandIds).size !== commandIds.length) {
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

function isWithin(root: string, target: string): boolean {
  const relation = relative(root, target);
  return (
    relation === "" ||
    (relation !== ".." &&
      !relation.startsWith(`..${sep}`) &&
      !isAbsolute(relation))
  );
}

async function resolveLenient(location: string): Promise<string> {
  const deferred: string[] = [];
  let current = location;
  for (;;) {
    try {
      return resolve(await realpath(current), ...deferred);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = dirname(current);
      if (parent === current) throw error;
      deferred.unshift(basename(current));
      current = parent;
    }
  }
}

async function pathExists(location: string): Promise<boolean> {
  try {
    await lstat(location);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

class CappedOutput {
  private readonly parts: Buffer[] = [];
  private accumulated = 0;
  truncated = false;
  constructor(private readonly limit: number) {}
  append(value: Buffer): void {
    const remaining = this.limit - this.accumulated;
    if (remaining > 0) {
      const kept = value.subarray(0, remaining);
      this.parts.push(kept);
      this.accumulated += kept.length;
    }
    if (value.length > remaining) this.truncated = true;
  }
  text(): string {
    return Buffer.concat(this.parts).toString("utf8");
  }
}

function capOutput(text: string, limit: number, wasTruncated: boolean): string {
  if (!wasTruncated && Buffer.byteLength(text) <= limit) return text;
  const marker = "\n[TRUNCATED]";
  const budget = limit - Buffer.byteLength(marker);
  let result = "";
  let bytes = 0;
  for (const character of text) {
    const size = Buffer.byteLength(character);
    if (bytes + size > budget) break;
    result += character;
    bytes += size;
  }
  return result + marker;
}

function maskSecrets(value: string, secrets: readonly string[]): string {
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

interface SpawnOutcome {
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

    for (const root of [this.worktreeRoot, this.artifactDir]) {
      if (isWithin(this.repositoryRoot, root)) {
        throw new TypeError(
          "Verification worktrees and artifacts must be outside the repository",
        );
      }
    }
    if (
      isWithin(this.worktreeRoot, this.artifactDir) ||
      isWithin(this.artifactDir, this.worktreeRoot)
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
    ].filter((secret) => secret.length > 0);
  }

  async verify(
    itemValue: WorkItem,
    orderValue: WorkOrder,
  ): Promise<CheckReceipt[]> {
    const item = WorkItemSchema.parse(itemValue);
    const order = WorkOrderSchema.parse(orderValue);

    this.assertCandidateSha(item);
    this.assertOrderIdentity(order, item);
    await this.assertSafeRoots();
    await this.assertCandidateCommit(item);

    const baseName = `${item.workItemId}-${item.candidateSha}`;
    let worktreeLocation = resolve(this.worktreeRoot, baseName);
    let artifactLocation = resolve(this.artifactDir, baseName);

    if (
      (await pathExists(worktreeLocation)) ||
      (await pathExists(artifactLocation))
    ) {
      if (this.config.freshAttemptOnConflict) {
        const suffix = randomUUID().slice(0, 8);
        worktreeLocation = resolve(this.worktreeRoot, `${baseName}-${suffix}`);
        artifactLocation = resolve(this.artifactDir, `${baseName}-${suffix}`);
      }
    }

    if (await pathExists(worktreeLocation)) {
      throw new VerifierError(
        "Existing verification worktree is never reused",
        "WORKTREE_PATH_EXISTS",
      );
    }
    if (await pathExists(artifactLocation)) {
      throw new VerifierError(
        "Existing verification artifacts are never overwritten",
        "ARTIFACT_PATH_EXISTS",
      );
    }

    await this.prepareDirectories(artifactLocation);
    await this.addWorktree(worktreeLocation, item.candidateSha!);
    await this.assertFreshWorktree(worktreeLocation, item.candidateSha!);

    const receipts: CheckReceipt[] = [];
    const steps = [this.config.install, ...this.config.commands];
    for (const [position, command] of steps.entries()) {
      const receipt = await this.runStep(
        command,
        position,
        item,
        worktreeLocation,
        artifactLocation,
      );
      receipts.push(receipt);
      if (receipt.status !== "PASSED") break;
    }
    return receipts;
  }

  private assertCandidateSha(item: WorkItem): void {
    if (!item.candidateSha) {
      throw new VerifierError(
        "An immutable candidate SHA is required",
        "MISSING_CANDIDATE",
      );
    }
  }

  private assertOrderIdentity(order: WorkOrder, item: WorkItem): void {
    if (
      order.workItemId !== item.workItemId ||
      order.source.baseSha !== item.source.baseSha
    ) {
      throw new VerifierError(
        "Work order and item identities differ",
        "IDENTITY_MISMATCH",
      );
    }
  }

  private async assertSafeRoots(): Promise<void> {
    const repository = await realpath(this.repositoryRoot);
    const worktrees = await resolveLenient(this.worktreeRoot);
    const artifacts = await resolveLenient(this.artifactDir);
    if (isWithin(repository, worktrees) || isWithin(repository, artifacts)) {
      throw new TypeError(
        "Verification paths must resolve outside the repository",
      );
    }
    if (isWithin(worktrees, artifacts) || isWithin(artifacts, worktrees)) {
      throw new TypeError("Verification paths must remain disjoint");
    }
  }

  private async assertCandidateCommit(item: WorkItem): Promise<void> {
    const sha = item.candidateSha!;
    let resolved = "";
    try {
      resolved = await this.git(this.repositoryRoot, [
        "rev-parse",
        "--verify",
        `${sha}^{commit}`,
      ]);
    } catch (error) {
      throw new VerifierError(
        "Candidate SHA does not resolve to that exact commit",
        "INVALID_CANDIDATE",
        { cause: error as Error },
      );
    }
    if (resolved !== sha) {
      throw new VerifierError(
        "Candidate SHA does not resolve exactly",
        "INVALID_CANDIDATE",
      );
    }
  }

  private async prepareDirectories(artifactLocation: string): Promise<void> {
    await mkdir(this.worktreeRoot, { recursive: true, mode: 0o700 });
    await mkdir(this.artifactDir, { recursive: true, mode: 0o700 });
    await mkdir(artifactLocation, { mode: 0o700 });
  }

  private async addWorktree(location: string, sha: string): Promise<void> {
    try {
      await this.git(this.repositoryRoot, [
        "worktree",
        "add",
        "--detach",
        location,
        sha,
      ]);
    } catch (error) {
      throw new VerifierError(
        "Could not create the candidate worktree",
        "WORKTREE_CREATION_FAILED",
        { cause: error as Error },
      );
    }
  }

  private async assertFreshWorktree(
    location: string,
    sha: string,
  ): Promise<void> {
    if (
      (await this.git(location, ["rev-parse", "HEAD"])) !== sha ||
      (await this.git(location, ["rev-parse", "--abbrev-ref", "HEAD"])) !==
        "HEAD" ||
      (await this.git(location, [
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
      if (process.env[name]) environment[name] = process.env[name]!;
    }
    return environment;
  }

  private async git(cwd: string, args: string[]): Promise<string> {
    const { stdout } = await runExecutable(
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

  private async runStep(
    command: VerificationCommand,
    position: number,
    item: WorkItem,
    worktreeLocation: string,
    artifactLocation: string,
  ): Promise<CheckReceipt> {
    const sha = item.candidateSha!;
    const startedAt = new Date().toISOString();
    const outcome = await this.spawnCommand(command, worktreeLocation);
    const finishedAt = new Date().toISOString();
    const headAfter = await this.git(worktreeLocation, [
      "rev-parse",
      "HEAD",
    ]).catch(() => null);
    const passed =
      outcome.exitCode === 0 && !outcome.spawnError && headAfter === sha;
    const status = passed ? "PASSED" : "FAILED";
    const artifactPath = resolve(artifactLocation, `command-${position}.json`);
    const contents = `${JSON.stringify(
      {
        schema: "nightshift-proof/process-check-v1",
        id: command.id,
        commandDisplay: maskSecrets(command.display, this.secrets),
        argv: command.argv.map((argument) =>
          maskSecrets(argument, this.secrets),
        ),
        candidateSha: sha,
        worktreePath: worktreeLocation,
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
      candidateSha: sha,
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

  private async spawnCommand(
    command: VerificationCommand,
    cwd: string,
  ): Promise<SpawnOutcome> {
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
    const stdoutCapture = new CappedOutput(captureLimit);
    const stderrCapture = new CappedOutput(captureLimit);
    child.stdout!.on("data", (chunk: Buffer) => stdoutCapture.append(chunk));
    child.stderr!.on("data", (chunk: Buffer) => stderrCapture.append(chunk));

    return new Promise<SpawnOutcome>((resolveOutcome) => {
      let started = false;
      let timedOut = false;
      let launchError: string | undefined;
      let graceTimer: NodeJS.Timeout | undefined;

      const killProcess = (signal: NodeJS.Signals) => {
        if (!child.pid) return;
        try {
          if (process.platform === "win32") {
            child.kill(signal);
          } else {
            process.kill(-child.pid, signal);
          }
        } catch {
          // The process may have exited between the timeout and the signal.
        }
      };

      const deadline = setTimeout(() => {
        timedOut = true;
        killProcess("SIGTERM");
        graceTimer = setTimeout(
          () => killProcess("SIGKILL"),
          this.config.processGraceMs,
        );
      }, command.timeoutSeconds * 1000);

      const conclude = (
        rawExitCode: number | null,
        signal: NodeJS.Signals | null,
      ) => {
        clearTimeout(deadline);
        if (graceTimer) clearTimeout(graceTimer);
        const signalNumber = signal
          ? (signalConstants.signals[signal] ?? 1)
          : 0;
        const exitCode =
          launchError && !started
            ? 127
            : (rawExitCode ?? (timedOut ? 124 : 128 + signalNumber));
        resolveOutcome({
          exitCode,
          rawExitCode,
          signal,
          timedOut,
          ...(launchError
            ? { spawnError: maskSecrets(launchError, this.secrets) }
            : {}),
          stdout: capOutput(
            maskSecrets(stdoutCapture.text(), this.secrets),
            this.config.maxOutputBytes,
            stdoutCapture.truncated,
          ),
          stderr: capOutput(
            maskSecrets(stderrCapture.text(), this.secrets),
            this.config.maxOutputBytes,
            stderrCapture.truncated,
          ),
          stdoutTruncated: stdoutCapture.truncated,
          stderrTruncated: stderrCapture.truncated,
        });
      };

      child.once("spawn", () => {
        started = true;
      });
      child.once("error", (error) => {
        launchError = error.message;
        if (!started) conclude(null, null);
      });
      child.once("close", conclude);
    });
  }
}
