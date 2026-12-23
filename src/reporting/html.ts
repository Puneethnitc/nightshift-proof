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
  return `<div class="summary-chips">${statusChips}${reasonChips}</div><p class="note">Left for human review — no verified draft PR was recorded for these items.</p>`;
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
:root{color-scheme:dark;--bg:#080d14;--panel:#0f1824;--panel-2:#121f2e;--border:#203247;--text:#e6edf3;--muted:#8ea3b8;--brand:#38bdf8;--brand-2:#818cf8;--ok:#34d399;--warn:#fbbf24;--danger:#f87171;--ink:#0b1118}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:radial-gradient(900px 520px at 8% -8%,rgba(56,189,248,.16),transparent 62%),radial-gradient(820px 520px at 96% 0%,rgba(129,140,248,.13),transparent 55%),var(--bg);color:var(--text);font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.55}
.wrap{max-width:1080px;margin:0 auto;padding:36px 20px 72px}
a{color:var(--brand);text-decoration-thickness:1px;text-underline-offset:2px}
a:hover{color:#7dd3fc}
code{display:inline-block;max-width:100%;background:#0a131e;border:1px solid var(--border);border-radius:6px;padding:1px 6px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.85em;overflow-wrap:anywhere;vertical-align:baseline}
h1,h2,h3,h4{line-height:1.25}
.hero{position:relative;overflow:hidden;background:linear-gradient(135deg,rgba(18,31,46,.96),rgba(11,20,32,.96));border:1px solid var(--border);border-radius:18px;padding:28px;margin:0 0 22px;box-shadow:0 20px 60px rgba(0,0,0,.25)}
.hero::after{content:"";position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,var(--brand),var(--brand-2),var(--ok))}
.hero-head{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
.eyebrow{margin:0 0 6px;color:var(--brand);font-size:.75rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
.hero h1{font-size:clamp(1.75rem,4vw,2.5rem);margin:0;letter-spacing:-.03em}
.run-line{margin:12px 0 0;color:var(--muted);font-size:.93rem}
.lede{margin:14px 0 0;font-size:1.08rem;color:#d7e3ef}
.note{color:var(--muted);font-size:.88rem}
.hero .note{margin:8px 0 0}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;background:rgba(251,146,60,.15);color:#fdba74;border:1px solid rgba(251,146,60,.35);font-weight:700;font-size:.78rem}
.pill{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:.76rem;font-weight:800;letter-spacing:.02em;white-space:nowrap;border:1px solid transparent}
.pill.ok{background:rgba(52,211,153,.14);color:#6ee7b7;border-color:rgba(52,211,153,.35)}
.pill.warn{background:rgba(251,191,36,.14);color:#fcd34d;border-color:rgba(251,191,36,.35)}
.pill.danger{background:rgba(248,113,113,.14);color:#fca5a5;border-color:rgba(248,113,113,.35)}
.pill.info{background:rgba(56,189,248,.14);color:#7dd3fc;border-color:rgba(56,189,248,.35)}
.pill.neutral{background:rgba(142,163,184,.14);color:#cbd5e1;border-color:rgba(142,163,184,.35)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:12px;margin:22px 0 0}
.card{background:rgba(8,13,20,.6);border:1px solid var(--border);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:3px}
.card .value{font-size:1.65rem;font-weight:800;color:var(--ok);letter-spacing:-.02em}
.card .label{color:var(--muted);font-size:.82rem;font-weight:600}
.card .note{font-size:.72rem;line-height:1.35}
section{background:linear-gradient(180deg,rgba(17,29,44,.94),rgba(12,21,33,.94));border:1px solid var(--border);border-radius:16px;padding:22px;margin:20px 0;box-shadow:0 12px 36px rgba(0,0,0,.14)}
section h2{margin:0 0 14px;font-size:1.2rem;color:#bae6fd;letter-spacing:-.01em}
section h3{font-size:1rem;margin:0}
section h4{font-size:.86rem;margin:18px 0 6px;color:#c4b5fd;text-transform:uppercase;letter-spacing:.08em}
.summary-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}
.chip{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;border:1px solid var(--border);background:rgba(8,13,20,.55);color:#cbd5e1;font-size:.76rem;font-weight:600}
.attention-group{margin:18px 0 0;padding-top:16px;border-top:1px solid var(--border)}
.attention-group h3{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;color:#fcd34d}
.counter{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:22px;padding:0 7px;border-radius:999px;background:rgba(251,191,36,.14);border:1px solid rgba(251,191,36,.35);font-size:.75rem;font-weight:800}
.table-wrap{overflow-x:auto;border:1px solid var(--border);border-radius:10px;margin:8px 0}
table{width:100%;border-collapse:collapse;min-width:640px}
th,td{text-align:left;padding:9px 11px;border-bottom:1px solid var(--border);font-size:.86rem;vertical-align:top}
th{color:#c4b5fd;font-size:.75rem;text-transform:uppercase;letter-spacing:.06em;background:rgba(8,13,20,.5)}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover{background:rgba(56,189,248,.04)}
.micro{display:block;max-width:240px;margin-top:5px;padding:0;border:0;background:transparent;color:var(--muted);font-size:.7rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.items{padding-left:0;list-style:none;margin:0}
.item{padding:0}
.verified-card{background:rgba(8,13,20,.5);border:1px solid rgba(52,211,153,.28);border-radius:14px;padding:20px}
.item-head{display:flex;gap:14px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}
.item-head h3{margin:0;font-size:1rem;font-weight:600}
.item-head h3 code{background:transparent;border:0;padding:0;color:#d7e3ef;font-size:.88rem}
.action-row{margin:14px 0}
.button{display:inline-flex;align-items:center;gap:6px;padding:8px 13px;border-radius:9px;background:var(--brand);color:#04131f;font-weight:800;text-decoration:none;font-size:.9rem}
.button:hover{background:#7dd3fc;color:#04131f}
.meta-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0 0}
.meta,.chain-step{display:flex;flex-direction:column;gap:4px;min-width:0}
.meta-label{display:block;color:var(--muted);font-size:.73rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.chain{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:8px 0 0}
.chain-step{background:rgba(8,13,20,.55);border:1px solid var(--border);border-radius:10px;padding:12px;min-width:0}
.attention-table{min-width:820px;table-layout:fixed}
.attention-table td{overflow-wrap:anywhere}
.attention-table td code{white-space:normal}
.chain-step .pill{align-self:flex-start}
.timeline{list-style:none;margin:8px 0 0;padding:0;border-left:2px solid var(--border);margin-left:6px}
.timeline li{position:relative;padding:0 0 16px 20px}
.timeline li:last-child{padding-bottom:0}
.timeline li::before{content:"";position:absolute;left:-6px;top:7px;width:10px;height:10px;border-radius:50%;background:var(--brand);box-shadow:0 0 0 3px rgba(56,189,248,.16)}
.timeline time{display:block;color:#7dd3fc;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.76rem;margin-bottom:2px}
.timeline span{display:block;color:#d7e3ef;font-size:.9rem;overflow-wrap:anywhere}
.coverage-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}
.fact{background:rgba(8,13,20,.48);border:1px solid var(--border);border-radius:10px;padding:12px;color:#cbd5e1;font-size:.86rem}
.fact:last-child{grid-column:1/-1}
.integrity-list{margin:0;padding-left:20px}
.integrity-list li{margin:7px 0;color:#cbd5e1;font-size:.9rem;overflow-wrap:anywhere}
.integrity-list code{white-space:normal}
.footer{margin:26px 0 0;text-align:center;color:var(--muted);font-size:.78rem}
@media(max-width:720px){.wrap{padding:20px 12px 48px}.hero,section{padding:18px;border-radius:13px}.hero-head{align-items:flex-start}.card .value{font-size:1.4rem}.meta-grid,.chain{grid-template-columns:1fr}}
@media print{body{background:#fff;color:#111}.wrap{max-width:none;padding:0}.hero,section,.card,.verified-card,.fact,.chain-step,.item-head .badge{background:#fff!important;color:#111!important;border-color:#bbb!important;box-shadow:none!important}.card .value{color:#047857}a{color:#0b5cad}.note,.card .label,.meta-label,.run-line{color:#444}.timeline span,.fact,.integrity-list li{color:#111}.pill,.chip,.badge{border-color:#999;color:#111;background:#f4f4f4}}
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
  const header = `<header class="hero"><div class="hero-head"><div><p class="eyebrow">Proof-carrying overnight automation</p><h1>NightShift Proof — Morning Report</h1></div>${pill(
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
<footer class="footer">NightShift Proof · evidence-only morning report · generated from the hash-linked ledger</footer>
</main>
</body>
</html>
`;
}
