#!/usr/bin/env node
// TEST HARNESS ONLY. Uses the deterministic file-backed fake GitHub runtime
// from tests/fakes/. Never touches real GitHub, the target repo, or production
// evidence. Performs a real SIGKILL of a child process at the external PR
// creation boundary, then resumes with Omega checkpoints and verifies that the
// same pending draft PR is reconciled without a duplicate side effect.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createFileWatchRuntime,
  prCreatedMarkerPath,
  readRemoteState,
} from "../dist/tests/fakes/watch-file-runtime.js";
import {
  loadWatchState,
  NightShiftWatchRunner,
} from "../dist/src/watch/watch.js";
import { HashLinkedLedger } from "../dist/src/evidence/ledger.js";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const childPath = join(repoRoot, "dist/tests/fixtures/watch-crash-child.js");
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
const paceMs = Number(process.env.DEMO_PACE_MS ?? "0") || 0;
const exists = (path) => access(path).then(() => true, () => false);

const root = await mkdtemp(join(tmpdir(), "nightshift-crash-demo-"));
const remoteDir = join(root, "remote");
const stateDir = join(root, "state");
await mkdir(remoteDir, { recursive: true });
const job = {
  stateDir,
  dir: remoteDir,
  runId: "night-crash-demo",
  durationSeconds: 3,
  scanIntervalSeconds: 1,
  heartbeatIntervalSeconds: 1,
  maxNewPullRequests: 1,
  leaseTtlMs: 300,
  crashAt: "after-pr-create",
  issues: [
    { issueKey: "AAA-1", rule: "javascript:S7773", component: "test/morgan.js" },
    { issueKey: "BBB-2", rule: "javascript:S7773", component: "test/morgan.js" },
    { issueKey: "CCC-3", rule: "javascript:S9999", component: "test/morgan.js" },
  ],
};
let child;
try {
  console.log("TEST HARNESS ONLY — file-backed fake GitHub, real child process + real SIGKILL");
  console.log("Starting watch supervisor child ...");
  child = spawn(process.execPath, [childPath], {
    cwd: repoRoot,
    detached: true,
    stdio: ["pipe", "ignore", "ignore"],
  });
  const pid = child.pid;
  assert.ok(pid, "child pid");
  child.stdin.end(JSON.stringify(job));
  const deadline = Date.now() + 10_000;
  while (!(await exists(prCreatedMarkerPath(remoteDir)))) {
    if (Date.now() > deadline) throw new Error("timed out waiting for PR marker");
    await sleep(25);
  }
  const remoteBefore = await readRemoteState(remoteDir);
  const crashedState = await loadWatchState(stateDir, job.runId);
  console.log(
    `External fake GitHub BEFORE kill: PRs=${remoteBefore.pulls.length} createCalls=${remoteBefore.createCalls} draft=${remoteBefore.pulls[0]?.draft} body=pending-verification`,
  );
  console.log(
    `Local checkpoint BEFORE kill: status=${crashedState.status} publishedPullRequests=${crashedState.publishedPullRequests} (PR exists externally, local checkpoint not saved)`,
  );
  if (paceMs > 0) await sleep(paceMs);
  const exitPromise = once(child, "exit");
  console.log(`kill -9 -${pid}   # real SIGKILL of the detached process group`);
  process.kill(-pid, "SIGKILL");
  const [code, signal] = await exitPromise;
  child = undefined;
  console.log(`Child exited: code=${code} signal=${signal}`);
  const crashedLedger = await new HashLinkedLedger(
    join(stateDir, "runs", job.runId, "events.jsonl"),
  ).read();
  console.log(
    `Ledger BEFORE kill: events=${crashedLedger.length} PUBLISHED=${crashedLedger.filter((e) => e.type === "work_item.status" && e.payload.status === "PUBLISHED").length}`,
  );
  if (paceMs > 0) await sleep(Math.min(paceMs, 1200));

  await sleep(job.leaseTtlMs + 250);
  console.log("Restarting via Omega resume with expired lease ...");
  const { runtime } = await createFileWatchRuntime({
    dir: remoteDir,
    stateDir,
    issues: job.issues,
  });
  const resumed = await new NightShiftWatchRunner({
    stateDir,
    runtime,
    runId: job.runId,
    durationSeconds: job.durationSeconds,
    scanIntervalSeconds: job.scanIntervalSeconds,
    heartbeatIntervalSeconds: job.heartbeatIntervalSeconds,
    maxNewPullRequests: job.maxNewPullRequests,
    maxAttemptsPerWorkItem: 2,
    leaseTtlMs: job.leaseTtlMs,
    metadata: { testOnly: true, mode: "file-backed-crash-test" },
  }).resume(job.runId);
  const remoteAfter = await readRemoteState(remoteDir);
  const events = await new HashLinkedLedger(
    join(stateDir, "runs", job.runId, "events.jsonl"),
  ).read();
  const recovered = events
    .filter((e) => e.type === "recovery")
    .map((e) => e.payload.receipt)
    .find((receipt) => receipt?.status === "RECOVERED");
  assert.equal(resumed.summary.status, "COMPLETED");
  assert.equal(remoteAfter.createCalls, 1);
  assert.equal(remoteAfter.pulls.length, 1);
  assert.equal(remoteAfter.pushCalls, 1);
  assert.equal(remoteAfter.pulls[0]?.number, 1);
  assert.equal(remoteAfter.pulls[0]?.draft, true);
  assert.match(remoteAfter.pulls[0]?.body ?? "", /test-analysis-1/);
  assert.match(remoteAfter.pulls[0]?.body ?? "", /Exact-head SonarQube evidence/);
  assert.ok(recovered);
  assert.equal(recovered.duplicateEffectCheck, "VERIFIED");
  console.log(
    `External fake GitHub AFTER resume: PRs=${remoteAfter.pulls.length} createCalls=${remoteAfter.createCalls} pushCalls=${remoteAfter.pushCalls} PR#1 still draft=true body=finalized`,
  );
  console.log(
    `Omega recovery receipt: status=${recovered.status} resumedNode=${recovered.resumedNode} duplicateEffectCheck=${recovered.duplicateEffectCheck}`,
  );
  console.log(
    `Completed nodes NOT repeated: ${recovered.completedNodesNotRepeated.join(", ")}`,
  );
  console.log(
    `Run summary: status=${resumed.summary.status} publishedPullRequests=${resumed.summary.publishedPullRequests} recoveries=${resumed.summary.recoveries}`,
  );
  console.log("PASS: one pending draft PR, abrupt SIGKILL, same PR reconciled, zero duplicate PRs");
} finally {
  if (child?.pid) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  await rm(root, { recursive: true, force: true });
}
