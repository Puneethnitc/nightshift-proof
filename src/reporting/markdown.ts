import type { LedgerEvent, Run } from "../domain/schemas.js";
import { verifyLedger } from "../evidence/ledger.js";

const text = (value: unknown): string =>
  String(value ?? "UNKNOWN").replace(/[|\r\n]+/g, " ");
const link = (label: string, value: unknown): string => {
  const raw = typeof value === "string" ? value : "";
  if (/^https?:\/\//.test(raw)) return `[${label}](${raw})`;
  return raw ? `${label} \`${text(raw)}\`` : `${label} UNKNOWN`;
};

interface ItemView {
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
  checks: Array<{
    id: string;
    status: string;
    exitCode: number;
    freshWorktree: boolean;
    candidateSha: string;
  }>;
}

export function renderMarkdownReport(
  run: Run,
  events: readonly LedgerEvent[],
): string {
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
      const payload = event.payload;
      items.set(event.workItemId, {
        status: text(payload.status),
        reason: text(payload.reason),
        ...(typeof payload.url === "string" ? { url: payload.url } : {}),
        ...(typeof payload.issueKey === "string"
          ? { issueKey: payload.issueKey }
          : {}),
        ...(typeof payload.issueUrl === "string"
          ? { issueUrl: payload.issueUrl }
          : {}),
        ...(typeof payload.rule === "string" ? { rule: payload.rule } : {}),
        ...(typeof payload.component === "string"
          ? { component: payload.component }
          : {}),
        ...(typeof payload.candidateSha === "string"
          ? { candidateSha: payload.candidateSha }
          : {}),
        ...(typeof payload.publicationId === "string"
          ? { publicationId: payload.publicationId }
          : {}),
        ...(typeof payload.sonarAnalysisId === "string"
          ? { sonarAnalysisId: payload.sonarAnalysisId }
          : {}),
        ...(typeof payload.sonarAnalyzedSha === "string"
          ? { sonarAnalyzedSha: payload.sonarAnalyzedSha }
          : {}),
        ...(typeof payload.sonarQualityGate === "string"
          ? { sonarQualityGate: payload.sonarQualityGate }
          : {}),
        ...(typeof payload.sonarTargetIssuePatched === "boolean"
          ? {
              sonarTargetIssuePatched: payload.sonarTargetIssuePatched,
            }
          : {}),
        ...(typeof payload.sonarProjectUrl === "string"
          ? { sonarProjectUrl: payload.sonarProjectUrl }
          : {}),
        checks: (Array.isArray(payload.checks) ? payload.checks : [])
          .map((check) =>
            typeof check === "object" && check !== null && !Array.isArray(check)
              ? (check as Record<string, unknown>)
              : undefined,
          )
          .filter(
            (check): check is Record<string, unknown> => check !== undefined,
          )
          .map((check) => ({
            id: text(check.id),
            status: text(check.status),
            exitCode: typeof check.exitCode === "number" ? check.exitCode : -1,
            freshWorktree: check.freshWorktree === true,
            candidateSha: text(check.candidateSha),
          })),
      });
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
  const verified = all.filter(([, item]) => item.status === "PUBLISHED");
  const attention = all.filter(([, item]) => item.status !== "PUBLISHED");
  const rows = (entries: typeof all): string =>
    entries.length
      ? entries
          .map(
            ([id, item]) =>
              `| ${text(id)} | ${item.status} | ${item.reason} | ${text(item.url)} |`,
          )
          .join("\n")
      : "| None | — | — | — |";

  const verifiedDetails = verified
    .map(([id, item]) => {
      const lines = [
        `### \`${id}\``,
        `- Status: **${item.status}** — ${item.reason}`,
        `- Source issue: ${link(item.issueKey ?? "issue", item.issueUrl)}${item.rule ? ` (rule \`${item.rule}\`${item.component ? `, \`${item.component}\`` : ""})` : ""}`,
        `- Draft PR (human review required, unmerged): ${item.url ? `[${item.url}](${item.url})` : "UNKNOWN"}`,
        `- Candidate SHA: \`${text(item.candidateSha)}\``,
      ];
      if (item.checks.length > 0) {
        lines.push(
          `- Executed checks: ${item.checks
            .map(
              (check) =>
                `\`${check.id}\` ${check.status} (exit ${check.exitCode}, fresh worktree: ${String(check.freshWorktree)}, SHA \`${check.candidateSha}\`)`,
            )
            .join("; ")}`,
        );
      } else {
        lines.push("- Executed checks: NONE RECORDED");
      }
      if (item.sonarAnalysisId) {
        lines.push(
          `- SonarQube: gate **${text(item.sonarQualityGate)}**, analysis \`${item.sonarAnalysisId}\`, analyzed SHA \`${text(item.sonarAnalyzedSha)}\`, target issue patch verified: ${String(item.sonarTargetIssuePatched)}${item.sonarProjectUrl ? `, project ${item.sonarProjectUrl}` : ""}`,
        );
      } else {
        lines.push("- SonarQube: NOT RECORDED");
      }
      return lines.join("\n");
    })
    .join("\n\n");

  const lastHeartbeat = heartbeats.at(-1);
  const watchWindow = started
    ? `- Watch window: ${text(started.payload.startedAt)} to ${run.endedAt ?? "RUNNING"}; ${text(started.payload.durationSeconds)}s target`
    : "- Watch window: NOT A WATCH RUN";
  const completionLine = completed
    ? `- Natural completion event: ${text(completed.payload.endedAt)} (monotonic elapsed ${text(completed.payload.monotonicElapsedMs)} ms)`
    : failed
      ? `- Watch failed event: ${text(failed.payload.error)}`
      : "- Natural completion event: NOT RECORDED";

  return `# NightShift Proof report

Run \`${run.runId}\`: **${run.status}**, ${run.startedAt} to ${run.endedAt ?? "RUNNING"}.

## Needs you first

| Work item | Status | Reason | Draft PR |
| --- | --- | --- | --- |
${rows(attention)}

## Verified changes

| Work item | Status | Reason | Draft PR |
| --- | --- | --- | --- |
${rows(verified)}

${verifiedDetails || "No verified draft PRs recorded."}

## Attempted but rejected work

${
  all
    .filter(([, item]) =>
      ["FAILED", "QUARANTINED", "SKIPPED"].includes(item.status),
    )
    .map(([id, item]) => `- ${id}: ${item.reason}`)
    .join("\n") || "- None"
}

## Agent role handoffs

${handoffs.map((event) => `- ${event.timestamp}: ${text(event.message)}`).join("\n") || "- No role handoffs recorded"}

## Recovery timeline

${recoveries.map((event) => `- ${event.timestamp}: ${text(event.message)}`).join("\n") || "- No recoveries recorded"}

## Coverage and limitations

${watchWindow}
${completionLine}
- Work items recorded: ${all.length}; verified: ${verified.length}; needing attention: ${attention.length}.
- Scans completed: ${scansCompleted.length}; scan failures: ${scansFailed.length}; last scan: ${text(scansCompleted.at(-1)?.timestamp ?? scansFailed.at(-1)?.timestamp ?? "NONE")}.
- Heartbeats: ${heartbeats.length}; last heartbeat: ${text(lastHeartbeat?.timestamp ?? "NONE")}. Heartbeats prove liveness only and are explicitly not counted as work.
- Model usage/cost: UNKNOWN unless attributable provider data is recorded outside this derived report.
- Test-only fake results are not evidence of a real repair or publication.
- Passing tests and SonarQube analysis are evidence, not proof of correctness or absence of all defects.
- Draft pull requests require human review; no autonomous merge is enabled.

## Reproduction and artifact integrity

- Ledger events verified: ${events.length}.
- Ledger head: \`${events.at(-1)?.eventHash ?? "EMPTY"}\`.
- Local hash linking is tamper evidence, not a signature or proof of correctness.
- Reproduce with \`npm run check\` in the orchestrator and the recorded pinned verification commands in a clean worktree at the candidate SHA.
`;
}
