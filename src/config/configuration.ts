import { readFile } from "node:fs/promises";
import { z } from "zod";

export const VerificationCommandSchema = z.strictObject({
  id: z.string().min(1),
  display: z.string().min(1),
  argv: z.array(z.string().min(1)).min(1),
  timeoutSeconds: z.int().positive().max(3600),
});
const repository = z.strictObject({
  owner: z.string().min(1),
  name: z.string().min(1),
  baseBranch: z.string().min(1),
});

export const TargetConfigSchema = z.strictObject({
  schema: z.literal("nightshift-proof/target-v1"),
  repository: repository.extend({ localCheckout: z.string().min(1) }),
  sonarqube: z.strictObject({
    organization: z.string().min(1),
    projectKey: z.string().min(1),
    baseUrl: z.url(),
  }),
  verification: z.strictObject({
    install: VerificationCommandSchema,
    commands: z.array(VerificationCommandSchema).min(1),
  }),
  run: z.strictObject({
    scanIntervalSeconds: z.int().positive(),
    durationHours: z.int().positive(),
    maxAttemptsPerWorkItem: z.int().min(1).max(2),
    maxNewPullRequests: z.int().nonnegative(),
  }),
});

export const PolicyConfigSchema = z.strictObject({
  schema: z.literal("nightshift-proof/policy-v1"),
  policyVersion: z.string().min(1),
  defaultDecision: z.literal("NEEDS_HUMAN"),
  repository,
  limits: z.strictObject({
    repairConcurrency: z.literal(1),
    maxAttemptsPerWorkItem: z.int().min(1).max(2),
    maxChangedFiles: z.int().positive(),
    maxChangedLines: z.int().positive(),
    tirionTimeoutSeconds: z.int().positive(),
    tirionMaxModelRequests: z.int().positive(),
    verificationTimeoutSeconds: z.int().positive(),
  }),
  paths: z.strictObject({
    allowed: z.array(z.string().min(1)).min(1),
    forbidden: z.array(z.string().min(1)),
  }),
  verification: z.strictObject({
    commands: z
      .array(VerificationCommandSchema.extend({ required: z.boolean() }))
      .min(1),
    requireCandidateCommit: z.literal(true),
    requireFreshVerificationWorktree: z.literal(true),
    requireMatchingSonarAnalysisSha: z.literal(true),
    requireTargetIssueResolution: z.literal(true),
    pendingOrUnknownFailsClosed: z.literal(true),
  }),
  publication: z.strictObject({
    draftOnly: z.literal(true),
    allowAutoMerge: z.literal(false),
    allowDirectMainPush: z.literal(false),
    requireEvidenceManifest: z.literal(true),
    requireRemoteReconciliation: z.literal(true),
    singleWriterLease: z.literal(true),
  }),
  rules: z.array(
    z.strictObject({
      sonarRuleKey: z.string().min(1),
      enabled: z.boolean(),
      allowedPathPatterns: z.array(z.string().min(1)).min(1),
      maxChangedFiles: z.int().positive(),
      maxChangedLines: z.int().positive(),
      notes: z.string(),
    }),
  ),
  excludedIssues: z
    .array(
      z.strictObject({
        issueKey: z.string().min(1),
        reason: z.string().min(1).max(300),
        pullRequestUrl: z.url().optional(),
      }),
    )
    .default([]),
});

export type VerificationCommand = z.infer<typeof VerificationCommandSchema>;
export type TargetConfig = z.infer<typeof TargetConfigSchema>;
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

async function load<T>(
  path: string,
  schema: { parse(value: unknown): T },
): Promise<T> {
  return schema.parse(JSON.parse(await readFile(path, "utf8")));
}
export const loadTargetConfig = (path: string): Promise<TargetConfig> =>
  load(path, TargetConfigSchema);
export const loadPolicyConfig = (path: string): Promise<PolicyConfig> =>
  load(path, PolicyConfigSchema);
