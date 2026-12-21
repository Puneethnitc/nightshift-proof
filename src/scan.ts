import { resolve } from "node:path";
import { SonarQubeClient, redactSecret } from "./adapters/sonarqube.js";
import { loadPolicyConfig, loadTargetConfig } from "./config/configuration.js";
import { WORKFLOW_VERSION } from "./workflow/context.js";
import {
  MorganPlannerAdapter,
  MorganPolicyAdapter,
  SonarQubeScoutAdapter,
} from "./workflow/sonarqube-discovery.js";

const DEFAULT_TARGET_PATH = "config/target.json";
const DEFAULT_POLICY_PATH = "config/policy.json";
const RUN_SCHEMA = "nightshift-proof/run-v1";
const RUN_ID_PREFIX = "night-scan-";
const MISMATCH_MESSAGE = "Target and policy repository settings do not match";
const ERROR_PREFIX = "Read-only scan failed: ";
const UNKNOWN_FAILURE = "Unknown scan failure";

type ScoutAdapter = InstanceType<typeof SonarQubeScoutAdapter>;
type PolicyAdapter = InstanceType<typeof MorganPolicyAdapter>;
type PlannerAdapter = InstanceType<typeof MorganPlannerAdapter>;
type DiscoveredItem = Awaited<ReturnType<ScoutAdapter["discoverAll"]>>[number];

type RepositoryIdentity = {
  readonly owner: string;
  readonly name: string;
  readonly baseBranch: string;
};

function repositoriesMatch(
  left: RepositoryIdentity,
  right: RepositoryIdentity,
): boolean {
  return (
    left.owner === right.owner &&
    left.name === right.name &&
    left.baseBranch === right.baseBranch
  );
}

function createRunRecord(): {
  readonly schema: typeof RUN_SCHEMA;
  readonly runId: string;
  readonly workflowVersion: typeof WORKFLOW_VERSION;
  readonly status: "RUNNING";
  readonly startedAt: string;
} {
  return {
    schema: RUN_SCHEMA,
    runId: `${RUN_ID_PREFIX}${Date.now()}`,
    workflowVersion: WORKFLOW_VERSION,
    status: "RUNNING",
    startedAt: new Date().toISOString(),
  };
}

function headerLine(
  projectKey: string,
  branch: string,
  baseSha: string | undefined,
  discovered: number,
): string {
  return JSON.stringify({
    projectKey,
    branch,
    baseSha,
    discovered,
  });
}

function summarizeLine(
  discovered: number,
  allowed: number,
  needsHuman: number,
): string {
  return JSON.stringify({ discovered, allowed, needsHuman });
}

async function evaluateItem(
  item: DiscoveredItem,
  policy: PolicyAdapter,
  planner: PlannerAdapter,
): Promise<{ readonly line: string; readonly allowed: boolean }> {
  const decision = await policy.decide(item);
  const allowed = decision.decision === "ALLOW";
  const enriched = { ...item, policyDecision: decision };
  const order = allowed ? await planner.plan(enriched) : undefined;
  const line = JSON.stringify({
    issueKey: item.source.issueKey,
    rule: item.source.rule,
    component: item.source.component,
    decision: decision.decision,
    reasons: decision.reasons,
    workItemId: item.workItemId,
    workOrder: order
      ? {
          targetBranch: order.targetBranch,
          allowedPaths: order.allowedPaths,
          maxChangedFiles: order.maxChangedFiles,
          maxChangedLines: order.maxChangedLines,
        }
      : undefined,
  });
  return { line, allowed };
}

async function scan(): Promise<void> {
  const target = await loadTargetConfig(process.argv[2] ?? DEFAULT_TARGET_PATH);
  const policyConfig = await loadPolicyConfig(
    process.argv[3] ?? DEFAULT_POLICY_PATH,
  );

  if (!repositoriesMatch(target.repository, policyConfig.repository)) {
    throw new TypeError(MISMATCH_MESSAGE);
  }

  const client = new SonarQubeClient({ baseUrl: target.sonarqube.baseUrl });
  const scout = new SonarQubeScoutAdapter({
    client,
    repositoryRoot: resolve(target.repository.localCheckout),
    organization: target.sonarqube.organization,
    projectKey: target.sonarqube.projectKey,
    branch: target.repository.baseBranch,
  });
  const policy = new MorganPolicyAdapter(policyConfig);
  const planner = new MorganPlannerAdapter(policyConfig);

  const run = createRunRecord();
  const items = await scout.discoverAll(run);

  const lines: string[] = [
    headerLine(
      target.sonarqube.projectKey,
      target.repository.baseBranch,
      items[0]?.source.baseSha,
      items.length,
    ),
  ];

  let allowed = 0;
  let needsHuman = 0;
  for (const item of items) {
    const { line, allowed: itemAllowed } = await evaluateItem(
      item,
      policy,
      planner,
    );
    if (itemAllowed) {
      allowed += 1;
    } else {
      needsHuman += 1;
    }
    lines.push(line);
  }

  lines.push(summarizeLine(items.length, allowed, needsHuman));
  process.stdout.write(`${lines.join("\n")}\n`);
}

try {
  await scan();
} catch (error) {
  const detail = error instanceof Error ? error.message : UNKNOWN_FAILURE;
  process.stderr.write(
    `${ERROR_PREFIX}${redactSecret(detail, process.env.SONARQUBE_TOKEN)}\n`,
  );
  process.exitCode = 1;
}
