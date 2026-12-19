import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_ROLES,
  ALLOWED_HANDOFFS,
  AgentHandoffSchema,
  AgentRoleIdSchema,
  assertAllowedHandoff,
  createAgentHandoff,
  roleForNode,
} from "../../src/agents/roles.js";
import { digest } from "../../src/domain/identity.js";
import { CANDIDATE_SHA, START } from "../fixtures/domain.js";

const ids = AGENT_ROLES.map((role) => role.id);

test("role definitions are unique, complete, and only reference registered roles", () => {
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), [...AgentRoleIdSchema.options].sort());
  for (const role of AGENT_ROLES) {
    assert.ok(role.responsibility.length > 20);
    assert.ok(role.allowedTools.length > 0);
    assert.ok(role.forbiddenActions.length > 0);
    for (const target of ALLOWED_HANDOFFS[role.id]) {
      assert.ok(ids.includes(target), `${role.id} -> ${target}`);
    }
  }
  assert.deepEqual(roleForNode("Repair"), "RepairSupervisor");
  assert.deepEqual(roleForNode("SonarGate"), "SonarVerifier");
  assert.deepEqual(roleForNode("Finalize"), "Publisher");
  assert.throws(() => roleForNode("Unknown"));
});

test("handoffs are typed, deterministic, hash-bound, and graph-constrained", () => {
  const input = {
    runId: "night-roles",
    workItemId: `issue-${"a".repeat(64)}`,
    stage: "Scout",
    fromRole: "Scout" as const,
    toRole: "Policy" as const,
    itemStatus: "DISCOVERED" as const,
    artifact: "work-item" as const,
    summary: "Discovered one candidate",
    payload: { issueKey: "AX-1", baseSha: "b".repeat(40) },
    createdAt: START,
  };
  const first = createAgentHandoff(input);
  const second = createAgentHandoff(input);
  assert.deepEqual(second, first);
  assert.equal(first.payloadSha256, digest(first.payload));
  assert.equal(
    first.handoffId,
    `handoff-${digest({
      runId: input.runId,
      workItemId: input.workItemId,
      stage: input.stage,
      fromRole: input.fromRole,
      toRole: input.toRole,
      artifact: input.artifact,
      payloadSha256: first.payloadSha256,
    })}`,
  );
  AgentHandoffSchema.parse(first);
  assert.throws(() => assertAllowedHandoff("Scout", "Verifier"));
  assert.throws(() =>
    createAgentHandoff({ ...input, toRole: "Verifier", artifact: "candidate" }),
  );
});

test("handoff schema rejects malformed identity and status", () => {
  const handoff = createAgentHandoff({
    runId: "night-roles",
    workItemId: `issue-${"a".repeat(64)}`,
    stage: "Repair",
    fromRole: "RepairSupervisor",
    toRole: "Publisher",
    itemStatus: "VERIFYING",
    candidateSha: CANDIDATE_SHA,
    artifact: "candidate",
    summary: "Captured candidate",
    payload: { candidateSha: CANDIDATE_SHA },
    createdAt: START,
  });
  assert.throws(() => AgentHandoffSchema.parse({ ...handoff, runId: "bad" }));
  assert.throws(() =>
    AgentHandoffSchema.parse({ ...handoff, itemStatus: "NOT_A_STATUS" }),
  );
  assert.throws(() =>
    AgentHandoffSchema.parse({ ...handoff, payloadSha256: "short" }),
  );
});
