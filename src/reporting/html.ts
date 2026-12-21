import type { LedgerEvent, Run } from "../domain/schemas.js";
import type { CheckView, ReportModel } from "./model.js";
import { buildReportModel, lastScan, text } from "./model.js";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value: unknown): string =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) => ESCAPES[character] ?? character,
  );

const cell = (value: unknown): string => escapeHtml(text(value));

const safeUrl = (value: unknown): string | undefined =>
  typeof value === "string" && /^https?:\/\/[^\s"'<>]+$/.test(value)
    ? value
    : undefined;

const anchor = (value: unknown, label?: string): string => {
  const url = safeUrl(value);
  if (url)
    return `<a href="${escapeHtml(url)}">${cell(label ?? (value as string))}</a>`;
  if (label !== undefined) return cell(label);
  return cell(typeof value === "string" && value ? "UNSAFE URL" : value);
};

const note = (message: string): string =>
  `<p class="note">${escapeHtml(message)}</p>`;

const badge = (label: string): string =>
  `<span class="badge">${escapeHtml(label)}</span>`;

const card = (
  label: string,
  value: string | number,
  cardNote?: string,
): string =>
  `<div class="card"><span class="value">${escapeHtml(value)}</span><span class="label">${escapeHtml(label)}</span>${cardNote ? `<span class="note">${escapeHtml(cardNote)}</span>` : ""}</div>`;

const section = (title: string, body: string): string =>
  `<section><h2>${escapeHtml(title)}</h2>${body}</section>`;

type Entry = ReportModel["items"][number];

const attentionItem = ([id, item]: Entry): string =>
  `<li><strong>${cell(id)}</strong> — status: ${cell(item.status)}; reason: ${cell(item.reason)}; issue: ${anchor(item.issueUrl, item.issueKey ?? "issue")}; rule: ${cell(item.rule)}; component: ${cell(item.component)}</li>`;

const checkTable = (checks: CheckView[]): string =>
  checks.length === 0
    ? note("Executed checks: NONE RECORDED")
    : `<table><thead><tr><th>Check</th><th>Status</th><th>Exit</th><th>Fresh worktree</th><th>SHA</th></tr></thead><tbody>${checks
        .map(
          (check) =>
            `<tr><td>${cell(check.id)}</td><td>${cell(check.status)}</td><td>${escapeHtml(String(check.exitCode))}</td><td>${check.freshWorktree ? "yes" : "no"}</td><td><code>${cell(check.candidateSha)}</code></td></tr>`,
        )
        .join("")}</tbody></table>`;

const verifiedItem = ([id, item]: Entry): string => {
  const sonar = item.sonarAnalysisId
    ? `<p>SonarQube: gate ${cell(item.sonarQualityGate)}, analysis ${cell(item.sonarAnalysisId)}, analyzed SHA <code>${cell(item.sonarAnalyzedSha)}</code>, target issue patch verified: ${String(item.sonarTargetIssuePatched === true)}${item.sonarProjectUrl ? `, project ${anchor(item.sonarProjectUrl)}` : ""}</p>`
    : note("SonarQube: NOT RECORDED");
  return `<li class="item"><h3><code>${cell(id)}</code></h3><p>${badge("draft — human review required, unmerged")}</p><p>Draft PR: ${item.url ? anchor(item.url) : "UNKNOWN"}</p><p>Candidate SHA: <code>${cell(item.candidateSha)}</code></p><p>Source issue: ${anchor(item.issueUrl, item.issueKey ?? "issue")}</p>${checkTable(item.checks)}${sonar}</li>`;
};

const timeline = (events: LedgerEvent[], empty: string): string =>
  events.length === 0
    ? note(empty)
    : `<ul>${events
        .map(
          (event) =>
            `<li><time>${cell(event.timestamp)}</time> — ${cell(event.message)}</li>`,
        )
        .join("")}</ul>`;

const CSS = `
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
  const watchWindow = started
    ? `Watch window: ${text(started.payload.startedAt)} to ${model.run.endedAt ?? "RUNNING"}; ${text(started.payload.durationSeconds)}s target`
    : "Watch window: NOT A WATCH RUN";
  const completionLine = completed
    ? `Natural completion event: ${text(completed.payload.endedAt)} (monotonic elapsed ${text(completed.payload.monotonicElapsedMs)} ms)`
    : failed
      ? `Watch failed event: ${text(failed.payload.error)}`
      : "Natural completion event: NOT RECORDED";
  const coverage = [
    watchWindow,
    completionLine,
    `Scans completed: ${scansCompleted.length}; scan failures: ${scansFailed.length}; last scan: ${text(lastScan(model)?.timestamp ?? "NONE")}.`,
    `Heartbeats: ${heartbeats.length}; last heartbeat: ${text(lastHeartbeat?.timestamp ?? "NONE")}. Heartbeats prove liveness only and are explicitly not counted as work.`,
    "Model usage/cost: UNKNOWN unless attributable provider data is recorded outside this derived report.",
    "Draft pull requests only; no autonomous merge is enabled.",
    "Passing tests and SonarQube analysis are evidence, not proof of correctness or absence of all defects.",
  ]
    .map((line) => `<li>${escapeHtml(line)}</li>`)
    .join("");
  const integrity = `<ul><li>Ledger events verified: ${events.length}.</li><li>Ledger head: <code>${escapeHtml(events.at(-1)?.eventHash ?? "EMPTY")}</code></li><li>Local hash linking is tamper evidence, not a signature or proof of correctness.</li><li>Reproduce with <code>npm run check</code> in the orchestrator and the recorded pinned verification commands in a clean worktree at the candidate SHA.</li></ul>`;
  const header = `<header><h1>NightShift Proof — Morning Report</h1><p>Run <code>${escapeHtml(model.run.runId)}</code>: <strong>${escapeHtml(model.run.status)}</strong>, ${escapeHtml(model.run.startedAt)} to ${escapeHtml(model.run.endedAt ?? "RUNNING")}.</p>${note("Generated from recorded evidence only: every figure derives from the hash-linked ledger for this run.")}</header>`;
  const stats = [
    card("Verified draft PRs", verified.length),
    card("Needs attention", attention.length),
    card("Scans completed", scansCompleted.length),
    card("Scan failures", scansFailed.length),
    card("Heartbeats", heartbeats.length, "liveness only, not work"),
    card("Ledger events", events.length),
  ].join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NightShift Proof — Morning Report</title>
<style>${CSS}</style>
</head>
<body>
<main class="wrap">
${header}
<div class="stats">${stats}</div>
${section("Needs you first", attention.length ? `<ul>${attention.map(attentionItem).join("")}</ul>` : note("No items need your attention."))}
${section("Verified draft PRs", verified.length ? `<ul class="items">${verified.map(verifiedItem).join("")}</ul>` : note("No verified draft PRs recorded."))}
${section("Agent role handoffs", timeline(handoffs, "No role handoffs recorded."))}
${section("Recovery timeline", timeline(recoveries, "No recoveries recorded."))}
${section("Coverage and limitations", `<ul>${coverage}</ul>`)}
${section("Reproduction and artifact integrity", integrity)}
</main>
</body>
</html>
`;
}
