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

const runExecutable = promisify(execFile);
const CLI_VERSION = "nightshift-proof/1";

type FlagMap = Record<string, string | true>;

interface ParsedCli {
  flags: FlagMap;
  positionals: string[];
}

function parseCliTokens(tokens: string[]): ParsedCli {
  const flags: FlagMap = {};
  const positionals: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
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
    const following = tokens[index + 1];
    if (following !== undefined && !following.startsWith("--")) {
      flags[body] = following;
      index += 1;
    } else {
      flags[body] = true;
    }
  }
  return { flags, positionals };
}

function readStringFlag(flags: FlagMap, name: string): string | undefined {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
}

function readPositiveInteger(flags: FlagMap, name: string): number | undefined {
  const raw = readStringFlag(flags, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError(`--${name} must be a positive integer`);
  }
  return value;
}

function loadDotEnv(): void {
  const dotenvPath = resolve(process.cwd(), ".env");
  if (!existsSync(dotenvPath)) return;
  try {
    process.loadEnvFile(dotenvPath);
  } catch {
    throw new Error("Failed to load .env (values not printed)");
  }
}

function compactUtcTimestamp(moment: Date): string {
  return moment.toISOString().replace(/[-:.]/g, "").replace("Z", "");
}

async function runGit(argumentsList: string[]): Promise<string> {
  const { stdout } = await runExecutable("git", argumentsList, {
    timeout: 10_000,
    maxBuffer: 4096,
    encoding: "utf8",
  });
  return String(stdout).trim();
}

async function readBaseCommit(
  target: TargetConfig,
): Promise<string | undefined> {
  try {
    return await runGit([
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

async function readToolVersion(
  executable: string,
  argumentsList: string[],
): Promise<string> {
  try {
    const { stdout } = await runExecutable(executable, argumentsList, {
      timeout: 10_000,
      maxBuffer: 4096,
      encoding: "utf8",
    });
    return String(stdout).trim().split("\n")[0] ?? "UNKNOWN";
  } catch {
    return "UNAVAILABLE";
  }
}

async function readOmegaVersion(): Promise<string> {
  try {
    const packageText = await readFile(
      resolve(
        process.cwd(),
        "node_modules/@future-agi/omega-core/package.json",
      ),
      "utf8",
    );
    const parsed = JSON.parse(packageText) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : "UNKNOWN";
  } catch {
    return "UNKNOWN";
  }
}

function resolveConfigPaths(flags: FlagMap): {
  targetPath: string;
  policyPath: string;
} {
  return {
    targetPath: resolve(
      readStringFlag(flags, "target") ??
        process.env.NIGHTSHIFT_CONFIG ??
        "config/target.json",
    ),
    policyPath: resolve(
      readStringFlag(flags, "policy") ??
        process.env.NIGHTSHIFT_POLICY ??
        "config/policy.json",
    ),
  };
}

type LoadedConfigs = {
  target: TargetConfig;
  policy: PolicyConfig;
  targetPath: string;
  policyPath: string;
};

async function loadMatchedConfigs(flags: FlagMap): Promise<LoadedConfigs> {
  const { targetPath, policyPath } = resolveConfigPaths(flags);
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

function resolveStateDirectory(): string {
  const configured =
    process.env.NIGHTSHIFT_STATE_DIR ?? "../.nightshift-proof-state";
  return stateDirectory(process.cwd(), configured);
}

function summarizeWorkItem(item: WorkItem): Record<string, unknown> {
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

function buildProductionRuntime(configs: LoadedConfigs, stateDir: string) {
  return createProductionRuntime({
    target: configs.target,
    policy: configs.policy,
    stateDir,
    environment: process.env,
  });
}

async function runDoctorCheck(
  flags: FlagMap,
  configs: LoadedConfigs,
  stateDir: string,
): Promise<number> {
  const { target } = configs;
  const targetRoot = resolve(target.repository.localCheckout);
  const baseCommit = await readBaseCommit(target);
  const environment = process.env;
  const runtime = buildProductionRuntime(configs, stateDir);

  const tirionVersion = await readToolVersion(
    environment.TIRION_EXECUTABLE ?? "tirion",
    ["--version"],
  );
  const gitVersion = await readToolVersion("git", ["--version"]);
  const nodeVersion = process.version;

  let githubTokenUsable = false;
  let githubTokenProblem: string | undefined;
  try {
    // The publisher token is read from memory only; never print it.
    const { resolveGitHubToken } =
      await import("./workflow/github-publisher.js");
    await resolveGitHubToken(environment);
    githubTokenUsable = true;
  } catch (error) {
    githubTokenProblem = redactSecret(
      error instanceof Error ? error.message : "GitHub token unavailable",
      environment.GITHUB_TOKEN ?? environment.GH_TOKEN,
    );
  }

  let sonarReachable = false;
  let sonarIssueTotal: number | undefined;
  let sonarProblem: string | undefined;
  try {
    const sonarResult = await runtime.sonar.searchIssues(
      {
        organization: target.sonarqube.organization,
        projectKey: target.sonarqube.projectKey,
        branch: target.repository.baseBranch,
      },
      environment,
    );
    sonarReachable = true;
    sonarIssueTotal = sonarResult.total;
  } catch (error) {
    sonarProblem = redactSecret(
      error instanceof Error ? error.message : "SonarQube check failed",
      environment.SONARQUBE_TOKEN,
    );
  }

  const checks = {
    configsValid: true,
    targetCheckoutExists: existsSync(targetRoot),
    targetBaseSha: baseCommit ?? null,
    stateOutsideCheckout: true,
    tirionExecutable: tirionVersion !== "UNAVAILABLE",
    tirionVersion,
    nodeVersion,
    gitVersion,
    sonarTokenPresent: Boolean(environment.SONARQUBE_TOKEN),
    sonarReachable,
    sonarIssueCount: sonarIssueTotal ?? null,
    ...(sonarProblem ? { sonarError: sonarProblem } : {}),
    nvidiaApiKeyPresent: Boolean(environment.NVIDIA_API_KEY),
    githubTokenUsable,
    ...(githubTokenProblem ? { githubTokenError: githubTokenProblem } : {}),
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

  const healthy =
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
    `${JSON.stringify({ schema: CLI_VERSION, ok: healthy, flags, checks }, null, 2)}\n`,
  );
  return healthy ? 0 : 1;
}

async function buildWatchMetadata(
  configs: LoadedConfigs,
  baseCommit: string | undefined,
  durationSeconds: number,
  scanIntervalSeconds: number,
): Promise<Record<string, unknown>> {
  const orchestratorSha = await runGit(["rev-parse", "HEAD"]).catch(
    () => "UNKNOWN",
  );
  const orchestratorStatus = await runGit(["status", "--porcelain"]).catch(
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
      omegaVersion: await readOmegaVersion(),
      tirionVersion: await readToolVersion(
        process.env.TIRION_EXECUTABLE ?? "tirion",
        ["--version"],
      ),
      gitVersion: await readToolVersion("git", ["--version"]),
      process: {
        pid: process.pid,
        cwd: process.cwd(),
      },
    },
    target: {
      repository: `${configs.target.repository.owner}/${configs.target.repository.name}`,
      baseBranch: configs.target.repository.baseBranch,
      baseSha: baseCommit ?? "UNKNOWN",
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

async function runWatchCommand(
  flags: FlagMap,
  configs: LoadedConfigs,
  stateDir: string,
): Promise<number> {
  const durationSeconds =
    readPositiveInteger(flags, "duration-seconds") ??
    (readPositiveInteger(flags, "duration-hours") ??
      configs.target.run.durationHours) * 3600;
  const scanIntervalSeconds =
    readPositiveInteger(flags, "scan-interval-seconds") ??
    configs.target.run.scanIntervalSeconds;
  const heartbeatIntervalSeconds =
    readPositiveInteger(flags, "heartbeat-interval-seconds") ?? 60;

  const startedAt = new Date();
  const runId =
    readStringFlag(flags, "run-id") ??
    `night-${compactUtcTimestamp(startedAt).slice(0, 15)}-${randomBytes(2).toString("hex")}`;

  const runtime = buildProductionRuntime(configs, stateDir);
  const baseCommit = await readBaseCommit(configs.target);
  const metadata = await buildWatchMetadata(
    configs,
    baseCommit,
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

async function runSingleAttemptCommand(
  flags: FlagMap,
  configs: LoadedConfigs,
  stateDir: string,
): Promise<number> {
  if (configs.target.run.maxNewPullRequests < 1) {
    throw new Error(
      "maxNewPullRequests is 0; refusing to create a new pull request in run-once",
    );
  }

  const runtime = buildProductionRuntime(configs, stateDir);
  const startedAt = new Date();
  const runId =
    readStringFlag(flags, "run-id") ??
    `night-once-${compactUtcTimestamp(startedAt).slice(0, 15)}-${randomBytes(2).toString("hex")}`;

  const run: Run = RunSchema.parse({
    schema: "nightshift-proof/run-v1",
    runId,
    workflowVersion: PRODUCTION_WORKFLOW_VERSION,
    status: "RUNNING",
    startedAt: startedAt.toISOString(),
  });

  const discovered = await runtime.scout.discoverAll(run);
  const decisions: Array<Record<string, unknown>> = [];
  let selected: WorkItem | undefined;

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
  const adaptedScout = {
    ...runtime.adapters,
    scout: { discover: async () => structuredClone(selectedItem) },
  };

  const result = await new NightShiftOmegaRunner({
    stateDir,
    run,
    adapters: adaptedScout,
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
        item: item ? summarizeWorkItem(item) : null,
        reportWritten: Boolean(result.context.report),
        ledgerEvents: (await new HashLinkedLedger(layout.events).read()).length,
      },
      null,
      2,
    )}\n`,
  );
  return item?.status === "PUBLISHED" ? 0 : 2;
}

async function runResumeCommand(
  positionals: string[],
  flags: FlagMap,
  configs: LoadedConfigs,
  stateDir: string,
): Promise<number> {
  const runId = positionals[0] ?? readStringFlag(flags, "run-id");
  if (!runId) throw new TypeError("Usage: nightshift resume <run-id>");

  const layout = runLayout(stateDir, runId);

  if (existsSync(resolve(layout.run, "watch.json"))) {
    const existing = await loadWatchState(stateDir, runId);
    const runtime = buildProductionRuntime(configs, stateDir);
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
  const runtime = buildProductionRuntime(configs, stateDir);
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
          ? summarizeWorkItem(result.context.item)
          : null,
      },
      null,
      2,
    )}\n`,
  );
  return result.context.item?.status === "PUBLISHED" ? 0 : 2;
}

async function readRunRecord(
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

async function renderReportCommand(
  positionals: string[],
  stateDir: string,
): Promise<number> {
  const runId = positionals[0];
  if (!runId) throw new TypeError("Usage: nightshift report <run-id>");
  const layout = runLayout(stateDir, runId);
  const run = await readRunRecord(stateDir, layout, runId);
  const events = await new HashLinkedLedger(layout.events).read();
  const report = renderMarkdownReport(run, events);
  await atomicWrite(layout.report, report);
  process.stdout.write(report);
  return 0;
}

async function renderDashboardCommand(
  positionals: string[],
  flags: FlagMap,
  stateDir: string,
): Promise<number> {
  const runId = positionals[0];
  if (!runId) throw new TypeError("Usage: nightshift dashboard <run-id>");
  const layout = runLayout(stateDir, runId);
  const run = await readRunRecord(stateDir, layout, runId);
  const events = await new HashLinkedLedger(layout.events).read();
  const html = renderHtmlReport(run, events);
  const out = resolve(
    readStringFlag(flags, "out") ?? `dashboard-${runId}.html`,
  );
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

async function runMain(): Promise<number> {
  loadDotEnv();
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "--help" || command === "help") {
    process.stdout.write(
      "Usage: nightshift <doctor|run-once|run|resume|report|dashboard|verify|export> [options]\n",
    );
    return 0;
  }

  const { flags, positionals } = parseCliTokens(rest);
  const configs = await loadMatchedConfigs(flags);
  const stateDir = resolveStateDirectory();

  switch (command) {
    case "doctor":
      return runDoctorCheck(flags, configs, stateDir);
    case "run":
      return runWatchCommand(flags, configs, stateDir);
    case "run-once":
      return runSingleAttemptCommand(flags, configs, stateDir);
    case "resume":
      return runResumeCommand(positionals, flags, configs, stateDir);
    case "report":
      return renderReportCommand(positionals, stateDir);
    case "dashboard":
      return renderDashboardCommand(positionals, flags, stateDir);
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
      const outDir = resolve(readStringFlag(flags, "out") ?? `runs/${runId}`);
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
  const exitCode = await runMain();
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
