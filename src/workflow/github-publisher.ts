import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { branchName } from "../domain/identity.js";
import {
  WorkItemSchema,
  type Publication,
  type SonarEvidence,
  type WorkItem,
  type WorkOrder,
} from "../domain/schemas.js";
import { atomicWrite } from "../state/store.js";
import type { PublishAdapter } from "./adapters.js";
import { publicationRefusals } from "./eligibility.js";

const runGitFile = promisify(execFile);
const fullSha = z.string().regex(/^[a-f0-9]{40}$/);
const safeKey = /^[A-Za-z0-9._-]+$/;
const tokenPattern = /^(gh[pousr]_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+)$/;

export type PublisherErrorCode =
  | "REFUSED"
  | "INVALID_ITEM"
  | "INVALID_BRANCH"
  | "INTENT_MISMATCH"
  | "UNMARKED_PR_EXISTS"
  | "AMBIGUOUS_PR"
  | "NOT_DRAFT"
  | "PR_CLOSED"
  | "HEAD_MISMATCH"
  | "BASE_MISMATCH"
  | "BRANCH_MISMATCH"
  | "PUSH_FAILED"
  | "CREATE_FAILED"
  | "PENDING_PR_MISSING"
  | "UPDATE_FAILED"
  | "INVALID_RESPONSE"
  | "MISSING_TOKEN"
  | "HTTP_ERROR"
  | "REQUEST_FAILED";

export class PublisherError extends Error {
  override readonly name = "PublisherError";
  constructor(
    message: string,
    readonly code: PublisherErrorCode,
    readonly status?: number,
  ) {
    super(message);
  }
}

export function redactSecrets(
  value: string,
  secrets: ReadonlyArray<string | undefined>,
): string {
  let masked = value;
  for (const secret of secrets) {
    if (!secret) continue;
    const encoded = Buffer.from(`x-access-token:${secret}`).toString("base64");
    masked = masked.split(secret).join("[REDACTED]");
    masked = masked.split(encoded).join("[REDACTED]");
  }
  return masked;
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

export function publicationMarker(idempotencyKey: string): string {
  if (!safeKey.test(idempotencyKey)) {
    throw new TypeError("Idempotency key contains unsafe characters");
  }
  return `<!-- nightshift-proof:publication:${idempotencyKey} -->`;
}

export function publicationIntentPath(
  stateDir: string,
  idempotencyKey: string,
): string {
  if (!safeKey.test(idempotencyKey)) {
    throw new TypeError("Idempotency key contains unsafe characters");
  }
  return join(stateDir, "publisher", "intents", `${idempotencyKey}.json`);
}

const PublishIntentSchema = z.strictObject({
  schema: z.literal("nightshift-proof/publish-intent-v1"),
  idempotencyKey: z.string().regex(safeKey),
  workItemId: z.string().min(1),
  candidateSha: fullSha,
  baseSha: fullSha,
  branch: z.string().min(1),
  baseBranch: z.string().min(1),
  owner: z.string().min(1),
  repo: z.string().min(1),
  marker: z.string().min(1),
  createdAt: z.iso.datetime({ offset: true }),
});
type PublishIntent = z.infer<typeof PublishIntentSchema>;

export interface RemotePullRequest {
  number: number;
  htmlUrl: string;
  draft: boolean;
  state: string;
  headRef: string;
  headSha: string;
  baseRef: string;
  body: string;
}

export interface GitHubRemote {
  getBranchSha(branch: string): Promise<string | null>;
  findPullRequests(
    headBranch: string,
    baseBranch: string,
  ): Promise<RemotePullRequest[]>;
  createDraftPullRequest(input: {
    head: string;
    base: string;
    title: string;
    body: string;
  }): Promise<RemotePullRequest>;
  updateDraftPullRequest(
    number: number,
    input: { body: string },
  ): Promise<RemotePullRequest>;
}

export interface GitPusher {
  pushCandidate(candidateSha: string, branch: string): Promise<void>;
}

export interface GitHubPublisherOptions {
  owner: string;
  repo: string;
  baseBranch: string;
  stateDir: string;
  remote: GitHubRemote;
  pusher: GitPusher;
  now?: () => Date;
}

interface PublicationPlan {
  idempotencyKey: string;
  candidateSha: string;
  branch: string;
  baseBranch: string;
  marker: string;
}

export class GitHubPublisher implements PublishAdapter {
  readonly receiptKind = "REAL" as const;
  private readonly clock: () => Date;

  constructor(private readonly options: GitHubPublisherOptions) {
    const required: Array<[string, string]> = [
      ["owner", options.owner],
      ["repo", options.repo],
      ["baseBranch", options.baseBranch],
      ["stateDir", options.stateDir],
    ];
    for (const [field, value] of required) {
      if (!value) {
        throw new TypeError(`${field} is required for publishing`);
      }
    }
    this.clock = options.now ?? (() => new Date());
  }

  async publish(value: WorkItem): Promise<Publication> {
    const refusals = publicationRefusals(value, this.receiptKind);
    if (refusals.length > 0) {
      throw new PublisherError(refusals.join("; "), "REFUSED");
    }
    const parsed = WorkItemSchema.safeParse(value);
    if (!parsed.success) {
      throw new PublisherError("Work item schema is invalid", "INVALID_ITEM");
    }
    const item = parsed.data;
    const order = item.workOrder;
    const candidateSha = item.candidateSha;
    if (!order || !candidateSha) {
      throw new PublisherError(
        "Work order and candidate SHA are required",
        "INVALID_ITEM",
      );
    }
    const plan = this.buildPlan(item, order, candidateSha);

    await this.persistIntent(item, plan);

    const existing = await this.findMarkedPullRequest(plan);
    if (existing) return existing;

    await this.ensureBranchPushed(plan);

    let created: RemotePullRequest;
    try {
      created = await this.options.remote.createDraftPullRequest({
        head: plan.branch,
        base: plan.baseBranch,
        title: draftTitle(item),
        body: draftBody(item, order, plan.marker),
      });
    } catch (error) {
      const recovered = await this.findMarkedPullRequest(plan);
      if (recovered) return recovered;
      if (error instanceof PublisherError) throw error;
      throw new PublisherError(
        `Draft PR creation failed: ${errorDetail(error).slice(0, 300)}`,
        "CREATE_FAILED",
      );
    }
    assertPullRequestMatches(created, plan);
    const publication = toPublication(created, plan);
    await this.persistPublication(plan.idempotencyKey, publication);
    return publication;
  }

  async publishPending(value: WorkItem): Promise<Publication> {
    const parsed = WorkItemSchema.safeParse(value);
    if (!parsed.success) {
      throw new PublisherError("Work item schema is invalid", "INVALID_ITEM");
    }
    const item = parsed.data;
    if (item.policyDecision?.decision !== "ALLOW") {
      throw new PublisherError("Policy did not allow the work", "REFUSED");
    }
    const order = item.workOrder;
    const candidateSha = item.candidateSha;
    if (!order || !candidateSha) {
      throw new PublisherError(
        "Work order and candidate SHA are required for a pending draft PR",
        "INVALID_ITEM",
      );
    }
    if (item.status !== "VERIFYING" && item.status !== "READY_TO_PUBLISH") {
      throw new PublisherError(
        "Work item is not in a pending-publishable state",
        "REFUSED",
      );
    }
    const plan = this.buildPlan(item, order, candidateSha);
    await this.persistIntent(item, plan);
    const existing = await this.findMarkedPullRequest(plan);
    if (existing) return existing;
    await this.ensureBranchPushed(plan);
    let created: RemotePullRequest;
    try {
      created = await this.options.remote.createDraftPullRequest({
        head: plan.branch,
        base: plan.baseBranch,
        title: draftTitle(item),
        body: pendingDraftBody(item, order, plan.marker),
      });
    } catch (error) {
      const recovered = await this.findMarkedPullRequest(plan);
      if (recovered) return recovered;
      if (error instanceof PublisherError) throw error;
      throw new PublisherError(
        `Pending draft PR creation failed: ${errorDetail(error).slice(0, 300)}`,
        "CREATE_FAILED",
      );
    }
    assertPullRequestMatches(created, plan);
    return toPublication(created, plan);
  }

  async finalize(value: WorkItem): Promise<Publication> {
    const refusals = publicationRefusals(value, this.receiptKind);
    if (refusals.length > 0) {
      throw new PublisherError(refusals.join("; "), "REFUSED");
    }
    const parsed = WorkItemSchema.safeParse(value);
    if (!parsed.success) {
      throw new PublisherError("Work item schema is invalid", "INVALID_ITEM");
    }
    const item = parsed.data;
    const order = item.workOrder;
    const candidateSha = item.candidateSha;
    if (!order || !candidateSha) {
      throw new PublisherError(
        "Work order and candidate SHA are required",
        "INVALID_ITEM",
      );
    }
    const sonar = item.sonar;
    if (
      !sonar ||
      sonar.qualityGate !== "OK" ||
      sonar.analyzedSha !== candidateSha ||
      sonar.targetIssuePatched !== true
    ) {
      throw new PublisherError(
        "Exact-head OK SonarQube evidence with a verified target issue patch is required",
        "REFUSED",
      );
    }
    const pending = item.publication;
    if (
      !pending ||
      pending.kind !== "draft_pull_request" ||
      pending.draft !== true ||
      pending.idempotencyKey !== order.idempotencyKey
    ) {
      throw new PublisherError(
        "A reconciled pending draft PR is required before finalization",
        "PENDING_PR_MISSING",
      );
    }
    const plan = this.buildPlan(item, order, candidateSha);
    await this.persistIntent(item, plan);
    const existing = await this.findMarkedPullRequest(plan);
    if (!existing) {
      throw new PublisherError(
        "No marked draft PR exists to finalize",
        "PENDING_PR_MISSING",
      );
    }
    if (existing.id !== pending.id || existing.url !== pending.url) {
      throw new PublisherError(
        "Reconciled draft PR does not match the pending publication",
        "REFUSED",
      );
    }
    const number = Number(existing.id);
    if (!Number.isInteger(number) || number <= 0) {
      throw new PublisherError(
        "Pending publication ID is not a pull request number",
        "PENDING_PR_MISSING",
      );
    }
    let updated: RemotePullRequest;
    try {
      updated = await this.options.remote.updateDraftPullRequest(number, {
        body: verifiedDraftBody(item, order, plan.marker, sonar),
      });
    } catch (error) {
      if (error instanceof PublisherError) throw error;
      throw new PublisherError(
        `Draft PR evidence update failed: ${errorDetail(error).slice(0, 300)}`,
        "UPDATE_FAILED",
      );
    }
    assertPullRequestMatches(updated, plan);
    if (updated.number !== number) {
      throw new PublisherError(
        "Updated pull request number does not match",
        "INVALID_RESPONSE",
      );
    }
    const publication = toPublication(updated, plan);
    await this.persistPublication(plan.idempotencyKey, publication);
    return publication;
  }

  async inspectPublication(value: WorkItem): Promise<{
    branch: string;
    allOnBranch: number;
    marked: Array<{
      id: string;
      url: string;
      draft: boolean;
      headSha: string;
    }>;
  }> {
    const parsed = WorkItemSchema.safeParse(value);
    if (!parsed.success) {
      throw new PublisherError("Work item schema is invalid", "INVALID_ITEM");
    }
    const item = parsed.data;
    const order = item.workOrder;
    const candidateSha = item.candidateSha;
    if (!order || !candidateSha) {
      throw new PublisherError(
        "Work order and candidate SHA are required for reconciliation",
        "INVALID_ITEM",
      );
    }
    const plan = this.buildPlan(item, order, candidateSha);
    const pulls = await this.options.remote.findPullRequests(
      plan.branch,
      plan.baseBranch,
    );
    const marked = pulls.filter((pull) => pull.body.includes(plan.marker));
    return {
      branch: plan.branch,
      allOnBranch: pulls.length,
      marked: marked.map((pull) => ({
        id: String(pull.number),
        url: pull.htmlUrl,
        draft: pull.draft,
        headSha: pull.headSha,
      })),
    };
  }

  private buildPlan(
    item: WorkItem,
    order: WorkOrder,
    candidateSha: string,
  ): PublicationPlan {
    const idempotencyKey = order.idempotencyKey;
    if (!safeKey.test(idempotencyKey)) {
      throw new PublisherError(
        "Idempotency key contains unsafe characters",
        "INVALID_ITEM",
      );
    }
    if (order.targetBranch !== this.options.baseBranch) {
      throw new PublisherError(
        "Work order target branch does not match the publisher base branch",
        "BASE_MISMATCH",
      );
    }
    const branch = branchName(
      item.source.issueKey,
      item.source.baseSha,
      item.workItemId,
    );
    if (
      branch === this.options.baseBranch ||
      !branch.startsWith("nightshift/")
    ) {
      throw new PublisherError(
        "Refusing to publish to a protected or non-nightshift branch",
        "INVALID_BRANCH",
      );
    }
    return {
      idempotencyKey,
      candidateSha,
      branch,
      baseBranch: this.options.baseBranch,
      marker: publicationMarker(idempotencyKey),
    };
  }

  private async persistIntent(
    item: WorkItem,
    plan: PublicationPlan,
  ): Promise<void> {
    const path = publicationIntentPath(
      this.options.stateDir,
      plan.idempotencyKey,
    );
    let raw: string | undefined;
    try {
      raw = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const intent: PublishIntent = {
      schema: "nightshift-proof/publish-intent-v1",
      idempotencyKey: plan.idempotencyKey,
      workItemId: item.workItemId,
      candidateSha: plan.candidateSha,
      baseSha: item.source.baseSha,
      branch: plan.branch,
      baseBranch: plan.baseBranch,
      owner: this.options.owner,
      repo: this.options.repo,
      marker: plan.marker,
      createdAt: this.clock().toISOString(),
    };
    if (raw !== undefined) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new PublisherError(
          "Existing publication intent is not valid JSON",
          "INTENT_MISMATCH",
        );
      }
      const existing = PublishIntentSchema.safeParse(parsed);
      if (!existing.success) {
        throw new PublisherError(
          "Existing publication intent is invalid",
          "INTENT_MISMATCH",
        );
      }
      const compared = [
        "idempotencyKey",
        "workItemId",
        "candidateSha",
        "baseSha",
        "branch",
        "baseBranch",
        "owner",
        "repo",
        "marker",
      ] as const;
      for (const field of compared) {
        if (existing.data[field] !== intent[field]) {
          throw new PublisherError(
            `Existing publication intent mismatches on ${field}`,
            "INTENT_MISMATCH",
          );
        }
      }
      return;
    }
    await atomicWrite(path, `${JSON.stringify(intent, null, 2)}\n`);
  }

  private async findMarkedPullRequest(
    plan: PublicationPlan,
  ): Promise<Publication | undefined> {
    const pulls = await this.options.remote.findPullRequests(
      plan.branch,
      plan.baseBranch,
    );
    // Closed pull requests are history, not live publications. A human may
    // close a draft PR and delete its branch; that must never wedge future
    // runs for the same work item, so only open pull requests are matched.
    const open = pulls.filter((pull) => pull.state === "open");
    if (open.length === 0) return undefined;
    const marked = open.filter((pull) => pull.body.includes(plan.marker));
    if (marked.length === 0) {
      throw new PublisherError(
        "A pull request already exists for the branch without this publication marker",
        "UNMARKED_PR_EXISTS",
      );
    }
    if (marked.length > 1) {
      throw new PublisherError(
        "Multiple pull requests carry the same publication marker",
        "AMBIGUOUS_PR",
      );
    }
    const pull = marked[0];
    if (!pull) {
      throw new PublisherError(
        "Matched pull request disappeared from results",
        "UNMARKED_PR_EXISTS",
      );
    }
    assertPullRequestMatches(pull, plan);
    return toPublication(pull, plan);
  }

  private async ensureBranchPushed(plan: PublicationPlan): Promise<void> {
    const remoteBranchSha = await this.options.remote.getBranchSha(plan.branch);
    if (remoteBranchSha !== null && remoteBranchSha !== plan.candidateSha) {
      throw new PublisherError(
        `Remote branch ${plan.branch} points at a different commit; refusing to overwrite`,
        "BRANCH_MISMATCH",
      );
    }
    if (remoteBranchSha !== null) return;
    try {
      await this.options.pusher.pushCandidate(plan.candidateSha, plan.branch);
    } catch (error) {
      if (error instanceof PublisherError) throw error;
      throw new PublisherError(
        `Candidate push failed: ${errorDetail(error).slice(0, 300)}`,
        "PUSH_FAILED",
      );
    }
  }

  private async persistPublication(
    idempotencyKey: string,
    publication: Publication,
  ): Promise<void> {
    const path = join(
      this.options.stateDir,
      "publisher",
      "publications",
      `${idempotencyKey}.json`,
    );
    await atomicWrite(path, `${JSON.stringify(publication, null, 2)}\n`);
  }
}

function assertPullRequestMatches(
  pull: RemotePullRequest,
  plan: PublicationPlan,
): void {
  if (pull.state !== "open") {
    throw new PublisherError(
      `Pull request ${pull.number} is ${pull.state}, not open`,
      "PR_CLOSED",
    );
  }
  if (pull.draft !== true) {
    throw new PublisherError(
      `Pull request ${pull.number} is not a draft`,
      "NOT_DRAFT",
    );
  }
  if (pull.headRef !== plan.branch) {
    throw new PublisherError(
      `Pull request ${pull.number} head branch does not match`,
      "HEAD_MISMATCH",
    );
  }
  if (pull.headSha !== plan.candidateSha) {
    throw new PublisherError(
      `Pull request ${pull.number} head SHA does not match the candidate`,
      "HEAD_MISMATCH",
    );
  }
  if (pull.baseRef !== plan.baseBranch) {
    throw new PublisherError(
      `Pull request ${pull.number} base branch does not match`,
      "BASE_MISMATCH",
    );
  }
}

function toPublication(
  pull: RemotePullRequest,
  plan: PublicationPlan,
): Publication {
  return {
    schema: "nightshift-proof/publication-v1",
    kind: "draft_pull_request",
    idempotencyKey: plan.idempotencyKey,
    id: String(pull.number),
    url: pull.htmlUrl,
    draft: true,
    receiptKind: "REAL",
  };
}

function draftTitle(item: WorkItem): string {
  return `nightshift: repair ${item.source.rule} in ${item.source.component}`;
}

function draftBody(item: WorkItem, order: WorkOrder, marker: string): string {
  const checks = item.checks.map((check) => {
    const digest = check.outputSha256
      ? `, output SHA-256 \`${check.outputSha256}\``
      : "";
    return `- \`${check.id}\` — ${check.status} (exit ${check.exitCode}${digest}): \`${check.commandDisplay}\``;
  });
  return [
    marker,
    "",
    "## NightShift Proof draft",
    "",
    "Draft only — this pull request is never merged automatically.",
    "",
    `- Source issue: ${item.source.issueUrl} (\`${item.source.issueKey}\`, rule \`${item.source.rule}\`)`,
    `- Base SHA: \`${item.source.baseSha}\``,
    `- Candidate SHA: \`${item.candidateSha ?? "MISSING"}\``,
    `- Work item: \`${item.workItemId}\``,
    `- Work order: \`${order.idempotencyKey}\``,
    "",
    "## Executed checks",
    "",
    ...(checks.length > 0 ? checks : ["- No checks recorded"]),
    "",
    "## Acceptance checks",
    "",
    ...order.acceptanceChecks.map((check) => `- ${check}`),
    "",
    "## Limitations",
    "",
    "- Passing checks and automated analysis are evidence, not proof of correctness.",
    "- A human maintainer must review and merge.",
    "",
  ].join("\n");
}

function pendingDraftBody(
  item: WorkItem,
  order: WorkOrder,
  marker: string,
): string {
  return [
    marker,
    "",
    "## NightShift Proof pending draft",
    "",
    "Draft only — pending verification. This pull request is not evidence-eligible yet.",
    "",
    `- Source issue: ${item.source.issueUrl} (\`${item.source.issueKey}\`, rule \`${item.source.rule}\`)`,
    `- Base SHA: \`${item.source.baseSha}\``,
    `- Candidate SHA: \`${item.candidateSha ?? "MISSING"}\``,
    `- Work item: \`${item.workItemId}\``,
    `- Work order: \`${order.idempotencyKey}\``,
    "",
    "This draft exists so exact-head checks and SonarQube analysis can run at the immutable candidate SHA. It will only receive the evidence summary after the pinned checks pass, the exact-head quality gate is OK, and the targeted issue is resolved.",
    "",
  ].join("\n");
}

function verifiedDraftBody(
  item: WorkItem,
  order: WorkOrder,
  marker: string,
  sonar: SonarEvidence,
): string {
  const checks = item.checks.map((check) => {
    const digest = check.outputSha256
      ? `, output SHA-256 \`${check.outputSha256}\``
      : "";
    return `- \`${check.id}\` — ${check.status} (exit ${check.exitCode}, fresh worktree: ${String(check.freshWorktree)}${digest}): \`${check.commandDisplay}\``;
  });
  return [
    marker,
    "",
    "## NightShift Proof verified draft — human review required",
    "",
    `Repairs SonarQube rule \`${item.source.rule}\` in \`${item.source.component}\`.`,
    "",
    "### Immutable identity",
    `- Source issue: ${item.source.issueUrl} (\`${item.source.issueKey}\`)`,
    `- Base SHA: \`${item.source.baseSha}\``,
    `- Candidate SHA: \`${item.candidateSha ?? "MISSING"}\``,
    `- Work item: \`${item.workItemId}\``,
    `- Work order: \`${order.idempotencyKey}\``,
    "",
    "### Executed checks",
    ...(checks.length > 0 ? checks : ["- No checks recorded"]),
    "",
    "### Exact-head SonarQube evidence",
    `- Analysis ID: \`${sonar.analysisId}\``,
    `- Analyzed SHA: \`${sonar.analyzedSha}\``,
    `- Quality gate: **${sonar.qualityGate}**`,
    `- Target issue patched in candidate: **${String(sonar.targetIssuePatched)}**`,
    `- Project: ${sonar.projectUrl}`,
    "",
    "### Trust boundary",
    "- This remains a **draft PR** for human review. No autonomous merge is enabled.",
    "- Passing checks and automated analysis are evidence, not proof of correctness.",
    "- A human maintainer must review and merge.",
    "",
  ].join("\n");
}

const BranchRefSchema = z.looseObject({
  object: z.looseObject({ sha: fullSha }),
});
const PullRequestSchema = z.looseObject({
  number: z.int().positive(),
  html_url: z.url(),
  draft: z.boolean().optional(),
  state: z.string().min(1),
  head: z.looseObject({ ref: z.string().min(1), sha: fullSha }),
  base: z.looseObject({ ref: z.string().min(1) }),
  body: z.string().nullable().optional(),
});
const PullRequestListSchema = z.array(PullRequestSchema);
type RestPullRequest = z.infer<typeof PullRequestSchema>;

function toRemotePullRequest(pull: RestPullRequest): RemotePullRequest {
  return {
    number: pull.number,
    htmlUrl: pull.html_url,
    draft: pull.draft ?? false,
    state: pull.state,
    headRef: pull.head.ref,
    headSha: pull.head.sha,
    baseRef: pull.base.ref,
    body: pull.body ?? "",
  };
}

async function runGhAuthToken(
  environment: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const childEnvironment = { ...environment };
  delete childEnvironment.GITHUB_TOKEN;
  delete childEnvironment.GH_TOKEN;
  const { stdout } = await runGitFile("gh", ["auth", "token"], {
    timeout: 10_000,
    maxBuffer: 4096,
    encoding: "utf8",
    env: childEnvironment,
  });
  return String(stdout).trim();
}

export async function resolveGitHubToken(
  environment: NodeJS.ProcessEnv = process.env,
  ghAuthToken?: () => Promise<string>,
): Promise<string> {
  for (const name of ["GITHUB_TOKEN", "GH_TOKEN"] as const) {
    const value = environment[name]?.trim();
    if (value && tokenPattern.test(value)) return value;
  }
  try {
    const value = (
      await (ghAuthToken ? ghAuthToken() : runGhAuthToken(environment))
    ).trim();
    if (tokenPattern.test(value)) return value;
  } catch {
    // Fall through to the fail-closed error below.
  }
  throw new PublisherError(
    "A valid GitHub token is required (GITHUB_TOKEN or gh auth token)",
    "MISSING_TOKEN",
  );
}

export interface GitHubRestRemoteOptions {
  owner: string;
  repo: string;
  token?: string;
  resolveToken?: () => Promise<string>;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export class GitHubRestRemote implements GitHubRemote {
  private readonly owner: string;
  private readonly repo: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly tokenProvider: () => Promise<string>;

  constructor(options: GitHubRestRemoteOptions) {
    if (!options.owner || !options.repo) {
      throw new TypeError("Owner and repo are required");
    }
    this.owner = options.owner;
    this.repo = options.repo;
    this.baseUrl = options.baseUrl ?? "https://api.github.com";
    const url = new URL(this.baseUrl);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new TypeError(
        "GitHub API base URL must be an HTTPS origin without credentials",
      );
    }
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    if (options.token) {
      const token = options.token;
      this.tokenProvider = () => Promise.resolve(token);
    } else if (options.resolveToken) {
      this.tokenProvider = options.resolveToken;
    } else {
      this.tokenProvider = () => resolveGitHubToken();
    }
  }

  async getBranchSha(branch: string): Promise<string | null> {
    const encoded = branch
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");
    const result = await this.apiRequest(
      "GET",
      `/repos/${this.owner}/${this.repo}/git/ref/heads/${encoded}`,
      BranchRefSchema,
      { allowNotFound: true },
    );
    return result ? result.object.sha : null;
  }

  async findPullRequests(
    headBranch: string,
    baseBranch: string,
  ): Promise<RemotePullRequest[]> {
    const parameters = new URLSearchParams({
      state: "all",
      head: `${this.owner}:${headBranch}`,
      base: baseBranch,
    });
    const result = await this.apiRequest(
      "GET",
      `/repos/${this.owner}/${this.repo}/pulls?${parameters.toString()}`,
      PullRequestListSchema,
    );
    if (!result) {
      throw new PublisherError(
        "GitHub pull request list returned no data",
        "INVALID_RESPONSE",
      );
    }
    return result.map(toRemotePullRequest);
  }

  async createDraftPullRequest(input: {
    head: string;
    base: string;
    title: string;
    body: string;
  }): Promise<RemotePullRequest> {
    const result = await this.apiRequest(
      "POST",
      `/repos/${this.owner}/${this.repo}/pulls`,
      PullRequestSchema,
      {
        body: {
          title: input.title,
          head: input.head,
          base: input.base,
          body: input.body,
          draft: true,
        },
      },
    );
    if (!result) {
      throw new PublisherError(
        "GitHub pull request creation returned no data",
        "INVALID_RESPONSE",
      );
    }
    const pull = toRemotePullRequest(result);
    if (pull.draft !== true) {
      throw new PublisherError(
        "GitHub returned a non-draft pull request",
        "NOT_DRAFT",
      );
    }
    return pull;
  }

  async updateDraftPullRequest(
    number: number,
    input: { body: string },
  ): Promise<RemotePullRequest> {
    if (!Number.isInteger(number) || number <= 0) {
      throw new PublisherError(
        "Pull request number must be a positive integer",
        "INVALID_ITEM",
      );
    }
    const result = await this.apiRequest(
      "PATCH",
      `/repos/${this.owner}/${this.repo}/pulls/${number}`,
      PullRequestSchema,
      { body: { body: input.body } },
    );
    if (!result) {
      throw new PublisherError(
        "GitHub pull request update returned no data",
        "INVALID_RESPONSE",
      );
    }
    const pull = toRemotePullRequest(result);
    if (pull.draft !== true) {
      throw new PublisherError(
        "GitHub returned a non-draft pull request after update",
        "NOT_DRAFT",
      );
    }
    return pull;
  }

  async listOpenPullRequests(): Promise<RemotePullRequest[]> {
    const parameters = new URLSearchParams({ state: "open", per_page: "100" });
    const result = await this.apiRequest(
      "GET",
      `/repos/${this.owner}/${this.repo}/pulls?${parameters.toString()}`,
      PullRequestListSchema,
    );
    if (!result) {
      throw new PublisherError(
        "GitHub open pull request list returned no data",
        "INVALID_RESPONSE",
      );
    }
    return result.map(toRemotePullRequest);
  }

  private async apiRequest<Schema extends z.ZodType>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    schema: Schema,
    options: { body?: unknown; allowNotFound?: boolean } = {},
  ): Promise<z.infer<Schema> | undefined> {
    const token = await this.tokenProvider();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      };
      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
      }
      const response = await this.fetchImpl(new URL(path, this.baseUrl), {
        method,
        headers,
        ...(options.body === undefined
          ? {}
          : { body: JSON.stringify(options.body) }),
        signal: controller.signal,
      });
      if (options.allowNotFound && response.status === 404) return undefined;
      if (!response.ok) {
        throw new PublisherError(
          `GitHub API ${method} ${path.split("?")[0] ?? path} returned HTTP ${response.status}`,
          "HTTP_ERROR",
          response.status,
        );
      }
      let raw: unknown;
      try {
        raw = await response.json();
      } catch {
        throw new PublisherError(
          "GitHub API returned malformed JSON",
          "INVALID_RESPONSE",
        );
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        throw new PublisherError(
          "GitHub API returned malformed data",
          "INVALID_RESPONSE",
        );
      }
      return parsed.data as z.infer<Schema>;
    } catch (error) {
      if (error instanceof PublisherError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new PublisherError(
          "GitHub API request timed out",
          "REQUEST_FAILED",
        );
      }
      const detail = redactSecrets(errorDetail(error), [token]);
      throw new PublisherError(
        `GitHub API request failed: ${detail.slice(0, 300)}`,
        "REQUEST_FAILED",
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

export interface GitCliPusherOptions {
  repositoryRoot: string;
  owner: string;
  repo: string;
  baseBranch: string;
  token?: string;
  resolveToken?: () => Promise<string>;
  timeoutMs?: number;
  runGit?: (input: {
    args: string[];
    env: NodeJS.ProcessEnv;
  }) => Promise<{ stdout: string; stderr: string }>;
}

async function defaultRunGit(input: {
  args: string[];
  env: NodeJS.ProcessEnv;
}): Promise<{ stdout: string; stderr: string }> {
  const result = await runGitFile("git", input.args, {
    env: input.env,
    timeout: 120_000,
    maxBuffer: 1024 * 1024,
    encoding: "utf8",
  });
  return { stdout: String(result.stdout), stderr: String(result.stderr) };
}

export class GitCliPusher implements GitPusher {
  private readonly baseBranch: string;
  private readonly repositoryRoot: string;
  private readonly tokenProvider: () => Promise<string>;
  private readonly runGit: (input: {
    args: string[];
    env: NodeJS.ProcessEnv;
  }) => Promise<{ stdout: string; stderr: string }>;

  constructor(private readonly options: GitCliPusherOptions) {
    if (!options.owner || !options.repo || !options.repositoryRoot) {
      throw new TypeError("Owner, repo, and repositoryRoot are required");
    }
    this.baseBranch = options.baseBranch;
    this.repositoryRoot = options.repositoryRoot;
    if (options.token) {
      const token = options.token;
      this.tokenProvider = () => Promise.resolve(token);
    } else if (options.resolveToken) {
      this.tokenProvider = options.resolveToken;
    } else {
      this.tokenProvider = () => resolveGitHubToken();
    }
    this.runGit = options.runGit ?? defaultRunGit;
  }

  async pushCandidate(candidateSha: string, branch: string): Promise<void> {
    if (fullSha.safeParse(candidateSha).success === false) {
      throw new PublisherError(
        "Candidate SHA is not a full lowercase Git SHA",
        "INVALID_ITEM",
      );
    }
    if (branch === this.baseBranch || !branch.startsWith("nightshift/")) {
      throw new PublisherError(
        "Refusing to push to a protected or non-nightshift branch",
        "INVALID_BRANCH",
      );
    }
    const token = await this.tokenProvider();
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    const remoteUrl = `https://github.com/${this.options.owner}/${this.options.repo}.git`;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GIT_ASKPASS: "",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
    };
    try {
      await this.runGit({
        args: [
          "-C",
          this.repositoryRoot,
          "push",
          "--no-verify",
          remoteUrl,
          `${candidateSha}:refs/heads/${branch}`,
        ],
        env,
      });
    } catch (error) {
      const record =
        typeof error === "object" && error !== null
          ? (error as { stderr?: unknown; message?: unknown })
          : {};
      const rawDetail =
        typeof record.stderr === "string" && record.stderr.trim()
          ? record.stderr.trim()
          : errorDetail(error);
      const detail = redactSecrets(rawDetail, [token, basic]);
      throw new PublisherError(
        `Git push failed: ${detail.slice(0, 300)}`,
        "PUSH_FAILED",
      );
    }
  }
}
