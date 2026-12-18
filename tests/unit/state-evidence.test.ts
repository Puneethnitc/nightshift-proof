import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { HashLinkedLedger, verifyLedger } from "../../src/evidence/ledger.js";
import { renderMarkdownReport } from "../../src/reporting/markdown.js";
import {
  FileSingleWriterLease,
  stateDirectory,
} from "../../src/state/store.js";
import { item, run, START } from "../fixtures/domain.js";

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "nightshift-state-test-"));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  return { dir, ledger: new HashLinkedLedger(join(dir, "events.jsonl")) };
}

test("ledger hashes are canonical, continuous, idempotent, and tamper evident", async (t) => {
  const { dir, ledger } = await fixture(t);
  const first = await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "test",
    message: "one",
    payload: { b: 2, a: 1 },
    idempotencyKey: "once",
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "test",
    message: "duplicate",
    payload: {},
    idempotencyKey: "once",
  });
  await ledger.append({
    timestamp: START,
    runId: "night-test",
    type: "test",
    message: "two",
    payload: { value: 2 },
  });
  const events = await ledger.read();
  assert.equal(events.length, 2);
  assert.equal(events[1]?.previousEventHash, first.eventHash);
  assert.doesNotThrow(() => verifyLedger(events));
  assert.throws(() => verifyLedger([events[1]!]));
  const tampered = structuredClone(events[0]!);
  tampered.message = "changed";
  assert.throws(() => verifyLedger([tampered, events[1]!]));
  const path = join(dir, "events.jsonl");
  const lines = (await readFile(path, "utf8")).trim().split("\n");
  const edited = JSON.parse(lines[0]!) as { payload: { a: number } };
  edited.payload.a = 99;
  lines[0] = JSON.stringify(edited);
  await writeFile(path, `${lines.join("\n")}\n`);
  await assert.rejects(ledger.read(), /hash failure/);
});

test("single-writer lease rejects concurrency, releases, and recovers expiry", async (t) => {
  const { dir } = await fixture(t);
  const path = join(dir, "writer.lease");
  let now = 100;
  const first = new FileSingleWriterLease(path, "first", 50, () => now);
  await first.acquire();
  const second = new FileSingleWriterLease(path, "second", 50, () => now);
  await assert.rejects(second.acquire(), /actively leased/);
  await first.release();
  await second.acquire();
  now = 200;
  const third = new FileSingleWriterLease(path, "third", 50, () => now);
  await third.acquire();
  await third.release();
});

test("state must be external and deterministic reports retain failures and quarantines", async (t) => {
  const { dir, ledger } = await fixture(t);
  assert.throws(() => stateDirectory(dir, undefined));
  assert.throws(() => stateDirectory(dir, join(dir, "state")), /outside/);
  assert.equal(
    stateDirectory(dir, join(dir, "../state")),
    join(dir, "../state"),
  );
  for (const [key, status] of [
    ["AX-FAIL", "FAILED"],
    ["AX-QUARANTINE", "QUARANTINED"],
  ] as const) {
    const work = item(key);
    await ledger.append({
      timestamp: START,
      runId: "night-test",
      workItemId: work.workItemId,
      type: "work_item.status",
      message: status,
      payload: { status, reason: `${status} reason`, url: null },
    });
  }
  const completed = { ...run(), status: "COMPLETED" as const, endedAt: START };
  const events = await ledger.read();
  const report = renderMarkdownReport(completed, events);
  assert.equal(report, renderMarkdownReport(completed, events));
  assert.match(report, /FAILED reason/);
  assert.match(report, /QUARANTINED reason/);
  assert.match(report, /Model usage\/cost: UNKNOWN/);
  assert.ok(
    report.indexOf("Needs you first") < report.indexOf("Verified changes"),
  );
});
