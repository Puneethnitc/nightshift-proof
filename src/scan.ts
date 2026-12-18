import { resolve } from "node:path";
import { SonarQubeClient, redactSecret } from "./adapters/sonarqube.js";
import { loadPolicyConfig, loadTargetConfig } from "./config/configuration.js";
import { WORKFLOW_VERSION } from "./workflow/context.js";
import {
  MorganPlannerAdapter,
  MorganPolicyAdapter,
  SonarQubeScoutAdapter,
} from "./workflow/sonarqube-discovery.js";

async function scan(): Promise<void> {
  const target = await loadTargetConfig(
    process.argv[2] ?? "config/target.json",
  );
  const policyConfig = await loadPolicyConfig(
    process.argv[3] ?? "config/policy.json",
  );
  if (
    target.repository.owner !== policyConfig.repository.owner ||
    target.repository.name !== policyConfig.repository.name ||
    target.repository.baseBranch !== policyConfig.repository.baseBranch
  ) {
    throw new TypeError("Target and policy repository settings do not match");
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
  const run = {
    schema: "nightshift-proof/run-v1" as const,
    runId: `night-scan-${Date.now()}`,
    workflowVersion: WORKFLOW_VERSION,
    status: "RUNNING" as const,
    startedAt: new Date().toISOString(),
  };
  const items = await scout.discoverAll(run);
  const output: string[] = [
    JSON.stringify({
      projectKey: target.sonarqube.projectKey,
      branch: target.repository.baseBranch,
      baseSha: items[0]?.source.baseSha,
      discovered: items.length,
    }),
  ];
  let allowed = 0;
  let needsHuman = 0;
  for (const item of items) {
    const policyDecision = await policy.decide(item);
    const candidate = { ...item, policyDecision };
    if (policyDecision.decision === "ALLOW") allowed += 1;
    else needsHuman += 1;
    const order =
      policyDecision.decision === "ALLOW"
        ? await planner.plan(candidate)
        : undefined;
    output.push(
      JSON.stringify({
        issueKey: item.source.issueKey,
        rule: item.source.rule,
        component: item.source.component,
        decision: policyDecision.decision,
        reasons: policyDecision.reasons,
        workItemId: item.workItemId,
        workOrder: order
          ? {
              targetBranch: order.targetBranch,
              allowedPaths: order.allowedPaths,
              maxChangedFiles: order.maxChangedFiles,
              maxChangedLines: order.maxChangedLines,
            }
          : undefined,
      }),
    );
  }
  output.push(
    JSON.stringify({ discovered: items.length, allowed, needsHuman }),
  );
  process.stdout.write(`${output.join("\n")}\n`);
}

try {
  await scan();
} catch (error) {
  const detail =
    error instanceof Error ? error.message : "Unknown scan failure";
  process.stderr.write(
    `Read-only scan failed: ${redactSecret(detail, process.env.SONARQUBE_TOKEN)}\n`,
  );
  process.exitCode = 1;
}
