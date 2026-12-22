import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { branchName, digest } from "../../src/domain/identity.js";
import type { CheckReceipt, WorkItem } from "../../src/domain/schemas.js";
import {
  GitHubPublisher,
  GitHubRestRemote,
  GitCliPusher,
  PublisherError,
  publicationIntentPath,
  publicationMarker,
  redactSecrets,
  resolveGitHubToken,
  type GitHubRemote,
  type GitPusher,
  type PublisherErrorCode,
  type RemotePullRequest,
} from "../../src/workflow/github-publisher.js";
import {
  BASE_SHA,
  CANDIDATE_SHA,
  OTHER_SHA,
  START,
  item,
  order,
} from "../fixtures/domain.js";

function readyItem(overrides: Partial<WorkItem> = {}): WorkItem {
  const base = item();
  const workOrder = order(base);
  const check: CheckReceipt = {
    schema: "nightshift-proof/check-receipt-v1",
    id: "tests",
    commandDisplay: "npm test",
    argv: ["npm", "test"],
    candidateSha: CANDIDATE_SHA,
    startedAt: START,
    finishedAt: START,
    exitCode: 0,
    status: "PASSED",
    freshWorktree: true,
    executor: "PROCESS",
    outputSha256: digest("test output"),
    outputArtifact: "/tmp/opencode/test-output.json",
  };
  return {
    ...base,
    status: "READY_TO_PUBLISH",
    policyDecision: {
      schema: "nightshift-proof/policy-decision-v1",
      decision: "ALLOW",
      reasons: ["allowlisted by test policy"],
    },
    workOrder,
    candidateSha: CANDIDATE_SHA,
    checks: [check],
    reasons: ["All required checks passed for the candidate"],
    ...overrides,
  };
}

class FakeRemote implements GitHubRemote {
  readonly branches = new Map<string, string>();
  readonly pulls: RemotePullRequest[] = [];
  branchReads = 0;
  createCalls = 0;
  updateCalls = 0;
  failCreateAfterStore = false;
  failCreateBeforeStore = false;

  async getBranchSha(branch: string): Promise<string | null> {
    this.branchReads += 1;
    return this.branches.get(branch) ?? null;
  }

  async findPullRequests(
    headBranch: string,
    baseBranch: string,
  ): Promise<RemotePullRequest[]> {
    return this.pulls.filter(
      (pull) => pull.headRef === headBranch && pull.baseRef === baseBranch,
    );
  }

  async updateDraftPullRequest(
    number: number,
    input: { body: string },
  ): Promise<RemotePullRequest> {
    this.updateCalls += 1;
    const pull = this.pulls.find((candidate) => candidate.number === number);
    if (!pull) throw new Error("Pull request not found");
    pull.body = input.body;
    return { ...pull };
  }

  async createDraftPullRequest(input: {
    head: string;
    base: string;
    title: string;
    body: string;
  }): Promise<RemotePullRequest> {
    this.createCalls += 1;
    if (this.failCreateBeforeStore) {
      this.failCreateBeforeStore = false;
      throw new Error("network unavailable");
    }
    const number = this.pulls.length + 1;
    const pull: RemotePullRequest = {
      number,
      htmlUrl: `https://github.example/owner/repo/pull/${number}`,
      draft: true,
      state: "open",
      headRef: input.head,
      headSha: this.branches.get(input.head) ?? CANDIDATE_SHA,
      baseRef: input.base,
      body: input.body,
    };
    this.pulls.push(pull);
    if (this.failCreateAfterStore) {
      this.failCreateAfterStore = false;
      throw new Error("response lost after create");
    }
    return pull;
  }
}

class FakePusher implements GitPusher {
  readonly pushes: Array<{ candidateSha: string; branch: string }> = [];
  fail = false;
  onPush?: () => Promise<void> | void;

  constructor(private readonly remote: FakeRemote) {}

  async pushCandidate(candidateSha: string, branch: string): Promise<void> {
    this.pushes.push({ candidateSha, branch });
    if (this.onPush) await this.onPush();
    if (this.fail) {
      this.fail = false;
      throw new Error("push rejected");
    }
    this.remote.branches.set(branch, candidateSha);
  }
}

async function fixture(t: TestContext) {
  const stateDir = await mkdtemp(join(tmpdir(), "nightshift-publisher-test-"));
  t.after(() => rm(stateDir, { recursive: true, force: true }));
  const remote = new FakeRemote();
  const pusher = new FakePusher(remote);
  const publisher = new GitHubPublisher({
    owner: "owner",
    repo: "repo",
    baseBranch: "main",
    stateDir,
    remote,
    pusher,
    now: () => new Date(START),
  });
  const work = readyItem();
  const branch = branchName(
    work.source.issueKey,
    work.source.baseSha,
    work.workItemId,
  );
  const key = work.workOrder?.idempotencyKey;
  if (!key) throw new Error("Missing fixture idempotency key");
  return { stateDir, remote, pusher, publisher, work, branch, key };
}

function markedPull(
  branch: string,
  key: string,
  overrides: Partial<RemotePullRequest> = {},
): RemotePullRequest {
  return {
    number: 7,
    htmlUrl: "https://github.example/owner/repo/pull/7",
    draft: true,
    state: "open",
    headRef: branch,
    headSha: CANDIDATE_SHA,
    baseRef: "main",
    body: `Earlier body\n${publicationMarker(key)}\n`,
    ...overrides,
  };
}

async function expectPublisherError(
  promise: Promise<unknown>,
  code: PublisherErrorCode,
): Promise<PublisherError> {
  const error = await promise.then(
    () => assert.fail(`Expected ${code}`),
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof PublisherError);
  assert.equal(error.code, code);
  return error;
}

test("fresh publish persists intent before pushing and creates one draft PR", async (t) => {
  const f = await fixture(t);
  let intentAtPush: string | undefined;
  f.pusher.onPush = async () => {
    intentAtPush = await readFile(
      publicationIntentPath(f.stateDir, f.key),
      "utf8",
    );
  };
  const publication = await f.publisher.publish(f.work);
  assert.ok(intentAtPush);
  const intent: unknown = JSON.parse(intentAtPush);
  assert.equal(
    (intent as { candidateSha: string }).candidateSha,
    CANDIDATE_SHA,
  );
  assert.equal((intent as { branch: string }).branch, f.branch);
  assert.deepEqual(publication, {
    schema: "nightshift-proof/publication-v1",
    kind: "draft_pull_request",
    idempotencyKey: f.key,
    id: "1",
    url: "https://github.example/owner/repo/pull/1",
    draft: true,
    receiptKind: "REAL",
  });
  assert.deepEqual(f.pusher.pushes, [
    { candidateSha: CANDIDATE_SHA, branch: f.branch },
  ]);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(f.remote.pulls.length, 1);
  const pull = f.remote.pulls[0];
  assert.ok(pull);
  assert.match(pull.body, /Draft only/);
  assert.match(pull.body, /npm test/);
  assert.match(pull.body, new RegExp(CANDIDATE_SHA));
  assert.ok(pull.body.includes(publicationMarker(f.key)));
  const receipt = JSON.parse(
    await readFile(
      join(f.stateDir, "publisher", "publications", `${f.key}.json`),
      "utf8",
    ),
  ) as { url: string };
  assert.equal(receipt.url, publication.url);
});

test("idempotent repeat reuses the same draft PR without pushing again", async (t) => {
  const f = await fixture(t);
  const first = await f.publisher.publish(f.work);
  const second = await f.publisher.publish(f.work);
  assert.deepEqual(second, first);
  assert.equal(f.pusher.pushes.length, 1);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(f.remote.pulls.length, 1);
  assert.equal(f.remote.branchReads, 1);
});

test("creation response lost after success reconciles instead of duplicating", async (t) => {
  const f = await fixture(t);
  f.remote.failCreateAfterStore = true;
  const first = await f.publisher.publish(f.work);
  assert.equal(first.id, "1");
  assert.equal(f.remote.createCalls, 1);
  assert.equal(f.remote.pulls.length, 1);
  const again = await f.publisher.publish(f.work);
  assert.equal(again.url, first.url);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(f.pusher.pushes.length, 1);
});

test("creation failure before storing fails and a retry creates exactly one PR", async (t) => {
  const f = await fixture(t);
  f.remote.failCreateBeforeStore = true;
  await expectPublisherError(f.publisher.publish(f.work), "CREATE_FAILED");
  assert.equal(f.remote.pulls.length, 0);
  const retried = await f.publisher.publish(f.work);
  assert.equal(retried.id, "1");
  assert.equal(f.remote.createCalls, 2);
  assert.equal(f.remote.pulls.length, 1);
  assert.equal(f.pusher.pushes.length, 1);
});

test("existing remote branch at candidate skips push and creates the PR", async (t) => {
  const f = await fixture(t);
  f.remote.branches.set(f.branch, CANDIDATE_SHA);
  const publication = await f.publisher.publish(f.work);
  assert.equal(publication.id, "1");
  assert.equal(f.pusher.pushes.length, 0);
  assert.equal(f.remote.createCalls, 1);
});

test("existing marked PR is reconciled without push or create", async (t) => {
  const f = await fixture(t);
  f.remote.pulls.push(markedPull(f.branch, f.key));
  const publication = await f.publisher.publish(f.work);
  assert.equal(publication.id, "7");
  assert.equal(publication.url, "https://github.example/owner/repo/pull/7");
  assert.equal(f.pusher.pushes.length, 0);
  assert.equal(f.remote.createCalls, 0);
  assert.equal(f.remote.branchReads, 0);
});

test("unmarked existing PR fails closed without being hijacked", async (t) => {
  const f = await fixture(t);
  f.remote.pulls.push(
    markedPull(f.branch, f.key, { body: "human authored PR" }),
  );
  await expectPublisherError(f.publisher.publish(f.work), "UNMARKED_PR_EXISTS");
  assert.equal(f.pusher.pushes.length, 0);
  assert.equal(f.remote.createCalls, 0);
});

test("remote branch at a different SHA fails closed without force push", async (t) => {
  const f = await fixture(t);
  f.remote.branches.set(f.branch, OTHER_SHA);
  await expectPublisherError(f.publisher.publish(f.work), "BRANCH_MISMATCH");
  assert.equal(f.pusher.pushes.length, 0);
  assert.equal(f.remote.createCalls, 0);
});

test("non-draft existing PR fails closed", async (t) => {
  const f = await fixture(t);
  f.remote.pulls.push(markedPull(f.branch, f.key, { draft: false }));
  await expectPublisherError(f.publisher.publish(f.work), "NOT_DRAFT");
  assert.equal(f.remote.createCalls, 0);
});
test("closed marked PR is history and a fresh draft PR opens", async (t) => {
  const f = await fixture(t);
  f.remote.pulls.push(
    markedPull(f.branch, f.key, {
      number: 5,
      htmlUrl: "https://github.example/owner/repo/pull/5",
      state: "closed",
      body: "Superseded attempt\n" + publicationMarker(f.key) + "\n",
    }),
  );
  const publication = await f.publisher.publish(f.work);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(publication.id, "2");
  assert.equal(publication.draft, true);
  assert.equal(f.remote.pulls.length, 2);
  assert.equal(f.remote.pulls[0]?.state, "closed");
  assert.equal(f.remote.pulls[1]?.state, "open");
  assert.match(f.remote.pulls[1]?.body ?? "", /NightShift Proof draft/i);
});

test("closed marked PR does not block a fresh pending draft", async (t) => {
  const f = await fixture(t);
  f.remote.pulls.push(
    markedPull(f.branch, f.key, {
      number: 5,
      htmlUrl: "https://github.example/owner/repo/pull/5",
      state: "closed",
    }),
  );
  const pendingItem: WorkItem = readyItem({
    status: "VERIFYING",
    checks: [],
  });
  const pending = await f.publisher.publishPending(pendingItem);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(pending.id, "2");
  assert.equal(f.remote.pulls.length, 2);
  assert.match(f.remote.pulls[1]?.body ?? "", /pending verification/i);
});

test("closed unmarked PR does not block a fresh draft", async (t) => {
  const f = await fixture(t);
  f.remote.pulls.push(
    markedPull(f.branch, f.key, {
      number: 5,
      htmlUrl: "https://github.example/owner/repo/pull/5",
      state: "closed",
      body: "human authored PR that was closed",
    }),
  );
  const publication = await f.publisher.publish(f.work);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(publication.id, "2");
});

test("closed pending PR still fails finalization closed", async (t) => {
  const f = await fixture(t);
  const pendingItem: WorkItem = readyItem({
    status: "VERIFYING",
    checks: [],
  });
  const pending = await f.publisher.publishPending(pendingItem);
  const existing = f.remote.pulls[0];
  if (!existing) throw new Error("Expected pending PR");
  existing.state = "closed";
  const ready: WorkItem = {
    ...pendingItem,
    status: "READY_TO_PUBLISH",
    publication: pending,
    checks: readyItem().checks,
    sonar: {
      analysisId: "analysis-1",
      analyzedSha: CANDIDATE_SHA,
      qualityGate: "OK",
      targetIssuePatched: true,
      projectUrl: "https://sonarcloud.example/dashboard?id=project",
    },
  };
  await expectPublisherError(f.publisher.finalize(ready), "PENDING_PR_MISSING");
  assert.equal(f.remote.updateCalls, 0);
});

test("refused work item performs no intent write or remote call", async (t) => {
  const f = await fixture(t);
  const refused = readyItem({ status: "DISCOVERED" });
  await expectPublisherError(f.publisher.publish(refused), "REFUSED");
  await assert.rejects(stat(publicationIntentPath(f.stateDir, f.key)), {
    code: "ENOENT",
  });
  assert.equal(f.pusher.pushes.length, 0);
  assert.equal(f.remote.createCalls, 0);
  assert.equal(f.remote.branchReads, 0);
});

test("push failure prevents PR creation but intent was already persisted", async (t) => {
  const f = await fixture(t);
  f.pusher.fail = true;
  await expectPublisherError(f.publisher.publish(f.work), "PUSH_FAILED");
  assert.equal(f.remote.createCalls, 0);
  assert.equal(f.remote.pulls.length, 0);
  await stat(publicationIntentPath(f.stateDir, f.key));
});

test("existing intent that mismatches the candidate fails closed", async (t) => {
  const f = await fixture(t);
  const path = publicationIntentPath(f.stateDir, f.key);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    JSON.stringify({
      schema: "nightshift-proof/publish-intent-v1",
      idempotencyKey: f.key,
      workItemId: f.work.workItemId,
      candidateSha: OTHER_SHA,
      baseSha: BASE_SHA,
      branch: f.branch,
      baseBranch: "main",
      owner: "owner",
      repo: "repo",
      marker: publicationMarker(f.key),
      createdAt: START,
    }),
  );
  await expectPublisherError(f.publisher.publish(f.work), "INTENT_MISMATCH");
  assert.equal(f.pusher.pushes.length, 0);
  assert.equal(f.remote.createCalls, 0);
});

test("pending publish creates a non-eligible draft that finalization later upgrades in place", async (t) => {
  const f = await fixture(t);
  const pendingItem: WorkItem = readyItem({
    status: "VERIFYING",
    checks: [],
  });
  const pending = await f.publisher.publishPending(pendingItem);
  assert.equal(pending.draft, true);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(f.remote.updateCalls, 0);
  const pendingBody = f.remote.pulls[0]?.body ?? "";
  assert.match(pendingBody, /pending verification/i);
  assert.equal(/Exact-head SonarQube evidence/.test(pendingBody), false);

  const ready: WorkItem = {
    ...pendingItem,
    status: "READY_TO_PUBLISH",
    publication: pending,
    checks: readyItem().checks,
    sonar: {
      analysisId: "analysis-1",
      analyzedSha: CANDIDATE_SHA,
      qualityGate: "OK",
      targetIssuePatched: true,
      projectUrl: "https://sonarcloud.example/dashboard?id=project",
    },
  };
  const finalized = await f.publisher.finalize(ready);
  assert.deepEqual(finalized, pending);
  assert.equal(f.remote.createCalls, 1);
  assert.equal(f.remote.updateCalls, 1);
  assert.equal(f.remote.pulls.length, 1);
  const finalBody = f.remote.pulls[0]?.body ?? "";
  assert.match(finalBody, /verified draft/i);
  assert.match(finalBody, /Quality gate: \*\*OK\*\*/);
  assert.match(finalBody, /Target issue patched in candidate: \*\*true\*\*/);
  assert.match(finalBody, /No autonomous merge is enabled/);
});

test("finalization fails closed without exact-head OK Sonar evidence", async (t) => {
  const f = await fixture(t);
  const pendingItem: WorkItem = readyItem({ status: "VERIFYING", checks: [] });
  const pending = await f.publisher.publishPending(pendingItem);
  const ready: WorkItem = {
    ...pendingItem,
    status: "READY_TO_PUBLISH",
    publication: pending,
    checks: readyItem().checks,
  };
  await expectPublisherError(f.publisher.finalize(ready), "REFUSED");
  assert.equal(f.remote.updateCalls, 0);
  await expectPublisherError(
    f.publisher.finalize({
      ...ready,
      sonar: {
        analysisId: "analysis-1",
        analyzedSha: OTHER_SHA,
        qualityGate: "OK",
        targetIssuePatched: true,
        projectUrl: "https://sonarcloud.example/dashboard?id=project",
      },
    }),
    "REFUSED",
  );
  assert.equal(f.remote.updateCalls, 0);
});

test("finalization requires a reconciled pending draft PR", async (t) => {
  const f = await fixture(t);
  await expectPublisherError(f.publisher.finalize(readyItem()), "REFUSED");
  const ready = readyItem({
    publication: {
      schema: "nightshift-proof/publication-v1",
      kind: "draft_pull_request",
      idempotencyKey: f.key,
      id: "99",
      url: "https://github.example/owner/repo/pull/99",
      draft: true,
      receiptKind: "REAL",
    },
    sonar: {
      analysisId: "analysis-1",
      analyzedSha: CANDIDATE_SHA,
      qualityGate: "OK",
      targetIssuePatched: true,
      projectUrl: "https://sonarcloud.example/dashboard?id=project",
    },
  });
  await expectPublisherError(f.publisher.finalize(ready), "PENDING_PR_MISSING");
  assert.equal(f.remote.updateCalls, 0);
});

test("GitHub token resolution rejects placeholders and accepts valid tokens", async () => {
  const valid = `gho_${"a".repeat(24)}`;
  assert.equal(
    await resolveGitHubToken({ GITHUB_TOKEN: valid }, () =>
      Promise.reject(new Error("should not run gh")),
    ),
    valid,
  );
  await expectPublisherError(
    resolveGitHubToken({ GITHUB_TOKEN: "replace-with-your-github-token" }, () =>
      Promise.reject(new Error("gh unavailable")),
    ),
    "MISSING_TOKEN",
  );
  assert.equal(
    await resolveGitHubToken(
      { GITHUB_TOKEN: "replace-with-your-github-token" },
      () => Promise.resolve(valid),
    ),
    valid,
  );
});

test("redactSecrets removes raw and basic-auth encodings", () => {
  const secret = `gho_${"b".repeat(24)}`;
  const basic = Buffer.from(`x-access-token:${secret}`).toString("base64");
  const redacted = redactSecrets(`${secret} and ${basic}`, [secret]);
  assert.equal(redacted.includes(secret), false);
  assert.equal(redacted.includes(basic), false);
  assert.equal(redacted, "[REDACTED] and [REDACTED]");
});

test("GitHubRestRemote contracts: ref lookup, PR list, draft create, redaction", async () => {
  const token = `gho_${"c".repeat(24)}`;
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  const requests: RequestInit[] = [];
  const fetchMock: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, ...(body === undefined ? {} : { body }) });
    requests.push(init ?? {});
    if (url.includes("/git/ref/")) {
      return new Response(JSON.stringify({ message: "Not Found" }), {
        status: 404,
      });
    }
    if (url.includes("/pulls?") && method === "GET") {
      return new Response(
        JSON.stringify([
          {
            number: 3,
            html_url: "https://github.com/owner/repo/pull/3",
            draft: true,
            state: "open",
            head: { ref: "nightshift/x", sha: CANDIDATE_SHA },
            base: { ref: "main" },
            body: "body",
          },
        ]),
        { status: 200 },
      );
    }
    if (url.endsWith("/pulls") && method === "POST") {
      return new Response(
        JSON.stringify({
          number: 4,
          html_url: "https://github.com/owner/repo/pull/4",
          draft: true,
          state: "open",
          head: { ref: "nightshift/x", sha: CANDIDATE_SHA },
          base: { ref: "main" },
          body: "body",
        }),
        { status: 201 },
      );
    }
    return new Response(JSON.stringify({ message: "unexpected" }), {
      status: 500,
    });
  };
  const remote = new GitHubRestRemote({
    owner: "owner",
    repo: "repo",
    token,
    fetch: fetchMock,
  });
  assert.equal(await remote.getBranchSha("nightshift/x"), null);
  const pulls = await remote.findPullRequests("nightshift/x", "main");
  assert.equal(pulls.length, 1);
  assert.deepEqual(pulls[0], {
    number: 3,
    htmlUrl: "https://github.com/owner/repo/pull/3",
    draft: true,
    state: "open",
    headRef: "nightshift/x",
    headSha: CANDIDATE_SHA,
    baseRef: "main",
    body: "body",
  });
  const created = await remote.createDraftPullRequest({
    head: "nightshift/x",
    base: "main",
    title: "title",
    body: "body",
  });
  assert.equal(created.number, 4);
  assert.equal(calls[1]?.url.includes("state=all"), true);
  assert.equal(calls[1]?.url.includes("head=owner%3Anightshift%2Fx"), true);
  assert.equal(calls[1]?.url.includes("base=main"), true);
  assert.equal(calls[2]?.method, "POST");
  assert.deepEqual(calls[2]?.body, {
    title: "title",
    head: "nightshift/x",
    base: "main",
    body: "body",
    draft: true,
  });
  assert.equal(
    calls.some((call) => /merge/i.test(call.url) || /merge/i.test(call.method)),
    false,
  );
  for (const init of requests) {
    const headers = init.headers as Record<string, string>;
    assert.equal(headers.Authorization, `Bearer ${token}`);
    assert.equal(headers["X-GitHub-Api-Version"], "2022-11-28");
  }

  const secret = `gho_${"d".repeat(24)}`;
  const failing = new GitHubRestRemote({
    owner: "owner",
    repo: "repo",
    token: secret,
    fetch: async () => {
      throw new Error(`connection reset while sending ${secret}`);
    },
  });
  const error = await expectPublisherError(
    failing.getBranchSha("nightshift/x"),
    "REQUEST_FAILED",
  );
  assert.equal(error.message.includes(secret), false);
  assert.match(error.message, /\[REDACTED\]/);

  const malformed = new GitHubRestRemote({
    owner: "owner",
    repo: "repo",
    token: secret,
    fetch: async () =>
      new Response(JSON.stringify({ object: {} }), { status: 200 }),
  });
  await expectPublisherError(
    malformed.getBranchSha("nightshift/x"),
    "INVALID_RESPONSE",
  );
});

test("GitCliPusher refuses protected branches and keeps tokens out of argv", async () => {
  const token = `gho_${"e".repeat(24)}`;
  const invocations: Array<{ args: string[]; env: NodeJS.ProcessEnv }> = [];
  const pusher = new GitCliPusher({
    repositoryRoot: "/tmp/repo",
    owner: "owner",
    repo: "repo",
    baseBranch: "main",
    token,
    runGit: async (input) => {
      invocations.push(input);
      return { stdout: "", stderr: "" };
    },
  });
  await expectPublisherError(
    pusher.pushCandidate(CANDIDATE_SHA, "main"),
    "INVALID_BRANCH",
  );
  await expectPublisherError(
    pusher.pushCandidate(CANDIDATE_SHA, "feature/not-allowed"),
    "INVALID_BRANCH",
  );
  assert.equal(invocations.length, 0);

  await pusher.pushCandidate(CANDIDATE_SHA, "nightshift/issue");
  const invocation = invocations[0];
  assert.ok(invocation);
  assert.deepEqual(invocation.args, [
    "-C",
    "/tmp/repo",
    "push",
    "--no-verify",
    "https://github.com/owner/repo.git",
    `${CANDIDATE_SHA}:refs/heads/nightshift/issue`,
  ]);
  assert.equal(invocation.args.includes("--force"), false);
  assert.equal(
    invocation.args.some((arg) => arg.includes(token)),
    false,
  );
  assert.equal(invocation.env.GIT_TERMINAL_PROMPT, "0");
  assert.equal(invocation.env.GIT_ASKPASS, "");
  assert.equal(
    Object.values(invocation.env).some(
      (value) => typeof value === "string" && value.includes(token),
    ),
    false,
  );
  assert.ok(
    invocation.env.GIT_CONFIG_VALUE_0?.includes("AUTHORIZATION: basic "),
  );

  const failing = new GitCliPusher({
    repositoryRoot: "/tmp/repo",
    owner: "owner",
    repo: "repo",
    baseBranch: "main",
    token,
    runGit: async () => {
      const failure = new Error("push failed") as Error & { stderr?: string };
      failure.stderr = `fatal: authentication failed for ${token}`;
      throw failure;
    },
  });
  const error = await expectPublisherError(
    failing.pushCandidate(CANDIDATE_SHA, "nightshift/issue"),
    "PUSH_FAILED",
  );
  assert.equal(error.message.includes(token), false);
  assert.match(error.message, /\[REDACTED\]/);
});
