import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { SonarQubeClient } from "../../src/adapters/sonarqube.js";
import type { Publication, WorkItem } from "../../src/domain/schemas.js";
import {
  SonarQubeGateAdapter,
  assertTargetIssuePatch,
} from "../../src/workflow/sonar-gate.js";
import { BASE_SHA, START } from "../fixtures/domain.js";

const execFileAsync = promisify(execFile);
const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174000";

async function git(cwd: string, args: string[]): Promise<string> {
  return (
    await execFileAsync("git", ["-C", cwd, ...args], {
      encoding: "utf8",
    })
  ).stdout.trim();
}

async function repoWithCandidate(): Promise<{
  root: string;
  baseSha: string;
  fixedSha: string;
  unchangedSha: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "nightshift-sonar-gate-"));
  await mkdir(join(root, "test"), { recursive: true });
  await git(root, ["init", "-q", "-b", "main"]);
  await writeFile(
    join(root, "test/morgan.js"),
    "var start = Date.now()\nvar ms = parseFloat(line)\n",
  );
  await git(root, ["add", "test/morgan.js"]);
  await git(root, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@localhost",
    "commit",
    "-q",
    "-m",
    "base",
  ]);
  const baseSha = await git(root, ["rev-parse", "HEAD"]);
  await writeFile(
    join(root, "test/morgan.js"),
    "var start = Date.now()\nvar ms = Number.parseFloat(line)\n",
  );
  await git(root, ["add", "test/morgan.js"]);
  await git(root, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@localhost",
    "commit",
    "-q",
    "-m",
    "fixed",
  ]);
  const fixedSha = await git(root, ["rev-parse", "HEAD"]);
  await writeFile(
    join(root, "test/morgan.js"),
    "var start = Date.now()\nvar ms = parseFloat(line) // unrelated edit\n",
  );
  await git(root, ["add", "test/morgan.js"]);
  await git(root, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@localhost",
    "commit",
    "-q",
    "-m",
    "unchanged call",
  ]);
  const unchangedSha = await git(root, ["rev-parse", "HEAD"]);
  return { root, baseSha, fixedSha, unchangedSha };
}

function item(candidateSha: string): WorkItem {
  return {
    schema: "nightshift-proof/work-item-v1",
    runId: "night-gate-test",
    workItemId: `issue-${"a".repeat(64)}`,
    source: {
      projectKey: "project",
      issueKey: "AX-1",
      rule: "javascript:S7773",
      component: "test/morgan.js",
      message: "Prefer Number.parseFloat",
      severity: "MINOR",
      line: 2,
      status: "OPEN",
      issueUrl: "https://sonarcloud.io/project/issues?id=project&open=AX-1",
      baseSha: BASE_SHA,
      queriedAt: START,
    },
    status: "VERIFYING",
    candidateSha,
    checks: [],
    reasons: [],
  };
}

const publication: Publication = {
  schema: "nightshift-proof/publication-v1",
  kind: "draft_pull_request",
  idempotencyKey: "key",
  id: "7",
  url: "https://github.example/owner/repo/pull/7",
  draft: true,
  receiptKind: "REAL",
};

function gate(root: string, analyzedSha: string): SonarQubeGateAdapter {
  const client = new SonarQubeClient({
    baseUrl: "https://sonarcloud.io",
    pollAttempts: 1,
    pollIntervalMs: 0,
    fetch: async () =>
      new Response(
        JSON.stringify({
          pullRequests: [
            {
              key: "7",
              pullRequestId: ANALYSIS_ID,
              analysisDate: "2026-12-18T19:02:25+0000",
              commit: { sha: analyzedSha },
              status: { qualityGateStatus: "OK" },
            },
          ],
        }),
        { status: 200 },
      ),
  });
  return new SonarQubeGateAdapter({
    organization: "org",
    projectKey: "project",
    repositoryRoot: root,
    environment: { SONARQUBE_TOKEN: "test-token" },
    client,
  });
}

test("target issue patch check requires the exact candidate line to replace bare parseFloat", async (t) => {
  const { root, baseSha, fixedSha, unchangedSha } = await repoWithCandidate();
  t.after(async () => rm(root, { recursive: true, force: true }));
  await assertTargetIssuePatch({
    repositoryRoot: root,
    candidateSha: fixedSha,
    baseSha,
    rule: "javascript:S7773",
    component: "test/morgan.js",
    line: 2,
    issueKey: "AX-1",
  });
  await assert.rejects(
    assertTargetIssuePatch({
      repositoryRoot: root,
      candidateSha: unchangedSha,
      baseSha,
      rule: "javascript:S7773",
      component: "test/morgan.js",
      line: 2,
      issueKey: "AX-1",
    }),
    /still contains a bare parseFloat/,
  );
  await assert.rejects(
    assertTargetIssuePatch({
      repositoryRoot: root,
      candidateSha: fixedSha,
      baseSha,
      rule: "javascript:S1234",
      component: "test/morgan.js",
      line: 2,
      issueKey: "AX-1",
    }),
    /not implemented for rule/,
  );
  await assert.rejects(
    assertTargetIssuePatch({
      repositoryRoot: root,
      candidateSha: fixedSha,
      baseSha,
      rule: "javascript:S7773",
      component: "test/morgan.js",
      line: undefined,
      issueKey: "AX-1",
    }),
    /line is required/,
  );
  await assert.rejects(
    assertTargetIssuePatch({
      repositoryRoot: root,
      candidateSha: fixedSha,
      baseSha,
      rule: "javascript:S7773",
      component: "../outside.js",
      line: 2,
      issueKey: "AX-1",
    }),
    /not a safe repository path/,
  );
});

test("Sonar gate combines exact-head OK analysis with target patch verification and fails closed", async (t) => {
  const { root, baseSha, fixedSha, unchangedSha } = await repoWithCandidate();
  t.after(async () => rm(root, { recursive: true, force: true }));
  const fixedItem = item(fixedSha);
  fixedItem.source.baseSha = baseSha;
  const evidence = await gate(root, fixedSha).verifyPullRequestGate(
    fixedItem,
    publication,
  );
  assert.deepEqual(evidence, {
    analysisId: ANALYSIS_ID,
    analyzedSha: fixedSha,
    qualityGate: "OK",
    targetIssuePatched: true,
    projectUrl: "https://sonarcloud.io/dashboard?id=project&pullRequest=7",
  });

  const unfixedItem = item(unchangedSha);
  unfixedItem.source.baseSha = baseSha;
  await assert.rejects(
    gate(root, unchangedSha).verifyPullRequestGate(unfixedItem, publication),
    /still contains a bare parseFloat/,
  );
  await assert.rejects(
    gate(root, fixedSha).verifyPullRequestGate(
      { ...fixedItem, candidateSha: unchangedSha },
      publication,
    ),
    /analysis SHA does not exactly match the candidate/,
  );
});
