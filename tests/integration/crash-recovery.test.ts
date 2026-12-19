import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  RunSchema,
  type Run,
  type WorkItem,
  type WorkOrder,
} from "../../src/domain/schemas.js";
import { workItemId } from "../../src/domain/identity.js";
import { HashLinkedLedger, verifyLedger } from "../../src/evidence/ledger.js";
import { exportRun, verifyRun } from "../../src/watch/export.js";
import {
  loadWatchState,
  NightShiftWatchRunner,
} from "../../src/watch/watch.js";
import type { ProductionAdapters } from "../../src/workflow/adapters.js";
import { SupervisedTirionRepairAdapter } from "../../src/workflow/tirion-repair.js";
import { NightShiftOmegaRunner } from "../../src/workflow/runner.js";
import {
  createFileWatchRuntime,
  prCreatedMarkerPath,
  readRemoteState,
} from "../fakes/watch-file-runtime.js";
import {
  CANDIDATE_SHA,
  START,
  item as fixtureItem,
  order as fixtureOrder,
  run as fixtureRun,
} from "../fixtures/domain.js";

const execFileAsync = promisify(execFile);
const watchCrashChildPath = fileURLToPath(
  new URL("../fixtures/watch-crash-child.js", import.meta.url),
);
const tirionCrashChildPath = fileURLToPath(
  new URL("../fixtures/tirion-crash-child.js", import.meta.url),
);
const standinPath = fileURLToPath(
  new URL("../fixtures/tirion-stand-in.js", import.meta.url),
);

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function waitForFile(
  path: string,
  child: ChildProcess,
  timeoutMs = 10_000,
): Promise<void> {
  let output = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  const exitPromise = once(child, "exit").then(() => {
    exited = true;
  });
  while (Date.now() < deadline) {
    if (await exists(path)) return;
    if (exited) {
      throw new Error(
        `Crash fixture exited before marker ${path}: ${output.slice(-1000)}`,
      );
    }
    await sleep(20);
  }
  void exitPromise;
  throw new Error(
    `Timed out waiting for crash marker ${path}: ${output.slice(-1000)}`,
  );
}

async function killProcessGroupAbruptly(
  child: ChildProcess,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  assert.ok(child.pid, "Child must have a PID");
  const exitPromise = once(child, "exit") as Promise<
    [number | null, NodeJS.Signals | null]
  >;
  // A real unprepared SIGKILL of the whole process group ("pull the plug").
  process.kill(-child.pid, "SIGKILL");
  const [code, signal] = await exitPromise;
  return { code, signal };
}

test("SIGKILL after real draft PR creation but before local checkpoint reconciles the same PR without duplicates", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "nightshift-watch-crash-test-"));
  let child: ChildProcess | undefined;
  t.after(async () => {
    if (child?.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // Already exited.
      }
    }
    await rm(root, { recursive: true, force: true });
  });
  const dir = join(root, "remote");
  const stateDir = join(root, "state");
  await mkdir(dir, { recursive: true });
  const runId = "night-crash-watch";
  const job = {
    stateDir,
    dir,
    runId,
    durationSeconds: 3,
    scanIntervalSeconds: 1,
    heartbeatIntervalSeconds: 1,
    maxNewPullRequests: 1,
    leaseTtlMs: 200,
    crashAt: "after-pr-create" as const,
    issues: [
      {
        issueKey: "AAA-1",
        rule: "javascript:S7773",
        component: "test/morgan.js",
      },
      {
        issueKey: "BBB-2",
        rule: "javascript:S7773",
        component: "test/morgan.js",
      },
      {
        issueKey: "CCC-3",
        rule: "javascript:S9999",
        component: "test/morgan.js",
      },
    ],
  };
  const jobPath = join(root, "job.json");
  await writeFile(jobPath, JSON.stringify(job, null, 2));
  child = spawn(process.execPath, [watchCrashChildPath, jobPath], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForFile(prCreatedMarkerPath(dir), child);
  const killed = await killProcessGroupAbruptly(child);
  child = undefined;
  assert.equal(killed.code, null);
  assert.equal(killed.signal, "SIGKILL");

  const afterCrashRemote = await readRemoteState(dir);
  assert.equal(afterCrashRemote.createCalls, 1);
  assert.equal(afterCrashRemote.pulls.length, 1);
  assert.equal(afterCrashRemote.pulls[0]?.draft, true);
  assert.match(afterCrashRemote.pulls[0]?.body ?? "", /pending/i);
  assert.equal(
    /Exact-head SonarQube evidence/.test(afterCrashRemote.pulls[0]?.body ?? ""),
    false,
  );
  const crashedState = await loadWatchState(stateDir, runId);
  assert.equal(crashedState.status, "RUNNING");
  assert.equal(crashedState.publishedPullRequests, 0);
  assert.ok(crashedState.activeAttempt);
  assert.match(
    crashedState.activeAttempt.layoutRunId,
    /^night-crash-watch-attempt-1-/,
  );
  const crashedLedger = await new HashLinkedLedger(
    join(stateDir, "runs", runId, "events.jsonl"),
  ).read();
  assert.ok(crashedLedger.some((event) => event.type === "attempt.started"));
  assert.equal(
    crashedLedger.some(
      (event) =>
        event.type === "work_item.status" &&
        event.payload.status === "PUBLISHED",
    ),
    false,
  );

  // Wait for the abandoned single-writer leases to expire; never steal them.
  await sleep(job.leaseTtlMs + 200);
  const { runtime } = await createFileWatchRuntime({
    dir,
    stateDir,
    issues: job.issues,
  });
  const resumed = await new NightShiftWatchRunner({
    stateDir,
    runtime,
    runId,
    durationSeconds: job.durationSeconds,
    scanIntervalSeconds: job.scanIntervalSeconds,
    heartbeatIntervalSeconds: job.heartbeatIntervalSeconds,
    maxNewPullRequests: job.maxNewPullRequests,
    maxAttemptsPerWorkItem: 2,
    leaseTtlMs: job.leaseTtlMs,
    metadata: { testOnly: true },
  }).resume(runId);

  assert.equal(resumed.summary.status, "COMPLETED");
  assert.ok(resumed.summary.endedAt);
  const wallElapsed =
    Date.parse(resumed.summary.endedAt) - Date.parse(resumed.summary.startedAt);
  assert.ok(
    wallElapsed >= 3000,
    `wallElapsed=${wallElapsed} started=${resumed.summary.startedAt} ended=${resumed.summary.endedAt}`,
  );
  assert.equal(resumed.summary.publishedPullRequests, 1);
  assert.ok(resumed.summary.heartbeats >= 1);
  assert.ok(resumed.summary.recoveries >= 2);
  assert.equal(resumed.summary.modelUsage, "UNKNOWN");

  const afterResumeRemote = await readRemoteState(dir);
  assert.equal(
    afterResumeRemote.createCalls,
    1,
    "no duplicate draft PR creation",
  );
  assert.equal(afterResumeRemote.pulls.length, 1, "exactly one PR exists");
  assert.equal(afterResumeRemote.pushCalls, 1, "branch pushed once");
  const pull = afterResumeRemote.pulls[0];
  assert.ok(pull);
  assert.equal(pull.number, 1);
  assert.equal(pull.draft, true);
  assert.equal(pull.state, "open");
  assert.equal(pull.headSha, CANDIDATE_SHA);
  assert.equal(pull.baseRef, "master");
  assert.match(pull.body, /Exact-head SonarQube evidence/);
  assert.match(pull.body, /test-analysis-1/);
  assert.match(pull.body, new RegExp(CANDIDATE_SHA));
  assert.match(pull.body, /human review required/i);
  assert.ok(afterResumeRemote.updateCalls >= 1);

  const events = await new HashLinkedLedger(
    join(stateDir, "runs", runId, "events.jsonl"),
  ).read();
  verifyLedger(events);
  const recoveryEvents = events.filter((event) => event.type === "recovery");
  const recovered = recoveryEvents
    .map(
      (event) =>
        event.payload.receipt as
          | {
              status: string;
              resumedNode: string;
              previousCheckpointId: string;
              completedNodesNotRepeated: string[];
              duplicateEffectCheck: string;
            }
          | undefined,
    )
    .filter((receipt): receipt is NonNullable<typeof receipt> =>
      Boolean(receipt),
    );
  const verifiedRecovery = recovered.find(
    (receipt) => receipt.status === "RECOVERED",
  );
  assert.ok(verifiedRecovery, "expected a RECOVERED receipt");
  assert.equal(verifiedRecovery.duplicateEffectCheck, "VERIFIED");
  assert.equal(verifiedRecovery.resumedNode, "PendingPublish");
  assert.ok(verifiedRecovery.completedNodesNotRepeated.includes("Scout"));
  assert.ok(verifiedRecovery.completedNodesNotRepeated.includes("Policy"));
  assert.ok(verifiedRecovery.completedNodesNotRepeated.includes("Planner"));
  assert.ok(verifiedRecovery.completedNodesNotRepeated.includes("Repair"));
  assert.ok(
    events.some(
      (event) =>
        event.type === "recovery" &&
        typeof event.payload.remoteBefore === "object" &&
        event.payload.remoteBefore !== null &&
        typeof event.payload.remoteAfter === "object" &&
        event.payload.remoteAfter !== null,
    ),
  );
  const heartbeats = events.filter((event) => event.type === "heartbeat");
  assert.ok(heartbeats.length >= 1);
  for (const heartbeat of heartbeats) {
    assert.equal(heartbeat.payload.heartbeat, true);
    assert.equal(heartbeat.payload.notWork, true);
    assert.match(heartbeat.message, /not work/i);
  }
  const handoffs = events.filter((event) => event.type === "agent.handoff");
  assert.ok(handoffs.length >= 8);
  assert.ok(
    events.some(
      (event) =>
        event.type === "work_item.status" &&
        event.payload.status === "PUBLISHED",
    ),
  );

  const statuses = new Map(
    resumed.summary.items.map((item) => [item.issueKey, item]),
  );
  const published = statuses.get("AAA-1");
  assert.equal(published?.status, "PUBLISHED");
  assert.equal(published?.publicationId, "1");
  assert.equal(
    published?.publicationUrl,
    "https://github.example/owner/repo/pull/1",
  );
  assert.equal(published?.candidateSha, CANDIDATE_SHA);
  const skipped = statuses.get("BBB-2");
  assert.equal(skipped?.status, "SKIPPED");
  assert.match(skipped?.reason ?? "", /NEW_PR_BUDGET_REACHED \(1\)/);
  const needsHuman = statuses.get("CCC-3");
  assert.equal(needsHuman?.status, "NEEDS_HUMAN");
  assert.match(needsHuman?.reason ?? "", /NEEDS_HUMAN/);
  assert.match(needsHuman?.reason ?? "", /RULE_NOT_ALLOWED/);

  const state = await loadWatchState(stateDir, runId);
  assert.equal(state.status, "COMPLETED");
  assert.equal(state.activeAttempt, undefined);
  assert.equal(state.metadata.testOnly, true);

  const verification = await verifyRun(stateDir, runId);
  assert.equal(verification.ok, true, verification.failures.join("; "));
  assert.ok(verification.artifactsChecked >= 1);
  assert.equal(verification.artifactsOk, verification.artifactsChecked);
  assert.equal(verification.ledgerHead, events.at(-1)?.eventHash);

  const outDir = join(root, "export");
  const exported = await exportRun(stateDir, runId, outDir);
  assert.equal(exported.ledgerHead, verification.ledgerHead);
  assert.deepEqual(Object.keys(exported.files).sort(), [
    "events.jsonl",
    "report.md",
    "run.json",
    "summary.json",
    "watch.json",
  ]);
  const exportedReport = await readFile(join(outDir, "report.md"), "utf8");
  assert.match(exportedReport, /Needs you first/);
  assert.match(exportedReport, /NEW_PR_BUDGET_REACHED/);
  assert.match(exportedReport, /RULE_NOT_ALLOWED|NEEDS_HUMAN/);
  assert.match(exportedReport, /Recovery timeline/);
  assert.match(exportedReport, /Heartbeats prove liveness only/);
  assert.match(exportedReport, /Agent role handoffs/);
  assert.equal(
    await readFile(join(outDir, "summary.json"), "utf8"),
    `${JSON.stringify(resumed.summary, null, 2)}\n`,
  );
  for (const forbidden of ["raw", "sessions", "worktrees"]) {
    assert.equal(await exists(join(outDir, forbidden)), false);
  }
  assert.match(resumed.report, /Draft PR \(human review required, unmerged\)/);
  assert.match(resumed.report, /test-analysis-1/);
});

test("SIGKILL during a real supervised Tirion call is classified as INTERRUPTED_WORKTREE and never blindly retried", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "nightshift-tirion-crash-test-"));
  let child: ChildProcess | undefined;
  t.after(async () => {
    if (child?.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // Already exited.
      }
    }
    await rm(root, { recursive: true, force: true });
  });
  const repositoryRoot = join(root, "repository");
  await mkdir(join(repositoryRoot, "src"), { recursive: true });
  await execFileAsync("git", [
    "-C",
    repositoryRoot,
    "init",
    "-q",
    "-b",
    "main",
  ]);
  await writeFile(join(repositoryRoot, "src/example.ts"), "original\n");
  await execFileAsync("git", ["-C", repositoryRoot, "add", "src/example.ts"]);
  await execFileAsync("git", [
    "-C",
    repositoryRoot,
    "-c",
    "user.name=Test Only",
    "-c",
    "user.email=test-only@localhost",
    "commit",
    "-q",
    "-m",
    "base",
  ]);
  const { stdout } = await execFileAsync("git", [
    "-C",
    repositoryRoot,
    "rev-parse",
    "HEAD",
  ]);
  const baseSha = stdout.trim();
  const sourceItem: WorkItem = {
    ...fixtureItem("AX-CRASH"),
    source: {
      ...fixtureItem("AX-CRASH").source,
      projectKey: "owned-project",
      issueKey: "AX-CRASH",
      rule: "javascript:S7773",
      component: "src/example.ts",
      baseSha,
      queriedAt: START,
      issueUrl:
        "https://sonarcloud.io/project/issues?id=owned-project&open=AX-CRASH",
    },
    workItemId: workItemId("owned-project", "AX-CRASH", baseSha),
  };
  const workOrder: WorkOrder = {
    ...fixtureOrder(sourceItem),
    idempotencyKey: `plan-${sourceItem.workItemId}`,
    targetBranch: "main",
    allowedPaths: ["src/**"],
    forbiddenPaths: [".github/**"],
    timeoutSeconds: 600,
  };
  const stateDir = join(root, "state");
  const runId = "night-tirion-crash";
  const worktreeRoot = join(root, "worktrees");
  const artifactDir = join(root, "artifacts");
  const countPath = join(root, "tirion-invocations.txt");
  const readyPath = join(root, "tirion-crash-ready.txt");
  const capturePath = join(root, "tirion-capture.json");
  const environment = {
    TIRION_TEST_STANDIN_SCENARIO: "crash",
    TIRION_TEST_STANDIN_CAPTURE: capturePath,
    TIRION_TEST_STANDIN_COUNT: countPath,
    TIRION_TEST_CRASH_READY: readyPath,
  };
  const repairConfiguration = {
    repositoryRoot,
    worktreeRoot,
    artifactDir,
    executable: process.execPath,
    executableArgs: [standinPath],
    environment,
    network: "full",
    confineShell: "off",
    processGraceMs: 100,
  };
  const job = {
    stateDir,
    runId,
    repositoryRoot,
    worktreeRoot,
    artifactDir,
    executable: repairConfiguration.executable,
    executableArgs: repairConfiguration.executableArgs,
    environment,
    item: sourceItem,
    workOrder,
    leaseTtlMs: 200,
  };
  const jobPath = join(root, "job.json");
  await writeFile(jobPath, JSON.stringify(job, null, 2));
  child = spawn(process.execPath, [tirionCrashChildPath, jobPath], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForFile(readyPath, child);
  const killed = await killProcessGroupAbruptly(child);
  child = undefined;
  assert.equal(killed.code, null);
  assert.equal(killed.signal, "SIGKILL");
  const countBeforeResume = (await readFile(countPath, "utf8"))
    .split("\n")
    .filter(Boolean);
  assert.equal(countBeforeResume.length, 1);
  const worktree = join(worktreeRoot, sourceItem.workItemId);
  assert.ok(
    await exists(worktree),
    "crash must leave the interrupted worktree",
  );
  assert.equal(await exists(capturePath), true);

  await sleep(300);
  const run: Run = RunSchema.parse({
    ...fixtureRun(runId),
    workflowVersion: "4.0.0",
    startedAt: new Date().toISOString(),
  });
  const calls = { scout: 0, policy: 0, planner: 0 };
  const unavailable = async (): Promise<never> => {
    throw new Error("TEST ONLY: must not be reached after interruption");
  };
  const adapters: ProductionAdapters = {
    scout: {
      async discover() {
        calls.scout += 1;
        return structuredClone(sourceItem);
      },
    },
    policy: {
      async decide() {
        calls.policy += 1;
        return {
          schema: "nightshift-proof/policy-decision-v1",
          decision: "ALLOW",
          reasons: ["TEST ONLY: allow"],
        };
      },
    },
    planner: {
      async plan() {
        calls.planner += 1;
        return structuredClone(workOrder);
      },
    },
    repair: new SupervisedTirionRepairAdapter(repairConfiguration),
    verifier: { verify: unavailable },
    publisher: { receiptKind: "REAL", publish: unavailable },
    pendingPublisher: { publishPending: unavailable },
    finalizer: { finalize: unavailable },
    sonarGate: { verifyPullRequestGate: unavailable },
  };
  const resumed = await new NightShiftOmegaRunner({
    stateDir,
    run,
    adapters,
    workflow: "production",
    layoutRunId: runId,
    leaseTtlMs: 200,
  }).resume();
  assert.equal(resumed.omega.status, "succeeded");
  assert.equal(resumed.context.item?.status, "QUARANTINED");
  assert.match(
    resumed.context.item?.reasons.at(-1) ?? "",
    /Existing worktree requires inspection/,
  );
  assert.equal(resumed.context.item?.candidateSha, undefined);
  assert.deepEqual(calls, { scout: 0, policy: 0, planner: 0 });
  const countAfterResume = (await readFile(countPath, "utf8"))
    .split("\n")
    .filter(Boolean);
  assert.equal(
    countAfterResume.length,
    1,
    "Tirion must not be invoked again over an interrupted worktree",
  );
  assert.ok(await exists(worktree));
  assert.ok(await stat(readyPath));
  assert.match(resumed.context.report ?? "", /QUARANTINED/);
  assert.match(resumed.context.report ?? "", /Repair adapter failed/);
  const events = await new HashLinkedLedger(
    join(stateDir, "runs", runId, "events.jsonl"),
  ).read();
  verifyLedger(events);
  const recovery = events
    .filter((event) => event.type === "recovery")
    .map((event) => event.payload.receipt)
    .find(
      (receipt) =>
        typeof receipt === "object" &&
        receipt !== null &&
        !Array.isArray(receipt),
    );
  assert.ok(
    recovery && typeof recovery === "object" && !Array.isArray(recovery),
  );
  const recoveryRecord = recovery as Record<string, unknown>;
  const completedNodesNotRepeated = recoveryRecord.completedNodesNotRepeated;
  assert.ok(Array.isArray(completedNodesNotRepeated));
  assert.equal(recoveryRecord.resumedNode, "Repair");
  assert.ok(
    completedNodesNotRepeated.includes("Scout") &&
      completedNodesNotRepeated.includes("Policy") &&
      completedNodesNotRepeated.includes("Planner"),
  );
  assert.equal(completedNodesNotRepeated.includes("Repair"), false);
  assert.equal(
    events.some(
      (event) =>
        event.type === "agent.handoff" && event.payload.handoff !== undefined,
    ),
    true,
  );
});

test("verifier can use a new fresh worktree after a crash conflict without reusing stale paths", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "nightshift-verifier-conflict-"));
  t.after(async () => rm(root, { recursive: true, force: true }));
  const repositoryRoot = join(root, "repository");
  await mkdir(repositoryRoot);
  const git = async (cwd: string, args: string[]) =>
    (await execFileAsync("git", ["-C", cwd, ...args])).stdout.trim();
  await git(repositoryRoot, ["init", "-q", "-b", "main"]);
  await writeFile(join(repositoryRoot, "value.txt"), "base\n");
  await git(repositoryRoot, ["add", "value.txt"]);
  await git(repositoryRoot, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@localhost",
    "commit",
    "-q",
    "-m",
    "base",
  ]);
  const baseSha = await git(repositoryRoot, ["rev-parse", "HEAD"]);
  await writeFile(join(repositoryRoot, "value.txt"), "candidate\n");
  await git(repositoryRoot, ["add", "value.txt"]);
  await git(repositoryRoot, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@localhost",
    "commit",
    "-q",
    "-m",
    "candidate",
  ]);
  const candidateSha = await git(repositoryRoot, ["rev-parse", "HEAD"]);
  const base = fixtureItem("AX-CONFLICT");
  const source = {
    ...base.source,
    baseSha,
    component: "value.txt",
    rule: "javascript:S7773",
    issueKey: "AX-CONFLICT",
  };
  const valueItem: WorkItem = {
    ...base,
    workItemId: workItemId("owned-project", "AX-CONFLICT", baseSha),
    source,
    status: "VERIFYING",
    candidateSha,
  };
  const workOrder = fixtureOrder(valueItem);
  const configuration = {
    repositoryRoot,
    worktreeRoot: join(root, "verification-worktrees"),
    artifactDir: join(root, "verification-artifacts"),
    install: {
      id: "install",
      display: "install",
      argv: [process.execPath, "-e", "process.exit(0)"],
      timeoutSeconds: 5,
    },
    commands: [
      {
        id: "tests",
        display: "tests",
        argv: [process.execPath, "-e", "process.exit(0)"],
        timeoutSeconds: 5,
      },
    ],
    processGraceMs: 50,
  };
  const { VerifierAdapter, VerifierError } =
    await import("../../src/workflow/verifier.js");
  const first = await new VerifierAdapter(configuration).verify(
    valueItem,
    workOrder,
  );
  assert.ok(first.length > 0);
  await assert.rejects(
    new VerifierAdapter(configuration).verify(valueItem, workOrder),
    (error: unknown) =>
      error instanceof VerifierError && error.code === "WORKTREE_PATH_EXISTS",
  );
  const recovered = await new VerifierAdapter({
    ...configuration,
    freshAttemptOnConflict: true,
  }).verify(valueItem, workOrder);
  assert.ok(recovered.length > 0);
  assert.ok(
    recovered.every(
      (check) =>
        check.candidateSha === candidateSha &&
        check.freshWorktree &&
        check.status === "PASSED",
    ),
  );
  const firstArtifact = JSON.parse(
    await readFile(first[0]!.outputArtifact!, "utf8"),
  ) as { worktreePath: string };
  const recoveredArtifact = JSON.parse(
    await readFile(recovered[0]!.outputArtifact!, "utf8"),
  ) as { worktreePath: string };
  assert.notEqual(firstArtifact.worktreePath, recoveredArtifact.worktreePath);
});
