import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { redactSecret } from "./adapters/sonarqube.js";
import {
  loadPolicyConfig,
  loadTargetConfig,
  type PolicyConfig,
  type TargetConfig,
} from "./config/configuration.js";
import { digest } from "./domain/identity.js";
import {
  RunSchema,
  WorkItemSchema,
  type Run,
  type WorkItem,
} from "./domain/schemas.js";
import { HashLinkedLedger } from "./evidence/ledger.js";
import { renderHtmlReport } from "./reporting/html.js";
import { renderMarkdownReport } from "./reporting/markdown.js";
import { stateDirectory, atomicWrite, runLayout } from "./state/store.js";
import { exportRun, verifyRun } from "./watch/export.js";
import {
  loadWatchState,
  NightShiftWatchRunner,
  type WatchRuntime,
} from "./watch/watch.js";
import { PRODUCTION_WORKFLOW_VERSION } from "./workflow/production.js";
import { createProductionRuntime } from "./workflow/production-adapters.js";
import { NightShiftOmegaRunner } from "./workflow/runner.js";

const execFileAsync = promisify(execFile);
const CLI_VERSION = "nightshift-proof/1";

type Flags = Record<string, string | true>;

function parseArguments(args: string[]): {
  flags: Flags;
  positionals: string[];
} {
  const flags: Flags = {};
  const positionals: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index] ?? "";
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }
    const body = token.slice(2);
    const equals = body.indexOf("=");
    if (equals >= 0) {
      flags[body.slice(0, equals)] = body.slice(equals + 1);
      continue;
    }
    const next = args[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[body] = next;
      index += 1;
    } else {
      flags[body] = true;
    }
  }
  return { flags, positionals };
}

function flagString(flags: Flags, name: string): string | undefined {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
}

function positiveIntegerFlag(flags: Flags, name: string): number | undefined {
  const raw = flagString(flags, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError(`--${name} must be a positive integer`);
  }
  return value;
}

function loadLocalEnv(): void {
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) return;
  try {
    process.loadEnvFile(path);
  } catch {
    throw new Error("Failed to load .env (values not printed)");
  }
}

function compactUtc(date: Date): string {
  return date.toISOString().replace(/[-:.]/g, "").replace("Z", "");
}

async function gitOutput(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    timeout: 10_000,
    maxBuffer: 4096,
    encoding: "utf8",
  });
  return String(stdout).trim();
}

async function targetBaseSha(
  target: TargetConfig,
): Promise<string | undefined> {
  try {
    return await gitOutput([
      "-C",
      resolve(target.repository.localCheckout),
      "rev-parse",
      "--verify",
      `refs/heads/${target.repository.baseBranch}^{commit}`,
    ]);
  } catch {
    return undefined;
  }
}

async function toolVersion(
  executable: string,
  args: string[],
): Promise<string> {
  try {
    const { stdout } = await execFileAsync(executable, args, {
      timeout: 10_000,
      maxBuffer: 4096,
      encoding: "utf8",
    });
    return String(stdout).trim().split("\n")[0] ?? "UNKNOWN";
  } catch {
    return "UNAVAILABLE";
  }
}

async function omegaVersion(): Promise<string> {
  try {
    const parsed = JSON.parse(
      await readFile(
        resolve(
          process.cwd(),
          "node_modules/@future-agi/omega-core/package.json",
        ),
        "utf8",
      ),
    ) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : "UNKNOWN";
  } catch {
    return "UNKNOWN";
  }
}

function configPaths(flags: Flags): { targetPath: string; policyPath: string } {
  return {
    targetPath: resolve(
      flagString(flags, "target") ??
        process.env.NIGHTSHIFT_CONFIG ??
        "config/target.json",
    ),
    policyPath: resolve(
      flagString(flags, "policy") ??
        process.env.NIGHTSHIFT_POLICY ??
        "config/policy.json",
    ),
  };
}

async function loadConfigs(flags: Flags): Promise<{
  target: TargetConfig;
  policy: PolicyConfig;
  targetPath: string;
  policyPath: string;
}> {
  const { targetPath, policyPath } = configPaths(flags);
  const target = await loadTargetConfig(targetPath);
  const policy = await loadPolicyConfig(policyPath);
  if (
    target.repository.owner !== policy.repository.owner ||
    target.repository.name !== policy.repository.name ||
    target.repository.baseBranch !== policy.repository.baseBranch
  ) {
    throw new TypeError("Target and policy repository settings do not match");
  }
  return { target, policy, targetPath, policyPath };
}

function resolveStateDir(): string {
  const configured =
    process.env.NIGHTSHIFT_STATE_DIR ?? "../.nightshift-proof-state";
  return stateDirectory(process.cwd(), configured);
}

function publicItemSummary(item: WorkItem): Record<string, unknown> {
  return {
    workItemId: item.workItemId,
    issueKey: item.source.issueKey,
    issueUrl: item.source.issueUrl,
    rule: item.source.rule,
    component: item.source.component,
    status: item.status,
    candidateSha: item.candidateSha ?? null,
    publication: item.publication ?? null,
    sonar: item.sonar ?? null,
    checks: item.checks.map((check) => ({
      id: check.id,
      status: check.status,
      exitCode: check.exitCode,
      freshWorktree: check.freshWorktree,
      candidateSha: check.candidateSha,
    })),
    reasons: item.reasons,
  };
}

async function runDoctor(
  flags: Flags,
  configs: Awaited<ReturnType<typeof loadConfigs>>,
  stateDir: string,
): Promise<number> {
  const { target } = configs;
  const targetRoot = resolve(target.repository.localCheckout);
  const baseSha = await targetBaseSha(target);
  const env = process.env;
  const runtime = createProductionRuntime({
    target,
    policy: configs.policy,
    stateDir,
    environment: env,
  });
  const tirionVersion = await toolVersion(env.TIRION_EXECUTABLE || "tirion", [
    "--version",
  ]);
  const gitVersion = await toolVersion("git", ["--version"]);
  const nodeVersion = process.version;
  let githubTokenOk = false;
  let githubTokenError: string | undefined;
  try {
    // The publisher token is read from memory only; never print it.
    const { resolveGitHubToken } =
      await import("./workflow/github-publisher.js");
    await resolveGitHubToken(env);
    githubTokenOk = true;
  } catch (error) {
    githubTokenError = redactSecret(
      error instanceof Error ? error.message : "GitHub token unavailable",
      env.GITHUB_TOKEN ?? env.GH_TOKEN,
    );
  }
  let sonarReachable = false;
  let sonarIssueCount: number | undefined;
  let sonarError: string | undefined;
  try {
    const result = await runtime.sonar.searchIssues(
      {
        organization: target.sonarqube.organization,
        projectKey: target.sonarqube.projectKey,
        branch: target.repository.baseBranch,
      },
      env,
    );
    sonarReachable = true;
    sonarIssueCount = result.total;
  } catch (error) {
    sonarError = redactSecret(
      error instanceof Error ? error.message : "SonarQube check failed",
      env.SONARQUBE_TOKEN,
    );
  }
  const checks = {
    configsValid: true,
    targetCheckoutExists: existsSync(targetRoot),
    targetBaseSha: baseSha ?? null,
    stateOutsideCheckout: true,
    tirionExecutable: tirionVersion !== "UNAVAILABLE",
    tirionVersion,
    nodeVersion,
    gitVersion,
    sonarTokenPresent: Boolean(env.SONARQUBE_TOKEN),
    sonarReachable,
    sonarIssueCount: sonarIssueCount ?? null,
    ...(sonarError ? { sonarError } : {}),
    nvidiaApiKeyPresent: Boolean(env.NVIDIA_API_KEY),
    githubTokenUsable: githubTokenOk,
    ...(githubTokenError ? { githubTokenError } : {}),
    policyDigestSha256: digest(configs.policy),
    targetConfigDigestSha256: digest(target),
    metadata: {
      targetRepository: `${target.repository.owner}/${target.repository.name}`,
      baseBranch: target.repository.baseBranch,
      maxNewPullRequests: target.run.maxNewPullRequests,
      scanIntervalSeconds: target.run.scanIntervalSeconds,
      durationHours: target.run.durationHours,
    },
  };
  const ok =
    checks.configsValid &&
    checks.targetCheckoutExists &&
    Boolean(checks.targetBaseSha) &&
    checks.stateOutsideCheckout &&
    checks.tirionExecutable &&
    checks.sonarTokenPresent &&
    checks.sonarReachable &&
    checks.nvidiaApiKeyPresent &&
    checks.githubTokenUsable;
  process.stdout.write(
    `${JSON.stringify({ schema: CLI_VERSION, ok, flags, checks }, null, 2)}\n`,
  );
  return ok ? 0 : 1;
}

function productionRuntime(
  configs: Awaited<ReturnType<typeof loadConfigs>>,
  stateDir: string,
) {
  return createProductionRuntime({
    target: configs.target,
    policy: configs.policy,
    stateDir,
    environment: process.env,
  });
}

async function startWatchMetadata(
  configs: Awaited<ReturnType<typeof loadConfigs>>,
  baseSha: string | undefined,
  durationSeconds: number,
  scanIntervalSeconds: number,
): Promise<Record<string, unknown>> {
  const orchestratorSha = await gitOutput(["rev-parse", "HEAD"]).catch(
    () => "UNKNOWN",
  );
  const orchestratorStatus = await gitOutput(["status", "--porcelain"]).catch(
    () => "UNKNOWN",
  );
  return {
    schema: "nightshift-proof/start-record-v1",
    orchestrator: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      workflowVersion: PRODUCTION_WORKFLOW_VERSION,
      gitSha: orchestratorSha,
      sourceWorktreeClean: orchestratorStatus === "",
      omegaVersion: await omegaVersion(),
      tirionVersion: await toolVersion(
        process.env.TIRION_EXECUTABLE || "tirion",
        ["--version"],
      ),
      gitVersion: await toolVersion("git", ["--version"]),
      process: {
        pid: process.pid,
        cwd: process.cwd(),
      },
    },
    target: {
      repository: `${configs.target.repository.owner}/${configs.target.repository.name}`,
      baseBranch: configs.target.repository.baseBranch,
      baseSha: baseSha ?? "UNKNOWN",
      localCheckoutConfigured: true,
    },
    policy: {
      policyVersion: configs.policy.policyVersion,
      policyDigestSha256: digest(configs.policy),
      targetConfigDigestSha256: digest(configs.target),
    },
    runSettings: {
      durationSeconds,
      scanIntervalSeconds,
      maxNewPullRequests: configs.target.run.maxNewPullRequests,
      maxAttemptsPerWorkItem: configs.target.run.maxAttemptsPerWorkItem,
      heartbeatIntervalSeconds: 60,
    },
    model: {
      providerProfile:
        process.env.TIRION_BUILD_PROVIDER_PROFILE ??
        "nvidia-kimi (local default)",
      baseModel:
        process.env.TIRION_BUILD_BASE_MODEL ??
        "moonshotai/kimi-k3.1-pro (local default)",
      note: "Observed local Tirion profile identifiers and explicit environment overrides; no keys recorded.",
    },
    guardrails: {
      draftPullRequestsOnly: true,
      autonomousMerge: false,
      directBasePush: false,
      network: "full",
      confineShell: "off",
      hostLimitation:
        "Unprivileged user namespaces are restricted; Omega cannot enforce local egress allowlists or full shell confinement on this host.",
    },
    humanStatement:
      "The six-hour run is unattended: no prompts answered, no manual code edits, no policy changes, and no convenience restarts.",
  };
}

async function commandRun(
  flags: Flags,
  configs: Awaited<ReturnType<typeof loadConfigs>>,
  stateDir: string,
): Promise<number> {
  const durationHoursFlag = positiveIntegerFlag(flags, "duration-hours");
  const durationSecondsFlag = positiveIntegerFlag(flags, "duration-seconds");
  const scanIntervalFlag = positiveIntegerFlag(flags, "scan-interval-seconds");
  const heartbeatFlag = positiveIntegerFlag(
    flags,
    "heartbeat-interval-seconds",
  );
  const durationSeconds =
    durationSecondsFlag ??
    (durationHoursFlag ?? configs.target.run.durationHours) * 3600;
  const scanIntervalSeconds =
    scanIntervalFlag ?? configs.target.run.scanIntervalSeconds;
  const heartbeatIntervalSeconds = heartbeatFlag ?? 60;
  const startedAt = new Date();
  const runId =
    flagString(flags, "run-id") ??
    `night-${compactUtc(startedAt).slice(0, 15)}-${randomBytes(2).toString("hex")}`;
  const runtime = productionRuntime(configs, stateDir);
  const baseSha = await targetBaseSha(configs.target);
  const metadata = await startWatchMetadata(
    configs,
    baseSha,
    durationSeconds,
    scanIntervalSeconds,
  );
  const watchRuntime: WatchRuntime = {
    adapters: runtime.adapters,
    scout: runtime.scout,
    policy: runtime.adapters.policy,
  };
  const watch = new NightShiftWatchRunner({
    stateDir,
    runtime: watchRuntime,
    runId,
    startedAt: startedAt.toISOString(),
    durationSeconds,
    scanIntervalSeconds,
    heartbeatIntervalSeconds,
    maxNewPullRequests: configs.target.run.maxNewPullRequests,
    maxAttemptsPerWorkItem: configs.target.run.maxAttemptsPerWorkItem,
    metadata,
    secrets: [
      process.env.SONARQUBE_TOKEN,
      process.env.GITHUB_TOKEN,
      process.env.GH_TOKEN,
      process.env.NVIDIA_API_KEY,
      process.env.OPENAI_API_KEY,
    ].filter((value): value is string => Boolean(value)),
    log: (record) => {
      process.stdout.write(`${JSON.stringify(record)}\n`);
    },
  });
  const result = await watch.run();
  process.stdout.write(
    `${JSON.stringify(
      {
        event: "nightshift.result",
        runId: result.summary.runId,
        status: result.summary.status,
        startedAt: result.summary.startedAt,
        endedAt: result.summary.endedAt,
        scans: result.summary.scans,
        scanFailures: result.summary.scanFailures,
        publishedPullRequests: result.summary.publishedPullRequests,
        ledgerEvents: result.summary.ledgerEvents,
        ledgerHead: result.summary.ledgerHead,
      },
      null,
      2,
    )}\n`,
  );
  return 0;
}

async function commandRunOnce(
  flags: Flags,
  configs: Awaited<ReturnType<typeof loadConfigs>>,
  stateDir: string,
): Promise<number> {
  if (configs.target.run.maxNewPullRequests < 1) {
    throw new Error(
      "maxNewPullRequests is 0; refusing to create a new pull request in run-once",
    );
  }
  const runtime = productionRuntime(configs, stateDir);
  const now = new Date();
  const runId =
    flagString(flags, "run-id") ??
    `night-once-${compactUtc(now).slice(0, 15)}-${randomBytes(2).toString("hex")}`;
  const run: Run = RunSchema.parse({
    schema: "nightshift-proof/run-v1",
    runId,
    workflowVersion: PRODUCTION_WORKFLOW_VERSION,
    status: "RUNNING",
    startedAt: now.toISOString(),
  });
  const discovered = await runtime.scout.discoverAll(run);
  let selected: WorkItem | undefined;
  const decisions: Array<Record<string, unknown>> = [];
  for (const item of [...discovered].sort((a, b) =>
    a.source.issueKey.localeCompare(b.source.issueKey),
  )) {
    const decision = await runtime.adapters.policy.decide(item);
    decisions.push({
      issueKey: item.source.issueKey,
      rule: item.source.rule,
      component: item.source.component,
      decision: decision.decision,
      reasons: decision.reasons,
    });
    if (decision.decision === "ALLOW") {
      selected = item;
      break;
    }
  }
  if (!selected) {
    process.stdout.write(
      `${JSON.stringify(
        {
          runId,
          discovered: discovered.length,
          selected: null,
          decisions,
          note: "No policy-eligible work item was found; no mutation attempted.",
        },
        null,
        2,
      )}\n`,
    );
    return 0;
  }
  const selectedItem = WorkItemSchema.parse(selected);
  const adapters = {
    ...runtime.adapters,
    scout: { discover: async () => structuredClone(selectedItem) },
  };
  const result = await new NightShiftOmegaRunner({
    stateDir,
    run,
    adapters,
    workflow: "production",
    layoutRunId: runId,
  }).run();
  const layout = runLayout(stateDir, runId);
  const item = result.context.item;
  process.stdout.write(
    `${JSON.stringify(
      {
        runId,
        omegaStatus: result.omega.status,
        selected: selectedItem.source.issueKey,
        discovered: discovered.length,
        item: item ? publicItemSummary(item) : null,
        reportWritten: Boolean(result.context.report),
        ledgerEvents: (await new HashLinkedLedger(layout.events).read()).length,
      },
      null,
      2,
    )}\n`,
  );
  return item?.status === "PUBLISHED" ? 0 : 2;
}

async function commandResume(
  positionals: string[],
  flags: Flags,
  configs: Awaited<ReturnType<typeof loadConfigs>>,
  stateDir: string,
): Promise<number> {
  const runId = positionals[0] ?? flagString(flags, "run-id");
  if (!runId) throw new TypeError("Usage: nightshift resume <run-id>");
  const layout = runLayout(stateDir, runId);
  if (existsSync(resolve(layout.run, "watch.json"))) {
    const existing = await loadWatchState(stateDir, runId);
    const runtime = productionRuntime(configs, stateDir);
    const watchRuntime: WatchRuntime = {
      adapters: runtime.adapters,
      scout: runtime.scout,
      policy: runtime.adapters.policy,
    };
    const watch = new NightShiftWatchRunner({
      stateDir,
      runtime: watchRuntime,
      runId,
      durationSeconds: existing.durationSeconds,
      scanIntervalSeconds: existing.scanIntervalSeconds,
      heartbeatIntervalSeconds: existing.heartbeatIntervalSeconds,
      maxNewPullRequests: existing.maxNewPullRequests,
      maxAttemptsPerWorkItem: configs.target.run.maxAttemptsPerWorkItem,
      secrets: [
        process.env.SONARQUBE_TOKEN,
        process.env.GITHUB_TOKEN,
        process.env.GH_TOKEN,
        process.env.NVIDIA_API_KEY,
        process.env.OPENAI_API_KEY,
      ].filter((value): value is string => Boolean(value)),
      log: (record) => {
        process.stdout.write(`${JSON.stringify(record)}\n`);
      },
    });
    const result = await watch.resume(runId);
    process.stdout.write(
      `${JSON.stringify(
        {
          event: "nightshift.resumed",
          runId: result.summary.runId,
          status: result.summary.status,
          ledgerHead: result.summary.ledgerHead,
          recoveries: result.summary.recoveries,
        },
        null,
        2,
      )}\n`,
    );
    return 0;
  }
  // Single-attempt production workflow resume fallback (run-once).
  const runtime = productionRuntime(configs, stateDir);
  let run: Run;
  try {
    run = RunSchema.parse(JSON.parse(await readFile(layout.runFile, "utf8")));
  } catch {
    throw new Error(`Run ${runId} has neither watch.json nor run.json`);
  }
  const result = await new NightShiftOmegaRunner({
    stateDir,
    run,
    adapters: runtime.adapters,
    workflow: "production",
    layoutRunId: runId,
  }).resume();
  process.stdout.write(
    `${JSON.stringify(
      {
        event: "nightshift.resumed",
        runId,
        omegaStatus: result.omega.status,
        item: result.context.item
          ? publicItemSummary(result.context.item)
          : null,
      },
      null,
      2,
    )}\n`,
  );
  return result.context.item?.status === "PUBLISHED" ? 0 : 2;
}

async function loadRunForReport(
  stateDir: string,
  layout: ReturnType<typeof runLayout>,
  runId: string,
): Promise<Run> {
  if (existsSync(resolve(layout.run, "watch.json"))) {
    const state = await loadWatchState(stateDir, runId);
    return RunSchema.parse({
      schema: "nightshift-proof/run-v1",
      runId,
      workflowVersion: PRODUCTION_WORKFLOW_VERSION,
      status: state.status === "COMPLETED" ? "COMPLETED" : state.status,
      startedAt: state.startedAt,
      ...(state.endedAt ? { endedAt: state.endedAt } : {}),
    });
  }
  return RunSchema.parse(JSON.parse(await readFile(layout.runFile, "utf8")));
}

async function commandReport(
  positionals: string[],
  stateDir: string,
): Promise<number> {
  const runId = positionals[0];
  if (!runId) throw new TypeError("Usage: nightshift report <run-id>");
  const layout = runLayout(stateDir, runId);
  const run = await loadRunForReport(stateDir, layout, runId);
  const events = await new HashLinkedLedger(layout.events).read();
  const report = renderMarkdownReport(run, events);
  await atomicWrite(layout.report, report);
  process.stdout.write(report);
  return 0;
}

async function commandDashboard(
  positionals: string[],
  flags: Flags,
  stateDir: string,
): Promise<number> {
  const runId = positionals[0];
  if (!runId) throw new TypeError("Usage: nightshift dashboard <run-id>");
  const layout = runLayout(stateDir, runId);
  const run = await loadRunForReport(stateDir, layout, runId);
  const events = await new HashLinkedLedger(layout.events).read();
  const html = renderHtmlReport(run, events);
  const out = resolve(flagString(flags, "out") ?? `dashboard-${runId}.html`);
  await atomicWrite(out, html);
  process.stdout.write(
    `${JSON.stringify(
      {
        event: "nightshift.dashboard",
        runId,
        out,
        bytes: Buffer.byteLength(html),
      },
      null,
      2,
    )}\n`,
  );
  return 0;
}

async function main(): Promise<number> {
  loadLocalEnv();
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "--help" || command === "help") {
    process.stdout.write(
      "Usage: nightshift <doctor|run-once|run|resume|report|dashboard|verify|export> [options]\n",
    );
    return 0;
  }
  const { flags, positionals } = parseArguments(rest);
  const configs = await loadConfigs(flags);
  const stateDir = resolveStateDir();
  switch (command) {
    case "doctor":
      return runDoctor(flags, configs, stateDir);
    case "run":
      return commandRun(flags, configs, stateDir);
    case "run-once":
      return commandRunOnce(flags, configs, stateDir);
    case "resume":
      return commandResume(positionals, flags, configs, stateDir);
    case "report":
      return commandReport(positionals, stateDir);
    case "dashboard":
      return commandDashboard(positionals, flags, stateDir);
    case "verify": {
      const runId = positionals[0];
      if (!runId) throw new TypeError("Usage: nightshift verify <run-id>");
      const result = await verifyRun(stateDir, runId);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return result.ok ? 0 : 1;
    }
    case "export": {
      const runId = positionals[0];
      if (!runId) throw new TypeError("Usage: nightshift export <run-id>");
      const outDir = resolve(flagString(flags, "out") ?? `runs/${runId}`);
      const result = await exportRun(stateDir, runId, outDir);
      process.stdout.write(
        `${JSON.stringify(
          {
            exported: true,
            runId,
            outDir: `runs/${runId}`,
            ledgerHead: result.ledgerHead,
            files: Object.keys(result.files),
          },
          null,
          2,
        )}\n`,
      );
      return 0;
    }
    default:
      throw new TypeError(`Unknown command: ${command}`);
  }
}

try {
  const exitCode = await main();
  process.exitCode = exitCode;
} catch (error) {
  const detail =
    error instanceof Error ? error.message : "Unknown NightShift failure";
  process.stderr.write(
    `NightShift command failed: ${redactSecret(
      redactSecret(detail, process.env.SONARQUBE_TOKEN),
      process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN,
    )}\n`,
  );
  process.exitCode = 1;
}
