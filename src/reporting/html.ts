import type { LedgerEvent, Run } from "../domain/schemas.js";
import type { CheckView, ReportModel } from "./model.js";
import { buildReportModel, lastScan, text } from "./model.js";

type Entry = ReportModel["items"][number];
type ReportItem = Entry[1];

const MARKUP_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeMarkup(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => MARKUP_ESCAPES[character] ?? character,
  );
}

function cell(value: unknown): string {
  return escapeMarkup(text(value));
}

function trustedUrl(value: unknown): string | undefined {
  return typeof value === "string" && /^https?:\/\/[^\s"'<>]+$/.test(value)
    ? value
    : undefined;
}

function anchor(value: unknown, label?: string): string {
  const url = trustedUrl(value);
  const display = label ?? value;
  if (url) {
    return `<a href="${escapeMarkup(url)}">${cell(display)}</a>`;
  }
  if (label !== undefined) return cell(label);
  return cell(typeof value === "string" && value ? "UNSAFE URL" : value);
}

function note(message: string): string {
  return `<p class="note">${escapeMarkup(message)}</p>`;
}

function badge(label: string): string {
  return `<span class="badge">${escapeMarkup(label)}</span>`;
}

function card(
  label: string,
  value: string | number,
  noteMessage?: string,
): string {
  const notePart = noteMessage
    ? `<span class="note">${escapeMarkup(noteMessage)}</span>`
    : "";
  return `<div class="card"><span class="value">${escapeMarkup(value)}</span><span class="label">${escapeMarkup(label)}</span>${notePart}</div>`;
}

function section(title: string, body: string): string {
  return `<section><h2>${escapeMarkup(title)}</h2>${body}</section>`;
}

function checkRow(check: CheckView): string {
  return `<tr><td>${cell(check.id)}</td><td>${cell(check.status)}</td><td>${escapeMarkup(
    String(check.exitCode),
  )}</td><td>${check.freshWorktree ? "yes" : "no"}</td><td><code>${cell(
    check.candidateSha,
  )}</code></td></tr>`;
}

function checkTable(checks: CheckView[]): string {
  if (checks.length === 0) {
    return note("Executed checks: NONE RECORDED");
  }
  return `<table><thead><tr><th>Check</th><th>Status</th><th>Exit</th><th>Fresh worktree</th><th>SHA</th></tr></thead><tbody>${checks
    .map(checkRow)
    .join("")}</tbody></table>`;
}

function attentionEntry(entry: Entry): string {
  const [identifier, item] = entry;
  return `<li><strong>${cell(identifier)}</strong> — status: ${cell(item.status)}; reason: ${cell(item.reason)}; issue: ${anchor(
    item.issueUrl,
    item.issueKey ?? "issue",
  )}; rule: ${cell(item.rule)}; component: ${cell(item.component)}</li>`;
}

function sonarSummary(item: ReportItem): string {
  if (!item.sonarAnalysisId) {
    return note("SonarQube: NOT RECORDED");
  }
  const project = item.sonarProjectUrl
    ? `, project ${anchor(item.sonarProjectUrl)}`
    : "";
  return `<p>SonarQube: gate ${cell(item.sonarQualityGate)}, analysis ${cell(
    item.sonarAnalysisId,
  )}, analyzed SHA <code>${cell(item.sonarAnalyzedSha)}</code>, target issue patch verified: ${String(
    item.sonarTargetIssuePatched === true,
  )}${project}</p>`;
}

function verifiedEntry(entry: Entry): string {
  const [identifier, item] = entry;
  const draftUrl = item.url ? anchor(item.url) : "UNKNOWN";
  return `<li class="item"><h3><code>${cell(identifier)}</code></h3><p>${badge(
    "draft — human review required, unmerged",
  )}</p><p>Draft PR: ${draftUrl}</p><p>Candidate SHA: <code>${cell(
    item.candidateSha,
  )}</code></p><p>Source issue: ${anchor(
    item.issueUrl,
    item.issueKey ?? "issue",
  )}</p>${checkTable(item.checks)}${sonarSummary(item)}</li>`;
}

function timeline(events: LedgerEvent[], emptyLabel: string): string {
  if (events.length === 0) {
    return note(emptyLabel);
  }
  return `<ul>${events
    .map(
      (event) =>
        `<li><time>${cell(event.timestamp)}</time> — ${cell(event.message)}</li>`,
    )
    .join("")}</ul>`;
}

function coverageBlock(model: ReportModel): string {
  const lastHeartbeat = model.heartbeats.at(-1);
  const lastScanEvent = lastScan(model);
  const watchWindow = model.started
    ? `Watch window: ${text(model.started.payload.startedAt)} to ${model.run.endedAt ?? "RUNNING"}; ${text(model.started.payload.durationSeconds)}s target`
    : "Watch window: NOT A WATCH RUN";
  const completionLine = model.completed
    ? `Natural completion event: ${text(completedPayload(model.completed).endedAt)} (monotonic elapsed ${text(completedPayload(model.completed).monotonicElapsedMs)} ms)`
    : model.failed
      ? `Watch failed event: ${text(model.failed.payload.error)}`
      : "Natural completion event: NOT RECORDED";
  const lines = [
    watchWindow,
    completionLine,
    `Scans completed: ${model.scansCompleted.length}; scan failures: ${model.scansFailed.length}; last scan: ${text(lastScanEvent?.timestamp ?? "NONE")}.`,
    `Heartbeats: ${model.heartbeats.length}; last heartbeat: ${text(lastHeartbeat?.timestamp ?? "NONE")}. Heartbeats prove liveness only and are explicitly not counted as work.`,
    "Model usage/cost: UNKNOWN unless attributable provider data is recorded outside this derived report.",
    "Draft pull requests only; no autonomous merge is enabled.",
    "Passing tests and SonarQube analysis are evidence, not proof of correctness or absence of all defects.",
  ];
  return `<ul>${lines.map((line) => `<li>${escapeMarkup(line)}</li>`).join("")}</ul>`;
}

function completedPayload(completed: { payload: unknown }): {
  endedAt: unknown;
  monotonicElapsedMs: unknown;
} {
  return completed.payload as { endedAt: unknown; monotonicElapsedMs: unknown };
}

function integrityBlock(events: readonly LedgerEvent[]): string {
  const headHash = events.at(-1)?.eventHash ?? "EMPTY";
  return `<ul><li>Ledger events verified: ${events.length}.</li><li>Ledger head: <code>${escapeMarkup(headHash)}</code></li><li>Local hash linking is tamper evidence, not a signature or proof of correctness.</li><li>Reproduce with <code>npm run check</code> in the orchestrator and the recorded pinned verification commands in a clean worktree at the candidate SHA.</li></ul>`;
}

const STYLES = `
:root{color-scheme:dark}
body{margin:0;background:#0b1118;color:#e6edf3;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.5}
.wrap{max-width:960px;margin:0 auto;padding:32px 20px 64px}
header h1{font-size:1.6rem;margin:0 0 8px;color:#38bdf8}
.note{color:#8b98a9}
.badge{display:inline-block;padding:2px 10px;border-radius:999px;background:#fb923c;color:#0b1118;font-weight:600;font-size:.8rem}
section{background:#111a24;border:1px solid #1f2b3a;border-radius:12px;padding:20px;margin:20px 0}
section h2{margin:0 0 12px;font-size:1.15rem;color:#38bdf8}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:20px 0}
.card{background:#111a24;border:1px solid #1f2b3a;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:4px}
.card .value{font-size:1.5rem;font-weight:700;color:#34d399}
.card .label{color:#8b98a9;font-size:.85rem}
.card .note{font-size:.75rem}
a{color:#38bdf8}
code{background:#0b1118;border:1px solid #1f2b3a;border-radius:6px;padding:1px 6px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.85em}
table{width:100%;border-collapse:collapse;margin:8px 0}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #1f2b3a;font-size:.9rem}
th{color:#a78bfa}
ul{margin:8px 0;padding-left:20px}
li{margin:6px 0}
.items{padding-left:0;list-style:none}
`;

export function renderHtmlReport(
  run: Run,
  events: readonly LedgerEvent[],
): string {
  const model = buildReportModel(run, events);
  const { run: runInfo } = model;
  const stats = [
    card("Verified draft PRs", model.verified.length),
    card("Needs attention", model.attention.length),
    card("Scans completed", model.scansCompleted.length),
    card("Scan failures", model.scansFailed.length),
    card("Heartbeats", model.heartbeats.length, "liveness only, not work"),
    card("Ledger events", events.length),
  ].join("");
  const header = `<header><h1>NightShift Proof — Morning Report</h1><p>Run <code>${escapeMarkup(runInfo.runId)}</code>: <strong>${escapeMarkup(runInfo.status)}</strong>, ${escapeMarkup(runInfo.startedAt)} to ${escapeMarkup(model.run.endedAt ?? "RUNNING")}.</p>${note("Generated from recorded evidence only: every figure derives from the hash-linked ledger for this run.")}</header>`;
  const attentionBody = model.attention.length
    ? `<ul>${model.attention.map(attentionEntry).join("")}</ul>`
    : note("No items need your attention.");
  const verifiedBody = model.verified.length
    ? `<ul class="items">${model.verified.map(verifiedEntry).join("")}</ul>`
    : note("No verified draft PRs recorded.");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NightShift Proof — Morning Report</title>
<style>${STYLES}</style>
</head>
<body>
<main class="wrap">
${header}
<div class="stats">${stats}</div>
${section("Needs you first", attentionBody)}
${section("Verified draft PRs", verifiedBody)}
${section("Agent role handoffs", timeline(model.handoffs, "No role handoffs recorded."))}
${section("Recovery timeline", timeline(model.recoveries, "No recoveries recorded."))}
${section("Coverage and limitations", coverageBlock(model))}
${section("Reproduction and artifact integrity", integrityBlock(events))}
</main>
</body>
</html>
`;
}
