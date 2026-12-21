import assert from "node:assert/strict";
import test from "node:test";
import {
  SonarQubeClient,
  SonarQubeClientError,
  type IssueSearchQuery,
  type SonarQubeErrorCode,
} from "../../src/adapters/sonarqube.js";
import {
  loadPolicyConfig,
  loadTargetConfig,
} from "../../src/config/configuration.js";
import {
  MorganPlannerAdapter,
  MorganPolicyAdapter,
  SonarQubeScoutAdapter,
} from "../../src/workflow/sonarqube-discovery.js";
import { BASE_SHA, item, run, START } from "../fixtures/domain.js";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
async function git(repository: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", repository, ...args]);
  return stdout.trim();
}

const PROJECT = "Puneethnitc_nightshift-target-morgan";
const query: IssueSearchQuery = {
  organization: "puneethnitc",
  projectKey: PROJECT,
  branch: "master",
};

function issue(key = "AY-1", rule = "javascript:S7773") {
  return {
    key,
    rule,
    severity: "MAJOR",
    component: `${PROJECT}:test/morgan.js`,
    message: "Use Number.parseFloat",
    line: 826,
    status: "OPEN",
  };
}

function page(pageIndex: number, issues: unknown[], total = issues.length) {
  return {
    paging: { pageIndex, pageSize: 100, total },
    issues,
    components: [],
  };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function expectClientError(
  promise: Promise<unknown>,
  code: SonarQubeErrorCode,
): Promise<SonarQubeClientError> {
  const error = await promise.then(
    () => assert.fail(`Expected ${code}`),
    (reason: unknown) => reason,
  );
  assert.ok(error instanceof SonarQubeClientError);
  assert.equal(error.code, code);
  return error;
}

test("client uses Basic token auth and Scout creates a planned Morgan work item", async () => {
  let authorization = "";
  let requested = "";
  const fetchMock: typeof fetch = async (input, init) => {
    requested = String(input);
    authorization = new Headers(init?.headers).get("authorization") ?? "";
    return jsonResponse(page(1, [issue()]));
  };
  const token = "test-only-sonar-token";
  const client = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    fetch: fetchMock,
  });
  const result = await client.searchIssues(query, { SONARQUBE_TOKEN: token });
  assert.equal(result.issues.length, 1);
  assert.equal(
    authorization,
    `Basic ${Buffer.from(`${token}:`).toString("base64")}`,
  );
  assert.equal(new URL(requested).pathname, "/api/issues/search");
  assert.equal(new URL(requested).searchParams.get("resolved"), "false");
  assert.equal(new URL(requested).searchParams.get("branch"), "master");
  assert.equal(requested.includes(token), false);

  const target = await loadTargetConfig("config/target.json");
  const scout = new SonarQubeScoutAdapter({
    client,
    repositoryRoot: target.repository.localCheckout,
    organization: target.sonarqube.organization,
    projectKey: target.sonarqube.projectKey,
    branch: target.repository.baseBranch,
    environment: { SONARQUBE_TOKEN: token },
    now: () => new Date(START),
    headReader: async () => BASE_SHA,
  });
  const items = await scout.discoverAll(run());
  const discovered = items[0];
  assert.ok(discovered);
  assert.equal(discovered.source.baseSha, BASE_SHA);
  assert.equal(discovered.source.component, "test/morgan.js");
  assert.equal(discovered.source.severity, "MAJOR");
  assert.equal(discovered.source.status, "OPEN");
  assert.equal(discovered.source.queriedAt, START);

  const policyConfig = await loadPolicyConfig("config/policy.json");
  const policyDecision = await new MorganPolicyAdapter(policyConfig).decide(
    discovered,
  );
  assert.equal(policyDecision.decision, "ALLOW");
  const order = await new MorganPlannerAdapter(policyConfig).plan({
    ...discovered,
    policyDecision,
  });
  assert.equal(order.targetBranch, "master");
  assert.deepEqual(order.allowedPaths, ["test/morgan.js"]);
  assert.equal(order.maxChangedFiles, 1);
  assert.equal(order.maxChangedLines, 2);
  assert.equal(order.stopOnAmbiguity, true);
});

test("client reads bounded pagination and refuses results beyond its page bound", async () => {
  const pages: number[] = [];
  const fetchMock: typeof fetch = async (input) => {
    const current = Number(new URL(String(input)).searchParams.get("p"));
    pages.push(current);
    return jsonResponse(
      current === 1
        ? page(1, [issue("AY-1"), issue("AY-2")], 3)
        : page(2, [issue("AY-3")], 3),
    );
  };
  const client = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    pageSize: 2,
    maxPages: 2,
    fetch: fetchMock,
  });
  const result = await client.searchIssues(query, {
    SONARQUBE_TOKEN: "pagination-token",
  });
  assert.equal(result.total, 3);
  assert.equal(result.pages, 2);
  assert.deepEqual(pages, [1, 2]);

  const bounded = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    maxPages: 1,
    fetch: async () => jsonResponse(page(1, [issue()], 2)),
  });
  await expectClientError(
    bounded.searchIssues(query, { SONARQUBE_TOKEN: "bounded-token" }),
    "PAGINATION_LIMIT",
  );
});

test("malformed SonarQube responses fail closed", async () => {
  const client = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    fetch: async () => jsonResponse({ paging: {}, issues: [{ key: 7 }] }),
  });
  await expectClientError(
    client.searchIssues(query, { SONARQUBE_TOKEN: "malformed-token" }),
    "INVALID_RESPONSE",
  );
});

test("timeouts are bounded and fetch errors redact the call-time token", async () => {
  const timeout = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    timeoutMs: 5,
    fetch: (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          { once: true },
        );
      }),
  });
  await expectClientError(
    timeout.searchIssues(query, { SONARQUBE_TOKEN: "timeout-token" }),
    "TIMEOUT",
  );

  const token = "token-that-must-never-leak";
  const failure = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    fetch: async () => {
      throw new Error(`socket diagnostic accidentally contained ${token}`);
    },
  });
  const error = await expectClientError(
    failure.searchIssues(query, { SONARQUBE_TOKEN: token }),
    "REQUEST_FAILED",
  );
  assert.equal(error.message.includes(token), false);
  assert.match(error.message, /\[REDACTED\]/);
});

test("policy excludes issues already covered by an open draft PR", async () => {
  const config = await loadPolicyConfig("config/policy.json");
  const exclusion = config.excludedIssues.find(
    (candidate) => candidate.issueKey === "AaKJ47iBvqd8CN3Eg_tE",
  );
  assert.ok(exclusion);
  assert.match(exclusion.pullRequestUrl ?? "", /\/pull\/2$/);
  const policy = new MorganPolicyAdapter(config);

  const alreadyPublished = item("AaKJ47iBvqd8CN3Eg_tE");
  alreadyPublished.source = {
    ...alreadyPublished.source,
    rule: "javascript:S7773",
    component: "test/morgan.js",
  };
  const excludedDecision = await policy.decide(alreadyPublished);
  assert.equal(excludedDecision.decision, "NEEDS_HUMAN");
  assert.match(
    excludedDecision.reasons[0] ?? "",
    /^EXCLUDED_ALREADY_PUBLISHED: .*pull\/2\)$/,
  );

  const exclusion3 = config.excludedIssues.find(
    (candidate) => candidate.issueKey === "AaKJ47iBvqd8CN3Eg_tF",
  );
  assert.ok(exclusion3);
  assert.match(exclusion3.pullRequestUrl ?? "", /\/pull\/3$/);
  const coveredByPr3 = item("AaKJ47iBvqd8CN3Eg_tF");
  coveredByPr3.source = {
    ...coveredByPr3.source,
    rule: "javascript:S7773",
    component: "test/morgan.js",
  };
  const excludedByPr3 = await policy.decide(coveredByPr3);
  assert.equal(excludedByPr3.decision, "NEEDS_HUMAN");
  assert.match(
    excludedByPr3.reasons[0] ?? "",
    /^EXCLUDED_ALREADY_PUBLISHED: .*pull\/3\)$/,
  );

  const fresh = item("FRESH-ISSUE-FOR-TEST");
  fresh.source = {
    ...fresh.source,
    rule: "javascript:S7773",
    component: "test/morgan.js",
  };
  assert.equal((await policy.decide(fresh)).decision, "ALLOW");
});

test("HTTP errors are sanitized and every non-S7773 Morgan rule is denied", async () => {
  const client = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    fetch: async () => jsonResponse({ error: "private body" }, 403),
  });
  const httpError = await expectClientError(
    client.searchIssues(query, { SONARQUBE_TOKEN: "http-token" }),
    "HTTP_ERROR",
  );
  assert.equal(httpError.status, 403);
  assert.equal(httpError.message.includes("private body"), false);

  const config = await loadPolicyConfig("config/policy.json");
  const policy = new MorganPolicyAdapter(config);
  const deniedRules = [
    "javascript:S1481",
    "javascript:S1854",
    "javascript:S2310",
    "javascript:S3504",
    "javascript:S7735",
    "javascript:S7772",
    "javascript:S7781",
    "typescript:S7773",
    "javascript:S9999",
  ];
  for (const [index, rule] of deniedRules.entries()) {
    const candidate = item(`DENIED-${index}`);
    candidate.source = {
      ...candidate.source,
      rule,
      component: "test/morgan.js",
    };
    const result = await policy.decide(candidate);
    assert.equal(result.decision, "NEEDS_HUMAN", rule);
    assert.deepEqual(result.reasons, ["RULE_NOT_ALLOWED"]);
  }
  const wrongPath = item("WRONG-PATH");
  wrongPath.source = {
    ...wrongPath.source,
    rule: "javascript:S7773",
    component: "index.js",
  };
  assert.equal((await policy.decide(wrongPath)).decision, "NEEDS_HUMAN");
});

test("Scout binds baseSha to master instead of the checked-out candidate HEAD", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "nightshift-scout-base-test-"));
  t.after(async () => rm(root, { recursive: true, force: true }));
  await git(root, ["init", "-q", "-b", "master"]);
  await writeFile(join(root, "source.js"), "const base = true;\n");
  await git(root, ["add", "source.js"]);
  await git(root, [
    "-c",
    "user.name=Test Only",
    "-c",
    "user.email=test-only@localhost",
    "commit",
    "-q",
    "-m",
    "master base",
  ]);
  await git(root, ["checkout", "-q", "-b", "candidate"]);
  await writeFile(join(root, "source.js"), "const candidate = true;\n");
  await git(root, ["add", "source.js"]);
  await git(root, [
    "-c",
    "user.name=Test Only",
    "-c",
    "user.email=test-only@localhost",
    "commit",
    "-q",
    "-m",
    "candidate head",
  ]);
  const masterSha = await git(root, ["rev-parse", "refs/heads/master"]);
  const candidateSha = await git(root, ["rev-parse", "HEAD"]);
  assert.notEqual(candidateSha, masterSha);

  const scout = new SonarQubeScoutAdapter({
    client: {
      searchIssues: async () => ({
        issues: [issue("AY-BASE-REF")],
        total: 1,
        pages: 1,
      }),
      issueUrl: (_projectKey: string, issueKey: string) =>
        `https://sonarcloud.io/project/issues?open=${issueKey}`,
    },
    repositoryRoot: root,
    organization: query.organization,
    projectKey: query.projectKey,
    branch: "master",
    now: () => new Date(START),
  });
  const [discovered] = await scout.discoverAll(run());
  assert.ok(discovered);
  assert.equal(discovered.source.baseSha, masterSha);
  assert.notEqual(discovered.source.baseSha, candidateSha);
});
