import { WorkItemSchema, type WorkItem } from "../domain/schemas.js";

type ReceiptKind = "REAL" | "TEST_FAKE";

/** Check executor accepted for each receipt kind. */
const acceptedExecutorByReceiptKind: Record<ReceiptKind, string> = {
  REAL: "PROCESS",
  TEST_FAKE: "TEST_FAKE",
};

/** Refusals about the work item itself, in reporting order. */
function workItemRefusals(item: WorkItem): string[] {
  const refusals: string[] = [];

  if (item.status !== "READY_TO_PUBLISH") {
    refusals.push("Work item is not ready to publish");
  }
  if (item.policyDecision?.decision !== "ALLOW") {
    refusals.push("Policy did not allow the work");
  }
  if (!item.workOrder) {
    refusals.push("Work order is missing");
  }
  if (!item.candidateSha) {
    refusals.push("Candidate SHA is missing");
  }
  if (item.checks.length === 0) {
    refusals.push("No executed checks were recorded");
  }

  return refusals;
}

/** Refusals about one executed check, in reporting order. */
function checkRefusals(
  check: WorkItem["checks"][number],
  item: WorkItem,
  acceptedExecutor: string,
): string[] {
  const refusals: string[] = [];

  if (check.status !== "PASSED" || check.exitCode !== 0) {
    refusals.push(`Check ${check.id} did not pass`);
  }
  if (!check.freshWorktree) {
    refusals.push(`Check ${check.id} did not use a fresh worktree`);
  }
  if (check.candidateSha !== item.candidateSha) {
    refusals.push(`Check ${check.id} has a stale SHA`);
  }
  if (check.executor !== acceptedExecutor) {
    refusals.push(`Check ${check.id} has the wrong executor`);
  }

  return refusals;
}

/**
 * Every reason the work item cannot be published, in a fixed order:
 * item-level refusals first, then per-check refusals for each recorded check.
 * A work item that fails schema validation yields one fixed refusal message.
 */
export function publicationRefusals(
  value: WorkItem,
  receiptKind: ReceiptKind,
): string[] {
  const parsed = WorkItemSchema.safeParse(value);
  if (!parsed.success) {
    return ["Work item schema is invalid"];
  }

  const item = parsed.data;
  const acceptedExecutor = acceptedExecutorByReceiptKind[receiptKind];

  const refusals: string[] = [...workItemRefusals(item)];
  for (const check of item.checks) {
    refusals.push(...checkRefusals(check, item, acceptedExecutor));
  }

  return refusals;
}
