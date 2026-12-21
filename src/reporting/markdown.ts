import type { LedgerEvent, Run } from "../domain/schemas.js";
import type { ReportModel } from "./model.js";
import { buildReportModel, lastScan, text } from "./model.js";

const link = (label: string, value: unknown): string => {
  const raw = typeof value === "string" ? value : "";
  if (/^https?:\/\//.test(raw)) return `[${label}](${raw})`;
  return raw ? `${label} \`${text(raw)}\`` : `${label} UNKNOWN`;
};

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
  const rows = (entries: ReportModel["items"]): string =>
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
    ? `- Watch window: ${text(started.payload.startedAt)} to ${model.run.endedAt ?? "RUNNING"}; ${text(started.payload.durationSeconds)}s target`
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
  model.rejected.map(([id, item]) => `- ${id}: ${item.reason}`).join("\n") ||
  "- None"
}

## Agent role handoffs

${handoffs.map((event) => `- ${event.timestamp}: ${text(event.message)}`).join("\n") || "- No role handoffs recorded"}

## Recovery timeline

${recoveries.map((event) => `- ${event.timestamp}: ${text(event.message)}`).join("\n") || "- No recoveries recorded"}

## Coverage and limitations

${watchWindow}
${completionLine}
- Work items recorded: ${model.items.length}; verified: ${verified.length}; needing attention: ${attention.length}.
- Scans completed: ${scansCompleted.length}; scan failures: ${scansFailed.length}; last scan: ${text(lastScan(model)?.timestamp ?? "NONE")}.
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
