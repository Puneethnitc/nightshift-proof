import type { LedgerEvent, Run } from "../domain/schemas.js";
import type { CheckView, ReportModel } from "./model.js";
import { buildReportModel, lastScan, text } from "./model.js";

type Entry = ReportModel["items"][number];
type ReportItem = Entry[1];
type Tone = "ok" | "warn" | "danger" | "info" | "neutral";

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

function linkify(value: string): string {
  return value
    .split(/(https?:\/\/[^\s)]+)/g)
    .map((part) => {
      const url = trustedUrl(part);
      return url
        ? `<a href="${escapeMarkup(url)}">${escapeMarkup(part)}</a>`
        : escapeMarkup(part);
    })
    .join("");
}

function note(message: string): string {
  return `<p class="note">${escapeMarkup(message)}</p>`;
}

function badge(label: string): string {
  return `<span class="badge">${escapeMarkup(label)}</span>`;
}

function pill(label: string, tone: Tone = "neutral"): string {
  return `<span class="pill ${tone}">${escapeMarkup(label)}</span>`;
}

function plural(
  count: number,
  singular: string,
  pluralForm = `${singular}s`,
): string {
  return count === 1 ? singular : pluralForm;
}

function statusTone(status: string): Tone {
  switch (status) {
    case "PUBLISHED":
    case "PASSED":
    case "OK":
    case "COMPLETED":
      return "ok";
    case "QUARANTINED":
    case "NEEDS_HUMAN":
    case "SKIPPED":
      return "warn";
    case "FAILED":
      return "danger";
    case "RUNNING":
      return "info";
    default:
      return "neutral";
  }
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "UNKNOWN";
  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function timestampMs(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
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

function splitReason(reason: string): { category: string; detail: string } {
  const prefix = "NEEDS_HUMAN: ";
  const withoutPrefix = reason.startsWith(prefix)
    ? reason.slice(prefix.length)
    : reason;
  const separator = withoutPrefix.indexOf(": ");
  if (separator === -1) {
    return { category: withoutPrefix, detail: "" };
  }
  return {
    category: withoutPrefix.slice(0, separator),
    detail: withoutPrefix.slice(separator + 2),
  };
}

function valueCounts(values: readonly string[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
}

function attentionGroups(entries: readonly Entry[]): Array<[string, Entry[]]> {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const category = splitReason(entry[1].reason).category;
    const group = groups.get(category) ?? [];
    group.push(entry);
    groups.set(category, group);
  }
  return [...groups.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
  );
}

function attentionSummary(entries: readonly Entry[]): string {
  const statusChips = valueCounts(entries.map(([, item]) => item.status))
    .map(([status, count]) => pill(`${status} · ${count}`, statusTone(status)))
    .join("");
  const reasonChips = valueCounts(
    entries.map(([, item]) => splitReason(item.reason).category),
  )
    .map(
      ([category, count]) =>
        `<span class="chip">${cell(category)} · ${count}</span>`,
    )
    .join("");
  return `<div class="summary-chips">${statusChips}${reasonChips}</div><p class="note">Left for human review. No verified draft PR was recorded for these items.</p>`;
}

function attentionTable(entries: readonly Entry[]): string {
  const details = entries.map(([, item]) => splitReason(item.reason).detail);
  const hasDetail = details.some(Boolean);
  const headers = hasDetail
    ? ["Issue", "Status", "Rule", "Component", "Detail"]
    : ["Issue", "Status", "Rule", "Component"];
  const widths = hasDetail
    ? ["19%", "12%", "18%", "18%", "33%"]
    : ["30%", "14%", "26%", "30%"];
  const colgroup = `<colgroup>${widths
    .map((width) => `<col style="width:${width}">`)
    .join("")}</colgroup>`;
  const head = `<thead><tr>${headers
    .map((header) => `<th>${header}</th>`)
    .join("")}</tr></thead>`;
  const rows = entries
    .map(([identifier, item], index) => {
      const detail = details[index] ?? "";
      const issue = anchor(item.issueUrl, item.issueKey ?? "issue");
      const rule = item.rule ? `<code>${cell(item.rule)}</code>` : "UNKNOWN";
      const component = item.component
        ? `<code>${cell(item.component)}</code>`
        : "UNKNOWN";
      const detailCell = hasDetail
        ? `<td>${
            detail
              ? linkify(detail)
              : `<span class="note">No further detail recorded.</span>`
          }</td>`
        : "";
      return `<tr><td><div>${issue}</div><code class="micro" title="${escapeMarkup(
        identifier,
      )}">${cell(identifier)}</code></td><td>${pill(
        item.status,
        statusTone(item.status),
      )}</td><td>${rule}</td><td>${component}</td>${detailCell}</tr>`;
    })
    .join("");
  return `<div class="table-wrap"><table class="attention-table">${colgroup}${head}<tbody>${rows}</tbody></table></div>`;
}

function attentionBody(entries: readonly Entry[]): string {
  if (entries.length === 0) return note("No items need your attention.");
  return `${attentionSummary(entries)}${attentionGroups(entries)
    .map(
      ([category, grouped]) =>
        `<div class="attention-group"><h3><code>${cell(
          category,
        )}</code><span class="counter">${grouped.length}</span></h3>${attentionTable(
          grouped,
        )}</div>`,
    )
    .join("")}`;
}

function checkRow(check: CheckView): string {
  const passed = check.status === "PASSED" && check.exitCode === 0;
  return `<tr><td><code>${cell(check.id)}</code></td><td>${pill(
    check.status,
    passed ? "ok" : "warn",
  )}</td><td>${escapeMarkup(
    String(check.exitCode),
  )}</td><td>${check.freshWorktree ? "yes" : "no"}</td><td><code>${cell(
    check.candidateSha,
  )}</code></td></tr>`;
}

function checkTable(checks: readonly CheckView[]): string {
  if (checks.length === 0) {
    return note("Executed checks: NONE RECORDED");
  }
  return `<div class="table-wrap"><table><thead><tr><th>Check</th><th>Status</th><th>Exit</th><th>Fresh worktree</th><th>SHA</th></tr></thead><tbody>${checks
    .map(checkRow)
    .join("")}</tbody></table></div>`;
}

function sonarEvidence(item: ReportItem): string {
  if (!item.sonarAnalysisId) {
    return note("SonarQube: NOT RECORDED");
  }
  const gateTone: Tone = item.sonarQualityGate === "OK" ? "ok" : "warn";
  const targetVerified = item.sonarTargetIssuePatched === true;
  const shaMatches = Boolean(
    item.candidateSha &&
    item.sonarAnalyzedSha &&
    item.candidateSha === item.sonarAnalyzedSha,
  );
  const shaPill =
    item.candidateSha && item.sonarAnalyzedSha
      ? pill(
          shaMatches ? "matches candidate" : "differs from candidate",
          shaMatches ? "ok" : "danger",
        )
      : "";
  const project = item.sonarProjectUrl
    ? `<p class="note">SonarQube project: ${anchor(item.sonarProjectUrl)}</p>`
    : "";
  return `<div class="chain"><div class="chain-step"><span class="meta-label">SonarQube gate</span>${pill(
    text(item.sonarQualityGate),
    gateTone,
  )}</div><div class="chain-step"><span class="meta-label">Analysis</span><code>${cell(
    item.sonarAnalysisId,
  )}</code></div><div class="chain-step"><span class="meta-label">Analyzed SHA</span><code>${cell(
    item.sonarAnalyzedSha,
  )}</code>${shaPill}</div><div class="chain-step"><span class="meta-label">Target issue patch verified</span>${pill(
    String(targetVerified),
    targetVerified ? "ok" : "warn",
  )}</div></div>${project}`;
}

function verifiedEntry([identifier, item]: Entry): string {
  const prNumber = item.publicationId
    ? ` #${escapeMarkup(item.publicationId)}`
    : "";
  const prUrl = trustedUrl(item.url);
  const action = prUrl
    ? `<a class="button" href="${escapeMarkup(
        prUrl,
      )}">Open draft PR${prNumber} on GitHub</a>`
    : `<span class="note">Draft PR: ${
        item.url ? "UNSAFE URL" : "NOT RECORDED"
      }</span>`;
  return `<li class="item verified-card"><div class="item-head"><div><p class="eyebrow">Verified open draft PR${prNumber}</p><h3><code>${cell(
    identifier,
  )}</code></h3></div>${badge(
    "draft — human review required, unmerged",
  )}</div><div class="action-row">${action}</div><div class="meta-grid"><div class="meta"><span class="meta-label">Source issue</span>${anchor(
    item.issueUrl,
    item.issueKey ?? "issue",
  )}</div><div class="meta"><span class="meta-label">Rule</span><code>${cell(
    item.rule ?? "UNKNOWN",
  )}</code></div><div class="meta"><span class="meta-label">Component</span><code>${cell(
    item.component ?? "UNKNOWN",
  )}</code></div><div class="meta"><span class="meta-label">Candidate SHA</span><code>${cell(
    item.candidateSha ?? "UNKNOWN",
  )}</code></div></div><h4>Executed checks</h4>${checkTable(
    item.checks,
  )}<h4>Exact-head SonarQube evidence</h4>${sonarEvidence(item)}</li>`;
}

function verifiedBody(entries: readonly Entry[]): string {
  if (entries.length === 0) return note("No verified draft PRs recorded.");
  return `<ul class="items">${entries.map(verifiedEntry).join("")}</ul>`;
}

function timeline(events: readonly LedgerEvent[], emptyLabel: string): string {
  if (events.length === 0) {
    return note(emptyLabel);
  }
  const first = timestampMs(events[0]?.timestamp);
  const last = timestampMs(events.at(-1)?.timestamp);
  const span =
    first !== undefined && last !== undefined && last >= first
      ? `<p class="note">Span: ${formatDuration(last - first)} across ${events.length} ${plural(
          events.length,
          "event",
        )}.</p>`
      : "";
  return `${span}<ol class="timeline">${events
    .map(
      (event) =>
        `<li><time>${cell(event.timestamp)}</time><span>${cell(
          event.message,
        )}</span></li>`,
    )
    .join("")}</ol>`;
}

function completedPayload(completed: { payload: unknown }): {
  endedAt: unknown;
  monotonicElapsedMs: unknown;
} {
  return completed.payload as { endedAt: unknown; monotonicElapsedMs: unknown };
}

function coverageBlock(model: ReportModel): string {
  const lastHeartbeat = model.heartbeats.at(-1);
  const lastScanEvent = lastScan(model);
  const watchWindow = model.started
    ? `Watch window: ${text(model.started.payload.startedAt)} to ${model.run.endedAt ?? "RUNNING"}; ${text(model.started.payload.durationSeconds)}s target`
    : "Watch window: NOT A WATCH RUN";
  const completionPayload = model.completed
    ? completedPayload(model.completed)
    : undefined;
  const monotonicRaw =
    completionPayload !== undefined
      ? Number(completionPayload.monotonicElapsedMs)
      : NaN;
  const formattedMonotonic =
    Number.isFinite(monotonicRaw) && monotonicRaw >= 0
      ? ` (${formatDuration(monotonicRaw)})`
      : "";
  const completionLine =
    completionPayload !== undefined
      ? `Natural completion event: ${text(completionPayload.endedAt)} (monotonic elapsed ${text(completionPayload.monotonicElapsedMs)} ms)${formattedMonotonic}`
      : model.failed
        ? `Watch failed event: ${text(model.failed.payload.error)}`
        : "Natural completion event: NOT RECORDED";
  const scanLine = `Scans completed: ${model.scansCompleted.length}; scan failures: ${model.scansFailed.length}; last scan: ${text(lastScanEvent?.timestamp ?? "NONE")}.`;
  const heartbeatLine = `Heartbeats: ${model.heartbeats.length}; last heartbeat: ${text(lastHeartbeat?.timestamp ?? "NONE")}. Heartbeats prove liveness only and are explicitly not counted as work.`;
  const facts = [
    watchWindow,
    completionLine,
    scanLine,
    heartbeatLine,
    "Model usage/cost: UNKNOWN unless attributable provider data is recorded outside this derived report.",
    "Draft pull requests only; no autonomous merge is enabled.",
    "Passing tests and SonarQube analysis are evidence, not proof of correctness or absence of all defects.",
  ];
  return `<div class="coverage-grid">${facts
    .map((line) => `<div class="fact">${escapeMarkup(line)}</div>`)
    .join("")}</div>`;
}

function integrityBlock(events: readonly LedgerEvent[]): string {
  const headHash = events.at(-1)?.eventHash ?? "EMPTY";
  return `<ul class="integrity-list"><li>Ledger events verified: ${events.length}.</li><li>Ledger head: <code>${escapeMarkup(
    headHash,
  )}</code></li><li>Local hash linking is tamper evidence, not a signature or proof of correctness.</li><li>Reproduce with <code>npm run check</code> in the orchestrator and the recorded pinned verification commands in a clean worktree at the candidate SHA.</li></ul>`;
}

function summarySentence(model: ReportModel): string {
  return `${model.verified.length} verified open draft ${plural(
    model.verified.length,
    "PR",
  )} · ${model.attention.length} ${plural(
    model.attention.length,
    "item",
  )} needing human attention · ${model.recoveries.length} ${plural(
    model.recoveries.length,
    "recovery",
    "recoveries",
  )} recorded.`;
}

const STYLES = `
:root{color-scheme:dark;--bg:#0b0e12;--surface:#12171d;--surface-2:#171d25;--surface-3:#0e1319;--border:#27313c;--border-strong:#3a4756;--text:#eef2f5;--muted:#94a3b1;--faint:#6f7d8b;--accent:#62b6c8;--accent-soft:#a9dbe4;--ok:#5cc99a;--warn:#d9a441;--danger:#df7a7a;--font-sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;--font-serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;--font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-sans);line-height:1.55;-webkit-font-smoothing:antialiased}
.wrap{max-width:1060px;margin:0 auto;padding:40px 24px 80px}
a{color:var(--accent-soft);text-decoration-thickness:1px;text-decoration-color:#3e5a63;text-underline-offset:3px}
a:hover{color:#d3f0f5}
code{display:inline-block;max-width:100%;background:var(--surface-3);border:1px solid var(--border);border-radius:4px;padding:1px 6px;font-family:var(--font-mono);font-size:.84em;color:#dce6ee;overflow-wrap:anywhere;vertical-align:baseline}
h1,h2,h3,h4{line-height:1.22}
.hero{background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--accent);border-radius:6px;padding:32px;margin:0 0 24px}
.hero-head{display:flex;gap:20px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
.eyebrow{margin:0 0 10px;color:var(--accent);font-size:.72rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.hero h1{font-family:var(--font-serif);font-size:clamp(2rem,4.4vw,3rem);font-weight:600;margin:0;letter-spacing:-.02em}
.run-line{margin:14px 0 0;color:var(--muted);font-size:.9rem}
.lede{margin:18px 0 0;font-size:1.05rem;color:#d7e0e8;max-width:760px}
.note{color:var(--muted);font-size:.86rem}
.hero .note{margin:10px 0 0}
.badge{display:inline-block;padding:3px 8px;border-radius:4px;background:#2a2114;color:#e5b867;border:1px solid #4b3a1d;font-weight:650;font-size:.74rem;letter-spacing:.01em}
.pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:4px;font-size:.72rem;font-weight:700;letter-spacing:.03em;white-space:nowrap;border:1px solid transparent;font-family:var(--font-mono)}
.pill.ok{background:#10251d;color:#86dbb6;border-color:#254b3a}
.pill.warn{background:#2a2114;color:#e8be72;border-color:#4b3a1d}
.pill.danger{background:#2b1818;color:#eda3a3;border-color:#553030}
.pill.info{background:#10232a;color:#9fd9e4;border-color:#274954}
.pill.neutral{background:#1a2028;color:#c5ced8;border-color:#343f4c}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:10px;margin:26px 0 0}
.card{background:var(--surface-3);border:1px solid var(--border);border-radius:5px;padding:14px 15px;display:flex;flex-direction:column;gap:3px}
.card .value{font-size:1.65rem;font-weight:700;color:var(--text);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.card .label{color:var(--muted);font-size:.77rem;font-weight:600}
.card .note{font-size:.7rem;line-height:1.35;color:var(--faint)}
section{background:var(--surface);border:1px solid var(--border);border-radius:6px;padding:26px;margin:20px 0}
section h2{font-family:var(--font-serif);margin:0 0 16px;font-size:1.35rem;font-weight:600;color:var(--text);letter-spacing:-.01em;padding-bottom:12px;border-bottom:1px solid var(--border)}
section h3{font-size:.98rem;margin:0}
section h4{font-size:.74rem;margin:20px 0 8px;color:var(--accent);text-transform:uppercase;letter-spacing:.1em}
.summary-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}
.chip{display:inline-flex;align-items:center;padding:2px 8px;border-radius:4px;border:1px solid var(--border);background:var(--surface-3);color:#c8d3de;font-size:.74rem;font-weight:600;font-family:var(--font-mono)}
.attention-group{margin:22px 0 0;padding-top:18px;border-top:1px solid var(--border)}
.attention-group h3{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;color:#e3b967;font-family:var(--font-mono);font-size:.86rem}
.counter{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 6px;border-radius:4px;background:#2a2114;border:1px solid #4b3a1d;font-size:.7rem;font-weight:700;font-family:var(--font-mono)}
.table-wrap{overflow-x:auto;border:1px solid var(--border);border-radius:5px;margin:10px 0}
table{width:100%;border-collapse:collapse;min-width:640px}
th,td{text-align:left;padding:9px 11px;border-bottom:1px solid var(--border);font-size:.84rem;vertical-align:top}
th{color:var(--muted);font-size:.69rem;text-transform:uppercase;letter-spacing:.09em;background:var(--surface-3);font-weight:700}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover{background:#151d26}
.micro{display:block;max-width:240px;margin-top:5px;padding:0;border:0;background:transparent;color:var(--faint);font-size:.67rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.items{padding-left:0;list-style:none;margin:0}
.item{padding:0}
.verified-card{background:var(--surface-3);border:1px solid var(--border-strong);border-left:3px solid var(--ok);border-radius:5px;padding:22px}
.item-head{display:flex;gap:14px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}
.item-head h3{margin:0;font-size:1rem;font-weight:600}
.item-head h3 code{background:transparent;border:0;padding:0;color:#dce6ee;font-size:.85rem}
.action-row{margin:16px 0 0}
.button{display:inline-flex;align-items:center;gap:6px;padding:8px 13px;border-radius:4px;background:#d8e9ee;color:#081116;font-weight:700;text-decoration:none;font-size:.86rem;border:1px solid #d8e9ee}
.button:hover{background:#eef7f9;border-color:#eef7f9;color:#081116}
.meta-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0 0}
.meta,.chain-step{display:flex;flex-direction:column;gap:4px;min-width:0}
.meta-label{display:block;color:var(--faint);font-size:.69rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em}
.chain{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:8px 0 0}
.chain-step{background:var(--surface);border:1px solid var(--border);border-radius:5px;padding:12px;min-width:0}
.attention-table{min-width:820px;table-layout:fixed}
.attention-table td{overflow-wrap:anywhere}
.attention-table td code{white-space:normal}
.chain-step .pill{align-self:flex-start}
.timeline{list-style:none;margin:8px 0 0 4px;padding:0;border-left:1px solid var(--border)}
.timeline li{position:relative;padding:0 0 16px 20px}
.timeline li:last-child{padding-bottom:0}
.timeline li::before{content:"";position:absolute;left:-4.5px;top:7px;width:8px;height:8px;border-radius:50%;background:var(--accent)}
.timeline time{display:block;color:var(--accent);font-family:var(--font-mono);font-size:.73rem;margin-bottom:2px}
.timeline span{display:block;color:#d5dee6;font-size:.88rem;overflow-wrap:anywhere}
.coverage-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}
.fact{background:var(--surface-3);border:1px solid var(--border);border-radius:5px;padding:13px;color:#cbd6e0;font-size:.84rem}
.fact:last-child{grid-column:1/-1}
.integrity-list{margin:0;padding-left:20px}
.integrity-list li{margin:7px 0;color:#cbd6e0;font-size:.88rem;overflow-wrap:anywhere}
.integrity-list code{white-space:normal}
.footer{margin:28px 0 0;padding-top:16px;border-top:1px solid var(--border);color:var(--faint);font-size:.75rem}
@media(max-width:720px){.wrap{padding:20px 12px 48px}.hero,section{padding:18px;border-radius:5px}.hero-head{align-items:flex-start}.card .value{font-size:1.4rem}.meta-grid,.chain{grid-template-columns:1fr}}
@media print{body{background:#fff;color:#111}.wrap{max-width:none;padding:0}.hero,section,.card,.verified-card,.fact,.chain-step,.item-head .badge{background:#fff!important;color:#111!important;border-color:#bbb!important;box-shadow:none!important}.card .value{color:#047857}a{color:#0b5cad}.note,.card .label,.meta-label,.run-line,.card .note{color:#444}.timeline span,.fact,.integrity-list li{color:#111}.pill,.chip,.badge{border-color:#999;color:#111;background:#f4f4f4}}
`;

export function renderHtmlReport(
  run: Run,
  events: readonly LedgerEvent[],
): string {
  const model = buildReportModel(run, events);
  const { run: runInfo } = model;
  const stats = [
    card("Verified draft PRs", model.verified.length, "human review, unmerged"),
    card("Needs attention", model.attention.length, "left for human review"),
    card(
      "Scans completed",
      model.scansCompleted.length,
      `${model.scansFailed.length} failed`,
    ),
    card("Recoveries", model.recoveries.length),
    card("Heartbeats", model.heartbeats.length, "liveness only, not work"),
    card("Ledger events", events.length),
  ].join("");
  const header = `<header class="hero"><div class="hero-head"><div><p class="eyebrow">Evidence-only overnight report</p><h1>NightShift Proof — Morning Report</h1></div>${pill(
    runInfo.status,
    statusTone(runInfo.status),
  )}</div><p class="run-line">Run <code>${escapeMarkup(
    runInfo.runId,
  )}</code> · ${escapeMarkup(runInfo.startedAt)} → ${escapeMarkup(
    model.run.endedAt ?? "RUNNING",
  )}</p><p class="lede">${escapeMarkup(
    summarySentence(model),
  )}</p>${note("Generated from recorded evidence only: every figure derives from the hash-linked ledger for this run.")}<div class="stats">${stats}</div></header>`;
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
${section("Needs you first", attentionBody(model.attention))}
${section("Verified draft PRs", verifiedBody(model.verified))}
${section("Agent role handoffs", timeline(model.handoffs, "No role handoffs recorded."))}
${section("Recovery timeline", timeline(model.recoveries, "No recoveries recorded."))}
${section("Coverage and limitations", coverageBlock(model))}
${section("Reproduction and artifact integrity", integrityBlock(events))}
<footer class="footer">Evidence-only morning report generated from the hash-linked ledger.</footer>
</main>
</body>
</html>
`;
}
