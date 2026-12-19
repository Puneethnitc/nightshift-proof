// TEST ONLY: deterministic file-backed adapters used by crash/recovery tests.
// These are never used by production CLI or live evidence.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { loadPolicyConfig } from "../../src/config/configuration.js";
import { digest, workItemId } from "../../src/domain/identity.js";
import type {
  CheckReceipt,
  Publication,
  Run,
  SonarEvidence,
  WorkItem,
} from "../../src/domain/schemas.js";
import { atomicWrite } from "../../src/state/store.js";
import type { ProductionAdapters } from "../../src/workflow/adapters.js";
import {
  GitHubPublisher,
  type GitHubRemote,
  type GitPusher,
  type RemotePullRequest,
} from "../../src/workflow/github-publisher.js";
import {
  MorganPlannerAdapter,
  MorganPolicyAdapter,
} from "../../src/workflow/sonarqube-discovery.js";
import type { WatchRuntime } from "../../src/watch/watch.js";
import { BASE_SHA, CANDIDATE_SHA, START } from "../fixtures/domain.js";

export interface FileIssueSpec {
  issueKey: string;
  rule: string;
  component: string;
}

export interface FileRemoteState {
  branches: Record<string, string>;
  pulls: RemotePullRequest[];
  createCalls: number;
  updateCalls: number;
  pushCalls: number;
}

const initialState = (): FileRemoteState => ({
  branches: {},
  pulls: [],
  createCalls: 0,
  updateCalls: 0,
  pushCalls: 0,
});

export const remoteStatePath = (dir: string): string =>
  join(dir, "remote.json");
export const prCreatedMarkerPath = (dir: string): string =>
  join(dir, "pr-created.marker");

export async function readRemoteState(dir: string): Promise<FileRemoteState> {
  try {
    return JSON.parse(
      await readFile(remoteStatePath(dir), "utf8"),
    ) as FileRemoteState;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return initialState();
    throw error;
  }
}

async function writeRemoteState(
  dir: string,
  state: FileRemoteState,
): Promise<void> {
  await atomicWrite(
    remoteStatePath(dir),
    `${JSON.stringify(state, null, 2)}\n`,
  );
}

export class FileGitHubRemote implements GitHubRemote {
  constructor(
    private readonly dir: string,
    private readonly crashAt?: "after-pr-create",
  ) {}

  async getBranchSha(branch: string): Promise<string | null> {
    return (await readRemoteState(this.dir)).branches[branch] ?? null;
  }

  async findPullRequests(
    headBranch: string,
    baseBranch: string,
  ): Promise<RemotePullRequest[]> {
    return (await readRemoteState(this.dir)).pulls.filter(
      (pull) => pull.headRef === headBranch && pull.baseRef === baseBranch,
    );
  }

  async createDraftPullRequest(input: {
    head: string;
    base: string;
    title: string;
    body: string;
  }): Promise<RemotePullRequest> {
    const state = await readRemoteState(this.dir);
    state.createCalls += 1;
    const headSha = state.branches[input.head];
    if (!headSha) throw new Error("Test remote requires branch before PR");
    const pull: RemotePullRequest = {
      number: state.pulls.length + 1,
      htmlUrl: `https://github.example/owner/repo/pull/${state.pulls.length + 1}`,
      draft: true,
      state: "open",
      headRef: input.head,
      headSha,
      baseRef: input.base,
      body: input.body,
    };
    state.pulls.push(pull);
    await writeRemoteState(this.dir, state);
    if (this.crashAt === "after-pr-create") {
      await atomicWrite(prCreatedMarkerPath(this.dir), `${pull.number}\n`);
      // Stay alive until the parent abruptly SIGKILLs this process. The PR is
      // externally durable, while no local Omega checkpoint records it yet.
      // Keep a referenced timer so Node cannot exit with an unsettled
      // top-level await before the parent's SIGKILL arrives.
      await new Promise<void>(() => {
        setInterval(() => undefined, 60_000);
      });
    }
    return { ...pull };
  }

  async updateDraftPullRequest(
    number: number,
    input: { body: string },
  ): Promise<RemotePullRequest> {
    const state = await readRemoteState(this.dir);
    state.updateCalls += 1;
    const pull = state.pulls.find((candidate) => candidate.number === number);
    if (!pull) throw new Error("Test pull request not found");
    pull.body = input.body;
    await writeRemoteState(this.dir, state);
    return { ...pull };
  }
}

export class FileGitPusher implements GitPusher {
  constructor(private readonly dir: string) {}

  async pushCandidate(candidateSha: string, branch: string): Promise<void> {
    const state = await readRemoteState(this.dir);
    state.pushCalls += 1;
    state.branches[branch] = candidateSha;
    await writeRemoteState(this.dir, state);
  }
}

function testSource(issue: FileIssueSpec, runId: string) {
  void runId;
  return {
    projectKey: "owned-project",
    issueKey: issue.issueKey,
    rule: issue.rule,
    component: issue.component,
    message: "TEST ONLY: deterministic file-backed issue",
    severity: "MINOR",
    line: 12,
    status: "OPEN",
    issueUrl: `https://sonarcloud.io/project/issues?id=owned-project&open=${issue.issueKey}`,
    baseSha: BASE_SHA,
    queriedAt: START,
  };
}

function fixtureItem(spec: FileIssueSpec, runId: string): WorkItem {
  const source = testSource(spec, runId);
  return {
    schema: "nightshift-proof/work-item-v1",
    runId,
    workItemId: workItemId(source.projectKey, source.issueKey, source.baseSha),
    source,
    status: "DISCOVERED",
    checks: [],
    reasons: [],
  };
}

export async function createFileWatchRuntime(options: {
  dir: string;
  stateDir: string;
  issues: FileIssueSpec[];
  crashAt?: "after-pr-create";
}): Promise<{
  runtime: WatchRuntime;
  publisher: GitHubPublisher;
  remote: FileGitHubRemote;
  pusher: FileGitPusher;
}> {
  const policy = await loadPolicyConfig(
    resolve(process.cwd(), "config/policy.json"),
  );
  const remote = new FileGitHubRemote(options.dir, options.crashAt);
  const pusher = new FileGitPusher(options.dir);
  const publisher = new GitHubPublisher({
    owner: "Puneethnitc",
    repo: "nightshift-target-morgan",
    baseBranch: "master",
    stateDir: options.stateDir,
    remote,
    pusher,
  });
  const scout = {
    async discover(run: Run) {
      const first = fixtureItem(
        options.issues[0] ?? {
          issueKey: "AAA-1",
          rule: "javascript:S7773",
          component: "test/morgan.js",
        },
        run.runId,
      );
      return first;
    },
    async discoverAll(run: Run) {
      return options.issues.map((issue) => fixtureItem(issue, run.runId));
    },
  };
  const adapters: ProductionAdapters = {
    scout,
    policy: new MorganPolicyAdapter(policy),
    planner: new MorganPlannerAdapter(policy),
    repair: {
      async repair() {
        return { candidateSha: CANDIDATE_SHA };
      },
    },
    verifier: {
      async verify(value): Promise<CheckReceipt[]> {
        if (!value.candidateSha) throw new Error("Missing candidate SHA");
        const artifact = join(
          options.dir,
          "check-artifacts",
          value.workItemId,
          "tests.json",
        );
        const output = JSON.stringify({
          testOnly: true,
          id: "tests",
          candidateSha: value.candidateSha,
          passed: true,
        });
        await atomicWrite(artifact, `${output}\n`);
        const bytes = await readFile(artifact);
        return [
          {
            schema: "nightshift-proof/check-receipt-v1",
            id: "tests",
            commandDisplay: "TEST ONLY: file-backed verifier",
            argv: ["test-only-file-verifier"],
            candidateSha: value.candidateSha,
            startedAt: START,
            finishedAt: START,
            exitCode: 0,
            status: "PASSED",
            freshWorktree: true,
            executor: "PROCESS",
            outputSha256: createHash("sha256").update(bytes).digest("hex"),
            outputArtifact: artifact,
          },
        ];
      },
    },
    publisher,
    pendingPublisher: publisher,
    finalizer: publisher,
    sonarGate: {
      async verifyPullRequestGate(value, publication): Promise<SonarEvidence> {
        if (!value.candidateSha) throw new Error("Missing candidate SHA");
        return {
          analysisId: `test-analysis-${publication.id}`,
          analyzedSha: value.candidateSha,
          qualityGate: "OK",
          targetIssuePatched: true,
          projectUrl: `https://sonarcloud.io/dashboard?id=owned-project&pullRequest=${publication.id}`,
        };
      },
    },
  };
  const runtime: WatchRuntime = {
    adapters,
    scout,
    policy: adapters.policy,
  };
  return { runtime, publisher, remote, pusher };
}

export function filePublication(idempotencyKey: string, id = "1"): Publication {
  return {
    schema: "nightshift-proof/publication-v1",
    kind: "draft_pull_request",
    idempotencyKey,
    id,
    url: `https://github.example/owner/repo/pull/${id}`,
    draft: true,
    receiptKind: "REAL",
  };
}

export { digest };
