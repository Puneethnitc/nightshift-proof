import { WorkItemSchema, type WorkItem } from "../domain/schemas.js";

/** Recomputed by the Publish boundary; an agent cannot supply an approval flag. */
export function publicationRefusals(
  value: WorkItem,
  receiptKind: "REAL" | "TEST_FAKE",
): string[] {
  const parsed = WorkItemSchema.safeParse(value);
  if (!parsed.success) return ["Work item schema is invalid"];
  const item = parsed.data;
  const refusals: string[] = [];
  if (item.status !== "READY_TO_PUBLISH")
    refusals.push("Work item is not ready to publish");
  if (item.policyDecision?.decision !== "ALLOW")
    refusals.push("Policy did not allow the work");
  if (!item.workOrder) refusals.push("Work order is missing");
  if (!item.candidateSha) refusals.push("Candidate SHA is missing");
  if (item.checks.length === 0)
    refusals.push("No executed checks were recorded");
  for (const check of item.checks) {
    if (check.status !== "PASSED" || check.exitCode !== 0) {
      refusals.push(`Check ${check.id} did not pass`);
    }
    if (!check.freshWorktree)
      refusals.push(`Check ${check.id} did not use a fresh worktree`);
    if (check.candidateSha !== item.candidateSha)
      refusals.push(`Check ${check.id} has a stale SHA`);
    const expectedExecutor =
      receiptKind === "TEST_FAKE" ? "TEST_FAKE" : "PROCESS";
    if (check.executor !== expectedExecutor)
      refusals.push(`Check ${check.id} has the wrong executor`);
  }
  return refusals;
}
