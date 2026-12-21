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

const SCANNED_SECRET_NAMES = [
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
  const found = new Set<string>();
  for (const name of SCANNED_SECRET_NAMES) {
    const value = environment[name];
    if (value && value.length >= 8) found.add(value);
  }
  return [...found];
}

function pathIsInsideRoot(root: string, candidate: string): boolean {
  const relativePath = relative(resolve(root), resolve(candidate));
  return (
    relativePath === "" ||
    (relativePath !== ".." &&
      !relativePath.startsWith(`..${sep}`) &&
      !isAbsolute(relativePath))
  );
}

function requirePathOutsideRoot(
  repositoryRoot: string,
  label: string,
  path: string,
): void {
  if (pathIsInsideRoot(repositoryRoot, path)) {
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

function validateRepositoryAlignment(
  target: TargetConfig,
  policy: PolicyConfig,
): void {
  const targetRepository = target.repository;
  const policyRepository = policy.repository;
  if (
    targetRepository.owner !== policyRepository.owner ||
    targetRepository.name !== policyRepository.name ||
    targetRepository.baseBranch !== policyRepository.baseBranch
  ) {
    throw new TypeError("Target and policy repository settings do not match");
  }
}

function resolveStateDirectory(stateDir: string): string {
  return resolve(stateDir);
}

function buildStatePaths(stateDir: string): {
  tirionWorktrees: string;
  verifierWorktrees: string;
  tirionArtifacts: string;
  verifierArtifacts: string;
} {
  return {
    tirionWorktrees: resolve(stateDir, "worktrees", "tirion"),
    verifierWorktrees: resolve(stateDir, "worktrees", "verifier"),
    tirionArtifacts: resolve(stateDir, "artifacts", "tirion"),
    verifierArtifacts: resolve(stateDir, "artifacts", "verifier"),
  };
}

function assertPathsOutsideRoot(
  repositoryRoot: string,
  entries: [string, string][],
): void {
  for (const [label, path] of entries) {
    requirePathOutsideRoot(repositoryRoot, label, path);
  }
}

function buildTirionEnvironment(
  environment: NodeJS.ProcessEnv,
): Record<string, string> {
  const tirionCredentialNames = [
    "NVIDIA_API_KEY",
    "OPENAI_API_KEY",
    "TIRION_BUILD_PROVIDER_PROFILE",
    "TIRION_BUILD_BASE_MODEL",
  ] as const;
  const environmentVariables: Record<string, string> = {};
  for (const name of tirionCredentialNames) {
    const value = environment[name];
    if (value) environmentVariables[name] = value;
  }
  return environmentVariables;
}

function buildGitHubWiring(
  target: TargetConfig,
  resolveToken: () => Promise<string>,
  stateDir: string,
  repositoryRoot: string,
) {
  const remote = new GitHubRestRemote({
    owner: target.repository.owner,
    repo: target.repository.name,
    resolveToken,
  });
  const pusher = new GitCliPusher({
    repositoryRoot,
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
  return { remote, pusher, publisher };
}

export function createProductionRuntime(
  options: ProductionRuntimeOptions,
): ProductionRuntime {
  const target = TargetConfigSchema.parse(options.target);
  const policy = PolicyConfigSchema.parse(options.policy);
  const environment = options.environment ?? process.env;

  validateRepositoryAlignment(target, policy);

  const repositoryRoot = resolve(target.repository.localCheckout);
  const stateDir = resolveStateDirectory(options.stateDir);

  requirePathOutsideRoot(repositoryRoot, "Runtime state", stateDir);

  const statePaths = buildStatePaths(stateDir);
  assertPathsOutsideRoot(repositoryRoot, [
    ["Tirion worktrees", statePaths.tirionWorktrees],
    ["Verifier worktrees", statePaths.verifierWorktrees],
    ["Tirion artifacts", statePaths.tirionArtifacts],
    ["Verifier artifacts", statePaths.verifierArtifacts],
  ]);

  const sonar = new SonarQubeClient({
    baseUrl: target.sonarqube.baseUrl,
    pollAttempts: 60,
    pollIntervalMs: 10_000,
  });
  const scout = new SonarQubeScoutAdapter({
    client: sonar,
    repositoryRoot,
    organization: target.sonarqube.organization,
    projectKey: target.sonarqube.projectKey,
    branch: target.repository.baseBranch,
    environment,
  });
  const policyAdapter = new MorganPolicyAdapter(policy);
  const planner = new MorganPlannerAdapter(policy);

  const tirionEnvironment = buildTirionEnvironment(environment);

  const repair = new SupervisedTirionRepairAdapter({
    repositoryRoot,
    worktreeRoot: statePaths.tirionWorktrees,
    artifactDir: statePaths.tirionArtifacts,
    executable: environment.TIRION_EXECUTABLE || "tirion",
    environment: tirionEnvironment,
    network: "full",
    confineShell: "off",
    processGraceMs: 5000,
  });

  const verifier = new VerifierAdapter({
    repositoryRoot,
    worktreeRoot: statePaths.verifierWorktrees,
    artifactDir: statePaths.verifierArtifacts,
    install: target.verification.install,
    commands: target.verification.commands,
    freshAttemptOnConflict: true,
    secrets: secretValues(environment),
  });

  let cachedTokenPromise: Promise<string> | undefined;
  const resolveGitHubTokenCached = (): Promise<string> => {
    if (!cachedTokenPromise) {
      cachedTokenPromise = resolveGitHubToken(environment).catch(
        (error: unknown) => {
          cachedTokenPromise = undefined;
          throw error;
        },
      );
    }
    return cachedTokenPromise;
  };

  const { publisher } = buildGitHubWiring(
    target,
    resolveGitHubTokenCached,
    stateDir,
    repositoryRoot,
  );

  const sonarGate = new SonarQubeGateAdapter({
    organization: target.sonarqube.organization,
    projectKey: target.sonarqube.projectKey,
    repositoryRoot,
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
