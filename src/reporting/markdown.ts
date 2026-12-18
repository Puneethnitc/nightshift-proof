import type { LedgerEvent, Run } from "../domain/schemas.js";
import { verifyLedger } from "../evidence/ledger.js";

const text = (value: unknown): string =>
  String(value ?? "UNKNOWN").replace(/[|\r\n]+/g, " ");
export function renderMarkdownReport(
  run: Run,
  events: readonly LedgerEvent[],
): string {
  verifyLedger(events);
  const items = new Map<
    string,
    { status: string; reason: string; url?: string }
  >();
  const recoveries: LedgerEvent[] = [];
  for (const event of events) {
    if (event.type === "work_item.status" && event.workItemId)
      items.set(event.workItemId, {
        status: text(event.payload.status),
        reason: text(event.payload.reason),
        ...(typeof event.payload.url === "string"
          ? { url: event.payload.url }
          : {}),
      });
    if (event.type === "recovery") recoveries.push(event);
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
  return `# NightShift Proof report\n\nRun \`${run.runId}\`: **${run.status}**, ${run.startedAt} to ${run.endedAt ?? "RUNNING"}.\n\n## Needs you first\n\n| Work item | Status | Reason | Draft PR |\n| --- | --- | --- | --- |\n${rows(attention)}\n\n## Verified changes\n\n| Work item | Status | Reason | Draft PR |\n| --- | --- | --- | --- |\n${rows(verified)}\n\n## Attempted but rejected work\n\n${
    all
      .filter(([, item]) =>
        ["FAILED", "QUARANTINED", "SKIPPED"].includes(item.status),
      )
      .map(([id, item]) => `- ${id}: ${item.reason}`)
      .join("\n") || "- None"
  }\n\n## Recovery timeline\n\n${recoveries.map((event) => `- ${event.timestamp}: ${text(event.message)}`).join("\n") || "- No recoveries recorded"}\n\n## Coverage and limitations\n\n- Work items recorded: ${all.length}; verified: ${verified.length}; needing attention: ${attention.length}.\n- Model usage/cost: UNKNOWN.\n- Test-only fake results are not evidence of a real repair or publication.\n\n## Reproduction and artifact integrity\n\n- Ledger events verified: ${events.length}.\n- Ledger head: \`${events.at(-1)?.eventHash ?? "EMPTY"}\`.\n- Local hash linking is tamper evidence, not a signature or proof of correctness.\n`;
}
