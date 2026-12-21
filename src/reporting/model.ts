import type { LedgerEvent, Run } from "../domain/schemas.js";
import { verifyLedger } from "../evidence/ledger.js";

export const text = (value: unknown): string =>
  String(value ?? "UNKNOWN").replace(/[|\r\n]+/g, " ");

export interface CheckView {
  id: string;
  status: string;
  exitCode: number;
  freshWorktree: boolean;
  candidateSha: string;
}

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

const optionalString = (
  payload: Record<string, unknown>,
  target: Record<string, unknown>,
  key: string,
  name: keyof ItemView,
): void => {
  if (typeof payload[key] === "string")
    target[name] = payload[key] as ItemView[keyof ItemView];
};

const optionalBoolean = (
  payload: Record<string, unknown>,
  target: Record<string, unknown>,
  key: string,
  name: "sonarTargetIssuePatched",
): void => {
  if (typeof payload[key] === "boolean")
    target[name] = payload[key] as ItemView["sonarTargetIssuePatched"];
};

const toCheckView = (check: Record<string, unknown>): CheckView => ({
  id: text(check.id),
  status: text(check.status),
  exitCode: typeof check.exitCode === "number" ? check.exitCode : -1,
  freshWorktree: check.freshWorktree === true,
  candidateSha: text(check.candidateSha),
});

const toItemView = (payload: Record<string, unknown>): ItemView => {
  const target: Record<string, unknown> = {
    status: text(payload.status),
    reason: text(payload.reason),
    checks: [],
  };
  for (const [key, name] of [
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
  ] as const) {
    optionalString(payload, target, key, name);
  }
  optionalBoolean(
    payload,
    target,
    "sonarTargetIssuePatched",
    "sonarTargetIssuePatched",
  );
  target.checks = (Array.isArray(payload.checks) ? payload.checks : [])
    .map((check) =>
      typeof check === "object" && check !== null && !Array.isArray(check)
        ? (check as Record<string, unknown>)
        : undefined,
    )
    .filter((check): check is Record<string, unknown> => check !== undefined)
    .map(toCheckView);
  return target as unknown as ItemView;
};

/** Derives the report view from recorded events; throws when the ledger is tampered with. */
export function buildReportModel(
  run: Run,
  events: readonly LedgerEvent[],
): ReportModel {
  verifyLedger(events);
  const items = new Map<string, ItemView>();
  const recoveries: LedgerEvent[] = [];
  const handoffs: LedgerEvent[] = [];
  const heartbeats: LedgerEvent[] = [];
  const scansCompleted: LedgerEvent[] = [];
  const scansFailed: LedgerEvent[] = [];
  let started: LedgerEvent | undefined;
  let completed: LedgerEvent | undefined;
  let failed: LedgerEvent | undefined;

  for (const event of events) {
    if (event.type === "work_item.status" && event.workItemId) {
      items.set(event.workItemId, toItemView(event.payload));
    }
    if (event.type === "recovery") recoveries.push(event);
    if (event.type === "agent.handoff") handoffs.push(event);
    if (event.type === "heartbeat") heartbeats.push(event);
    if (event.type === "scan.completed") scansCompleted.push(event);
    if (event.type === "scan.failed") scansFailed.push(event);
    if (event.type === "watch.started") started = event;
    if (event.type === "watch.completed") completed = event;
    if (event.type === "watch.failed") failed = event;
  }

  const all = [...items.entries()];
  return {
    run,
    items: all,
    verified: all.filter(([, item]) => item.status === "PUBLISHED"),
    attention: all.filter(([, item]) => item.status !== "PUBLISHED"),
    rejected: all.filter(([, item]) =>
      ["FAILED", "QUARANTINED", "SKIPPED"].includes(item.status),
    ),
    handoffs,
    recoveries,
    heartbeats,
    scansCompleted,
    scansFailed,
    ...(started ? { started } : {}),
    ...(completed ? { completed } : {}),
    ...(failed ? { failed } : {}),
  };
}

export const lastScan = (model: ReportModel): LedgerEvent | undefined =>
  model.scansCompleted.at(-1) ?? model.scansFailed.at(-1);
