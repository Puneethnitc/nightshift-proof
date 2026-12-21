import type { LedgerEvent, Run } from "../domain/schemas.js";
import { verifyLedger } from "../evidence/ledger.js";

/**
 * Sanitizes a raw payload value into a stable display string. Missing values
 * become "UNKNOWN"; pipe, carriage-return, and newline characters are replaced
 * with a single space so values stay safe for report rendering.
 */
export function text(value: unknown): string {
  return String(value ?? "UNKNOWN").replace(/[|\r\n]+/g, " ");
}

/** A single check rendered for a work-item view. */
export interface CheckView {
  id: string;
  status: string;
  exitCode: number;
  freshWorktree: boolean;
  candidateSha: string;
}

/** A rendered view of one work item, keyed by its work-item id in the report. */
export interface ItemView {
  status: string;
  reason: string;
  url?: string;
  issueKey?: string;
  issueUrl?: string;
  rule?: string;
  component?: string;
  candidateSha?: string;
  publicationId?: string;
  sonarAnalysisId?: string;
  sonarAnalyzedSha?: string;
  sonarQualityGate?: string;
  sonarTargetIssuePatched?: boolean;
  sonarProjectUrl?: string;
  checks: CheckView[];
}

/** The full report view derived from a run and its verified ledger events. */
export interface ReportModel {
  run: Run;
  items: Array<[string, ItemView]>;
  verified: Array<[string, ItemView]>;
  attention: Array<[string, ItemView]>;
  rejected: Array<[string, ItemView]>;
  handoffs: LedgerEvent[];
  recoveries: LedgerEvent[];
  heartbeats: LedgerEvent[];
  scansCompleted: LedgerEvent[];
  scansFailed: LedgerEvent[];
  started?: LedgerEvent;
  completed?: LedgerEvent;
  failed?: LedgerEvent;
}

/** Copies an optional string field from a payload onto a target record. */
function copyOptionalString(
  payload: Record<string, unknown>,
  target: Record<string, unknown>,
  sourceKey: string,
  targetKey: string,
): void {
  if (typeof payload[sourceKey] === "string") {
    target[targetKey] = payload[sourceKey];
  }
}

/** Copies an optional boolean field from a payload onto a target record. */
function copyOptionalBoolean(
  payload: Record<string, unknown>,
  target: Record<string, unknown>,
  sourceKey: string,
  targetKey: string,
): void {
  if (typeof payload[sourceKey] === "boolean") {
    target[targetKey] = payload[sourceKey];
  }
}

/** Renders a single ledger check payload into a CheckView. */
function renderCheck(check: unknown): CheckView | undefined {
  if (typeof check !== "object" || check === null || Array.isArray(check)) {
    return undefined;
  }
  const record = check as Record<string, unknown>;
  return {
    id: text(record.id),
    status: text(record.status),
    exitCode: typeof record.exitCode === "number" ? record.exitCode : -1,
    freshWorktree: record.freshWorktree === true,
    candidateSha: text(record.candidateSha),
  };
}

/** Renders a work-item status payload into an ItemView. */
function renderItem(payload: unknown): ItemView {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};

  const target: Record<string, unknown> = {
    status: text(record.status),
    reason: text(record.reason),
    checks: [],
  };

  const stringFields: [string, string][] = [
    ["url", "url"],
    ["issueKey", "issueKey"],
    ["issueUrl", "issueUrl"],
    ["rule", "rule"],
    ["component", "component"],
    ["candidateSha", "candidateSha"],
    ["publicationId", "publicationId"],
    ["sonarAnalysisId", "sonarAnalysisId"],
    ["sonarAnalyzedSha", "sonarAnalyzedSha"],
    ["sonarQualityGate", "sonarQualityGate"],
    ["sonarProjectUrl", "sonarProjectUrl"],
  ];

  for (const [sourceKey, targetKey] of stringFields) {
    copyOptionalString(record, target, sourceKey, targetKey);
  }
  copyOptionalBoolean(
    record,
    target,
    "sonarTargetIssuePatched",
    "sonarTargetIssuePatched",
  );

  const rawChecks = Array.isArray(record.checks) ? record.checks : [];
  target.checks = rawChecks
    .map(renderCheck)
    .filter((check): check is CheckView => check !== undefined);

  return target as unknown as ItemView;
}

/** Categorizes a completed item into its report buckets. */
function classifyItem(
  item: ItemView,
  buckets: {
    verified: Array<[string, ItemView]>;
    attention: Array<[string, ItemView]>;
    rejected: Array<[string, ItemView]>;
  },
  key: string,
): void {
  if (item.status === "PUBLISHED") {
    buckets.verified.push([key, item]);
  } else {
    buckets.attention.push([key, item]);
  }
  if (["FAILED", "QUARANTINED", "SKIPPED"].includes(item.status)) {
    buckets.rejected.push([key, item]);
  }
}

/** Groups raw ledger events into the typed event lists carried by the report. */
function gatherEvents(events: readonly LedgerEvent[]): {
  handoffs: LedgerEvent[];
  recoveries: LedgerEvent[];
  heartbeats: LedgerEvent[];
  scansCompleted: LedgerEvent[];
  scansFailed: LedgerEvent[];
  started: LedgerEvent | undefined;
  completed: LedgerEvent | undefined;
  failed: LedgerEvent | undefined;
} {
  const handoffs: LedgerEvent[] = [];
  const recoveries: LedgerEvent[] = [];
  const heartbeats: LedgerEvent[] = [];
  const scansCompleted: LedgerEvent[] = [];
  const scansFailed: LedgerEvent[] = [];
  let started: LedgerEvent | undefined;
  let completed: LedgerEvent | undefined;
  let failed: LedgerEvent | undefined;

  for (const event of events) {
    switch (event.type) {
      case "agent.handoff":
        handoffs.push(event);
        break;
      case "recovery":
        recoveries.push(event);
        break;
      case "heartbeat":
        heartbeats.push(event);
        break;
      case "scan.completed":
        scansCompleted.push(event);
        break;
      case "scan.failed":
        scansFailed.push(event);
        break;
      case "watch.started":
        started = event;
        break;
      case "watch.completed":
        completed = event;
        break;
      case "watch.failed":
        failed = event;
        break;
    }
  }

  return {
    handoffs,
    recoveries,
    heartbeats,
    scansCompleted,
    scansFailed,
    started,
    completed,
    failed,
  };
}

/** Derives the report view from recorded events; throws when the ledger is tampered with. */
export function buildReportModel(
  run: Run,
  events: readonly LedgerEvent[],
): ReportModel {
  verifyLedger(events);

  const itemsByWorkItem = new Map<string, ItemView>();
  for (const event of events) {
    if (event.type === "work_item.status" && event.workItemId) {
      itemsByWorkItem.set(event.workItemId, renderItem(event.payload));
    }
  }

  const allItems = [...itemsByWorkItem.entries()];
  const buckets = {
    verified: [] as Array<[string, ItemView]>,
    attention: [] as Array<[string, ItemView]>,
    rejected: [] as Array<[string, ItemView]>,
  };
  for (const [key, item] of allItems) {
    classifyItem(item, buckets, key);
  }

  const gathered = gatherEvents(events);

  return {
    run,
    items: allItems,
    verified: buckets.verified,
    attention: buckets.attention,
    rejected: buckets.rejected,
    handoffs: gathered.handoffs,
    recoveries: gathered.recoveries,
    heartbeats: gathered.heartbeats,
    scansCompleted: gathered.scansCompleted,
    scansFailed: gathered.scansFailed,
    ...(gathered.started !== undefined ? { started: gathered.started } : {}),
    ...(gathered.completed !== undefined
      ? { completed: gathered.completed }
      : {}),
    ...(gathered.failed !== undefined ? { failed: gathered.failed } : {}),
  };
}

/** Returns the most recent completed scan, falling back to the last failed scan. */
export function lastScan(model: ReportModel): LedgerEvent | undefined {
  return model.scansCompleted.at(-1) ?? model.scansFailed.at(-1);
}
