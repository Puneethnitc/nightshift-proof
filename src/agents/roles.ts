import { z } from "zod";
import { digest } from "../domain/identity.js";

const gitSha = z.string().regex(/^[a-f0-9]{40}$/);
const jsonPayload = z.record(z.string(), z.json());

/*─────────────────────────────────────────────────────────────────────────────
  Core enum schemas
─────────────────────────────────────────────────────────────────────────────*/

export const AgentRoleIdSchema = z.enum([
  "Scout",
  "Policy",
  "Planner",
  "RepairSupervisor",
  "Verifier",
  "SonarVerifier",
  "Publisher",
  "Reporter",
]);
export type AgentRoleId = z.infer<typeof AgentRoleIdSchema>;

export const AgentArtifactSchema = z.enum([
  "work-item",
  "policy-decision",
  "work-order",
  "candidate",
  "check-receipts",
  "sonar-evidence",
  "publication",
  "report",
]);
export type AgentArtifact = z.infer<typeof AgentArtifactSchema>;

export const WorkItemStatusSchema = z.enum([
  "DISCOVERED",
  "PLANNED",
  "REPAIRING",
  "VERIFYING",
  "READY_TO_PUBLISH",
  "PUBLISHED",
  "FAILED",
  "QUARANTINED",
  "SKIPPED",
]);

/*─────────────────────────────────────────────────────────────────────────────
  Role definition registry
─────────────────────────────────────────────────────────────────────────────*/

export const AgentRoleDefinitionSchema = z.strictObject({
  id: AgentRoleIdSchema,
  displayName: z.string().min(1),
  responsibility: z.string().min(1),
  inputArtifact: AgentArtifactSchema,
  outputArtifact: AgentArtifactSchema,
  allowedTools: z.array(z.string().min(1)),
  forbiddenActions: z.array(z.string().min(1)),
});
export type AgentRoleDefinition = z.infer<typeof AgentRoleDefinitionSchema>;

type RoleSpec = Omit<AgentRoleDefinition, "id"> & { id: AgentRoleId };

const defineRole = (spec: RoleSpec): AgentRoleDefinition =>
  AgentRoleDefinitionSchema.parse(spec);

const AGENT_ROLE_SPECS: readonly RoleSpec[] = [
  {
    id: "Scout",
    displayName: "Scout role",
    responsibility:
      "Discover unresolved SonarQube issues for the configured target branch and bind them to the exact base SHA.",
    inputArtifact: "work-item",
    outputArtifact: "work-item",
    allowedTools: ["sonarqube.issues.search", "git.rev_parse"],
    forbiddenActions: ["edit_repository", "publish"],
  },
  {
    id: "Policy",
    displayName: "Policy role",
    responsibility:
      "Apply the deterministic, default-deny repair policy and quarantine anything outside the allowlisted lane.",
    inputArtifact: "work-item",
    outputArtifact: "policy-decision",
    allowedTools: ["policy.evaluate"],
    forbiddenActions: ["edit_repository", "publish", "override_policy"],
  },
  {
    id: "Planner",
    displayName: "Planner role",
    responsibility:
      "Convert an allowed work item into a bounded typed work order with path and diff budgets.",
    inputArtifact: "policy-decision",
    outputArtifact: "work-order",
    allowedTools: ["planner.build_work_order"],
    forbiddenActions: ["edit_repository", "publish"],
  },
  {
    id: "RepairSupervisor",
    displayName: "Repair supervisor role",
    responsibility:
      "Supervise the sandboxed headless Tirion worker inside an isolated worktree and capture an immutable candidate commit.",
    inputArtifact: "work-order",
    outputArtifact: "candidate",
    allowedTools: ["tirion.headless", "git.worktree", "git.diff"],
    forbiddenActions: ["publish", "merge", "access_publisher_secrets"],
  },
  {
    id: "Publisher",
    displayName: "Publisher role",
    responsibility:
      "Reconcile deterministic branch/PR intent and create or finalize the single draft PR. Never merge or push to the base branch.",
    inputArtifact: "publication",
    outputArtifact: "publication",
    allowedTools: ["github.rest", "git.push_candidate"],
    forbiddenActions: ["merge", "push_base_branch", "auto_approve"],
  },
  {
    id: "Verifier",
    displayName: "Verifier role",
    responsibility:
      "Check out the exact candidate in a fresh detached worktree and execute the pinned install, test, and lint commands.",
    inputArtifact: "candidate",
    outputArtifact: "check-receipts",
    allowedTools: ["git.worktree", "process.run_pinned"],
    forbiddenActions: [
      "edit_candidate",
      "publish",
      "choose_arbitrary_commands",
    ],
  },
  {
    id: "SonarVerifier",
    displayName: "Sonar verifier role",
    responsibility:
      "Require exact-head SonarQube analysis matching the candidate SHA, an OK quality gate, and absence of the targeted issue.",
    inputArtifact: "check-receipts",
    outputArtifact: "sonar-evidence",
    allowedTools: ["sonarqube.pr.status", "sonarqube.pr.issues"],
    forbiddenActions: ["edit_repository", "publish", "weaken_quality_gate"],
  },
  {
    id: "Reporter",
    displayName: "Reporter role",
    responsibility:
      "Render an honest morning report from the structured ledger, including failures, quarantines, and recoveries.",
    inputArtifact: "publication",
    outputArtifact: "report",
    allowedTools: ["ledger.read", "report.render"],
    forbiddenActions: ["publish", "edit_repository", "fabricate_evidence"],
  },
];

export const AGENT_ROLES: readonly AgentRoleDefinition[] = Object.freeze(
  AGENT_ROLE_SPECS.map(defineRole),
);

export const roleForNode = (node: string): AgentRoleId => {
  const nodeToRole: Readonly<Record<string, AgentRoleId>> = {
    Scout: "Scout",
    Policy: "Policy",
    Planner: "Planner",
    Repair: "RepairSupervisor",
    PendingPublish: "Publisher",
    Verify: "Verifier",
    SonarGate: "SonarVerifier",
    Finalize: "Publisher",
    Publish: "Publisher",
    Report: "Reporter",
  };
  const role = nodeToRole[node];
  if (role === undefined) {
    throw new Error(`No agent role is registered for node ${node}`);
  }
  return role;
};

/*─────────────────────────────────────────────────────────────────────────────
  Handoff graph
─────────────────────────────────────────────────────────────────────────────*/

export const ALLOWED_HANDOFFS: Readonly<
  Record<AgentRoleId, readonly AgentRoleId[]>
> = Object.freeze({
  Scout: ["Policy", "Reporter"],
  Policy: ["Planner", "Reporter"],
  Planner: ["RepairSupervisor", "Reporter"],
  RepairSupervisor: ["Publisher", "Reporter"],
  Publisher: ["Verifier", "Reporter"],
  Verifier: ["SonarVerifier", "Reporter"],
  SonarVerifier: ["Publisher", "Reporter"],
  Reporter: [],
});

const isAllowedHandoff = (
  fromRole: AgentRoleId,
  toRole: AgentRoleId,
): boolean =>
  (ALLOWED_HANDOFFS[fromRole] as readonly AgentRoleId[]).includes(toRole);

export const assertAllowedHandoff = (
  fromRole: AgentRoleId,
  toRole: AgentRoleId,
): void => {
  if (!isAllowedHandoff(fromRole, toRole)) {
    throw new Error(
      `Handoff from ${fromRole} to ${toRole} is not allowed by the role graph`,
    );
  }
};

/*─────────────────────────────────────────────────────────────────────────────
  Handoff schema & construction
─────────────────────────────────────────────────────────────────────────────*/

export const AgentHandoffSchema = z.strictObject({
  schema: z.literal("nightshift-proof/agent-handoff-v1"),
  handoffId: z.string().regex(/^handoff-[a-f0-9]{64}$/),
  runId: z.string().regex(/^night-[A-Za-z0-9-]+$/),
  workItemId: z.string().regex(/^issue-[a-f0-9]{64}$/),
  stage: z.string().min(1),
  fromRole: AgentRoleIdSchema,
  toRole: AgentRoleIdSchema,
  createdAt: z.iso.datetime({ offset: true }),
  itemStatus: WorkItemStatusSchema,
  candidateSha: gitSha.optional(),
  artifact: AgentArtifactSchema,
  summary: z.string().min(1),
  payload: jsonPayload,
  payloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export type AgentHandoff = z.infer<typeof AgentHandoffSchema>;

export interface CreateAgentHandoffInput {
  runId: string;
  workItemId: string;
  stage: string;
  fromRole: AgentRoleId;
  toRole: AgentRoleId;
  itemStatus: AgentHandoff["itemStatus"];
  candidateSha?: string;
  artifact: AgentArtifact;
  summary: string;
  payload: Record<string, unknown>;
  createdAt?: string;
}

const buildPayloadHash = (payload: unknown): string => digest(payload);

const buildHandoffId = (
  input: Pick<
    CreateAgentHandoffInput,
    "runId" | "workItemId" | "stage" | "fromRole" | "toRole" | "artifact"
  > & { payloadSha256: string },
): string =>
  `handoff-${digest({
    runId: input.runId,
    workItemId: input.workItemId,
    stage: input.stage,
    fromRole: input.fromRole,
    toRole: input.toRole,
    artifact: input.artifact,
    payloadSha256: input.payloadSha256,
  })}`;

export const createAgentHandoff = (
  input: CreateAgentHandoffInput,
): AgentHandoff => {
  assertAllowedHandoff(input.fromRole, input.toRole);

  const payload = jsonPayload.parse(input.payload);
  const payloadSha256 = buildPayloadHash(payload);
  const createdAt = input.createdAt ?? new Date().toISOString();
  const handoffId = buildHandoffId({
    runId: input.runId,
    workItemId: input.workItemId,
    stage: input.stage,
    fromRole: input.fromRole,
    toRole: input.toRole,
    artifact: input.artifact,
    payloadSha256,
  });

  return AgentHandoffSchema.parse({
    schema: "nightshift-proof/agent-handoff-v1",
    handoffId,
    runId: input.runId,
    workItemId: input.workItemId,
    stage: input.stage,
    fromRole: input.fromRole,
    toRole: input.toRole,
    createdAt,
    itemStatus: input.itemStatus,
    ...(input.candidateSha ? { candidateSha: input.candidateSha } : {}),
    artifact: input.artifact,
    summary: input.summary,
    payload,
    payloadSha256,
  });
};
