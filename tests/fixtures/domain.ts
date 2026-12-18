import type {
  Run,
  SourceIssue,
  WorkItem,
  WorkOrder,
} from "../../src/domain/schemas.js";
import { publicationKey, workItemId } from "../../src/domain/identity.js";

export const BASE_SHA = "a".repeat(40);
export const CANDIDATE_SHA = "b".repeat(40);
export const OTHER_SHA = "c".repeat(40);
export const START = "2026-12-18T00:00:00.000Z";

export function source(issueKey = "AX-1"): SourceIssue {
  return {
    projectKey: "owned-project",
    issueKey,
    rule: "typescript:S101",
    component: "src/example.ts",
    message: "Untrusted issue text remains data",
    severity: "MAJOR",
    line: 1,
    status: "OPEN",
    issueUrl: `https://example.test/issues/${issueKey}`,
    baseSha: BASE_SHA,
    queriedAt: START,
  };
}

export function run(runId = "night-test"): Run {
  return {
    schema: "nightshift-proof/run-v1",
    runId,
    workflowVersion: "1",
    status: "RUNNING",
    startedAt: START,
  };
}

export function item(issueKey = "AX-1"): WorkItem {
  const sourceIssue = source(issueKey);
  return {
    schema: "nightshift-proof/work-item-v1",
    runId: "night-test",
    workItemId: workItemId(sourceIssue.projectKey, issueKey, BASE_SHA),
    source: sourceIssue,
    status: "DISCOVERED",
    checks: [],
    reasons: [],
  };
}

export function order(value: WorkItem): WorkOrder {
  return {
    schema: "nightshift-proof/work-order-v1",
    workItemId: value.workItemId,
    idempotencyKey: publicationKey(value.workItemId),
    source: value.source,
    targetBranch: "main",
    allowedPaths: ["src/**"],
    forbiddenPaths: [".github/**"],
    acceptanceChecks: ["fake verification"],
    maxAttempts: 2,
    maxChangedFiles: 2,
    maxChangedLines: 40,
    timeoutSeconds: 600,
    maxModelRequests: 20,
    stopOnAmbiguity: true,
  };
}
