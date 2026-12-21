import { readFile } from "node:fs/promises";
import { z } from "zod";

// --- atomic value validators ------------------------------------------------

const requiredText = z.string().min(1);
const positiveWhole = z.int().positive();
const oneOrTwoAttempts = z.int().min(1).max(2);
const zeroOrMore = z.int().nonnegative();
const absoluteUrl = z.url();

// --- reusable shape builders ------------------------------------------------

const sharedRepository = z.strictObject({
  owner: requiredText,
  name: requiredText,
  baseBranch: requiredText,
});

const verificationCommand = z.strictObject({
  id: requiredText,
  display: requiredText,
  argv: z.array(requiredText).min(1),
  timeoutSeconds: positiveWhole.max(3600),
});

// --- target configuration (nightshift-proof/target-v1) ----------------------

export const VerificationCommandSchema = verificationCommand;

export const TargetConfigSchema = z.strictObject({
  schema: z.literal("nightshift-proof/target-v1"),
  repository: sharedRepository.extend({ localCheckout: requiredText }),
  sonarqube: z.strictObject({
    organization: requiredText,
    projectKey: requiredText,
    baseUrl: absoluteUrl,
  }),
  verification: z.strictObject({
    install: verificationCommand,
    commands: z.array(verificationCommand).min(1),
  }),
  run: z.strictObject({
    scanIntervalSeconds: positiveWhole,
    durationHours: positiveWhole,
    maxAttemptsPerWorkItem: oneOrTwoAttempts,
    maxNewPullRequests: zeroOrMore,
  }),
});

// --- policy configuration (nightshift-proof/policy-v1) ----------------------

export const PolicyConfigSchema = z.strictObject({
  schema: z.literal("nightshift-proof/policy-v1"),
  policyVersion: requiredText,
  defaultDecision: z.literal("NEEDS_HUMAN"),
  repository: sharedRepository,
  limits: z.strictObject({
    repairConcurrency: z.literal(1),
    maxAttemptsPerWorkItem: oneOrTwoAttempts,
    maxChangedFiles: positiveWhole,
    maxChangedLines: positiveWhole,
    tirionTimeoutSeconds: positiveWhole,
    tirionMaxModelRequests: positiveWhole,
    verificationTimeoutSeconds: positiveWhole,
  }),
  paths: z.strictObject({
    allowed: z.array(requiredText).min(1),
    forbidden: z.array(requiredText),
  }),
  verification: z.strictObject({
    commands: z
      .array(verificationCommand.extend({ required: z.boolean() }))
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
      sonarRuleKey: requiredText,
      enabled: z.boolean(),
      allowedPathPatterns: z.array(requiredText).min(1),
      maxChangedFiles: positiveWhole,
      maxChangedLines: positiveWhole,
      notes: requiredText,
    }),
  ),
  excludedIssues: z
    .array(
      z.strictObject({
        issueKey: requiredText,
        reason: requiredText.max(300),
        pullRequestUrl: absoluteUrl.optional(),
      }),
    )
    .default([]),
});

// --- inferred types ---------------------------------------------------------

export type VerificationCommand = z.infer<typeof VerificationCommandSchema>;
export type TargetConfig = z.infer<typeof TargetConfigSchema>;
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

// --- file loading -----------------------------------------------------------

async function parseConfigFile<T>(
  path: string,
  schema: { parse(value: unknown): T },
): Promise<T> {
  return schema.parse(JSON.parse(await readFile(path, "utf8")));
}

export const loadTargetConfig = (path: string): Promise<TargetConfig> =>
  parseConfigFile(path, TargetConfigSchema);

export const loadPolicyConfig = (path: string): Promise<PolicyConfig> =>
  parseConfigFile(path, PolicyConfigSchema);
