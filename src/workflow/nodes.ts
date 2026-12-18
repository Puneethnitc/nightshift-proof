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

type NodeOperation = (
  context: WorkflowContext,
) => Promise<WorkflowContext> | WorkflowContext;

function omegaTool(name: string, operation: NodeOperation) {
  return tool({
    name: `nightshift_${name.toLowerCase()}`,
    description: `NightShift ${name} workflow boundary`,
    inputSchema: { type: "object" },
    execute: async (input) => contextJson(await operation(parseContext(input))),
  });
}

export function createWalkingWorkflow(
  adapters: WalkingAdapters,
  ledger: HashLinkedLedger,
) {
  const operations: Record<(typeof WORKFLOW_NODES)[number], NodeOperation> = {
    Scout: async (context) => {
      const item = await adapters.scout.discover(context.run);
      return itemContext(context, item, "DISCOVERED", "Candidate discovered");
    },
    Policy: async (context) => {
      const item = requiredItem(context);
      if (item.status !== "DISCOVERED") return context;
      const policyDecision = await adapters.policy.decide(item);
      const allowed = policyDecision.decision === "ALLOW";
      return itemContext(
        { ...context, item: { ...item, policyDecision } },
        { ...item, policyDecision },
        allowed ? "DISCOVERED" : "QUARANTINED",
        policyDecision.reasons.join("; "),
      );
    },
    Planner: async (context) => {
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
    },
    Repair: async (context) => {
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
    },
    Verify: async (context) => {
      const item = requiredItem(context);
      if (item.status !== "VERIFYING" || !item.workOrder) return context;
      const checks = await adapters.verifier.verify(item, item.workOrder);
      const failed = checks.find(
        (check) =>
          check.status !== "PASSED" ||
          check.exitCode !== 0 ||
          !check.freshWorktree ||
          check.candidateSha !== item.candidateSha,
      );
      return itemContext(
        context,
        { ...item, checks },
        checks.length > 0 && !failed ? "READY_TO_PUBLISH" : "FAILED",
        checks.length === 0
          ? "No checks were recorded"
          : failed
            ? `Check refused publication: ${failed.id}`
            : "All required checks passed for the candidate",
      );
    },
    Publish: async (context) => {
      const item = requiredItem(context);
      if (item.status !== "READY_TO_PUBLISH") return context;
      const refusals = publicationRefusals(
        item,
        adapters.publisher.receiptKind,
      );
      if (refusals.length > 0) {
        return itemContext(context, item, "FAILED", refusals.join("; "));
      }
      const publication = await adapters.publisher.publish(item);
      if (
        publication.draft !== true ||
        publication.idempotencyKey !== item.workOrder?.idempotencyKey ||
        publication.receiptKind !== adapters.publisher.receiptKind
      ) {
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
    },
    Report: async (context) => ({
      ...context,
      report: renderMarkdownReport(context.run, await ledger.read()),
    }),
  };

  return defineWorkflow({
    id: "nightshift-proof-walking-skeleton",
    name: "NightShift Proof walking skeleton",
    version: WORKFLOW_VERSION,
    steps: WORKFLOW_NODES.map((name) =>
      toolStep(name, omegaTool(name, operations[name])),
    ),
    metadata: { phase: 1, externalAdapters: false },
  });
}
