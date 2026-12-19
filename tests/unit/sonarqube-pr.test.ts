import assert from "node:assert/strict";
import test from "node:test";
import {
  SonarQubeClient,
  SonarQubeClientError,
  type SonarQubeClientOptions,
  type SonarQubeErrorCode,
} from "../../src/adapters/sonarqube.js";
import { CANDIDATE_SHA, OTHER_SHA } from "../fixtures/domain.js";

const TOKEN = "pr-test-token";
const ISSUE_KEY = "AY-1";
const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174000";

function pullRequest(sha = CANDIDATE_SHA, qualityGateStatus = "OK") {
  return {
    key: "1",
    pullRequestId: ANALYSIS_ID,
    analysisDate: "2026-12-18T19:02:25+0000",
    commit: { sha },
    status: { qualityGateStatus, bugs: 0 },
  };
}
function response(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}
function list(value: unknown): Response {
  return response({ pullRequests: [value] });
}
function page(issues: unknown[]): Response {
  return response({
    paging: { pageIndex: 1, pageSize: 100, total: issues.length },
    issues,
    components: [],
  });
}
function client(
  fetch: typeof globalThis.fetch,
  options: Partial<SonarQubeClientOptions> = {},
): SonarQubeClient {
  return new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    pollAttempts: 1,
    pollIntervalMs: 0,
    ...options,
    fetch,
  });
}
function verify(instance: SonarQubeClient, token = TOKEN) {
  return instance.verifyPullRequest(
    { candidateSha: CANDIDATE_SHA, source: { issueKey: ISSUE_KEY } },
    { organization: "org", projectKey: "project", pullRequest: "1" },
    { SONARQUBE_TOKEN: token },
  );
}
async function expectError(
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

test("exact-head PR verification polls, uses pullRequestId, and checks the source issue", async () => {
  let polls = 0;
  const instance = client(
    async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/project_pull_requests/list") {
        polls += 1;
        assert.equal(url.searchParams.get("project"), "project");
        assert.equal(url.searchParams.get("projectKey"), null);
        return list(
          polls === 1 ? pullRequest(OTHER_SHA, "NONE") : pullRequest(),
        );
      }
      assert.equal(url.pathname, "/api/issues/search");
      assert.equal(url.searchParams.get("pullRequest"), "1");
      assert.equal(url.searchParams.get("issues"), ISSUE_KEY);
      assert.equal(url.searchParams.get("branch"), null);
      return page([]);
    },
    { pollAttempts: 2 },
  );
  const result = await verify(instance);
  assert.equal(polls, 2);
  assert.deepEqual(result, {
    analysisId: ANALYSIS_ID,
    analyzedSha: CANDIDATE_SHA,
    qualityGate: "OK",
    targetIssueResolved: true,
    projectUrl: "https://sonarcloud.io/dashboard?id=project&pullRequest=1",
  });
});

test("stale SHA and missing configured PR fail without an issue query", async () => {
  for (const [body, code] of [
    [list(pullRequest(OTHER_SHA)), "STALE_ANALYSIS"],
    [list({ ...pullRequest(), key: "2" }), "PR_NOT_FOUND"],
  ] as const) {
    const instance = client(async () => body);
    await expectError(verify(instance), code);
  }
});

test("PENDING, NONE, and ERROR gates fail closed", async () => {
  for (const gate of ["PENDING", "NONE", "ERROR"]) {
    const instance = client(async () => list(pullRequest(CANDIDATE_SHA, gate)));
    await expectError(verify(instance), "QUALITY_GATE_FAILED");
  }
});

test("target issue still present fails closed", async () => {
  const instance = client(async (input) => {
    if (String(input).includes("project_pull_requests"))
      return list(pullRequest());
    return page([
      {
        key: ISSUE_KEY,
        rule: "javascript:S7773",
        severity: "MAJOR",
        component: "project:file.js",
        message: "message",
        status: "OPEN",
      },
    ]);
  });
  await expectError(verify(instance), "TARGET_ISSUE_PRESENT");
});

test("PR polling timeout is bounded", async () => {
  const instance = client(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          {
            once: true,
          },
        );
      }),
    { timeoutMs: 5 },
  );
  await expectError(verify(instance), "TIMEOUT");
});

test("malformed PR data and API errors fail closed", async () => {
  await expectError(
    verify(client(async () => response({ pullRequests: [{ key: "1" }] }))),
    "INVALID_RESPONSE",
  );
  const error = await expectError(
    verify(client(async () => response({ error: "private" }, 503))),
    "HTTP_ERROR",
  );
  assert.equal(error.message.includes("private"), false);
});

test("PR fetch failure redacts the call-time token", async () => {
  const instance = client(async () => {
    throw new Error(`socket diagnostic contained ${TOKEN}`);
  });
  const error = await expectError(verify(instance), "REQUEST_FAILED");
  assert.equal(error.message.includes(TOKEN), false);
  assert.match(error.message, /\[REDACTED\]/);
});
