import { z } from "zod";
import { WorkItemSchema } from "../domain/schemas.js";

// --- Shared leaf validators ---------------------------------------------

const sha40 = z.string().regex(/^[a-f0-9]{40}$/);
const isoMoment = z.iso.datetime({ offset: true });
const nightshiftRunId = z.string().regex(/^night-[A-Za-z0-9-]+$/);
const issueRef = z.string().regex(/^issue-[a-f0-9]{64}$/);
const nonEmptyLabel = z.string().min(1);
const nonNegativeCount = z.int().nonnegative();
const positiveCount = z.int().positive();
const absoluteUrl = z.url();

// --- Watched item status -------------------------------------------------

export const WatchItemStatusSchema = z.enum([
  "NEEDS_HUMAN",
  "QUEUED",
  "RUNNING",
  "PUBLISHED",
  "FAILED",
  "QUARANTINED",
  "SKIPPED",
]);
export type WatchItemStatus = z.infer<typeof WatchItemStatusSchema>;

// --- Watched item summary ------------------------------------------------

const summaryFields = {
  workItemId: issueRef,
  issueKey: nonEmptyLabel,
  issueUrl: absoluteUrl,
  rule: nonEmptyLabel,
  component: nonEmptyLabel,
  line: positiveCount.optional(),
  baseSha: sha40,
  status: WatchItemStatusSchema,
  attempts: nonNegativeCount,
  reason: nonEmptyLabel,
  lastSeenAt: isoMoment,
  candidateSha: sha40.optional(),
  publicationId: nonEmptyLabel.optional(),
  publicationUrl: absoluteUrl.optional(),
} as const;

export const WatchItemSummarySchema = z.strictObject(summaryFields);
export type WatchItemSummary = z.infer<typeof WatchItemSummarySchema>;

// --- In-flight layout attempt --------------------------------------------

export const ActiveAttemptSchema = z.strictObject({
  layoutRunId: nightshiftRunId,
  workItemId: issueRef,
  attemptNumber: positiveCount,
  startedAt: isoMoment,
  item: WorkItemSchema,
});
export type ActiveAttempt = z.infer<typeof ActiveAttemptSchema>;

// --- Top-level watch state -----------------------------------------------

const watchStateCore = {
  schema: z.literal("nightshift-proof/watch-v1"),
  runId: nightshiftRunId,
  status: z.enum(["RUNNING", "COMPLETED", "FAILED"]),
  startedAt: isoMoment,
  durationSeconds: positiveCount,
  scanIntervalSeconds: positiveCount,
  heartbeatIntervalSeconds: positiveCount,
  maxNewPullRequests: nonNegativeCount,
  scans: nonNegativeCount,
  scanFailures: nonNegativeCount,
  publishedPullRequests: nonNegativeCount,
  nextScanAt: isoMoment,
  activeAttempt: ActiveAttemptSchema.optional(),
  items: z.record(z.string(), WatchItemSummarySchema),
  metadata: z.record(z.string(), z.json()).default({}),
};

const watchStateStamps = {
  endedAt: isoMoment.optional(),
  lastScanAt: isoMoment.optional(),
  lastHeartbeatAt: isoMoment.optional(),
};

export const WatchStateSchema = z.strictObject({
  ...watchStateCore,
  ...watchStateStamps,
});
export type WatchState = z.infer<typeof WatchStateSchema>;

// --- Parsing -------------------------------------------------------------

export function parseWatchState(value: unknown): WatchState {
  return WatchStateSchema.parse(value);
}
