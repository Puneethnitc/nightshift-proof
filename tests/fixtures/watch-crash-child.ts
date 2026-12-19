// TEST ONLY: runs the NightShift watch with file-backed fake adapters so the
// parent test can abruptly SIGKILL it at the external PR-creation boundary.
import { createFileWatchRuntime } from "../fakes/watch-file-runtime.js";
import { NightShiftWatchRunner } from "../../src/watch/watch.js";

// The job JSON arrives on stdin so the test harness never passes a
// filesystem path through CLI arguments.
const chunks: Buffer[] = [];
for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
const job = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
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
