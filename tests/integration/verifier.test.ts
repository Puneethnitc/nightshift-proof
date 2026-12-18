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
import { promisify } from "node:util";
import test, { type TestContext } from "node:test";
import { loadTargetConfig } from "../../src/config/configuration.js";
import type { WorkItem } from "../../src/domain/schemas.js";
import { VerifierAdapter, VerifierError } from "../../src/workflow/verifier.js";
import { item, order } from "../fixtures/domain.js";

const execute = promisify(execFile);
async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execute("git", ["-C", cwd, ...args]);
  return stdout.trim();
}
const pass = (id = "install") => ({
  id,
  display: id,
  argv: [process.execPath, "-e", "process.exit(0)"],
  timeoutSeconds: 5,
});
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "nightshift-verifier-test-"));
  t.after(async () => rm(root, { recursive: true, force: true }));
  const repositoryRoot = join(root, "repository");
  await mkdir(repositoryRoot);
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
  await writeFile(
    join(repositoryRoot, "fixer-only.txt"),
    "dirty fixer state\n",
  );
  const original = { ...item(), status: "VERIFYING" as const, candidateSha };
  original.source = { ...original.source, baseSha };
  const workOrder = order(original);
  const workItem = { ...original, workOrder };
  const configuration = {
    repositoryRoot,
    worktreeRoot: join(root, "verification-worktrees"),
    artifactDir: join(root, "verification-artifacts"),
    install: pass(),
    commands: [pass("tests"), pass("lint")],
    processGraceMs: 50,
  };
  return {
    root,
    repositoryRoot,
    candidateSha,
    workItem,
    workOrder,
    configuration,
  };
}
async function expectCode(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => assert.fail("Expected refusal"),
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof VerifierError);
  assert.equal(error.code, code);
}

test("process verifier uses a fresh detached candidate worktree and hashes real artifacts", async (t) => {
  const f = await fixture(t);
  const receipts = await new VerifierAdapter(f.configuration).verify(
    f.workItem,
    f.workOrder,
  );
  assert.deepEqual(
    receipts.map((receipt) => receipt.id),
    ["install", "tests", "lint"],
  );
  assert.ok(
    receipts.every(
      (receipt) =>
        receipt.status === "PASSED" &&
        receipt.executor === "PROCESS" &&
        receipt.freshWorktree,
    ),
  );
  assert.ok(
    Date.parse(receipts[0]!.finishedAt) >= Date.parse(receipts[0]!.startedAt),
  );
  const artifact = JSON.parse(
    await readFile(receipts[0]!.outputArtifact!, "utf8"),
  ) as { worktreePath: string; initialClean: boolean };
  assert.notEqual(artifact.worktreePath, f.repositoryRoot);
  assert.equal(
    await git(artifact.worktreePath, ["rev-parse", "HEAD"]),
    f.candidateSha,
  );
  assert.equal(
    await git(artifact.worktreePath, ["rev-parse", "--abbrev-ref", "HEAD"]),
    "HEAD",
  );
  assert.equal(await git(artifact.worktreePath, ["status", "--porcelain"]), "");
  const bytes = await readFile(receipts[0]!.outputArtifact!);
  assert.equal(
    receipts[0]!.outputSha256,
    createHash("sha256").update(bytes).digest("hex"),
  );
  assert.equal(
    (
      await loadTargetConfig("config/target.json")
    ).verification.install.argv.join(" "),
    "npm ci --ignore-scripts",
  );
});

test("a failing command is FAILED and later commands have no fabricated PASSED receipt", async (t) => {
  const f = await fixture(t);
  const marker = join(f.root, "must-not-run");
  f.configuration.commands = [
    { ...pass("tests"), argv: [process.execPath, "-e", "process.exit(7)"] },
    {
      ...pass("lint"),
      argv: [
        process.execPath,
        "-e",
        `require("fs").writeFileSync(${JSON.stringify(marker)}, "ran")`,
      ],
    },
  ];
  const receipts = await new VerifierAdapter(f.configuration).verify(
    f.workItem,
    f.workOrder,
  );
  assert.deepEqual(
    receipts.map((receipt) => [receipt.id, receipt.status, receipt.exitCode]),
    [
      ["install", "PASSED", 0],
      ["tests", "FAILED", 7],
    ],
  );
  await assert.rejects(stat(marker));
});

test("missing and unknown candidate SHAs fail before any command", async (t) => {
  const f = await fixture(t);
  const missing: WorkItem = { ...f.workItem };
  delete missing.candidateSha;
  await expectCode(
    new VerifierAdapter(f.configuration).verify(missing, f.workOrder),
    "MISSING_CANDIDATE",
  );
  await expectCode(
    new VerifierAdapter(f.configuration).verify(
      { ...f.workItem, candidateSha: "0".repeat(40) },
      f.workOrder,
    ),
    "INVALID_CANDIDATE",
  );
});

test("an existing verification path is preserved and refuses execution", async (t) => {
  const f = await fixture(t);
  const path = join(
    f.configuration.worktreeRoot,
    `${f.workItem.workItemId}-${f.candidateSha}`,
  );
  await mkdir(path, { recursive: true });
  await writeFile(join(path, "keep"), "inspection\n");
  await expectCode(
    new VerifierAdapter(f.configuration).verify(f.workItem, f.workOrder),
    "WORKTREE_PATH_EXISTS",
  );
  assert.equal(await readFile(join(path, "keep"), "utf8"), "inspection\n");
});

test("command timeout produces a bounded FAILED process receipt", async (t) => {
  const f = await fixture(t);
  f.configuration.commands = [
    {
      ...pass("tests"),
      argv: [process.execPath, "-e", "setInterval(() => {}, 1000)"],
      timeoutSeconds: 1,
    },
  ];
  const receipts = await new VerifierAdapter(f.configuration).verify(
    f.workItem,
    f.workOrder,
  );
  assert.equal(receipts.at(-1)?.status, "FAILED");
  assert.equal(receipts.at(-1)?.exitCode, 124);
  assert.match(
    await readFile(receipts.at(-1)!.outputArtifact!, "utf8"),
    /"timedOut": true/,
  );
});

test("output is redacted, bounded, and digested after sanitization", async (t) => {
  const f = await fixture(t);
  const secret = "test-only-verifier-secret";
  const configuration = {
    ...f.configuration,
    environment: { NIGHTSHIFT_TEST_SECRET: secret },
    maxOutputBytes: 1024,
    commands: [
      {
        ...pass("tests"),
        argv: [
          process.execPath,
          "-e",
          "console.log(process.env.NIGHTSHIFT_TEST_SECRET); console.error('x'.repeat(5000))",
        ],
      },
    ],
  };
  const receipts = await new VerifierAdapter(configuration).verify(
    f.workItem,
    f.workOrder,
  );
  const text = await readFile(receipts.at(-1)!.outputArtifact!, "utf8");
  assert.equal(text.includes(secret), false);
  assert.match(text, /\[REDACTED\]/);
  assert.match(text, /\[TRUNCATED\]/);
  const artifact = JSON.parse(text) as { stderr: string };
  assert.ok(Buffer.byteLength(artifact.stderr) <= 1024);
});

test("an executable that cannot spawn cannot produce PASSED", async (t) => {
  const f = await fixture(t);
  f.configuration.commands = [
    { ...pass("tests"), argv: [join(f.root, "missing-executable")] },
  ];
  const receipts = await new VerifierAdapter(f.configuration).verify(
    f.workItem,
    f.workOrder,
  );
  assert.equal(receipts.at(-1)?.status, "FAILED");
  assert.equal(receipts.at(-1)?.exitCode, 127);
  assert.equal(
    receipts.some(
      (receipt) => receipt.id === "tests" && receipt.status === "PASSED",
    ),
    false,
  );
});
