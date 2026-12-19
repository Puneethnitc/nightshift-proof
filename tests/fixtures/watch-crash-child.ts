// TEST ONLY: runs the NightShift watch with file-backed fake adapters so the
// parent test can abruptly SIGKILL it at the external PR-creation boundary.
import { readFile } from "node:fs/promises";
import { createFileWatchRuntime } from "../fakes/watch-file-runtime.js";
import { NightShiftWatchRunner } from "../../src/watch/watch.js";

const jobPath = process.argv[2];
if (!jobPath) throw new Error("Missing job file path");
const job = JSON.parse(await readFile(jobPath, "utf8")) as {
  stateDir: string;
  dir: string;
  runId: string;
  durationSeconds: number;
  scanIntervalSeconds: number;
  heartbeatIntervalSeconds: number;
  maxNewPullRequests: number;
  leaseTtlMs: number;
  issues: Array<{ issueKey: string; rule: string; component: string }>;
  crashAt?: "after-pr-create";
};

const { runtime } = await createFileWatchRuntime({
  dir: job.dir,
  stateDir: job.stateDir,
  issues: job.issues,
  ...(job.crashAt ? { crashAt: job.crashAt } : {}),
});

const result = await new NightShiftWatchRunner({
  stateDir: job.stateDir,
  runtime,
  runId: job.runId,
  durationSeconds: job.durationSeconds,
  scanIntervalSeconds: job.scanIntervalSeconds,
  heartbeatIntervalSeconds: job.heartbeatIntervalSeconds,
  maxNewPullRequests: job.maxNewPullRequests,
  maxAttemptsPerWorkItem: 2,
  leaseTtlMs: job.leaseTtlMs,
  metadata: { testOnly: true, mode: "file-backed-crash-test" },
  log: (record) => process.stdout.write(`${JSON.stringify(record)}\n`),
}).run();
process.stdout.write(
  `${JSON.stringify({
    completed: true,
    runId: result.summary.runId,
    status: result.summary.status,
  })}\n`,
);
