import {
  defineWorkflow,
  tool,
  toolStep,
  type JsonObject,
} from "@future-agi/omega-core";
import {
  createAgentHandoff,
  type AgentArtifact,
  type AgentRoleId,
  type AgentHandoff,
} from "../agents/roles.js";
import type { HashLinkedLedger } from "../evidence/ledger.js";
import { renderMarkdownReport } from "../reporting/markdown.js";
import type { ProductionAdapters } from "./adapters.js";
import {
  contextJson,
  itemContext,
  parseContext,
  requiredItem,
  type WorkflowContext,
} from "./context.js";

export const PRODUCTION_WORKFLOW_VERSION = "4.0.0";

export const PRODUCTION_NODES = [
  "Scout",
  "Policy",
  "Planner",
  "Repair",
  "PendingPublish",
  "Verify",
  "SonarGate",
  "Finalize",
  "Report",
] as const;

export type ProductionNode = (typeof PRODUCTION_NODES)[number];

type StageHandler = (
  context: WorkflowContext,
) => Promise<WorkflowContext> | WorkflowContext;

function nightshiftTool(name: ProductionNode, handle: StageHandler) {
  return tool({
    name: `nightshift_${name.toLowerCase()}`,
    description: `NightShift production role boundary: ${name}`,
    inputSchema: { type: "object" },
    execute: async (input) => contextJson(await handle(parseContext(input))),
  });
}

function cloneRecord(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

export async function recordHandoff(
  ledger: HashLinkedLedger,
  input: {
    node: string;
    fromRole: AgentRoleId;
    toRole: AgentRoleId;
    context: WorkflowContext;
    item: WorkflowContext["item"];
    artifact: AgentArtifact;
    summary: string;
    payload: Record<string, unknown>;
  },
): Promise<AgentHandoff> {
  const workItem = input.item;
  if (!workItem) throw new Error("Handoff requires a work item");
  const handoff = createAgentHandoff({
    runId: input.context.run.runId,
    workItemId: workItem.workItemId,
    stage: input.node,
    fromRole: input.fromRole,
    toRole: input.toRole,
    itemStatus: workItem.status,
    ...(workItem.candidateSha ? { candidateSha: workItem.candidateSha } : {}),
    artifact: input.artifact,
    summary: input.summary,
    payload: cloneRecord(input.payload),
  });
  await ledger.append({
    timestamp: handoff.createdAt,
    runId: handoff.runId,
    workItemId: handoff.workItemId,
    type: "agent.handoff",
    message: `${handoff.fromRole} -> ${handoff.toRole} (${handoff.stage}): ${handoff.summary}`,
    payload: {
      handoff: cloneRecord(
        handoff as unknown as Record<string, unknown>,
      ) as JsonObject,
    },
    idempotencyKey: `handoff/${handoff.handoffId}`,
  });
  return handoff;
}

function formatFailure(error: unknown): string {
  return error instanceof Error
    ? `${error.name}: ${error.message}`.slice(0, 300)
    : "Unknown error";
}

async function scoutStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const discovered = await adapters.scout.discover(context.run);
  const updated = itemContext(
    context,
    discovered,
    "DISCOVERED",
    "Candidate discovered",
  );
  await recordHandoff(ledger, {
    node: "Scout",
    fromRole: "Scout",
    toRole: "Policy",
    context: updated,
    item: updated.item,
    artifact: "work-item",
    summary: `Discovered ${discovered.source.rule} in ${discovered.source.component}`,
    payload: {
      workItemId: discovered.workItemId,
      issueKey: discovered.source.issueKey,
      rule: discovered.source.rule,
      component: discovered.source.component,
      baseSha: discovered.source.baseSha,
    },
  });
  return updated;
}

async function policyStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "DISCOVERED") return context;
  const decision = await adapters.policy.decide(item);
  const allowed = decision.decision === "ALLOW";
  const merged = { ...item, policyDecision: decision };
  const updated = itemContext(
    context,
    merged,
    allowed ? "DISCOVERED" : "QUARANTINED",
    decision.reasons.join("; "),
  );
  const itemForHandoff = updated.item ?? merged;
  await recordHandoff(ledger, {
    node: "Policy",
    fromRole: "Policy",
    toRole: allowed ? "Planner" : "Reporter",
    context: updated,
    item: itemForHandoff,
    artifact: "policy-decision",
    summary: allowed
      ? "Policy allowed the work"
      : "Policy quarantined the work for human review",
    payload: {
      decision: decision.decision,
      reasons: decision.reasons,
    },
  });
  return updated;
}

async function plannerStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (
    item.status !== "DISCOVERED" ||
    item.policyDecision?.decision !== "ALLOW"
  ) {
    return context;
  }
  const workOrder = await adapters.planner.plan(item);
  const updated = itemContext(
    context,
    { ...item, workOrder },
    "PLANNED",
    "Typed work order validated",
  );
  await recordHandoff(ledger, {
    node: "Planner",
    fromRole: "Planner",
    toRole: "RepairSupervisor",
    context: updated,
    item: updated.item,
    artifact: "work-order",
    summary: `Planned bounded repair ${workOrder.idempotencyKey}`,
    payload: {
      idempotencyKey: workOrder.idempotencyKey,
      targetBranch: workOrder.targetBranch,
      allowedPaths: workOrder.allowedPaths,
      maxChangedFiles: workOrder.maxChangedFiles,
      maxChangedLines: workOrder.maxChangedLines,
    },
  });
  return updated;
}

async function repairStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "PLANNED" || !item.workOrder) return context;
  try {
    const repaired = await adapters.repair.repair(item, item.workOrder);
    const updated = itemContext(
      context,
      { ...item, candidateSha: repaired.candidateSha },
      "VERIFYING",
      "Candidate captured by the repair adapter",
    );
    await recordHandoff(ledger, {
      node: "Repair",
      fromRole: "RepairSupervisor",
      toRole: "Publisher",
      context: updated,
      item: updated.item,
      artifact: "candidate",
      summary: "Immutable candidate commit captured",
      payload: { candidateSha: repaired.candidateSha },
    });
    return updated;
  } catch (error) {
    const reason = formatFailure(error);
    const updated = itemContext(
      context,
      item,
      "QUARANTINED",
      `Repair adapter failed (${reason})`,
    );
    await recordHandoff(ledger, {
      node: "Repair",
      fromRole: "RepairSupervisor",
      toRole: "Reporter",
      context: updated,
      item: updated.item,
      artifact: "candidate",
      summary: "Repair failed and was quarantined",
      payload: { error: reason },
    });
    return updated;
  }
}

async function pendingPublishStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "VERIFYING" || !item.candidateSha || !item.workOrder) {
    return context;
  }
  try {
    const publication = await adapters.pendingPublisher.publishPending(item);
    if (publication.draft !== true) {
      throw new Error("Pending publication was not a draft");
    }
    const withPublication = { ...context, item: { ...item, publication } };
    const updated = itemContext(
      withPublication,
      { ...item, publication },
      "VERIFYING",
      "Draft pending-verification PR reconciled",
    );
    await recordHandoff(ledger, {
      node: "PendingPublish",
      fromRole: "Publisher",
      toRole: "Verifier",
      context: updated,
      item: updated.item,
      artifact: "publication",
      summary: `Pending draft PR #${publication.id} reconciled`,
      payload: {
        publicationId: publication.id,
        url: publication.url,
        draft: publication.draft,
      },
    });
    return updated;
  } catch (error) {
    const reason = formatFailure(error);
    const updated = itemContext(
      context,
      item,
      "FAILED",
      `Pending publication failed (${reason})`,
    );
    await recordHandoff(ledger, {
      node: "PendingPublish",
      fromRole: "Publisher",
      toRole: "Reporter",
      context: updated,
      item: updated.item,
      artifact: "publication",
      summary: "Pending draft publication failed",
      payload: { error: reason },
    });
    return updated;
  }
}

async function verifyStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "VERIFYING" || !item.workOrder || !item.publication) {
    return context;
  }
  try {
    const checks = await adapters.verifier.verify(item, item.workOrder);
    const refused = checks.find(
      (check) =>
        check.status !== "PASSED" ||
        check.exitCode !== 0 ||
        !check.freshWorktree ||
        check.candidateSha !== item.candidateSha,
    );
    const passed = checks.length > 0 && !refused;
    const updated = itemContext(
      context,
      { ...item, checks },
      passed ? "VERIFYING" : "FAILED",
      checks.length === 0
        ? "No checks were recorded"
        : refused
          ? `Check refused publication: ${refused.id}`
          : "All required checks passed for the candidate",
    );
    await recordHandoff(ledger, {
      node: "Verify",
      fromRole: "Verifier",
      toRole: passed ? "SonarVerifier" : "Reporter",
      context: updated,
      item: updated.item,
      artifact: "check-receipts",
      summary: passed
        ? `All ${checks.length} pinned checks passed at the candidate`
        : `Verification failed${refused ? ` at ${refused.id}` : ""}`,
      payload: {
        checks: checks.map((check) => ({
          id: check.id,
          status: check.status,
          exitCode: check.exitCode,
          candidateSha: check.candidateSha,
          freshWorktree: check.freshWorktree,
          outputSha256: check.outputSha256 ?? null,
        })),
      },
    });
    return updated;
  } catch (error) {
    const reason = formatFailure(error);
    const updated = itemContext(
      context,
      item,
      "FAILED",
      `Verifier failed (${reason})`,
    );
    await recordHandoff(ledger, {
      node: "Verify",
      fromRole: "Verifier",
      toRole: "Reporter",
      context: updated,
      item: updated.item,
      artifact: "check-receipts",
      summary: "Verification adapter failed",
      payload: { error: reason },
    });
    return updated;
  }
}

async function sonarGateStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (
    item.status !== "VERIFYING" ||
    !item.workOrder ||
    !item.publication ||
    item.checks.length === 0
  ) {
    return context;
  }
  try {
    const evidence = await adapters.sonarGate.verifyPullRequestGate(
      item,
      item.publication,
    );
    if (
      evidence.qualityGate !== "OK" ||
      evidence.analyzedSha !== item.candidateSha ||
      evidence.targetIssuePatched !== true
    ) {
      throw new Error("SonarQube evidence did not satisfy the release gate");
    }
    const updated = itemContext(
      context,
      { ...item, sonar: evidence },
      "READY_TO_PUBLISH",
      "Exact-head SonarQube gate OK and target issue patch verified",
    );
    await recordHandoff(ledger, {
      node: "SonarGate",
      fromRole: "SonarVerifier",
      toRole: "Publisher",
      context: updated,
      item: updated.item,
      artifact: "sonar-evidence",
      summary: `Exact-head SonarQube gate OK (${evidence.analysisId})`,
      payload: {
        analysisId: evidence.analysisId,
        analyzedSha: evidence.analyzedSha,
        qualityGate: evidence.qualityGate,
        targetIssuePatched: evidence.targetIssuePatched,
        projectUrl: evidence.projectUrl,
      },
    });
    return updated;
  } catch (error) {
    const reason = formatFailure(error);
    const updated = itemContext(
      context,
      item,
      "FAILED",
      `SonarQube gate failed (${reason})`,
    );
    await recordHandoff(ledger, {
      node: "SonarGate",
      fromRole: "SonarVerifier",
      toRole: "Reporter",
      context: updated,
      item: updated.item,
      artifact: "sonar-evidence",
      summary: "Exact-head SonarQube gate failed",
      payload: { error: reason },
    });
    return updated;
  }
}

async function finalizeStage(
  context: WorkflowContext,
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "READY_TO_PUBLISH") return context;
  try {
    const publication = await adapters.finalizer.finalize(item);
    if (
      publication.draft !== true ||
      publication.idempotencyKey !== item.workOrder?.idempotencyKey ||
      publication.receiptKind !== adapters.publisher.receiptKind
    ) {
      throw new Error("Final publication receipt failed validation");
    }
    const updated = itemContext(
      context,
      { ...item, publication },
      "PUBLISHED",
      "Eligible draft PR reconciled with evidence",
    );
    await recordHandoff(ledger, {
      node: "Finalize",
      fromRole: "Publisher",
      toRole: "Reporter",
      context: updated,
      item: updated.item,
      artifact: "publication",
      summary: `Eligible draft PR #${publication.id} finalized without merge`,
      payload: {
        publicationId: publication.id,
        url: publication.url,
        draft: publication.draft,
      },
    });
    return updated;
  } catch (error) {
    const reason = formatFailure(error);
    const updated = itemContext(
      context,
      item,
      "FAILED",
      `Final publication failed (${reason})`,
    );
    await recordHandoff(ledger, {
      node: "Finalize",
      fromRole: "Publisher",
      toRole: "Reporter",
      context: updated,
      item: updated.item,
      artifact: "publication",
      summary: "Eligible draft PR finalization failed",
      payload: { error: reason },
    });
    return updated;
  }
}

async function reportStage(
  context: WorkflowContext,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  return {
    ...context,
    report: renderMarkdownReport(context.run, await ledger.read()),
  };
}

export function createProductionWorkflow(
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
) {
  const stages: Record<ProductionNode, StageHandler> = {
    Scout: (context) => scoutStage(context, adapters, ledger),
    Policy: (context) => policyStage(context, adapters, ledger),
    Planner: (context) => plannerStage(context, adapters, ledger),
    Repair: (context) => repairStage(context, adapters, ledger),
    PendingPublish: (context) => pendingPublishStage(context, adapters, ledger),
    Verify: (context) => verifyStage(context, adapters, ledger),
    SonarGate: (context) => sonarGateStage(context, adapters, ledger),
    Finalize: (context) => finalizeStage(context, adapters, ledger),
    Report: (context) => reportStage(context, ledger),
  };

  return defineWorkflow({
    id: "nightshift-proof-production",
    name: "NightShift Proof production remediation",
    version: PRODUCTION_WORKFLOW_VERSION,
    steps: PRODUCTION_NODES.map((name) =>
      toolStep(name, nightshiftTool(name, stages[name])),
    ),
    metadata: {
      phase: 4,
      externalAdapters: true,
      roles: [
        "Scout",
        "Policy",
        "Planner",
        "RepairSupervisor",
        "Publisher",
        "Verifier",
        "SonarVerifier",
        "Reporter",
      ],
    },
  });
}
