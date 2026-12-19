import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { digest } from "../../src/domain/identity.js";
import type {
  CheckReceipt,
  Publication,
  SonarEvidence,
  WorkItem,
  WorkOrder,
} from "../../src/domain/schemas.js";
import {
  ALLOWED_HANDOFFS,
  AgentRoleIdSchema,
  type AgentRoleId,
  type AgentHandoff,
} from "../../src/agents/roles.js";
import { HashLinkedLedger, verifyLedger } from "../../src/evidence/ledger.js";
import type { ProductionAdapters } from "../../src/workflow/adapters.js";
import {
  PRODUCTION_NODES,
  PRODUCTION_WORKFLOW_VERSION,
} from "../../src/workflow/production.js";
import { NightShiftOmegaRunner } from "../../src/workflow/runner.js";
import {
  BASE_SHA,
  CANDIDATE_SHA,
  START,
  order,
  run,
} from "../fixtures/domain.js";

type Mode = "happy" | "verify-fail" | "deny" | "sonar-wrong-sha";

function allowedItem(issueKey = "AX-1"): WorkItem {
  return {
    schema: "nightshift-proof/work-item-v1",
    runId: "night-test",
    workItemId: `issue-${digest(`owned-project|${issueKey}|${BASE_SHA}`)}`,
    source: {
      projectKey: "owned-project",
      issueKey,
      rule: "javascript:S7773",
      component: "test/morgan.js",
      message: "Unnecessary use of parseFloat function.",
      severity: "MINOR",
      line: 12,
      status: "OPEN",
      issueUrl: `https://sonarcloud.io/project/issues?id=owned-project&open=${issueKey}`,
      baseSha: BASE_SHA,
      queriedAt: START,
    },
    status: "DISCOVERED",
    checks: [],
    reasons: [],
  };
}

function productionOrder(value: WorkItem): WorkOrder {
  return {
    ...order(value),
    idempotencyKey: `plan-${value.workItemId}`,
    targetBranch: "master",
    allowedPaths: ["test/morgan.js"],
    forbiddenPaths: [".github/**", ".env*", "package.json"],
    acceptanceChecks: ["npm test", "SONARQUBE_QUALITY_GATE_OK"],
    maxChangedFiles: 1,
    maxChangedLines: 2,
  };
}

function processCheck(value: WorkItem, exitCode = 0): CheckReceipt {
  return {
    schema: "nightshift-proof/check-receipt-v1",
    id: "tests",
    commandDisplay: "npm test",
    argv: ["npm", "test"],
    candidateSha: value.candidateSha ?? CANDIDATE_SHA,
    startedAt: START,
    finishedAt: START,
    exitCode,
    status: exitCode === 0 ? "PASSED" : "FAILED",
    freshWorktree: true,
    executor: "PROCESS",
    outputSha256: digest("candidate test output"),
    outputArtifact: "/tmp/opencode/production-test-output.json",
  };
}

function productionFakes(mode: Mode) {
  const candidate = allowedItem();
  const calls = {
    scout: 0,
    policy: 0,
    planner: 0,
    repair: 0,
    verify: 0,
    pending: 0,
    finalize: 0,
    sonar: 0,
  };
  let pendingPublication: Publication | undefined;
  let finalizeInput: WorkItem | undefined;
  let sonarInput: { item: WorkItem; publication: Publication } | undefined;
  const adapters: ProductionAdapters = {
    scout: {
      async discover() {
        calls.scout += 1;
        return structuredClone(candidate);
      },
    },
    policy: {
      async decide() {
        calls.policy += 1;
        return mode === "deny"
          ? {
              schema: "nightshift-proof/policy-decision-v1",
              decision: "NEEDS_HUMAN",
              reasons: ["RULE_NOT_ALLOWED"],
            }
          : {
              schema: "nightshift-proof/policy-decision-v1",
              decision: "ALLOW",
              reasons: ["MORGAN_S7773_VERSIONED_POLICY_MATCH"],
            };
      },
    },
    planner: {
      async plan(value) {
        calls.planner += 1;
        assert.equal(value.policyDecision?.decision, "ALLOW");
        return productionOrder(value);
      },
    },
    repair: {
      async repair(value) {
        calls.repair += 1;
        assert.equal(value.status, "PLANNED");
        return { candidateSha: CANDIDATE_SHA };
      },
    },
    verifier: {
      async verify(value) {
        calls.verify += 1;
        assert.equal(value.status, "VERIFYING");
        assert.ok(value.publication);
        return [processCheck(value, mode === "verify-fail" ? 1 : 0)];
      },
    },
    publisher: {
      receiptKind: "REAL",
      async publish() {
        throw new Error("Walking publish must not be called in production");
      },
    },
    pendingPublisher: {
      async publishPending(value) {
        calls.pending += 1;
        assert.equal(value.status, "VERIFYING");
        assert.equal(value.candidateSha, CANDIDATE_SHA);
        assert.equal(value.publication, undefined);
        pendingPublication = {
          schema: "nightshift-proof/publication-v1",
          kind: "draft_pull_request",
          idempotencyKey: value.workOrder?.idempotencyKey ?? "MISSING",
          id: "42",
          url: "https://github.example/owner/repo/pull/42",
          draft: true,
          receiptKind: "REAL",
        };
        return pendingPublication;
      },
    },
    finalizer: {
      async finalize(value) {
        calls.finalize += 1;
        finalizeInput = structuredClone(value);
        assert.equal(value.status, "READY_TO_PUBLISH");
        assert.equal(value.publication?.id, "42");
        assert.ok(value.sonar);
        if (!pendingPublication) throw new Error("Missing pending publication");
        return pendingPublication;
      },
    },
    sonarGate: {
      async verifyPullRequestGate(value, publication): Promise<SonarEvidence> {
        calls.sonar += 1;
        sonarInput = {
          item: structuredClone(value),
          publication: structuredClone(publication),
        };
        assert.equal(publication.id, "42");
        assert.equal(publication.draft, true);
        return {
          analysisId: "analysis-123",
          analyzedSha:
            mode === "sonar-wrong-sha" ? "c".repeat(40) : CANDIDATE_SHA,
          qualityGate: "OK",
          targetIssuePatched: true,
          projectUrl:
            "https://sonarcloud.io/dashboard?id=owned-project&pullRequest=42",
        };
      },
    },
  };
  return {
    adapters,
    calls,
    candidate,
    finalizeInput: () => finalizeInput,
    sonarInput: () => sonarInput,
  };
}

async function stateDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "nightshift-production-test-"));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("production Omega workflow creates pending draft, verifies, gates on exact-head SonarQube, and finalizes same PR", async (t) => {
  const dir = await stateDir(t);
  const f = productionFakes("happy");
  const result = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: f.adapters,
    workflow: "production",
  }).run();
  assert.equal(result.omega.status, "succeeded");
  assert.deepEqual(
    result.omega.steps
      .map((step) => step.nodeId)
      .filter((id) => PRODUCTION_NODES.includes(id as never)),
    [...PRODUCTION_NODES],
  );
  assert.deepEqual(f.calls, {
    scout: 1,
    policy: 1,
    planner: 1,
    repair: 1,
    verify: 1,
    pending: 1,
    finalize: 1,
    sonar: 1,
  });
  assert.equal(f.sonarInput()?.publication.id, "42");
  assert.equal(f.sonarInput()?.item.candidateSha, CANDIDATE_SHA);
  assert.equal(f.finalizeInput()?.sonar?.analysisId, "analysis-123");
  assert.equal(result.context.item?.status, "PUBLISHED");
  assert.equal(result.context.item?.publication?.id, "42");
  assert.equal(result.context.item?.publication?.draft, true);
  assert.equal(result.context.item?.sonar?.analyzedSha, CANDIDATE_SHA);

  const ledger = new HashLinkedLedger(
    join(dir, "runs/night-test/events.jsonl"),
  );
  const events = await ledger.read();
  verifyLedger(events);
  const handoffs = events
    .filter((event) => event.type === "agent.handoff")
    .map(
      (event) =>
        event.payload.handoff as unknown as AgentHandoff satisfies AgentHandoff,
    );
  assert.deepEqual(
    handoffs.map((handoff) => `${handoff.fromRole}->${handoff.toRole}`),
    [
      "Scout->Policy",
      "Policy->Planner",
      "Planner->RepairSupervisor",
      "RepairSupervisor->Publisher",
      "Publisher->Verifier",
      "Verifier->SonarVerifier",
      "SonarVerifier->Publisher",
      "Publisher->Reporter",
    ],
  );
  for (const handoff of handoffs) {
    const from = AgentRoleIdSchema.parse(handoff.fromRole) as AgentRoleId;
    assert.ok(ALLOWED_HANDOFFS[from].includes(handoff.toRole));
  }
  assert.match(result.context.report ?? "", /Agent role handoffs/);
  assert.match(result.context.report ?? "", /analysis-123/);
  assert.match(result.context.report ?? "", /pull\/42/);
  assert.match(
    result.context.report ?? "",
    /Draft PR \(human review required, unmerged\)/,
  );
});

test("production workflow fails closed when exact-head Sonar evidence mismatches", async (t) => {
  const dir = await stateDir(t);
  const f = productionFakes("sonar-wrong-sha");
  const result = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: f.adapters,
    workflow: "production",
  }).run();
  assert.equal(result.omega.status, "succeeded");
  assert.equal(result.context.item?.status, "FAILED");
  assert.equal(f.calls.pending, 1);
  assert.equal(f.calls.sonar, 1);
  assert.equal(f.calls.finalize, 0);
  assert.match(
    result.context.item?.reasons.at(-1) ?? "",
    /SonarQube evidence did not satisfy/,
  );
  assert.match(result.context.report ?? "", /SonarQube gate failed/);
});

test("production workflow never calls Sonar gate or finalizer after failed checks", async (t) => {
  const dir = await stateDir(t);
  const f = productionFakes("verify-fail");
  const result = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: f.adapters,
    workflow: "production",
  }).run();
  assert.equal(result.context.item?.status, "FAILED");
  assert.equal(f.calls.verify, 1);
  assert.equal(f.calls.sonar, 0);
  assert.equal(f.calls.finalize, 0);
  assert.match(
    result.context.item?.reasons.at(-1) ?? "",
    /Check refused publication/,
  );
});

test("production workflow quarantines policy-denied work without touching repair or publisher", async (t) => {
  const dir = await stateDir(t);
  const f = productionFakes("deny");
  const result = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: f.adapters,
    workflow: "production",
  }).run();
  assert.equal(result.context.item?.status, "QUARANTINED");
  assert.deepEqual(f.calls, {
    scout: 1,
    policy: 1,
    planner: 0,
    repair: 0,
    verify: 0,
    pending: 0,
    finalize: 0,
    sonar: 0,
  });
  const events = await new HashLinkedLedger(
    join(dir, "runs/night-test/events.jsonl"),
  ).read();
  const handoffs = events
    .filter((event) => event.type === "agent.handoff")
    .map(
      (event) =>
        event.payload.handoff as unknown as {
          fromRole: string;
          toRole: string;
        },
    );
  assert.deepEqual(
    handoffs.map((handoff) => `${handoff.fromRole}->${handoff.toRole}`),
    ["Scout->Policy", "Policy->Reporter"],
  );
  assert.equal(PRODUCTION_WORKFLOW_VERSION, "4.0.0");
});
