import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  RecoveryReceiptSchema,
  RunSchema,
  WorkItemSchema,
  type CheckReceipt,
  type LedgerEvent,
  type Publication,
  type Run,
  type SonarEvidence,
  type WorkItem,
} from "../domain/schemas.js";
import { digest } from "../domain/identity.js";
import { HashLinkedLedger } from "../evidence/ledger.js";
import { renderMarkdownReport } from "../reporting/markdown.js";
import {
  atomicWrite,
  CheckpointStore,
  FileSingleWriterLease,
  runLayout,
  type CheckpointEnvelope,
} from "../state/store.js";
import type {
  PolicyAdapter,
  ProductionAdapters,
} from "../workflow/adapters.js";
import { redactSecrets } from "../workflow/github-publisher.js";
import type { WorkflowResult } from "../workflow/runner.js";
import { NightShiftOmegaRunner } from "../workflow/runner.js";
import { PRODUCTION_WORKFLOW_VERSION } from "../workflow/production.js";
import {
  parseWatchState,
  type ActiveAttempt,
  type WatchItemSummary,
  type WatchState,
} from "./state.js";

export interface WatchDiscovery {
  discoverAll(run: Run): Promise<WorkItem[]>;
}

export interface WatchRuntime {
  readonly adapters: ProductionAdapters;
  readonly scout: WatchDiscovery;
  readonly policy: PolicyAdapter;
}

export interface WatchOptions {
  readonly stateDir: string;
  readonly runtime: WatchRuntime;
  readonly runId?: string;
  readonly startedAt?: string;
  readonly durationSeconds: number;
  readonly scanIntervalSeconds: number;
  readonly heartbeatIntervalSeconds?: number;
  readonly maxNewPullRequests: number;
  readonly maxAttemptsPerWorkItem: number;
  readonly metadata?: Record<string, unknown>;
  readonly secrets?: readonly string[];
  readonly leaseTtlMs?: number;
  readonly now?: () => Date;
  readonly monotonicNowMs?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly log?: (record: Record<string, unknown>) => void;
}

export interface WatchSummary {
  readonly schema: "nightshift-proof/summary-v1";
  readonly runId: string;
  readonly status: WatchState["status"];
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly scans: number;
  readonly scanFailures: number;
  readonly publishedPullRequests: number;
  readonly heartbeats: number;
  readonly handoffs: number;
  readonly recoveries: number;
  readonly items: ReadonlyArray<{
    workItemId: string;
    issueKey: string;
    issueUrl: string;
    rule: string;
    component: string;
    status: string;
    attempts: number;
    reason: string;
    candidateSha?: string;
    publicationId?: string;
    publicationUrl?: string;
  }>;
  readonly ledgerEvents: number;
  readonly ledgerHead: string;
  readonly monotonicElapsedMs?: number;
  readonly wallElapsedMs?: number;
  readonly modelUsage: "UNKNOWN";
  readonly metadata: WatchState["metadata"];
  readonly limitations: readonly string[];
}

export interface WatchResult {
  readonly state: WatchState;
  readonly summary: WatchSummary;
  readonly report: string;
}

interface BranchPublicationSnapshot {
  branch: string;
  allOnBranch: number;
  marked: Array<{
    id: string;
    url: string;
    draft: boolean;
    headSha: string;
  }>;
}

interface BranchPublisherInspector {
  inspectPublication(item: WorkItem): Promise<BranchPublicationSnapshot>;
}

interface AttemptResumeInfo {
  readonly envelope?: CheckpointEnvelope;
  readonly previousCheckpointId: string;
  readonly resumedNode: string;
  readonly completedNodes: readonly string[];
  readonly item?: WorkItem;
}

function publisherSupportsInspection(
  adapters: ProductionAdapters,
): adapters is ProductionAdapters & {
  publisher: ProductionAdapters["publisher"] & BranchPublisherInspector;
} {
  return (
    typeof (adapters.publisher as Partial<BranchPublisherInspector>)
      .inspectPublication === "function"
  );
}

type LedgerPayload = LedgerEvent["payload"];

function deepCloneJson(value: unknown): LedgerPayload {
  return JSON.parse(JSON.stringify(value)) as LedgerPayload;
}

function statusEventPayload(
  item: WorkItem,
  status: WorkItem["status"],
  reason: string,
  extra: Record<string, unknown> = {},
): LedgerPayload {
  return JSON.parse(
    JSON.stringify({
      status,
      reason,
      url: item.publication?.url ?? null,
      issueKey: item.source.issueKey,
      issueUrl: item.source.issueUrl,
      rule: item.source.rule,
      component: item.source.component,
      baseSha: item.source.baseSha,
      ...(item.candidateSha ? { candidateSha: item.candidateSha } : {}),
      ...(item.publication
        ? {
            publicationId: item.publication.id,
            publicationDraft: item.publication.draft,
          }
        : {}),
      ...(item.sonar
        ? {
            sonarAnalysisId: item.sonar.analysisId,
            sonarAnalyzedSha: item.sonar.analyzedSha,
            sonarQualityGate: item.sonar.qualityGate,
            sonarTargetIssuePatched: item.sonar.targetIssuePatched,
            sonarProjectUrl: item.sonar.projectUrl,
          }
        : {}),
      checks: item.checks.map((check) => ({
        id: check.id,
        status: check.status,
        exitCode: check.exitCode,
        freshWorktree: check.freshWorktree,
        candidateSha: check.candidateSha,
      })),
      ...extra,
    }),
  ) as LedgerPayload;
}

function buildItemSummary(
  item: WorkItem,
  status: WatchItemSummary["status"],
  reason: string,
  seenAt: string,
  attempts = 0,
): WatchItemSummary {
  return {
    workItemId: item.workItemId,
    issueKey: item.source.issueKey,
    issueUrl: item.source.issueUrl,
    rule: item.source.rule,
    component: item.source.component,
    ...(item.source.line ? { line: item.source.line } : {}),
    baseSha: item.source.baseSha,
    status,
    attempts,
    reason,
    lastSeenAt: seenAt,
  };
}

function extractItemFromStepOutput(step: unknown): WorkItem | undefined {
  if (typeof step !== "object" || step === null) return undefined;
  const output = (step as { output?: unknown }).output;
  if (typeof output !== "object" || output === null) return undefined;
  const content =
    "content" in output ? (output as { content?: unknown }).content : output;
  if (typeof content !== "object" || content === null) return undefined;
  const item = (content as { item?: unknown }).item;
  const parsed = WorkItemSchema.safeParse(item);
  return parsed.success ? parsed.data : undefined;
}

function resumeInfoFromEnvelope(
  envelope: CheckpointEnvelope,
): AttemptResumeInfo {
  const item = envelope.previousSteps
    .map(extractItemFromStepOutput)
    .findLast((candidate) => candidate !== undefined);
  return {
    envelope,
    previousCheckpointId: envelope.checkpoint.id,
    resumedNode: envelope.checkpoint.nextNodeIds[0] ?? "UNKNOWN",
    completedNodes: envelope.checkpoint.completedNodeIds,
    ...(item ? { item } : {}),
  };
}

const defaultSleepFn = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class NightShiftWatchRunner {
  private readonly stateDir: string;
  private readonly runtime: WatchRuntime;
  private readonly now: () => Date;
  private readonly monotonicNowMs: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: (record: Record<string, unknown>) => void;
  private readonly secrets: readonly string[];
  private readonly leaseTtlMs: number;
  private stage = "initializing";
  private heartbeatError: unknown;
  private heartbeatCount = 0;

  constructor(private readonly options: WatchOptions) {
    if (
      !Number.isInteger(options.durationSeconds) ||
      options.durationSeconds < 1
    ) {
      throw new TypeError("durationSeconds must be a positive integer");
    }
    if (
      !Number.isInteger(options.scanIntervalSeconds) ||
      options.scanIntervalSeconds < 1
    ) {
      throw new TypeError("scanIntervalSeconds must be a positive integer");
    }
    if (
      options.heartbeatIntervalSeconds !== undefined &&
      (!Number.isInteger(options.heartbeatIntervalSeconds) ||
        options.heartbeatIntervalSeconds < 1)
    ) {
      throw new TypeError(
        "heartbeatIntervalSeconds must be a positive integer",
      );
    }
    this.stateDir = options.stateDir;
    this.runtime = options.runtime;
    this.now = options.now ?? (() => new Date());
    this.monotonicNowMs = options.monotonicNowMs ?? (() => performance.now());
    this.sleep = options.sleep ?? defaultSleepFn;
    this.log = options.log ?? (() => undefined);
    this.secrets = options.secrets ?? [];
    this.leaseTtlMs = options.leaseTtlMs ?? 120_000;
  }

  private buildRunFromState(state: WatchState): Run {
    const parsed = RunSchema.parse({
      schema: "nightshift-proof/run-v1",
      runId: state.runId,
      workflowVersion: PRODUCTION_WORKFLOW_VERSION,
      status: state.status === "COMPLETED" ? "COMPLETED" : "RUNNING",
      startedAt: state.startedAt,
      ...(state.endedAt ? { endedAt: state.endedAt } : {}),
    });
    return parsed;
  }

  private readDurableState(runId: string): Promise<WatchState> {
    const layout = runLayout(this.stateDir, runId);
    return readFile(join(layout.run, "watch.json"), "utf8").then((raw) =>
      parseWatchState(JSON.parse(raw)),
    );
  }

  private persistState(
    state: WatchState,
    layout: ReturnType<typeof runLayout>,
  ): Promise<void> {
    // Validate before persisting so corrupted state can never be written.
    parseWatchState(state);
    return atomicWrite(
      join(layout.run, "watch.json"),
      `${JSON.stringify(state, null, 2)}\n`,
    );
  }

  private redactReason(reason: string): string {
    return redactSecrets(reason, this.secrets).slice(0, 500);
  }

  private emitLog(record: Record<string, unknown>): void {
    try {
      this.log({
        timestamp: this.now().toISOString(),
        ...record,
      });
    } catch {
      // Logging must never change workflow safety or outcomes.
    }
  }

  private persistRunFile(
    layout: ReturnType<typeof runLayout>,
    run: Run,
  ): Promise<void> {
    return atomicWrite(
      layout.runFile,
      `${JSON.stringify(RunSchema.parse(run), null, 2)}\n`,
    );
  }

  private startHeartbeatMonitor(
    state: WatchState,
    layout: ReturnType<typeof runLayout>,
    ledger: HashLinkedLedger,
    processMonoOrigin: number,
  ): Promise<() => void> {
    const intervalSeconds =
      state.heartbeatIntervalSeconds > 0 ? state.heartbeatIntervalSeconds : 60;
    const timer = setInterval(() => {
      const stamp = this.now();
      const iso = stamp.toISOString();
      const active = state.activeAttempt;
      const queue = Object.values(state.items).filter((item) =>
        ["QUEUED", "RUNNING"].includes(item.status),
      ).length;
      state.lastHeartbeatAt = iso;
      const payload = {
        heartbeat: true,
        notWork: true,
        stage: this.stage,
        elapsedMonotonicMs: Math.round(
          this.monotonicNowMs() - processMonoOrigin,
        ),
        scans: state.scans,
        scanFailures: state.scanFailures,
        publishedPullRequests: state.publishedPullRequests,
        nextScanAt: state.nextScanAt,
        queueCount: queue,
        activeAttempt: active?.workItemId ?? null,
      };
      this.heartbeatCount += 1;
      void ledger
        .append({
          timestamp: iso,
          runId: state.runId,
          type: "heartbeat",
          message: `Heartbeat (${this.stage}); heartbeat is liveness, not work`,
          payload,
          idempotencyKey: `heartbeat/${state.runId}/${iso}/${this.heartbeatCount}`,
        })
        .catch((error: unknown) => {
          if (this.heartbeatError === undefined) this.heartbeatError = error;
        });
    }, intervalSeconds * 1000);
    timer.unref?.();
    return Promise.resolve(() => clearInterval(timer));
  }

  private async appendStatusEvent(
    ledger: HashLinkedLedger,
    runId: string,
    item: WorkItem,
    status: WorkItem["status"],
    reason: string,
    idempotencyKey: string,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    const safeReason = this.redactReason(reason);
    await ledger.append({
      timestamp: this.now().toISOString(),
      runId,
      workItemId: item.workItemId,
      type: "work_item.status",
      message: `${item.source.issueKey}: ${status} — ${safeReason}`,
      payload: statusEventPayload(item, status, safeReason, extra),
      idempotencyKey,
    });
  }

  private async executeAttemptOnce(
    state: WatchState,
    ledger: HashLinkedLedger,
    attempt: ActiveAttempt,
    preferResume: boolean,
  ): Promise<WorkflowResult> {
    const run = RunSchema.parse({
      schema: "nightshift-proof/run-v1",
      runId: state.runId,
      workflowVersion: PRODUCTION_WORKFLOW_VERSION,
      status: "RUNNING",
      startedAt: attempt.startedAt,
    });
    const selectedItem = WorkItemSchema.parse(attempt.item);
    const adapters: ProductionAdapters = {
      ...this.runtime.adapters,
      scout: {
        discover: async () => structuredClone(selectedItem),
      },
    };
    const layout = runLayout(this.stateDir, state.runId);
    const runner = new NightShiftOmegaRunner({
      stateDir: this.stateDir,
      run,
      adapters,
      workflow: "production",
      layoutRunId: attempt.layoutRunId,
      ledgerPath: layout.events,
      leaseTtlMs: Math.min(this.leaseTtlMs, 30_000),
    });
    if (preferResume && (await runner.hasCheckpoint())) {
      return runner.resume();
    }
    return runner.run();
  }

  private async inspectPublisherSafely(
    item: WorkItem | undefined,
  ): Promise<BranchPublicationSnapshot | undefined> {
    if (!item || !publisherSupportsInspection(this.runtime.adapters)) {
      return undefined;
    }
    try {
      return await this.runtime.adapters.publisher.inspectPublication(item);
    } catch {
      return undefined;
    }
  }

  private async loadAttemptResumeInfo(
    layoutRunId: string,
  ): Promise<AttemptResumeInfo> {
    const attemptLayout = runLayout(this.stateDir, layoutRunId);
    const store = new CheckpointStore(
      attemptLayout.checkpoint,
      attemptLayout.history,
    );
    try {
      const envelope = await store.load();
      return resumeInfoFromEnvelope(envelope);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return {
          previousCheckpointId: "NONE",
          resumedNode: "Scout",
          completedNodes: [],
        };
      }
      throw error;
    }
  }

  private async recordRecoveryEvent(
    state: WatchState,
    ledger: HashLinkedLedger,
    input: {
      attempt: ActiveAttempt;
      info: AttemptResumeInfo;
      status: string;
      duplicateEffectCheck: "VERIFIED" | "NOT_APPLICABLE" | "FAILED";
      reusedCandidateSha?: string;
      before?: BranchPublicationSnapshot | undefined;
      after?: BranchPublicationSnapshot | undefined;
      idempotencyKey: string;
    },
  ): Promise<void> {
    const receipt = RecoveryReceiptSchema.parse({
      schema: "nightshift-proof/recovery-v1",
      runId: state.runId,
      workItemId: input.attempt.workItemId,
      previousCheckpointId: input.info.previousCheckpointId,
      resumedNode: input.info.resumedNode,
      completedNodesNotRepeated: [...input.info.completedNodes],
      ...(input.reusedCandidateSha
        ? { reusedCandidateSha: input.reusedCandidateSha }
        : {}),
      duplicateEffectCheck: input.duplicateEffectCheck,
      status: input.status,
    });
    await ledger.append({
      timestamp: this.now().toISOString(),
      runId: state.runId,
      workItemId: input.attempt.workItemId,
      type: "recovery",
      message: `Recovery ${input.status}: resume ${receipt.resumedNode}; duplicate-effect ${receipt.duplicateEffectCheck}`,
      payload: deepCloneJson({
        receipt,
        leaseState: "STALE_LEASE_RECOVERED",
        previousAttemptLayout: input.attempt.layoutRunId,
        ...(input.before
          ? {
              remoteBefore: {
                branch: input.before.branch,
                allOnBranch: input.before.allOnBranch,
                marked: input.before.marked,
              },
            }
          : {}),
        ...(input.after
          ? {
              remoteAfter: {
                branch: input.after.branch,
                allOnBranch: input.after.allOnBranch,
                marked: input.after.marked,
              },
            }
          : {}),
      }),
      idempotencyKey: input.idempotencyKey,
    });
  }

  private applyOutcomeToSummary(
    state: WatchState,
    attempt: ActiveAttempt,
    result: WorkflowResult,
  ): WatchItemSummary {
    const summary = state.items[attempt.workItemId];
    if (!summary) throw new Error("Active attempt has no queue summary");
    const item = result.context.item;
    const nowIso = this.now().toISOString();
    if (!item) {
      summary.status = "FAILED";
      summary.reason = `Attempt produced no work item (${result.omega.status})`;
      summary.lastSeenAt = nowIso;
      return summary;
    }
    const wasPublished = summary.status === "PUBLISHED";
    summary.candidateSha = item.candidateSha ?? summary.candidateSha;
    summary.lastSeenAt = nowIso;
    if (item.status === "PUBLISHED" && item.publication) {
      summary.status = "PUBLISHED";
      summary.reason = item.reasons.at(-1) ?? "Eligible draft PR reconciled";
      summary.publicationId = item.publication.id;
      summary.publicationUrl = item.publication.url;
      if (!wasPublished) state.publishedPullRequests += 1;
    } else if (item.status === "FAILED") {
      summary.status = "FAILED";
      summary.reason = item.reasons.at(-1) ?? "Workflow failed";
    } else if (item.status === "QUARANTINED") {
      summary.status = "QUARANTINED";
      summary.reason = item.reasons.at(-1) ?? "Workflow quarantined the item";
    } else {
      summary.status = "QUEUED";
      summary.reason = `Attempt ended in ${item.status}; eligible for policy-bounded follow-up`;
    }
    return summary;
  }

  private async concludeAttempt(
    state: WatchState,
    ledger: HashLinkedLedger,
    layout: ReturnType<typeof runLayout>,
    attempt: ActiveAttempt,
    result: WorkflowResult | undefined,
    failureReason: string | undefined,
  ): Promise<WatchItemSummary> {
    const summary = state.items[attempt.workItemId];
    if (!summary) throw new Error("Active attempt has no queue summary");
    if (result) {
      this.applyOutcomeToSummary(state, attempt, result);
    } else {
      summary.status = "FAILED";
      summary.reason = this.redactReason(
        failureReason ?? "Attempt failed unexpectedly",
      );
      summary.lastSeenAt = this.now().toISOString();
      const item = WorkItemSchema.parse({
        ...attempt.item,
        workItemId: attempt.workItemId,
        status: "FAILED",
        reasons: [summary.reason],
      });
      await this.appendStatusEvent(
        ledger,
        state.runId,
        item,
        "FAILED",
        summary.reason,
        `watch/attempt-failed/${attempt.layoutRunId}`,
      );
    }
    state.activeAttempt = undefined;
    await this.persistState(state, layout);
    await ledger.append({
      timestamp: this.now().toISOString(),
      runId: state.runId,
      workItemId: attempt.workItemId,
      type: "attempt.completed",
      message: `Attempt ${attempt.attemptNumber} ended: ${summary.status} — ${summary.reason}`,
      payload: {
        layoutRunId: attempt.layoutRunId,
        attemptNumber: attempt.attemptNumber,
        status: summary.status,
        reason: this.redactReason(summary.reason),
        ...(summary.candidateSha ? { candidateSha: summary.candidateSha } : {}),
        ...(summary.publicationId
          ? { publicationId: summary.publicationId }
          : {}),
        ...(summary.publicationUrl
          ? { publicationUrl: summary.publicationUrl }
          : {}),
      },
      idempotencyKey: `watch/attempt-completed/${attempt.layoutRunId}`,
    });
    return summary;
  }

  private async recoverActiveAttempt(
    state: WatchState,
    ledger: HashLinkedLedger,
    layout: ReturnType<typeof runLayout>,
  ): Promise<void> {
    const attempt = state.activeAttempt;
    if (!attempt) return;
    const info = await this.loadAttemptResumeInfo(attempt.layoutRunId);
    const beforeItem = info.item ?? attempt.item;
    const before = await this.inspectPublisherSafely(beforeItem);
    await this.recordRecoveryEvent(state, ledger, {
      attempt,
      info,
      status: "RESUMING",
      duplicateEffectCheck: "NOT_APPLICABLE",
      before,
      idempotencyKey: `watch/recovery-start/${attempt.layoutRunId}`,
    });
    this.emitLog({
      event: "recovery.start",
      runId: state.runId,
      workItemId: attempt.workItemId,
      resumedNode: info.resumedNode,
      previousCheckpointId: info.previousCheckpointId,
      completedNodes: info.completedNodes,
    });
    let result: WorkflowResult | undefined;
    let failure: string | undefined;
    try {
      result = await this.executeAttemptOnce(state, ledger, attempt, true);
    } catch (error) {
      failure = error instanceof Error ? error.message : "Unknown resume error";
    }
    const finalItem = result?.context.item ?? info.item;
    const after = await this.inspectPublisherSafely(finalItem);
    let duplicateEffectCheck: "VERIFIED" | "NOT_APPLICABLE" | "FAILED" =
      "NOT_APPLICABLE";
    if (before && after && before.marked.length > 0) {
      const beforeIds = before.marked.map((pull) => pull.id).join(",");
      const afterIds = after.marked.map((pull) => pull.id).join(",");
      duplicateEffectCheck =
        beforeIds === afterIds && after.marked.length === 1
          ? "VERIFIED"
          : "FAILED";
    }
    await this.recordRecoveryEvent(state, ledger, {
      attempt,
      info,
      status: failure ? "RECOVERY_FAILED" : "RECOVERED",
      duplicateEffectCheck,
      ...(finalItem?.candidateSha
        ? { reusedCandidateSha: finalItem.candidateSha }
        : {}),
      before,
      after,
      idempotencyKey: `watch/recovery-verified/${attempt.layoutRunId}`,
    });
    await this.concludeAttempt(state, ledger, layout, attempt, result, failure);
    this.emitLog({
      event: "recovery.end",
      runId: state.runId,
      workItemId: attempt.workItemId,
      duplicateEffectCheck,
      status: state.items[attempt.workItemId]?.status,
    });
    if (duplicateEffectCheck === "FAILED") {
      throw new Error(
        "Duplicate-effect verification failed after recovery; stopping watch",
      );
    }
  }

  private async beginAttempt(
    state: WatchState,
    ledger: HashLinkedLedger,
    layout: ReturnType<typeof runLayout>,
    item: WorkItem,
  ): Promise<void> {
    const summary = state.items[item.workItemId];
    if (!summary) throw new Error("Selected item has no queue summary");
    summary.attempts += 1;
    const attemptNumber = summary.attempts;
    const layoutRunId = `${state.runId}-attempt-${attemptNumber}-${digest(item.workItemId).slice(0, 8)}`;
    const startedAt = this.now().toISOString();
    const active: ActiveAttempt = {
      layoutRunId,
      workItemId: item.workItemId,
      attemptNumber,
      startedAt,
      item: WorkItemSchema.parse(item),
    };
    state.activeAttempt = active;
    summary.status = "RUNNING";
    summary.reason = "Repair attempt in progress";
    summary.lastSeenAt = startedAt;
    await this.persistState(state, layout);
    await ledger.append({
      timestamp: startedAt,
      runId: state.runId,
      workItemId: item.workItemId,
      type: "attempt.started",
      message: `Attempt ${attemptNumber} started for ${item.source.issueKey}`,
      payload: {
        layoutRunId,
        attemptNumber,
        issueKey: item.source.issueKey,
        baseSha: item.source.baseSha,
        candidateSha: null,
      },
      idempotencyKey: `watch/attempt-started/${layoutRunId}`,
    });
    this.stage = `attempt:${item.source.issueKey}`;
    this.emitLog({
      event: "attempt.start",
      runId: state.runId,
      workItemId: item.workItemId,
      issueKey: item.source.issueKey,
      attemptNumber,
      layoutRunId,
    });
    let result: WorkflowResult | undefined;
    let failure: string | undefined;
    try {
      result = await this.executeAttemptOnce(state, ledger, active, false);
    } catch (error) {
      failure =
        error instanceof Error ? error.message : "Unknown attempt error";
    }
    await this.concludeAttempt(state, ledger, layout, active, result, failure);
    this.emitLog({
      event: "attempt.end",
      runId: state.runId,
      workItemId: item.workItemId,
      issueKey: item.source.issueKey,
      status: summary.status,
      reason: summary.reason,
      ...(summary.publicationUrl
        ? { publicationUrl: summary.publicationUrl }
        : {}),
    });
  }

  private async runOneScan(
    state: WatchState,
    run: Run,
    ledger: HashLinkedLedger,
    layout: ReturnType<typeof runLayout>,
  ): Promise<void> {
    this.stage = "scan";
    state.scans += 1;
    const scanNumber = state.scans;
    const startedAt = this.now().toISOString();
    await ledger.append({
      timestamp: startedAt,
      runId: state.runId,
      type: "scan.started",
      message: `Scan ${scanNumber} started`,
      payload: { scan: scanNumber },
      idempotencyKey: `watch/scan-started/${state.runId}/${scanNumber}`,
    });
    let discovered: WorkItem[];
    try {
      discovered = await this.runtime.scout.discoverAll(run);
    } catch (error) {
      state.scanFailures += 1;
      state.lastScanAt = this.now().toISOString();
      const reason = this.redactReason(
        error instanceof Error ? error.message : "Unknown scan failure",
      );
      await atomicWrite(
        join(layout.run, "watch.json"),
        `${JSON.stringify(state, null, 2)}\n`,
      );
      await ledger.append({
        timestamp: state.lastScanAt,
        runId: state.runId,
        type: "scan.failed",
        message: `Scan ${scanNumber} failed: ${reason}`,
        payload: { scan: scanNumber, error: reason },
        idempotencyKey: `watch/scan-failed/${state.runId}/${scanNumber}`,
      });
      this.emitLog({
        event: "scan.failed",
        runId: state.runId,
        scan: scanNumber,
        error: reason,
      });
      return;
    }
    const seenAt = this.now().toISOString();
    const allowed: WorkItem[] = [];
    let needsHuman = 0;
    for (const item of discovered) {
      const decision = await this.runtime.policy.decide(item);
      const existing = state.items[item.workItemId];
      if (decision.decision !== "ALLOW") {
        needsHuman += 1;
        const reason = `NEEDS_HUMAN: ${decision.reasons.join("; ")}`;
        if (!existing) {
          state.items[item.workItemId] = buildItemSummary(
            item,
            "NEEDS_HUMAN",
            reason,
            seenAt,
          );
          await this.appendStatusEvent(
            ledger,
            state.runId,
            item,
            "QUARANTINED",
            reason,
            `watch/needs-human/${item.workItemId}`,
          );
        } else {
          existing.lastSeenAt = seenAt;
        }
        continue;
      }
      allowed.push(item);
      if (!existing) {
        const reason = "Policy allowed; queued for repair";
        state.items[item.workItemId] = buildItemSummary(
          item,
          "QUEUED",
          reason,
          seenAt,
        );
        await this.appendStatusEvent(
          ledger,
          state.runId,
          item,
          "DISCOVERED",
          reason,
          `watch/queued/${item.workItemId}`,
        );
      } else {
        existing.lastSeenAt = seenAt;
      }
    }
    const sortedAllowed = [...allowed].sort((a, b) =>
      a.source.issueKey.localeCompare(b.source.issueKey),
    );
    const eligible = sortedAllowed.filter((item) => {
      const summary = state.items[item.workItemId];
      if (!summary) return false;
      if (
        [
          "PUBLISHED",
          "NEEDS_HUMAN",
          "QUARANTINED",
          "SKIPPED",
          "RUNNING",
        ].includes(summary.status)
      ) {
        return false;
      }
      return summary.attempts < this.options.maxAttemptsPerWorkItem;
    });
    let selected: WorkItem | undefined;
    if (eligible.length > 0) {
      if (state.publishedPullRequests >= state.maxNewPullRequests) {
        for (const item of eligible) {
          const summary = state.items[item.workItemId];
          if (!summary || summary.status === "SKIPPED") continue;
          const reason = `NEW_PR_BUDGET_REACHED (${state.maxNewPullRequests})`;
          summary.status = "SKIPPED";
          summary.reason = reason;
          summary.lastSeenAt = this.now().toISOString();
          await this.appendStatusEvent(
            ledger,
            state.runId,
            item,
            "SKIPPED",
            reason,
            `watch/new-pr-budget/${state.runId}/${item.workItemId}`,
          );
        }
      } else {
        selected = eligible[0];
      }
    }
    state.lastScanAt = this.now().toISOString();
    await this.persistState(state, layout);
    const counts = {
      discovered: discovered.length,
      allowed: allowed.length,
      needsHuman,
      eligible: eligible.length,
      selected: selected?.source.issueKey ?? null,
    };
    await ledger.append({
      timestamp: state.lastScanAt,
      runId: state.runId,
      type: "scan.completed",
      message: `Scan ${scanNumber}: ${counts.discovered} open, ${counts.allowed} allowed, ${counts.needsHuman} need human, selected ${counts.selected ?? "none"}`,
      payload: {
        scan: scanNumber,
        ...counts,
        publishedPullRequests: state.publishedPullRequests,
        maxNewPullRequests: state.maxNewPullRequests,
      },
      idempotencyKey: `watch/scan-completed/${state.runId}/${scanNumber}`,
    });
    this.emitLog({
      event: "scan.completed",
      runId: state.runId,
      scan: scanNumber,
      ...counts,
    });
    if (selected) {
      await this.beginAttempt(state, ledger, layout, selected);
    }
    this.stage = "idle";
  }

  private async compileSummary(
    state: WatchState,
    run: Run,
    ledger: HashLinkedLedger,
    layout: ReturnType<typeof runLayout>,
  ): Promise<WatchSummary> {
    const events = await ledger.read();
    const completed = events.findLast(
      (event) => event.type === "watch.completed",
    );
    const monotonicValue = completed?.payload.monotonicElapsedMs;
    const wallElapsedMs = state.endedAt
      ? Date.parse(state.endedAt) - Date.parse(state.startedAt)
      : undefined;
    const summary: WatchSummary = {
      schema: "nightshift-proof/summary-v1",
      runId: state.runId,
      status: state.status,
      startedAt: state.startedAt,
      ...(state.endedAt ? { endedAt: state.endedAt } : {}),
      scans: state.scans,
      scanFailures: state.scanFailures,
      publishedPullRequests: state.publishedPullRequests,
      heartbeats: events.filter((event) => event.type === "heartbeat").length,
      handoffs: events.filter((event) => event.type === "agent.handoff").length,
      recoveries: events.filter((event) => event.type === "recovery").length,
      items: Object.values(state.items).map((item) => ({
        workItemId: item.workItemId,
        issueKey: item.issueKey,
        issueUrl: item.issueUrl,
        rule: item.rule,
        component: item.component,
        status: item.status,
        attempts: item.attempts,
        reason: item.reason,
        ...(item.candidateSha ? { candidateSha: item.candidateSha } : {}),
        ...(item.publicationId ? { publicationId: item.publicationId } : {}),
        ...(item.publicationUrl ? { publicationUrl: item.publicationUrl } : {}),
      })),
      ledgerEvents: events.length,
      ledgerHead: events.at(-1)?.eventHash ?? "EMPTY",
      ...(typeof monotonicValue === "number"
        ? { monotonicElapsedMs: monotonicValue }
        : {}),
      ...(wallElapsedMs !== undefined ? { wallElapsedMs } : {}),
      modelUsage: "UNKNOWN",
      metadata: state.metadata,
      limitations: [
        "Heartbeats prove liveness only and are not counted as work.",
        "Tests and SonarQube analysis are verification evidence, not proof of correctness.",
        "Draft pull requests require human review; no autonomous merge is enabled.",
        "Model usage/cost is UNKNOWN when the provider does not expose attributable usage.",
        "Local hash-linked evidence is tamper-evident, not a signature or remote immutability guarantee.",
      ],
    };
    await atomicWrite(
      join(layout.run, "summary.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
    );
    return summary;
  }

  private async writeResultReport(
    state: WatchState,
    ledger: HashLinkedLedger,
    layout: ReturnType<typeof runLayout>,
  ): Promise<WatchResult> {
    const run = this.buildRunFromState(state);
    const report = renderMarkdownReport(run, await ledger.read());
    await atomicWrite(layout.report, report);
    const summary = await this.compileSummary(state, run, ledger, layout);
    return { state, summary, report };
  }

  private async runMainLoop(
    state: WatchState,
    fresh: boolean,
  ): Promise<WatchResult> {
    const layout = runLayout(this.stateDir, state.runId);
    const run = this.buildRunFromState(state);
    const lease = new FileSingleWriterLease(
      layout.lease,
      `${state.runId}:${process.pid}:${randomUUID()}`,
      this.leaseTtlMs,
    );
    await lease.acquire();
    const renewEveryMs = Math.max(
      25,
      Math.min(10_000, Math.floor(this.leaseTtlMs / 3)),
    );
    const renewal = setInterval(() => {
      void lease.renew().catch(() => undefined);
    }, renewEveryMs);
    renewal.unref?.();
    const ledger = new HashLinkedLedger(layout.events);
    const processMonoOrigin = this.monotonicNowMs();
    const endAtWallMs =
      Date.parse(state.startedAt) + state.durationSeconds * 1000;
    const deadlineMono =
      processMonoOrigin +
      (fresh
        ? state.durationSeconds * 1000
        : Math.max(0, endAtWallMs - this.now().getTime()));
    let stopHeartbeat: (() => void) | undefined;
    try {
      await this.persistRunFile(layout, run);
      if (fresh) {
        await atomicWrite(
          join(layout.run, "watch.json"),
          `${JSON.stringify(state, null, 2)}\n`,
        );
        await ledger.append({
          timestamp: state.startedAt,
          runId: state.runId,
          type: "watch.started",
          message: `NightShift watch started (${state.durationSeconds}s, scan every ${state.scanIntervalSeconds}s)`,
          payload: {
            runId: state.runId,
            startedAt: state.startedAt,
            durationSeconds: state.durationSeconds,
            scanIntervalSeconds: state.scanIntervalSeconds,
            heartbeatIntervalSeconds: state.heartbeatIntervalSeconds,
            maxNewPullRequests: state.maxNewPullRequests,
            maxAttemptsPerWorkItem: this.options.maxAttemptsPerWorkItem,
            metadata: state.metadata,
          },
          idempotencyKey: `watch/started/${state.runId}`,
        });
      } else {
        await ledger.append({
          timestamp: this.now().toISOString(),
          runId: state.runId,
          type: "watch.resumed",
          message: "NightShift watch resumed from durable state",
          payload: {
            previousStatus: state.status,
            elapsedWallMs:
              Date.parse(this.now().toISOString()) -
              Date.parse(state.startedAt),
            leaseState: "STALE_LEASE_RECOVERED",
            activeAttempt: state.activeAttempt?.workItemId ?? null,
            scans: state.scans,
            publishedPullRequests: state.publishedPullRequests,
          },
          idempotencyKey: `watch/resumed/${state.runId}/${this.now().toISOString()}`,
        });
      }
      stopHeartbeat = await this.startHeartbeatMonitor(
        state,
        layout,
        ledger,
        processMonoOrigin,
      );
      this.emitLog({
        event: fresh ? "watch.start" : "watch.resume",
        runId: state.runId,
        startedAt: state.startedAt,
        durationSeconds: state.durationSeconds,
        scanIntervalSeconds: state.scanIntervalSeconds,
        maxNewPullRequests: state.maxNewPullRequests,
      });
      if (!fresh) {
        await this.recoverActiveAttempt(state, ledger, layout);
      }
      for (;;) {
        if (this.heartbeatError !== undefined) {
          throw new Error(
            `Heartbeat ledger write failed: ${
              this.heartbeatError instanceof Error
                ? this.heartbeatError.message
                : "unknown error"
            }`,
          );
        }
        const monoNow = this.monotonicNowMs();
        if (monoNow >= deadlineMono) break;
        const nowMs = this.now().getTime();
        const nextScanMs = Date.parse(state.nextScanAt);
        if (nowMs >= nextScanMs) {
          await this.runOneScan(state, run, ledger, layout);
          state.nextScanAt = new Date(
            this.now().getTime() + state.scanIntervalSeconds * 1000,
          ).toISOString();
          await this.persistState(state, layout);
          continue;
        }
        const waitMs = Math.min(
          deadlineMono - monoNow,
          nextScanMs - nowMs,
          30_000,
        );
        if (waitMs > 0) await this.sleep(waitMs);
      }
      state.status = "COMPLETED";
      state.endedAt = this.now().toISOString();
      const monoElapsed = Math.round(this.monotonicNowMs() - processMonoOrigin);
      const completedRun: Run = RunSchema.parse({
        ...run,
        status: "COMPLETED",
        endedAt: state.endedAt,
      });
      await this.persistRunFile(layout, completedRun);
      await this.persistState(state, layout);
      await ledger.append({
        timestamp: state.endedAt,
        runId: state.runId,
        type: "watch.completed",
        message: `NightShift watch completed after ${state.durationSeconds}s; ${state.publishedPullRequests} verified draft PR(s)`,
        payload: {
          status: "COMPLETED",
          startedAt: state.startedAt,
          endedAt: state.endedAt,
          monotonicElapsedMs: monoElapsed,
          wallElapsedMs:
            Date.parse(state.endedAt) - Date.parse(state.startedAt),
          scans: state.scans,
          scanFailures: state.scanFailures,
          publishedPullRequests: state.publishedPullRequests,
          heartbeats: this.heartbeatCount,
        },
        idempotencyKey: `watch/completed/${state.runId}`,
      });
      this.emitLog({
        event: "watch.completed",
        runId: state.runId,
        startedAt: state.startedAt,
        endedAt: state.endedAt,
        monotonicElapsedMs: monoElapsed,
        scans: state.scans,
        publishedPullRequests: state.publishedPullRequests,
      });
      if (stopHeartbeat) stopHeartbeat();
      stopHeartbeat = undefined;
      return await this.writeResultReport(state, ledger, layout);
    } catch (error) {
      state.status = "FAILED";
      state.endedAt = this.now().toISOString();
      await this.persistRunFile(
        layout,
        RunSchema.parse({ ...run, status: "FAILED", endedAt: state.endedAt }),
      ).catch(() => undefined);
      await this.persistState(state, layout).catch(() => undefined);
      const reason = this.redactReason(
        error instanceof Error ? error.message : "Unknown watch failure",
      );
      await ledger
        .append({
          timestamp: state.endedAt,
          runId: state.runId,
          type: "watch.failed",
          message: `NightShift watch failed: ${reason}`,
          payload: { error: reason, status: "FAILED" },
          idempotencyKey: `watch/failed/${state.runId}/${state.endedAt}`,
        })
        .catch(() => undefined);
      this.emitLog({
        event: "watch.failed",
        runId: state.runId,
        error: reason,
      });
      throw error;
    } finally {
      if (stopHeartbeat) stopHeartbeat();
      clearInterval(renewal);
      // A crash path never reaches finally; only clean completion/failure
      // releases the lease. Resume uses lease expiry for abrupt kills.
      await lease.release().catch(() => undefined);
    }
  }

  async run(): Promise<WatchResult> {
    const now = this.now();
    const startedAt = this.options.startedAt ?? now.toISOString();
    const runId =
      this.options.runId ??
      `night-${now.toISOString().replace(/[-:.]/g, "").slice(0, 15)}-${randomBytes(3).toString("hex")}`;
    const state: WatchState = parseWatchState({
      schema: "nightshift-proof/watch-v1",
      runId,
      status: "RUNNING",
      startedAt,
      durationSeconds: this.options.durationSeconds,
      scanIntervalSeconds: this.options.scanIntervalSeconds,
      heartbeatIntervalSeconds: this.options.heartbeatIntervalSeconds ?? 60,
      maxNewPullRequests: this.options.maxNewPullRequests,
      scans: 0,
      scanFailures: 0,
      publishedPullRequests: 0,
      nextScanAt: startedAt,
      items: {},
      metadata: JSON.parse(
        JSON.stringify(this.options.metadata ?? {}),
      ) as WatchState["metadata"],
    });
    return this.runMainLoop(state, true);
  }

  async resume(runId: string): Promise<WatchResult> {
    const state = await this.readDurableState(runId);
    const layout = runLayout(this.stateDir, runId);
    if (state.status === "COMPLETED") {
      const ledger = new HashLinkedLedger(layout.events);
      return this.writeResultReport(state, ledger, layout);
    }
    if (state.status === "FAILED") {
      throw new Error(`Run ${runId} already failed; inspect evidence first`);
    }
    return this.runMainLoop(state, false);
  }
}

export async function loadWatchState(
  stateDir: string,
  runId: string,
): Promise<WatchState> {
  const layout = runLayout(stateDir, runId);
  return parseWatchState(
    JSON.parse(await readFile(join(layout.run, "watch.json"), "utf8")),
  );
}

// Re-export commonly used domain types for watch tests and consumers.
export type {
  CheckReceipt,
  LedgerEvent,
  Publication,
  Run,
  SonarEvidence,
  WorkItem,
};
