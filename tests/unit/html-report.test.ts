import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { HashLinkedLedger } from "../../src/evidence/ledger.js";
import { renderHtmlReport } from "../../src/reporting/html.js";
import { CANDIDATE_SHA, item, run, START } from "../fixtures/domain.js";

const MALICIOUS = "<script>alert(1)</script>";

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "nightshift-html-test-"));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  return new HashLinkedLedger(join(dir, "events.jsonl"));
}

async function richEvents(
  t: TestContext,
): Promise<
  ReturnType<HashLinkedLedger["read"]> extends Promise<infer E> ? E : never
> {
  const ledger = await fixture(t);
  const failed = item("AX-1");
  const published = item("AX-2");
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    workItemId: failed.workItemId,
    type: "work_item.status",
    message: "FAILED",
    payload: {
      status: "FAILED",
      reason: `${MALICIOUS} boom`,
      issueKey: "AX-1",
      issueUrl: "https://example.test/issues/AX-1",
      rule: "typescript:S101",
      component: "src/example.ts",
    },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    workItemId: published.workItemId,
    type: "work_item.status",
    message: "PUBLISHED",
    payload: {
      status: "PUBLISHED",
      reason: "ready",
      url: "javascript:alert(2)",
      issueKey: "AX-2",
      issueUrl: "https://example.test/issues/AX-2",
      candidateSha: CANDIDATE_SHA,
      publicationId: "PR-1",
      sonarAnalysisId: "AN-1",
      sonarAnalyzedSha: CANDIDATE_SHA,
      sonarQualityGate: "OK",
      sonarTargetIssuePatched: true,
      sonarProjectUrl: "https://sonarqube.test/project",
      checks: [
        {
          id: "typecheck",
          status: "PASSED",
          exitCode: 0,
          freshWorktree: true,
          candidateSha: CANDIDATE_SHA,
        },
      ],
    },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "heartbeat",
    message: "alive",
    payload: {},
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "agent.handoff",
    message: `planner -> coder ${MALICIOUS}`,
    payload: {},
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "recovery",
    message: "resumed",
    payload: {},
  });
  return ledger.read();
}

test("html report is deterministic, ordered, and evidence-complete", async (t) => {
  const events = await richEvents(t);
  const completed = { ...run(), status: "COMPLETED" as const, endedAt: START };
  const html = renderHtmlReport(completed, events);
  assert.equal(html, renderHtmlReport(completed, events));
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(html.includes("NightShift Proof — Morning Report"));
  assert.ok(html.includes("Verified draft PRs"));
  assert.ok(html.includes("Needs attention"));
  assert.ok(html.includes("liveness only, not work"));
  assert.ok(html.includes("draft — human review required, unmerged"));
  assert.ok(html.includes("matches candidate"));
  assert.ok(html.includes("Span:"));
  assert.ok(html.includes("Left for human review"));
  assert.ok(!/gradient/i.test(html));
  assert.ok(html.includes(CANDIDATE_SHA));
  assert.ok(html.includes(events.at(-1)!.eventHash));
  assert.ok(html.includes("not proof of correctness"));
  assert.ok(html.includes("npm run check"));
  assert.ok(
    html.indexOf("<h2>Needs you first</h2>") <
      html.indexOf("<h2>Verified draft PRs</h2>"),
  );
  assert.ok(
    html.lastIndexOf("AX-2") > html.indexOf("<h2>Verified draft PRs</h2>"),
  );
  assert.ok(html.includes("draft PR #PR-1"));
  assert.ok(html.includes("Exact-head evidence details"));
  assert.ok(html.includes("bbbbbbbbbbbb…"));
  assert.ok(html.includes("Overnight scan activity"));
  assert.ok(!/<script>/.test(html));
  assert.ok(!/<link|<img|onerror=|@import|url\(http/.test(html));
});

test("html report groups review reasons and renders recorded scan activity", async (t) => {
  const ledger = await fixture(t);
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "watch.started",
    message: "started",
    payload: { runId: "night-test", startedAt: START, durationSeconds: 3600 },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    workItemId: item("AX-3").workItemId,
    type: "work_item.status",
    message: "NEEDS_HUMAN",
    payload: {
      status: "NEEDS_HUMAN",
      reason: "NEEDS_HUMAN: RULE_NOT_ALLOWED",
      issueKey: "AX-3",
      issueUrl: "https://example.test/issues/AX-3",
      rule: "javascript:S101",
      component: "src/a.js",
    },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    workItemId: item("AX-4").workItemId,
    type: "work_item.status",
    message: "NEEDS_HUMAN",
    payload: {
      status: "NEEDS_HUMAN",
      reason:
        "NEEDS_HUMAN: EXCLUDED_ALREADY_PUBLISHED: Open draft PR #2 already covers this issue (https://github.com/example/repo/pull/2)",
      issueKey: "AX-4",
      issueUrl: "https://example.test/issues/AX-4",
      rule: "javascript:S101",
      component: "src/b.js",
    },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "scan.completed",
    message: "Scan 1 completed",
    payload: { scan: 1 },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "scan.failed",
    message: "Scan 2 failed",
    payload: { scan: 2, error: "timeout" },
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "watch.completed",
    message: "completed",
    payload: {
      status: "COMPLETED",
      startedAt: START,
      endedAt: START,
      wallElapsedMs: 3600000,
      scans: 2,
    },
  });
  const events = await ledger.read();
  const html = renderHtmlReport(
    { ...run(), status: "COMPLETED", endedAt: START },
    events,
  );
  assert.ok(html.includes("Left untouched by policy"));
  assert.ok(html.includes("Already covered by existing draft PRs"));
  assert.ok(html.includes("2 items stayed for human review"));
  assert.ok(html.includes('class="scan-strip"'));
  assert.ok(html.includes("2 recorded — 1 completed, 1 failed"));
  assert.ok(html.includes("Scan 1 completed"));
  assert.ok(html.includes("No verified draft PR was opened."));
  assert.ok(html.includes("No crash recoveries were recorded."));
  assert.ok(html.includes("Draft only: no autonomous merge was attempted."));
  assert.ok(
    html.indexOf("<h2>Needs you first</h2>") <
      html.indexOf("<h2>Overnight scan activity</h2>"),
  );
});

test("html report escapes hostile payloads and never emits unsafe hrefs", async (t) => {
  const events = await richEvents(t);
  const html = renderHtmlReport(run(), events);
  assert.ok(!html.includes(MALICIOUS));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("javascript:alert(2)"));
  assert.ok(!/href="javascript:/i.test(html));
  assert.ok(!/href="data:/i.test(html));
  for (const match of html.matchAll(/href="([^"]*)"/g)) {
    assert.match(match[1] ?? "", /^https?:\/\//);
  }
});

test("html report rejects a tampered ledger", async (t) => {
  const events = await richEvents(t);
  const tampered = structuredClone(events[0]!);
  tampered.message = "changed";
  assert.throws(() => renderHtmlReport(run(), [tampered, ...events.slice(1)]), {
    message: /Ledger hash failure/,
  });
});

test("html report renders clean empty states", (t) => {
  void t;
  const html = renderHtmlReport(run(), []);
  assert.ok(html.includes("No items need your attention."));
  assert.ok(html.includes("No verified draft PRs recorded."));
  assert.ok(html.includes("No role handoffs recorded."));
  assert.ok(html.includes("No recoveries recorded."));
  assert.ok(html.includes("Ledger events verified: 0."));
  assert.ok(html.includes("EMPTY"));
});
