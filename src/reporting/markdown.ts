import type { LedgerEvent, Run } from "../domain/schemas.js";
import type { ReportModel } from "./model.js";
import { buildReportModel, lastScan, text } from "./model.js";

type WorkItem = ReportModel["items"][number];
type WorkItemEntry = WorkItem[1];

/** Render a single table cell value through the shared text normalizer. */
function cell(value: unknown): string {
  return text(value);
}

/** One row of a work-item table: id, status, reason, draft PR. */
function workItemRow([id, item]: WorkItem): string {
  return `| ${cell(id)} | ${item.status} | ${item.reason} | ${cell(item.url)} |`;
}

/** A work-item table, or a "None" placeholder when empty. */
function workItemTable(entries: readonly WorkItem[]): string {
  const header =
    "| Work item | Status | Reason | Draft PR |\n| --- | --- | --- | --- |";
  const body = entries.length
    ? entries.map(workItemRow).join("\n")
    : "| None | — | — | — |";
  return `${header}\n${body}`;
}

/** Render an issue or draft-PR link: http(s) values become markdown links. */
function annotatedLink(label: string, value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  if (/^https?:\/\//.test(raw)) {
    return `[${label}](${raw})`;
  }
  return raw ? `${label} \`${text(raw)}\`` : `${label} UNKNOWN`;
}

/** The executed-checks line of a verified work item. */
function checksLine(item: WorkItemEntry): string {
  const checks = item.checks;
  if (checks.length === 0) {
    return "- Executed checks: NONE RECORDED";
  }
  const detail = checks
    .map(
      (check) =>
        `\`${check.id}\` ${check.status} (exit ${check.exitCode}, fresh worktree: ${String(check.freshWorktree)}, SHA \`${check.candidateSha}\`)`,
    )
    .join("; ");
  return `- Executed checks: ${detail}`;
}

/** The SonarQube line of a verified work item. */
function sonarLine(item: WorkItemEntry): string {
  if (!item.sonarAnalysisId) {
    return "- SonarQube: NOT RECORDED";
  }
  const project = item.sonarProjectUrl
    ? `, project ${item.sonarProjectUrl}`
    : "";
  return `- SonarQube: gate **${text(item.sonarQualityGate)}**, analysis \`${item.sonarAnalysisId}\`, analyzed SHA \`${text(item.sonarAnalyzedSha)}\`, target issue patch verified: ${String(item.sonarTargetIssuePatched)}${project}`;
}

/** The detail block for one verified work item. */
function verifiedEntry([id, item]: WorkItem): string {
  const linkPart = annotatedLink(item.issueKey ?? "issue", item.issueUrl);
  let rulePart = "";
  if (item.rule) {
    rulePart = " (rule `" + item.rule + "`";
    if (item.component) {
      rulePart += ", `" + item.component + "`";
    }
    rulePart += ")";
  }
  const sourceIssueLine = `- Source issue: ${linkPart}${rulePart}`;
  const lines = [
    `### \`${id}\``,
    `- Status: **${item.status}** — ${item.reason}`,
    sourceIssueLine,
    `- Draft PR (human review required, unmerged): ${item.url ? `[${item.url}](${item.url})` : "UNKNOWN"}`,
    `- Candidate SHA: \`${text(item.candidateSha)}\``,
    checksLine(item),
    sonarLine(item),
  ];
  return lines.join("\n");
}

/** All verified work-item detail blocks separated by blank lines. */
function verifiedSection(entries: readonly WorkItem[]): string {
  return (
    entries.map(verifiedEntry).join("\n\n") || "No verified draft PRs recorded."
  );
}

/** The watch-window coverage line. */
function watchWindowLine(
  model: ReportModel,
  started: LedgerEvent | undefined,
): string {
  if (!started) {
    return "- Watch window: NOT A WATCH RUN";
  }
  return `- Watch window: ${text(started.payload.startedAt)} to ${model.run.endedAt ?? "RUNNING"}; ${text(started.payload.durationSeconds)}s target`;
}

/** The natural-completion or watch-failure coverage line. */
function completionLine(
  completed: LedgerEvent | undefined,
  failed: LedgerEvent | undefined,
): string {
  if (completed) {
    return `- Natural completion event: ${text(completed.payload.endedAt)} (monotonic elapsed ${text(completed.payload.monotonicElapsedMs)} ms)`;
  }
  if (failed) {
    return `- Watch failed event: ${text(failed.payload.error)}`;
  }
  return "- Natural completion event: NOT RECORDED";
}

/** Timeline lines for ledger events such as handoffs and recoveries. */
function ledgerTimeline(
  entries: readonly LedgerEvent[],
  emptyText: string,
): string {
  return (
    entries
      .map((entry) => `- ${entry.timestamp}: ${text(entry.message)}`)
      .join("\n") || emptyText
  );
}

export function renderMarkdownReport(
  run: Run,
  events: readonly LedgerEvent[],
): string {
  const model = buildReportModel(run, events);
  const {
    attention,
    completed,
    failed,
    handoffs,
    heartbeats,
    recoveries,
    scansCompleted,
    scansFailed,
    started,
    verified,
  } = model;
  const lastHeartbeat = heartbeats.at(-1);

  const lines = [
    "# NightShift Proof report",
    "",
    `Run \`${run.runId}\`: **${run.status}**, ${run.startedAt} to ${run.endedAt ?? "RUNNING"}.`,
    "",
    "## Needs you first",
    "",
    workItemTable(attention),
    "",
    "## Verified changes",
    "",
    workItemTable(verified),
    "",
    verifiedSection(verified),
    "",
    "## Attempted but rejected work",
    "",
    model.rejected.map(([id, item]) => `- ${id}: ${item.reason}`).join("\n") ||
      "- None",
    "",
    "## Agent role handoffs",
    "",
    ledgerTimeline(handoffs, "- No role handoffs recorded"),
    "",
    "## Recovery timeline",
    "",
    ledgerTimeline(recoveries, "- No recoveries recorded"),
    "",
    "## Coverage and limitations",
    "",
    watchWindowLine(model, started),
    completionLine(completed, failed),
    `- Work items recorded: ${model.items.length}; verified: ${verified.length}; needing attention: ${attention.length}.`,
    `- Scans completed: ${scansCompleted.length}; scan failures: ${scansFailed.length}; last scan: ${text(lastScan(model)?.timestamp ?? "NONE")}.`,
    `- Heartbeats: ${heartbeats.length}; last heartbeat: ${text(lastHeartbeat?.timestamp ?? "NONE")}. Heartbeats prove liveness only and are explicitly not counted as work.`,
    "- Model usage/cost: UNKNOWN unless attributable provider data is recorded outside this derived report.",
    "- Test-only fake results are not evidence of a real repair or publication.",
    "- Passing tests and SonarQube analysis are evidence, not proof of correctness or absence of all defects.",
    "- Draft pull requests require human review; no autonomous merge is enabled.",
    "",
    "## Reproduction and artifact integrity",
    "",
    `- Ledger events verified: ${events.length}.`,
    "- Ledger head: `" + (events.at(-1)?.eventHash ?? "EMPTY") + "`.",
    "- Local hash linking is tamper evidence, not a signature or proof of correctness.",
    "- Reproduce with `npm run check` in the orchestrator and the recorded pinned verification commands in a clean worktree at the candidate SHA.",
    "",
  ];

  return lines.join("\n");
}
