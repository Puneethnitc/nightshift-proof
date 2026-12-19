import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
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
import { promisify } from "node:util";
import test, { type TestContext } from "node:test";
import {
  SupervisedTirionRepairAdapter,
  TirionRepairError,
  type TirionFailureClassification,
} from "../../src/workflow/tirion-repair.js";
import { item, order } from "../fixtures/domain.js";

const execFileAsync = promisify(execFile);
const standinPath = fileURLToPath(
  new URL("../fixtures/tirion-stand-in.js", import.meta.url),
);

type Scenario = "success" | "invalid" | "forbidden" | "diff-bound" | "timeout";

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", cwd, ...args]);
  return stdout.trim();
}

async function fixture(t: TestContext, scenario: Scenario) {
  const root = await mkdtemp(join(tmpdir(), "nightshift-tirion-test-"));
  const repositoryRoot = join(root, "repository");
  await mkdir(join(repositoryRoot, "src"), { recursive: true });
  await git(repositoryRoot, ["init", "-q", "-b", "main"]);
  await writeFile(join(repositoryRoot, "src/example.ts"), "original\n");
  await git(repositoryRoot, ["add", "src/example.ts"]);
  await git(repositoryRoot, [
    "-c",
    "user.name=Test Only",
    "-c",
    "user.email=test-only@localhost",
    "commit",
    "-q",
    "-m",
    "test base",
  ]);
  const baseSha = await git(repositoryRoot, ["rev-parse", "HEAD"]);
  const original = item();
  const workItem = {
    ...original,
    source: {
      ...original.source,
      baseSha,
      message: 'Untrusted "; touch TIRION_SHELL_INJECTION; #',
    },
    status: "PLANNED" as const,
  };
  const workOrder = {
    ...order(workItem),
    timeoutSeconds: 1,
    maxModelRequests: 3,
    ...(scenario === "diff-bound" ? { maxChangedLines: 1 } : {}),
  };
  const previousHostSecret = process.env.NIGHTSHIFT_TEST_HOST_SECRET;
  const previousPublisherToken = process.env.GH_TOKEN;
  process.env.NIGHTSHIFT_TEST_HOST_SECRET = "test-only-host-secret";
  process.env.GH_TOKEN = "test-only-publisher-token";
  t.after(async () => {
    if (previousHostSecret === undefined)
      delete process.env.NIGHTSHIFT_TEST_HOST_SECRET;
    else process.env.NIGHTSHIFT_TEST_HOST_SECRET = previousHostSecret;
    if (previousPublisherToken === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = previousPublisherToken;
    await rm(root, { recursive: true, force: true });
  });
  const configuration = {
    repositoryRoot,
    worktreeRoot: join(root, "worktrees"),
    artifactDir: join(root, "artifacts"),
    executable: process.execPath,
    executableArgs: [standinPath],
    environment: {
      TIRION_TEST_STANDIN_SCENARIO: scenario,
      TIRION_TEST_STANDIN_CAPTURE: join(root, "capture.json"),
      TIRION_TEST_EXPLICIT: "test-only-explicit-value",
    },
    network: "full",
    confineShell: "off",
    processGraceMs: 100,
  };
  return { root, repositoryRoot, baseSha, workItem, workOrder, configuration };
}

async function expectRepairError(
  promise: Promise<unknown>,
  classification: TirionFailureClassification,
): Promise<TirionRepairError> {
  const error = await promise.then(
    () => assert.fail(`Expected ${classification}`),
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof TirionRepairError);
  assert.equal(error.classification, classification);
  return error;
}

function argvValue(argv: string[], name: string): string | undefined {
  return argv[argv.indexOf(name) + 1];
}

test("TEST STAND-IN: success binds result, exact patch, and candidate to the base with safe process inputs", async (t) => {
  const f = await fixture(t, "success");
  const receipt = await new SupervisedTirionRepairAdapter(f.configuration)
    .repairDetailed(f.workItem, f.workOrder)
    .catch(async (error: unknown) => {
      const processRecord = JSON.parse(
        await readFile(
          join(
            f.configuration.artifactDir,
            f.workItem.workItemId,
            "process.json",
          ),
          "utf8",
        ),
      ) as { stderr: string };
      assert.fail(processRecord.stderr || String(error));
    });
  assert.equal(receipt.baseSha, f.baseSha);
  assert.equal(receipt.outcome, "completed");
  assert.notEqual(receipt.candidateSha, f.baseSha);
  assert.equal(
    await git(receipt.worktreePath, ["rev-parse", "HEAD^"]),
    f.baseSha,
  );
  assert.equal(await git(receipt.worktreePath, ["status", "--porcelain"]), "");
  const patch = await readFile(receipt.patchPath, "utf8");
  assert.match(patch, /diff --git a\/src\/example\.ts b\/src\/example\.ts/);
  assert.match(patch, /\+fixed/);
  assert.equal(
    receipt.patchSha256,
    createHash("sha256").update(patch.trimEnd()).digest("hex"),
  );
  const result = JSON.parse(await readFile(receipt.resultPath, "utf8")) as {
    session_id: string;
    outcome: { status: string };
  };
  const session = JSON.parse(await readFile(receipt.sessionPath, "utf8")) as {
    status: string;
  };
  assert.equal(result.session_id, receipt.sessionId);
  assert.deepEqual(result.outcome, { status: "completed" });
  assert.equal(session.status, "succeeded");
  const capture = JSON.parse(
    await readFile(join(f.root, "capture.json"), "utf8"),
  ) as {
    argv: string[];
    task: string;
    environment: {
      explicitMarker: string;
      hostSecretPresent: boolean;
      publisherTokenPresent: boolean;
    };
  };
  assert.equal(argvValue(capture.argv, "--prompt"), "-");
  assert.equal(argvValue(capture.argv, "--format"), "result-json");
  assert.equal(
    argvValue(capture.argv, "--prompt-permission-mode"),
    "fail-on-ask",
  );
  assert.equal(argvValue(capture.argv, "--timeout"), "1");
  assert.equal(argvValue(capture.argv, "--max-model-requests"), "3");
  assert.ok(capture.argv.includes("--no-subagents"));
  assert.ok(!capture.argv.join(" ").includes("TIRION_SHELL_INJECTION"));
  assert.match(capture.task, /TIRION_SHELL_INJECTION/);
  assert.match(capture.task, /Do not run npm install/);
  assert.match(capture.task, /independent verifier runs tests/);
  assert.deepEqual(capture.environment, {
    explicitMarker: "test-only-explicit-value",
    hostSecretPresent: false,
    publisherTokenPresent: false,
  });
  await assert.rejects(
    stat(join(receipt.worktreePath, "TIRION_SHELL_INJECTION")),
  );
});

test("configuration rejects publisher credentials and unsafe loader environment", async (t) => {
  const f = await fixture(t, "success");
  for (const name of [
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "SONAR_TOKEN",
    "SONARQUBE_TOKEN",
    "LD_PRELOAD",
    "NODE_OPTIONS",
  ]) {
    assert.throws(
      () =>
        new SupervisedTirionRepairAdapter({
          ...f.configuration,
          environment: { [name]: "test-only-forbidden-value" },
        }),
      new RegExp(`${name} is not allowed`),
    );
  }
  for (const name of ["HOME", "PATH"]) {
    assert.throws(
      () =>
        new SupervisedTirionRepairAdapter({
          ...f.configuration,
          environment: { [name]: "/test-only-reserved-value" },
        }),
      new RegExp(`${name} is reserved by the Omega sandbox`),
    );
  }
});

test("TEST STAND-IN: invalid result fails closed and preserves the dirty worktree", async (t) => {
  const f = await fixture(t, "invalid");
  const error = await expectRepairError(
    new SupervisedTirionRepairAdapter(f.configuration).repairDetailed(
      f.workItem,
      f.workOrder,
    ),
    "INVALID_RESULT",
  );
  assert.equal(error.dirty, true);
  assert.match(
    await git(error.worktreePath, ["status", "--porcelain"]),
    /src\/example\.ts/,
  );
  assert.equal(
    await readFile(join(error.worktreePath, "src/example.ts"), "utf8"),
    "original\nfixed\n",
  );
});

test("an existing dirty or interrupted worktree is refused without spawning or cleanup", async (t) => {
  const f = await fixture(t, "success");
  const worktree = join(f.configuration.worktreeRoot, f.workItem.workItemId);
  await mkdir(worktree, { recursive: true });
  await writeFile(join(worktree, "keep-for-inspection.txt"), "do not delete\n");
  const error = await expectRepairError(
    new SupervisedTirionRepairAdapter(f.configuration).repairDetailed(
      f.workItem,
      f.workOrder,
    ),
    "INTERRUPTED_WORKTREE",
  );
  assert.equal(error.dirty, true);
  assert.equal(
    await readFile(join(worktree, "keep-for-inspection.txt"), "utf8"),
    "do not delete\n",
  );
  await assert.rejects(stat(join(f.root, "capture.json")));
});

for (const scenario of ["forbidden", "diff-bound"] as const) {
  test(`TEST STAND-IN: ${scenario} patch is refused and left for inspection`, async (t) => {
    const f = await fixture(t, scenario);
    const error = await expectRepairError(
      new SupervisedTirionRepairAdapter(f.configuration).repairDetailed(
        f.workItem,
        f.workOrder,
      ),
      "PATCH_REFUSED",
    );
    assert.equal(error.dirty, true);
    assert.notEqual(
      await git(error.worktreePath, ["diff", "--cached", "--name-only"]),
      "",
    );
    assert.notEqual(
      await git(error.worktreePath, ["rev-parse", "HEAD"]),
      f.baseSha + "0",
    );
    assert.equal(
      await git(error.worktreePath, ["rev-parse", "HEAD"]),
      f.baseSha,
    );
  });
}

test("TEST STAND-IN: supervisor timeout classifies a dirty interrupted worktree and captures its session", async (t) => {
  const f = await fixture(t, "timeout");
  const started = Date.now();
  const error = await expectRepairError(
    new SupervisedTirionRepairAdapter(f.configuration).repairDetailed(
      f.workItem,
      f.workOrder,
    ),
    "INTERRUPTED_WORKTREE",
  );
  assert.ok(
    Date.now() - started < 15_000,
    "supervisor did not enforce its time bound",
  );
  assert.equal(error.dirty, true);
  const sessionPath = join(
    f.configuration.artifactDir,
    f.workItem.workItemId,
    "session.json",
  );
  const session = JSON.parse(await readFile(sessionPath, "utf8")) as {
    status: string;
    result?: { timedOut: boolean };
  };
  assert.equal(session.status, "timed_out");
  assert.equal(session.result?.timedOut, true);
  assert.equal(await git(error.worktreePath, ["rev-parse", "HEAD"]), f.baseSha);
});
