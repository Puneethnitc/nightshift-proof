import { defineWorkflow, tool, toolStep } from "@future-agi/omega-core";
import type { HashLinkedLedger } from "../evidence/ledger.js";
import { renderMarkdownReport } from "../reporting/markdown.js";
import type { WalkingAdapters } from "./adapters.js";
import {
  itemContext,
  parseContext,
  contextJson,
  requiredItem,
  WORKFLOW_NODES,
  WORKFLOW_VERSION,
  type WorkflowContext,
} from "./context.js";
import { publicationRefusals } from "./eligibility.js";

type StepHandler = (
  context: WorkflowContext,
) => WorkflowContext | Promise<WorkflowContext>;

function boundaryTool(nodeName: string, handle: StepHandler) {
  return tool({
    name: `nightshift_${nodeName.toLowerCase()}`,
    description: `NightShift ${nodeName} workflow boundary`,
    inputSchema: { type: "object" },
    execute: async (input) => contextJson(await handle(parseContext(input))),
  });
}

async function handleScout(
  context: WorkflowContext,
  adapters: WalkingAdapters,
): Promise<WorkflowContext> {
  const item = await adapters.scout.discover(context.run);
  return itemContext(context, item, "DISCOVERED", "Candidate discovered");
}

async function handlePolicy(
  context: WorkflowContext,
  adapters: WalkingAdapters,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "DISCOVERED") return context;
  const decision = await adapters.policy.decide(item);
  const allowed = decision.decision === "ALLOW";
  const updated = { ...item, policyDecision: decision };
  return itemContext(
    { ...context, item: updated },
    updated,
    allowed ? "DISCOVERED" : "QUARANTINED",
    decision.reasons.join("; "),
  );
}

async function handlePlanner(
  context: WorkflowContext,
  adapters: WalkingAdapters,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (
    item.status !== "DISCOVERED" ||
    item.policyDecision?.decision !== "ALLOW"
  ) {
    return context;
  }
  const workOrder = await adapters.planner.plan(item);
  return itemContext(
    context,
    { ...item, workOrder },
    "PLANNED",
    "Typed work order validated",
  );
}

async function handleRepair(
  context: WorkflowContext,
  adapters: WalkingAdapters,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "PLANNED" || !item.workOrder) return context;
  try {
    const repair = await adapters.repair.repair(item, item.workOrder);
    return itemContext(
      context,
      { ...item, candidateSha: repair.candidateSha },
      "VERIFYING",
      "Candidate captured by the repair adapter",
    );
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    return itemContext(
      context,
      item,
      "QUARANTINED",
      `Repair adapter failed (${name})`,
    );
  }
}

async function handleVerify(
  context: WorkflowContext,
  adapters: WalkingAdapters,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "VERIFYING" || !item.workOrder) return context;
  const checks = await adapters.verifier.verify(item, item.workOrder);
  const refused = checks.find(
    (check) =>
      check.status !== "PASSED" ||
      check.exitCode !== 0 ||
      !check.freshWorktree ||
      check.candidateSha !== item.candidateSha,
  );
  const ok = checks.length > 0 && !refused;
  return itemContext(
    context,
    { ...item, checks },
    ok ? "READY_TO_PUBLISH" : "FAILED",
    checks.length === 0
      ? "No checks were recorded"
      : refused
        ? `Check refused publication: ${refused.id}`
        : "All required checks passed for the candidate",
  );
}

async function handlePublish(
  context: WorkflowContext,
  adapters: WalkingAdapters,
): Promise<WorkflowContext> {
  const item = requiredItem(context);
  if (item.status !== "READY_TO_PUBLISH") return context;
  const refusals = publicationRefusals(item, adapters.publisher.receiptKind);
  if (refusals.length > 0) {
    return itemContext(context, item, "FAILED", refusals.join("; "));
  }
  const publication = await adapters.publisher.publish(item);
  const receiptValid =
    publication.draft === true &&
    publication.idempotencyKey === item.workOrder?.idempotencyKey &&
    publication.receiptKind === adapters.publisher.receiptKind;
  if (!receiptValid) {
    return itemContext(
      context,
      item,
      "FAILED",
      "Publication receipt failed validation",
    );
  }
  return itemContext(
    context,
    { ...item, publication },
    "PUBLISHED",
    adapters.publisher.receiptKind === "TEST_FAKE"
      ? "TEST ONLY: fake draft PR reconciled"
      : "Draft PR reconciled",
  );
}

async function handleReport(
  context: WorkflowContext,
  ledger: HashLinkedLedger,
): Promise<WorkflowContext> {
  return {
    ...context,
    report: renderMarkdownReport(context.run, await ledger.read()),
  };
}

export function createWalkingWorkflow(
  adapters: WalkingAdapters,
  ledger: HashLinkedLedger,
) {
  const handlers: Record<(typeof WORKFLOW_NODES)[number], StepHandler> = {
    Scout: (context) => handleScout(context, adapters),
    Policy: (context) => handlePolicy(context, adapters),
    Planner: (context) => handlePlanner(context, adapters),
    Repair: (context) => handleRepair(context, adapters),
    Verify: (context) => handleVerify(context, adapters),
    Publish: (context) => handlePublish(context, adapters),
    Report: (context) => handleReport(context, ledger),
  };

  return defineWorkflow({
    id: "nightshift-proof-walking-skeleton",
    name: "NightShift Proof walking skeleton",
    version: WORKFLOW_VERSION,
    steps: WORKFLOW_NODES.map((nodeName) =>
      toolStep(nodeName, boundaryTool(nodeName, handlers[nodeName])),
    ),
    metadata: { phase: 1, externalAdapters: false },
  });
}
