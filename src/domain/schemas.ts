import { z } from "zod";

// ===========================================================================
// NightShift Proof domain schemas
// ===========================================================================
//
// Every value crossing the NightShift Proof boundary is validated with a
// strict Zod object so unknown keys are rejected at the gate.
// ---------------------------------------------------------------------------

// --- Shared primitives -----------------------------------------------------

const sha256Digest = z.string().regex(/^[a-f0-9]{64}$/);
const gitCommitSha = z.string().regex(/^[a-f0-9]{40}$/);
const offsetDateTime = z.iso.datetime({ offset: true });
const nightshiftRunId = z.string().regex(/^night-[A-Za-z0-9-]+$/);
const issueRef = z.string().regex(/^issue-[a-f0-9]{64}$/);
const requiredText = z.string().min(1);
const absoluteUrl = z.url();

// --- Source issue (shared by work items and evidence manifests) ------------

const sourceIssue = z.strictObject({
  projectKey: requiredText,
  issueKey: requiredText,
  rule: requiredText,
  component: requiredText,
  message: z.string(),
  severity: requiredText,
  line: z.int().positive().optional(),
  status: requiredText,
  issueUrl: absoluteUrl,
  baseSha: gitCommitSha,
  queriedAt: offsetDateTime,
});

// --- Reusable literal tags -------------------------------------------------

const schemaTag = (value: string) => z.literal(value);

// --- Cross-cutting refinements ---------------------------------------------

function assertCheckConsistency(
  check: z.infer<typeof checkReceiptBody>,
  context: z.RefinementCtx,
): void {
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
}

function assertManifestConsistency(
  manifest: z.infer<typeof evidenceManifestBody>,
  context: z.RefinementCtx,
): void {
  if (manifest.sonarqube.analyzedSha !== manifest.change.candidateSha) {
    context.addIssue({
      code: "custom",
      message: "SonarQube analysis SHA must match candidate SHA",
    });
  }
  for (const check of manifest.checks) {
    if (check.candidateSha !== manifest.change.candidateSha) {
      context.addIssue({
        code: "custom",
        message: `Check ${check.id} SHA must match candidate SHA`,
      });
    }
  }
}

// --- Schemas ---------------------------------------------------------------

export const PolicyDecisionSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/policy-decision-v1"),
  decision: z.enum(["ALLOW", "NEEDS_HUMAN"]),
  reasons: z.array(requiredText),
});

const checkReceiptBody = z.strictObject({
  schema: schemaTag("nightshift-proof/check-receipt-v1"),
  id: requiredText,
  commandDisplay: requiredText,
  argv: z.array(z.string()).min(1),
  candidateSha: gitCommitSha,
  startedAt: offsetDateTime,
  finishedAt: offsetDateTime,
  exitCode: z.int(),
  status: z.enum(["PASSED", "FAILED"]),
  freshWorktree: z.boolean(),
  executor: z.enum(["PROCESS", "TEST_FAKE"]),
  outputSha256: sha256Digest.optional(),
  outputArtifact: requiredText.optional(),
});
export const CheckReceiptSchema = checkReceiptBody.superRefine(
  assertCheckConsistency,
);

export const WorkOrderSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/work-order-v1"),
  workItemId: issueRef,
  idempotencyKey: requiredText,
  source: sourceIssue,
  targetBranch: requiredText,
  allowedPaths: z.array(requiredText).min(1),
  forbiddenPaths: z.array(requiredText),
  acceptanceChecks: z.array(requiredText).min(1),
  maxAttempts: z.int().min(1).max(2),
  maxChangedFiles: z.int().positive(),
  maxChangedLines: z.int().positive(),
  timeoutSeconds: z.int().positive(),
  maxModelRequests: z.int().positive(),
  stopOnAmbiguity: z.literal(true),
});

export const PublicationSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/publication-v1"),
  kind: z.literal("draft_pull_request"),
  idempotencyKey: requiredText,
  id: requiredText,
  url: absoluteUrl,
  draft: z.literal(true),
  receiptKind: z.enum(["REAL", "TEST_FAKE"]),
});

export const SonarEvidenceSchema = z.strictObject({
  analysisId: requiredText,
  analyzedSha: gitCommitSha,
  qualityGate: z.enum(["OK", "ERROR", "PENDING", "UNKNOWN"]),
  targetIssuePatched: z.boolean(),
  projectUrl: absoluteUrl,
});

export const RecoveryReceiptSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/recovery-v1"),
  runId: nightshiftRunId,
  workItemId: issueRef,
  previousCheckpointId: requiredText,
  resumedNode: requiredText,
  completedNodesNotRepeated: z.array(z.string()),
  reusedCandidateSha: gitCommitSha.optional(),
  duplicateEffectCheck: z.enum(["VERIFIED", "NOT_APPLICABLE", "FAILED"]),
  status: requiredText,
});

const evidenceManifestBody = z.strictObject({
  schema: schemaTag("nightshift-proof/evidence-v1"),
  runId: nightshiftRunId,
  workItemId: issueRef,
  workflowVersion: requiredText,
  source: sourceIssue,
  change: z.strictObject({
    candidateSha: gitCommitSha,
    diffSha256: sha256Digest,
    files: z.array(z.string()),
    additions: z.int().nonnegative(),
    deletions: z.int().nonnegative(),
  }),
  tirion: z.strictObject({
    sessionId: requiredText,
    exitCode: z.int(),
    outcome: requiredText,
    resultArtifact: requiredText,
  }),
  checks: z.array(checkReceiptBody).min(1),
  sonarqube: SonarEvidenceSchema,
  recovery: z.array(RecoveryReceiptSchema),
  publication: PublicationSchema.optional(),
  limitations: z.array(z.string()),
});
export const EvidenceManifestSchema = evidenceManifestBody.superRefine(
  assertManifestConsistency,
);

export const WorkItemSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/work-item-v1"),
  runId: nightshiftRunId,
  workItemId: issueRef,
  source: sourceIssue,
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
  candidateSha: gitCommitSha.optional(),
  checks: z.array(checkReceiptBody),
  sonar: SonarEvidenceSchema.optional(),
  publication: PublicationSchema.optional(),
  reasons: z.array(z.string()),
});

export const RunSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/run-v1"),
  runId: nightshiftRunId,
  workflowVersion: requiredText,
  status: z.enum(["RUNNING", "COMPLETED", "FAILED"]),
  startedAt: offsetDateTime,
  endedAt: offsetDateTime.optional(),
});

export const LedgerEventSchema = z.strictObject({
  schema: schemaTag("nightshift-proof/ledger-event-v1"),
  sequence: z.int().positive(),
  timestamp: offsetDateTime,
  runId: nightshiftRunId,
  workItemId: issueRef.optional(),
  type: requiredText,
  message: requiredText,
  payload: z.record(z.string(), z.json()),
  payloadSha256: sha256Digest,
  previousEventHash: sha256Digest,
  eventHash: sha256Digest,
});

// --- Inferred types --------------------------------------------------------

export type SourceIssue = z.infer<typeof sourceIssue>;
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
