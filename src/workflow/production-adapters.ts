import { isAbsolute, relative, resolve, sep } from "node:path";
import { SonarQubeClient } from "../adapters/sonarqube.js";
import {
  PolicyConfigSchema,
  TargetConfigSchema,
  type PolicyConfig,
  type TargetConfig,
} from "../config/configuration.js";
import {
  GitCliPusher,
  GitHubPublisher,
  GitHubRestRemote,
  resolveGitHubToken,
} from "./github-publisher.js";
import { SonarQubeGateAdapter } from "./sonar-gate.js";
import {
  MorganPlannerAdapter,
  MorganPolicyAdapter,
  SonarQubeScoutAdapter,
} from "./sonarqube-discovery.js";
import { SupervisedTirionRepairAdapter } from "./tirion-repair.js";
import { VerifierAdapter } from "./verifier.js";
import type { ProductionAdapters } from "./adapters.js";

const SECRET_ENVIRONMENT_NAMES = [
  "SONARQUBE_TOKEN",
  "SONAR_TOKEN",
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "NVIDIA_API_KEY",
  "OPENAI_API_KEY",
] as const;

export function secretValues(
  environment: NodeJS.ProcessEnv = process.env,
): string[] {
  const values = new Set<string>();
  for (const name of SECRET_ENVIRONMENT_NAMES) {
    const value = environment[name];
    if (value && value.length >= 8) values.add(value);
  }
  return [...values];
}

function within(root: string, path: string): boolean {
  const rel = relative(resolve(root), resolve(path));
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
}

function assertOutside(repositoryRoot: string, label: string, path: string) {
  if (within(repositoryRoot, path)) {
    throw new TypeError(`${label} must be outside the target repository`);
  }
}

export interface ProductionRuntimeOptions {
  target: unknown;
  policy: unknown;
  stateDir: string;
  environment?: NodeJS.ProcessEnv;
}

export interface ProductionRuntime {
  readonly target: TargetConfig;
  readonly policy: PolicyConfig;
  readonly stateDir: string;
  readonly environment: NodeJS.ProcessEnv;
  readonly adapters: ProductionAdapters;
  readonly scout: SonarQubeScoutAdapter;
  readonly policyAdapter: MorganPolicyAdapter;
  readonly publisher: GitHubPublisher;
  readonly sonar: SonarQubeClient;
}

/**
 * Assemble the real production remediation graph from frozen configuration.
 * Only the orchestrator environment receives publisher and SonarQube tokens;
 * the Tirion worker receives a minimal, separate environment.
 */
export function createProductionRuntime(
  options: ProductionRuntimeOptions,
): ProductionRuntime {
  const target = TargetConfigSchema.parse(options.target);
  const policy = PolicyConfigSchema.parse(options.policy);
  const environment = options.environment ?? process.env;
  if (
    target.repository.owner !== policy.repository.owner ||
    target.repository.name !== policy.repository.name ||
    target.repository.baseBranch !== policy.repository.baseBranch
  ) {
    throw new TypeError("Target and policy repository settings do not match");
  }
  const targetRoot = resolve(target.repository.localCheckout);
  const stateDir = resolve(options.stateDir);
  assertOutside(targetRoot, "Runtime state", stateDir);

  const tirionWorktrees = resolve(stateDir, "worktrees", "tirion");
  const verifierWorktrees = resolve(stateDir, "worktrees", "verifier");
  const tirionArtifacts = resolve(stateDir, "artifacts", "tirion");
  const verifierArtifacts = resolve(stateDir, "artifacts", "verifier");
  for (const [label, path] of [
    ["Tirion worktrees", tirionWorktrees],
    ["Verifier worktrees", verifierWorktrees],
    ["Tirion artifacts", tirionArtifacts],
    ["Verifier artifacts", verifierArtifacts],
  ] as const) {
    assertOutside(targetRoot, label, path);
  }

  const sonar = new SonarQubeClient({
    baseUrl: target.sonarqube.baseUrl,
    pollAttempts: 60,
    pollIntervalMs: 10_000,
  });
  const scout = new SonarQubeScoutAdapter({
    client: sonar,
    repositoryRoot: targetRoot,
    organization: target.sonarqube.organization,
    projectKey: target.sonarqube.projectKey,
    branch: target.repository.baseBranch,
    environment,
  });
  const policyAdapter = new MorganPolicyAdapter(policy);
  const planner = new MorganPlannerAdapter(policy);

  // Tirion needs its profile, HOME, and model credential, but never the
  // publisher or SonarQube credentials.
  // Omega's LocalSandbox supplies a fixed PATH and HOME to each command and
  // refuses calls that override them; only model credentials and explicit
  // Tirion provider settings are passed through.
  const tirionEnvironment: Record<string, string> = {};
  for (const name of [
    "NVIDIA_API_KEY",
    "OPENAI_API_KEY",
    "TIRION_BUILD_PROVIDER_PROFILE",
    "TIRION_BUILD_BASE_MODEL",
  ] as const) {
    const value = environment[name];
    if (value) tirionEnvironment[name] = value;
  }
  const repair = new SupervisedTirionRepairAdapter({
    repositoryRoot: targetRoot,
    worktreeRoot: tirionWorktrees,
    artifactDir: tirionArtifacts,
    executable: environment.TIRION_EXECUTABLE || "tirion",
    environment: tirionEnvironment,
    // Host limitation: unprivileged user namespaces are restricted here.
    // This is recorded explicitly in run metadata and documentation.
    network: "full",
    confineShell: "off",
    processGraceMs: 5000,
  });

  const verifier = new VerifierAdapter({
    repositoryRoot: targetRoot,
    worktreeRoot: verifierWorktrees,
    artifactDir: verifierArtifacts,
    install: target.verification.install,
    commands: target.verification.commands,
    freshAttemptOnConflict: true,
    secrets: secretValues(environment),
  });

  let tokenPromise: Promise<string> | undefined;
  const resolveToken = (): Promise<string> => {
    if (!tokenPromise) {
      tokenPromise = resolveGitHubToken(environment).catch((error: unknown) => {
        tokenPromise = undefined;
        throw error;
      });
    }
    return tokenPromise;
  };
  const remote = new GitHubRestRemote({
    owner: target.repository.owner,
    repo: target.repository.name,
    resolveToken,
  });
  const pusher = new GitCliPusher({
    repositoryRoot: targetRoot,
    owner: target.repository.owner,
    repo: target.repository.name,
    baseBranch: target.repository.baseBranch,
    resolveToken,
  });
  const publisher = new GitHubPublisher({
    owner: target.repository.owner,
    repo: target.repository.name,
    baseBranch: target.repository.baseBranch,
    stateDir,
    remote,
    pusher,
  });
  const sonarGate = new SonarQubeGateAdapter({
    organization: target.sonarqube.organization,
    projectKey: target.sonarqube.projectKey,
    repositoryRoot: targetRoot,
    environment,
    client: sonar,
  });

  const adapters: ProductionAdapters = {
    scout,
    policy: policyAdapter,
    planner,
    repair,
    verifier,
    publisher,
    pendingPublisher: publisher,
    finalizer: publisher,
    sonarGate,
  };
  return {
    target,
    policy,
    stateDir,
    environment,
    adapters,
    scout,
    policyAdapter,
    publisher,
    sonar,
  };
}
