import { z } from "zod";
import { WorkItemSchema } from "../domain/schemas.js";

const gitSha = z.string().regex(/^[a-f0-9]{40}$/);
const timestamp = z.iso.datetime({ offset: true });
const runId = z.string().regex(/^night-[A-Za-z0-9-]+$/);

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

export const WatchItemSummarySchema = z.strictObject({
  workItemId: z.string().regex(/^issue-[a-f0-9]{64}$/),
  issueKey: z.string().min(1),
  issueUrl: z.url(),
  rule: z.string().min(1),
  component: z.string().min(1),
  line: z.int().positive().optional(),
  baseSha: gitSha,
  status: WatchItemStatusSchema,
  attempts: z.int().nonnegative(),
  reason: z.string().min(1),
  lastSeenAt: timestamp,
  candidateSha: gitSha.optional(),
  publicationId: z.string().min(1).optional(),
  publicationUrl: z.url().optional(),
});
export type WatchItemSummary = z.infer<typeof WatchItemSummarySchema>;

export const ActiveAttemptSchema = z.strictObject({
  layoutRunId: runId,
  workItemId: z.string().regex(/^issue-[a-f0-9]{64}$/),
  attemptNumber: z.int().positive(),
  startedAt: timestamp,
  item: WorkItemSchema,
});
export type ActiveAttempt = z.infer<typeof ActiveAttemptSchema>;

export const WatchStateSchema = z.strictObject({
  schema: z.literal("nightshift-proof/watch-v1"),
  runId,
  status: z.enum(["RUNNING", "COMPLETED", "FAILED"]),
  startedAt: timestamp,
  endedAt: timestamp.optional(),
  durationSeconds: z.int().positive(),
  scanIntervalSeconds: z.int().positive(),
  heartbeatIntervalSeconds: z.int().positive(),
  maxNewPullRequests: z.int().nonnegative(),
  scans: z.int().nonnegative(),
  scanFailures: z.int().nonnegative(),
  publishedPullRequests: z.int().nonnegative(),
  nextScanAt: timestamp,
  lastScanAt: timestamp.optional(),
  lastHeartbeatAt: timestamp.optional(),
  activeAttempt: ActiveAttemptSchema.optional(),
  items: z.record(z.string(), WatchItemSummarySchema),
  metadata: z.record(z.string(), z.json()).default({}),
});
export type WatchState = z.infer<typeof WatchStateSchema>;

export function parseWatchState(value: unknown): WatchState {
  return WatchStateSchema.parse(value);
}
