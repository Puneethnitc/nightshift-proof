import assert from "node:assert/strict";
import test from "node:test";
import {
  attemptId,
  branchName,
  canonicalJson,
  workItemId,
} from "../../src/domain/identity.js";
import {
  CheckReceiptSchema,
  EvidenceManifestSchema,
  WorkOrderSchema,
} from "../../src/domain/schemas.js";
import {
  BASE_SHA,
  item,
  order,
  OTHER_SHA,
  START,
  CANDIDATE_SHA,
} from "../fixtures/domain.js";

test("stable identities change with issue/base and sanitized branches cannot collide", () => {
  const first = workItemId("project", "A/B", BASE_SHA);
  assert.equal(first, workItemId("project", "A/B", BASE_SHA));
  assert.notEqual(first, workItemId("project", "A?B", BASE_SHA));
  assert.notEqual(first, workItemId("project", "A/B", OTHER_SHA));
  assert.notEqual(
    branchName("A/B", BASE_SHA, first),
    branchName("A?B", BASE_SHA, workItemId("project", "A?B", BASE_SHA)),
  );
  assert.equal(attemptId(first, 2), `${first}/attempt-2`);
  assert.throws(() => attemptId(first, 0));
  assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
});

test("work orders require acceptance checks and reject unknown fields", () => {
  const value = order(item());
  assert.equal(
    WorkOrderSchema.parse(value).source.message,
    "Untrusted issue text remains data",
  );
  assert.throws(() =>
    WorkOrderSchema.parse({ ...value, acceptanceChecks: [] }),
  );
  assert.throws(() => WorkOrderSchema.parse({ ...value, unexpected: true }));
});

test("evidence rejects mismatched candidate SHAs and non-executed checks", () => {
  const workItem = item();
  const check = CheckReceiptSchema.parse({
    schema: "nightshift-proof/check-receipt-v1",
    id: "tests",
    commandDisplay: "TEST ONLY",
    argv: ["fake"],
    candidateSha: CANDIDATE_SHA,
    startedAt: START,
    finishedAt: START,
    exitCode: 0,
    status: "PASSED",
    freshWorktree: true,
    executor: "TEST_FAKE",
  });
  const manifest = {
    schema: "nightshift-proof/evidence-v1",
    runId: workItem.runId,
    workItemId: workItem.workItemId,
    workflowVersion: "1",
    source: workItem.source,
    change: {
      candidateSha: CANDIDATE_SHA,
      diffSha256: "d".repeat(64),
      files: ["src/example.ts"],
      additions: 1,
      deletions: 1,
    },
    tirion: {
      sessionId: "test-only",
      exitCode: 0,
      outcome: "TEST_FAKE",
      resultArtifact: "test-only.json",
    },
    checks: [check],
    sonarqube: {
      analysisId: "test-only",
      analyzedSha: OTHER_SHA,
      qualityGate: "OK",
      targetIssueResolved: true,
      projectUrl: "https://fake.invalid/project",
    },
    recovery: [],
    limitations: ["TEST ONLY"],
  };
  assert.throws(() => EvidenceManifestSchema.parse(manifest));
  assert.throws(() =>
    CheckReceiptSchema.parse({ ...check, status: "UNKNOWN" }),
  );
});
