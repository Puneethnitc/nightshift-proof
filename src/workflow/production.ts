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

type NodeOperation = (
  context: WorkflowContext,
) => Promise<WorkflowContext> | WorkflowContext;

function omegaTool(name: string, operation: NodeOperation) {
  return tool({
    name: `nightshift_${name.toLowerCase()}`,
    description: `NightShift production role boundary: ${name}`,
    inputSchema: { type: "object" },
    execute: async (input) => contextJson(await operation(parseContext(input))),
  });
}

function cleanPayload(value: Record<string, unknown>): Record<string, unknown> {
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
  const item = input.item;
  if (!item) throw new Error("Handoff requires a work item");
  const handoff = createAgentHandoff({
    runId: input.context.run.runId,
    workItemId: item.workItemId,
    stage: input.node,
    fromRole: input.fromRole,
    toRole: input.toRole,
    itemStatus: item.status,
    ...(item.candidateSha ? { candidateSha: item.candidateSha } : {}),
    artifact: input.artifact,
    summary: input.summary,
    payload: cleanPayload(input.payload),
  });
  await ledger.append({
    timestamp: handoff.createdAt,
    runId: handoff.runId,
    workItemId: handoff.workItemId,
    type: "agent.handoff",
    message: `${handoff.fromRole} -> ${handoff.toRole} (${handoff.stage}): ${handoff.summary}`,
    payload: {
      handoff: cleanPayload(
        handoff as unknown as Record<string, unknown>,
      ) as JsonObject,
    },
    idempotencyKey: `handoff/${handoff.handoffId}`,
  });
  return handoff;
}

function failedReason(error: unknown): string {
  return error instanceof Error
    ? `${error.name}: ${error.message}`.slice(0, 300)
    : "Unknown error";
}

export function createProductionWorkflow(
  adapters: ProductionAdapters,
  ledger: HashLinkedLedger,
) {
  const operations: Record<ProductionNode, NodeOperation> = {
    Scout: async (context) => {
      const item = await adapters.scout.discover(context.run);
      const next = itemContext(
        context,
        item,
        "DISCOVERED",
        "Candidate discovered",
      );
      await recordHandoff(ledger, {
        node: "Scout",
        fromRole: "Scout",
        toRole: "Policy",
        context: next,
        item: next.item,
        artifact: "work-item",
        summary: `Discovered ${item.source.rule} in ${item.source.component}`,
        payload: {
          workItemId: item.workItemId,
          issueKey: item.source.issueKey,
          rule: item.source.rule,
          component: item.source.component,
          baseSha: item.source.baseSha,
        },
      });
      return next;
    },
    Policy: async (context) => {
      const item = requiredItem(context);
      if (item.status !== "DISCOVERED") return context;
      const policyDecision = await adapters.policy.decide(item);
      const allowed = policyDecision.decision === "ALLOW";
      const updated = { ...item, policyDecision };
      const next = itemContext(
        context,
        updated,
        allowed ? "DISCOVERED" : "QUARANTINED",
        policyDecision.reasons.join("; "),
      );
      const nextItem = next.item ?? updated;
      await recordHandoff(ledger, {
        node: "Policy",
        fromRole: "Policy",
        toRole: allowed ? "Planner" : "Reporter",
        context: next,
        item: nextItem,
        artifact: "policy-decision",
        summary: allowed
          ? "Policy allowed the work"
          : "Policy quarantined the work for human review",
        payload: {
          decision: policyDecision.decision,
          reasons: policyDecision.reasons,
        },
      });
      return next;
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
      const next = itemContext(
        context,
        { ...item, workOrder },
        "PLANNED",
        "Typed work order validated",
      );
      await recordHandoff(ledger, {
        node: "Planner",
        fromRole: "Planner",
        toRole: "RepairSupervisor",
        context: next,
        item: next.item,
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
      return next;
    },
    Repair: async (context) => {
      const item = requiredItem(context);
      if (item.status !== "PLANNED" || !item.workOrder) return context;
      try {
        const repair = await adapters.repair.repair(item, item.workOrder);
        const next = itemContext(
          context,
          { ...item, candidateSha: repair.candidateSha },
          "VERIFYING",
          "Candidate captured by the repair adapter",
        );
        await recordHandoff(ledger, {
          node: "Repair",
          fromRole: "RepairSupervisor",
          toRole: "Publisher",
          context: next,
          item: next.item,
          artifact: "candidate",
          summary: "Immutable candidate commit captured",
          payload: { candidateSha: repair.candidateSha },
        });
        return next;
      } catch (error) {
        const next = itemContext(
          context,
          item,
          "QUARANTINED",
          `Repair adapter failed (${failedReason(error)})`,
        );
        await recordHandoff(ledger, {
          node: "Repair",
          fromRole: "RepairSupervisor",
          toRole: "Reporter",
          context: next,
          item: next.item,
          artifact: "candidate",
          summary: "Repair failed and was quarantined",
          payload: { error: failedReason(error) },
        });
        return next;
      }
    },
    PendingPublish: async (context) => {
      const item = requiredItem(context);
      if (
        item.status !== "VERIFYING" ||
        !item.candidateSha ||
        !item.workOrder
      ) {
        return context;
      }
      try {
        const publication =
          await adapters.pendingPublisher.publishPending(item);
        if (publication.draft !== true) {
          throw new Error("Pending publication was not a draft");
        }
        const next = itemContext(
          { ...context, item: { ...item, publication } },
          { ...item, publication },
          "VERIFYING",
          "Draft pending-verification PR reconciled",
        );
        await recordHandoff(ledger, {
          node: "PendingPublish",
          fromRole: "Publisher",
          toRole: "Verifier",
          context: next,
          item: next.item,
          artifact: "publication",
          summary: `Pending draft PR #${publication.id} reconciled`,
          payload: {
            publicationId: publication.id,
            url: publication.url,
            draft: publication.draft,
          },
        });
        return next;
      } catch (error) {
        const next = itemContext(
          context,
          item,
          "FAILED",
          `Pending publication failed (${failedReason(error)})`,
        );
        await recordHandoff(ledger, {
          node: "PendingPublish",
          fromRole: "Publisher",
          toRole: "Reporter",
          context: next,
          item: next.item,
          artifact: "publication",
          summary: "Pending draft publication failed",
          payload: { error: failedReason(error) },
        });
        return next;
      }
    },
    Verify: async (context) => {
      const item = requiredItem(context);
      if (item.status !== "VERIFYING" || !item.workOrder || !item.publication) {
        return context;
      }
      try {
        const checks = await adapters.verifier.verify(item, item.workOrder);
        const failed = checks.find(
          (check) =>
            check.status !== "PASSED" ||
            check.exitCode !== 0 ||
            !check.freshWorktree ||
            check.candidateSha !== item.candidateSha,
        );
        const ok = checks.length > 0 && !failed;
        const next = itemContext(
          context,
          { ...item, checks },
          ok ? "VERIFYING" : "FAILED",
          checks.length === 0
            ? "No checks were recorded"
            : failed
              ? `Check refused publication: ${failed.id}`
              : "All required checks passed for the candidate",
        );
        await recordHandoff(ledger, {
          node: "Verify",
          fromRole: "Verifier",
          toRole: ok ? "SonarVerifier" : "Reporter",
          context: next,
          item: next.item,
          artifact: "check-receipts",
          summary: ok
            ? `All ${checks.length} pinned checks passed at the candidate`
            : `Verification failed${failed ? ` at ${failed.id}` : ""}`,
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
        return next;
      } catch (error) {
        const next = itemContext(
          context,
          item,
          "FAILED",
          `Verifier failed (${failedReason(error)})`,
        );
        await recordHandoff(ledger, {
          node: "Verify",
          fromRole: "Verifier",
          toRole: "Reporter",
          context: next,
          item: next.item,
          artifact: "check-receipts",
          summary: "Verification adapter failed",
          payload: { error: failedReason(error) },
        });
        return next;
      }
    },
    SonarGate: async (context) => {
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
        const sonar = await adapters.sonarGate.verifyPullRequestGate(
          item,
          item.publication,
        );
        if (
          sonar.qualityGate !== "OK" ||
          sonar.analyzedSha !== item.candidateSha ||
          sonar.targetIssuePatched !== true
        ) {
          throw new Error(
            "SonarQube evidence did not satisfy the release gate",
          );
        }
        const next = itemContext(
          context,
          { ...item, sonar },
          "READY_TO_PUBLISH",
          "Exact-head SonarQube gate OK and target issue patch verified",
        );
        await recordHandoff(ledger, {
          node: "SonarGate",
          fromRole: "SonarVerifier",
          toRole: "Publisher",
          context: next,
          item: next.item,
          artifact: "sonar-evidence",
          summary: `Exact-head SonarQube gate OK (${sonar.analysisId})`,
          payload: {
            analysisId: sonar.analysisId,
            analyzedSha: sonar.analyzedSha,
            qualityGate: sonar.qualityGate,
            targetIssuePatched: sonar.targetIssuePatched,
            projectUrl: sonar.projectUrl,
          },
        });
        return next;
      } catch (error) {
        const next = itemContext(
          context,
          item,
          "FAILED",
          `SonarQube gate failed (${failedReason(error)})`,
        );
        await recordHandoff(ledger, {
          node: "SonarGate",
          fromRole: "SonarVerifier",
          toRole: "Reporter",
          context: next,
          item: next.item,
          artifact: "sonar-evidence",
          summary: "Exact-head SonarQube gate failed",
          payload: { error: failedReason(error) },
        });
        return next;
      }
    },
    Finalize: async (context) => {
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
        const next = itemContext(
          context,
          { ...item, publication },
          "PUBLISHED",
          "Eligible draft PR reconciled with evidence",
        );
        await recordHandoff(ledger, {
          node: "Finalize",
          fromRole: "Publisher",
          toRole: "Reporter",
          context: next,
          item: next.item,
          artifact: "publication",
          summary: `Eligible draft PR #${publication.id} finalized without merge`,
          payload: {
            publicationId: publication.id,
            url: publication.url,
            draft: publication.draft,
          },
        });
        return next;
      } catch (error) {
        const next = itemContext(
          context,
          item,
          "FAILED",
          `Final publication failed (${failedReason(error)})`,
        );
        await recordHandoff(ledger, {
          node: "Finalize",
          fromRole: "Publisher",
          toRole: "Reporter",
          context: next,
          item: next.item,
          artifact: "publication",
          summary: "Eligible draft PR finalization failed",
          payload: { error: failedReason(error) },
        });
        return next;
      }
    },
    Report: async (context) => ({
      ...context,
      report: renderMarkdownReport(context.run, await ledger.read()),
    }),
  };

  return defineWorkflow({
    id: "nightshift-proof-production",
    name: "NightShift Proof production remediation",
    version: PRODUCTION_WORKFLOW_VERSION,
    steps: PRODUCTION_NODES.map((name) =>
      toolStep(name, omegaTool(name, operations[name])),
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
