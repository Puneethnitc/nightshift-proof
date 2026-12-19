import { z } from "zod";

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const gitSha = z.string().regex(/^[a-f0-9]{40}$/);
const timestamp = z.iso.datetime({ offset: true });
const runId = z.string().regex(/^night-[A-Za-z0-9-]+$/);
const workItemId = z.string().regex(/^issue-[a-f0-9]{64}$/);
const source = z.strictObject({
  projectKey: z.string().min(1),
  issueKey: z.string().min(1),
  rule: z.string().min(1),
  component: z.string().min(1),
  message: z.string(),
  severity: z.string().min(1),
  line: z.int().positive().optional(),
  status: z.string().min(1),
  issueUrl: z.url(),
  baseSha: gitSha,
  queriedAt: timestamp,
});
export const PolicyDecisionSchema = z.strictObject({
  schema: z.literal("nightshift-proof/policy-decision-v1"),
  decision: z.enum(["ALLOW", "NEEDS_HUMAN"]),
  reasons: z.array(z.string().min(1)),
});
export const CheckReceiptSchema = z
  .strictObject({
    schema: z.literal("nightshift-proof/check-receipt-v1"),
    id: z.string().min(1),
    commandDisplay: z.string().min(1),
    argv: z.array(z.string()).min(1),
    candidateSha: gitSha,
    startedAt: timestamp,
    finishedAt: timestamp,
    exitCode: z.int(),
    status: z.enum(["PASSED", "FAILED"]),
    freshWorktree: z.boolean(),
    executor: z.enum(["PROCESS", "TEST_FAKE"]),
    outputSha256: sha256.optional(),
    outputArtifact: z.string().min(1).optional(),
  })
  .superRefine((check, context) => {
    if (check.status === "PASSED" && check.exitCode !== 0) {
      context.addIssue({
        code: "custom",
        message: "A nonzero process exit cannot pass",
      });
    }
    if (
      check.executor === "PROCESS" &&
      (!check.outputSha256 || !check.outputArtifact)
    ) {
      context.addIssue({
        code: "custom",
        message: "Process checks require a hashed output artifact",
      });
    }
  });
export const WorkOrderSchema = z.strictObject({
  schema: z.literal("nightshift-proof/work-order-v1"),
  workItemId,
  idempotencyKey: z.string().min(1),
  source,
  targetBranch: z.string().min(1),
  allowedPaths: z.array(z.string().min(1)).min(1),
  forbiddenPaths: z.array(z.string().min(1)),
  acceptanceChecks: z.array(z.string().min(1)).min(1),
  maxAttempts: z.int().min(1).max(2),
  maxChangedFiles: z.int().positive(),
  maxChangedLines: z.int().positive(),
  timeoutSeconds: z.int().positive(),
  maxModelRequests: z.int().positive(),
  stopOnAmbiguity: z.literal(true),
});
export const PublicationSchema = z.strictObject({
  schema: z.literal("nightshift-proof/publication-v1"),
  kind: z.literal("draft_pull_request"),
  idempotencyKey: z.string().min(1),
  id: z.string().min(1),
  url: z.url(),
  draft: z.literal(true),
  receiptKind: z.enum(["REAL", "TEST_FAKE"]),
});
export const SonarEvidenceSchema = z.strictObject({
  analysisId: z.string().min(1),
  analyzedSha: gitSha,
  qualityGate: z.enum(["OK", "ERROR", "PENDING", "UNKNOWN"]),
  targetIssuePatched: z.boolean(),
  projectUrl: z.url(),
});
export const RecoveryReceiptSchema = z.strictObject({
  schema: z.literal("nightshift-proof/recovery-v1"),
  runId,
  workItemId,
  previousCheckpointId: z.string().min(1),
  resumedNode: z.string().min(1),
  completedNodesNotRepeated: z.array(z.string()),
  reusedCandidateSha: gitSha.optional(),
  duplicateEffectCheck: z.enum(["VERIFIED", "NOT_APPLICABLE", "FAILED"]),
  status: z.string().min(1),
});
export const EvidenceManifestSchema = z
  .strictObject({
    schema: z.literal("nightshift-proof/evidence-v1"),
    runId,
    workItemId,
    workflowVersion: z.string().min(1),
    source,
    change: z.strictObject({
      candidateSha: gitSha,
      diffSha256: sha256,
      files: z.array(z.string()),
      additions: z.int().nonnegative(),
      deletions: z.int().nonnegative(),
    }),
    tirion: z.strictObject({
      sessionId: z.string().min(1),
      exitCode: z.int(),
      outcome: z.string().min(1),
      resultArtifact: z.string().min(1),
    }),
    checks: z.array(CheckReceiptSchema).min(1),
    sonarqube: SonarEvidenceSchema,
    recovery: z.array(RecoveryReceiptSchema),
    publication: PublicationSchema.optional(),
    limitations: z.array(z.string()),
  })
  .superRefine((manifest, context) => {
    if (manifest.sonarqube.analyzedSha !== manifest.change.candidateSha)
      context.addIssue({
        code: "custom",
        message: "SonarQube analysis SHA must match candidate SHA",
      });
    for (const check of manifest.checks)
      if (check.candidateSha !== manifest.change.candidateSha)
        context.addIssue({
          code: "custom",
          message: `Check ${check.id} SHA must match candidate SHA`,
        });
  });
export const WorkItemSchema = z.strictObject({
  schema: z.literal("nightshift-proof/work-item-v1"),
  runId,
  workItemId,
  source,
  status: z.enum([
    "DISCOVERED",
    "PLANNED",
    "REPAIRING",
    "VERIFYING",
    "READY_TO_PUBLISH",
    "PUBLISHED",
    "FAILED",
    "QUARANTINED",
    "SKIPPED",
  ]),
  policyDecision: PolicyDecisionSchema.optional(),
  workOrder: WorkOrderSchema.optional(),
  candidateSha: gitSha.optional(),
  checks: z.array(CheckReceiptSchema),
  sonar: SonarEvidenceSchema.optional(),
  publication: PublicationSchema.optional(),
  reasons: z.array(z.string()),
});
export const RunSchema = z.strictObject({
  schema: z.literal("nightshift-proof/run-v1"),
  runId,
  workflowVersion: z.string().min(1),
  status: z.enum(["RUNNING", "COMPLETED", "FAILED"]),
  startedAt: timestamp,
  endedAt: timestamp.optional(),
});
export const LedgerEventSchema = z.strictObject({
  schema: z.literal("nightshift-proof/ledger-event-v1"),
  sequence: z.int().positive(),
  timestamp,
  runId,
  workItemId: workItemId.optional(),
  type: z.string().min(1),
  message: z.string().min(1),
  payload: z.record(z.string(), z.json()),
  payloadSha256: sha256,
  previousEventHash: sha256,
  eventHash: sha256,
});
export type SourceIssue = z.infer<typeof source>;
export type Run = z.infer<typeof RunSchema>;
export type WorkItem = z.infer<typeof WorkItemSchema>;
export type WorkOrder = z.infer<typeof WorkOrderSchema>;
export type PolicyDecision = z.infer<typeof PolicyDecisionSchema>;
export type CheckReceipt = z.infer<typeof CheckReceiptSchema>;
export type SonarEvidence = z.infer<typeof SonarEvidenceSchema>;
export type EvidenceManifest = z.infer<typeof EvidenceManifestSchema>;
export type RecoveryReceipt = z.infer<typeof RecoveryReceiptSchema>;
export type Publication = z.infer<typeof PublicationSchema>;
export type LedgerEvent = z.infer<typeof LedgerEventSchema>;
