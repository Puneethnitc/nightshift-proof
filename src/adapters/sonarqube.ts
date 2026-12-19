import { z } from "zod";
import type { EvidenceManifest } from "../domain/schemas.js";

const IssueSchema = z.looseObject({
  key: z.string().min(1),
  rule: z.string().min(1),
  severity: z.string().min(1),
  component: z.string().min(1),
  message: z.string(),
  line: z.int().positive().optional(),
  status: z.string().min(1),
});
const PageSchema = z.looseObject({
  paging: z.strictObject({
    pageIndex: z.int().positive(),
    pageSize: z.int().positive(),
    total: z.int().nonnegative(),
  }),
  issues: z.array(IssueSchema),
  components: z
    .array(z.looseObject({ key: z.string(), path: z.string().optional() }))
    .default([]),
});
const AnalysisDateSchema = z
  .string()
  .min(1)
  .refine(
    (value) => Number.isFinite(Date.parse(value)),
    "Invalid analysis date",
  );
const PullRequestSchema = z.looseObject({
  key: z.string().min(1),
  pullRequestId: z.uuid(),
  analysisDate: AnalysisDateSchema,
  commit: z.looseObject({
    sha: z.string().regex(/^[a-f0-9]{40}$/),
  }),
  status: z.looseObject({
    qualityGateStatus: z.enum(["OK", "ERROR", "NONE", "PENDING"]),
  }),
});
const PullRequestListSchema = z.looseObject({
  pullRequests: z.array(PullRequestSchema),
});
const PullRequestVerificationItemSchema = z.looseObject({
  candidateSha: z.string().regex(/^[a-f0-9]{40}$/),
  source: z.looseObject({ issueKey: z.string().min(1) }),
});
const PullRequestVerificationQuerySchema = z.strictObject({
  organization: z.string().min(1),
  projectKey: z.string().min(1),
  pullRequest: z.string().min(1),
});
const OptionsSchema = z.strictObject({
  baseUrl: z.url(),
  timeoutMs: z.int().min(1).max(60_000).default(10_000),
  pageSize: z.int().min(1).max(500).default(100),
  maxPages: z.int().min(1).max(100).default(10),
  pollAttempts: z.int().min(1).max(120).default(30),
  pollIntervalMs: z.int().min(0).max(60_000).default(10_000),
});

export type SonarQubeIssue = z.infer<typeof IssueSchema>;
interface IssueSearchBase {
  organization: string;
  projectKey: string;
  issueKey?: string;
}
export type IssueSearchQuery = IssueSearchBase &
  (
    | { branch: string; pullRequest?: never }
    | { pullRequest: string; branch?: never }
  );
export interface IssueSearchResult {
  issues: SonarQubeIssue[];
  total: number;
  pages: number;
}
export interface PullRequestVerificationItem {
  candidateSha?: string;
  source: { issueKey: string };
}
export interface PullRequestVerificationQuery {
  organization: string;
  projectKey: string;
  pullRequest: string;
}
export interface IssueSearchClient {
  searchIssues(
    query: IssueSearchQuery,
    environment?: NodeJS.ProcessEnv,
  ): Promise<IssueSearchResult>;
  issueUrl(projectKey: string, issueKey: string): string;
}
export type SonarQubeErrorCode =
  | "MISSING_TOKEN"
  | "TIMEOUT"
  | "REQUEST_FAILED"
  | "HTTP_ERROR"
  | "INVALID_RESPONSE"
  | "PAGINATION_LIMIT"
  | "PR_NOT_FOUND"
  | "STALE_ANALYSIS"
  | "QUALITY_GATE_FAILED"
  | "TARGET_ISSUE_PRESENT";

export function redactSecret(
  value: string,
  secret: string | undefined,
): string {
  return secret ? value.split(secret).join("[REDACTED]") : value;
}

export class SonarQubeClientError extends Error {
  override readonly name = "SonarQubeClientError";
  constructor(
    message: string,
    readonly code: SonarQubeErrorCode,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface SonarQubeClientOptions {
  baseUrl: string;
  timeoutMs?: number;
  pageSize?: number;
  maxPages?: number;
  pollAttempts?: number;
  pollIntervalMs?: number;
  fetch?: typeof globalThis.fetch;
}

export class SonarQubeClient implements IssueSearchClient {
  private readonly options: z.infer<typeof OptionsSchema>;
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(options: SonarQubeClientOptions) {
    this.options = OptionsSchema.parse({
      baseUrl: options.baseUrl,
      timeoutMs: options.timeoutMs,
      pageSize: options.pageSize,
      maxPages: options.maxPages,
      pollAttempts: options.pollAttempts,
      pollIntervalMs: options.pollIntervalMs,
    });
    const url = new URL(this.options.baseUrl);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new TypeError(
        "SonarQube base URL must be an HTTPS origin without credentials",
      );
    }
    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  issueUrl(projectKey: string, issueKey: string): string {
    const url = new URL("/project/issues", this.options.baseUrl);
    url.searchParams.set("id", projectKey);
    url.searchParams.set("open", issueKey);
    return url.toString();
  }

  async searchIssues(
    query: IssueSearchQuery,
    environment: NodeJS.ProcessEnv = process.env,
  ): Promise<IssueSearchResult> {
    const token = environment.SONARQUBE_TOKEN;
    if (!token) {
      throw new SonarQubeClientError(
        "SONARQUBE_TOKEN is required for the read-only scan",
        "MISSING_TOKEN",
      );
    }
    const issues: SonarQubeIssue[] = [];
    let total = 0;
    for (let page = 1; page <= this.options.maxPages; page += 1) {
      const result = await this.requestPage(query, page, token);
      total = result.paging.total;
      issues.push(...result.issues);
      if (issues.length >= total) return { issues, total, pages: page };
      if (result.issues.length === 0) {
        throw new SonarQubeClientError(
          "SonarQube pagination stalled before all issues were read",
          "INVALID_RESPONSE",
        );
      }
    }
    throw new SonarQubeClientError(
      `SonarQube result exceeds the ${this.options.maxPages}-page scan bound`,
      "PAGINATION_LIMIT",
    );
  }

  async verifyPullRequest(
    itemValue: PullRequestVerificationItem,
    queryValue: PullRequestVerificationQuery,
    environment: NodeJS.ProcessEnv = process.env,
  ): Promise<EvidenceManifest["sonarqube"]> {
    const item = PullRequestVerificationItemSchema.parse(itemValue);
    const query = PullRequestVerificationQuerySchema.parse(queryValue);
    const token = environment.SONARQUBE_TOKEN;
    if (!token) {
      throw new SonarQubeClientError(
        "SONARQUBE_TOKEN is required for read-only PR verification",
        "MISSING_TOKEN",
      );
    }

    let failure: SonarQubeClientError | undefined;
    for (let attempt = 1; attempt <= this.options.pollAttempts; attempt += 1) {
      const result = await this.requestJson(
        "/api/project_pull_requests/list",
        { project: query.projectKey },
        token,
        PullRequestListSchema,
        "SonarQube pull request list",
      );
      const pullRequest = result.pullRequests.find(
        (candidate) => candidate.key === query.pullRequest,
      );
      if (
        pullRequest?.commit.sha === item.candidateSha &&
        pullRequest.status.qualityGateStatus === "OK"
      ) {
        const issues = await this.searchIssues(
          {
            organization: query.organization,
            projectKey: query.projectKey,
            pullRequest: query.pullRequest,
            issueKey: item.source.issueKey,
          },
          environment,
        );
        if (issues.issues.some((issue) => issue.key === item.source.issueKey)) {
          throw new SonarQubeClientError(
            `Source issue ${item.source.issueKey} is still present in PR ${query.pullRequest}`,
            "TARGET_ISSUE_PRESENT",
          );
        }
        const projectUrl = new URL("/dashboard", this.options.baseUrl);
        projectUrl.searchParams.set("id", query.projectKey);
        projectUrl.searchParams.set("pullRequest", query.pullRequest);
        return {
          analysisId: pullRequest.pullRequestId,
          analyzedSha: pullRequest.commit.sha,
          qualityGate: "OK",
          targetIssueResolved: true,
          projectUrl: projectUrl.toString(),
        };
      }

      if (!pullRequest) {
        failure = new SonarQubeClientError(
          `SonarQube PR ${query.pullRequest} was not found`,
          "PR_NOT_FOUND",
        );
      } else if (pullRequest.commit.sha !== item.candidateSha) {
        failure = new SonarQubeClientError(
          `SonarQube PR ${query.pullRequest} analysis SHA does not exactly match the candidate`,
          "STALE_ANALYSIS",
        );
      } else {
        failure = new SonarQubeClientError(
          `SonarQube PR ${query.pullRequest} quality gate is ${pullRequest.status.qualityGateStatus}, not OK`,
          "QUALITY_GATE_FAILED",
        );
      }
      if (attempt < this.options.pollAttempts) {
        await new Promise<void>((resolve) =>
          setTimeout(resolve, this.options.pollIntervalMs),
        );
      }
    }
    throw failure!;
  }

  private async requestPage(
    query: IssueSearchQuery,
    page: number,
    token: string,
  ): Promise<z.infer<typeof PageSchema>> {
    const result = await this.requestJson(
      "/api/issues/search",
      {
        organization: query.organization,
        componentKeys: query.projectKey,
        branch: query.branch,
        pullRequest: query.pullRequest,
        issues: query.issueKey,
        resolved: "false",
        ps: String(this.options.pageSize),
        p: String(page),
      },
      token,
      PageSchema,
      "SonarQube issues search",
    );
    if (result.paging.pageIndex !== page) {
      throw new SonarQubeClientError(
        "SonarQube issues search returned malformed data",
        "INVALID_RESPONSE",
      );
    }
    return result;
  }

  private async requestJson<Schema extends z.ZodType>(
    path: string,
    parameters: Record<string, string | undefined>,
    token: string,
    schema: Schema,
    operation: string,
  ): Promise<z.infer<Schema>> {
    const url = new URL(path, this.options.baseUrl);
    for (const [key, value] of Object.entries(parameters)) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(
          new SonarQubeClientError(
            `SonarQube request exceeded ${this.options.timeoutMs}ms`,
            "TIMEOUT",
          ),
        );
      }, this.options.timeoutMs);
    });
    try {
      const response = await Promise.race([
        this.fetchImpl(url, {
          headers: {
            Authorization: `Basic ${Buffer.from(`${token}:`).toString("base64")}`,
            Accept: "application/json",
          },
          signal: controller.signal,
        }),
        timeout,
      ]);
      if (!response.ok) {
        throw new SonarQubeClientError(
          `${operation} returned HTTP ${response.status}`,
          "HTTP_ERROR",
          response.status,
        );
      }
      const parsed = schema.safeParse(await response.json());
      if (!parsed.success) {
        throw new SonarQubeClientError(
          `${operation} returned malformed data`,
          "INVALID_RESPONSE",
        );
      }
      return parsed.data;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new SonarQubeClientError(
          `SonarQube request exceeded ${this.options.timeoutMs}ms`,
          "TIMEOUT",
        );
      }
      if (error instanceof SonarQubeClientError) throw error;
      const detail =
        error instanceof Error ? error.message : "Unknown fetch failure";
      throw new SonarQubeClientError(
        redactSecret(`SonarQube request failed: ${detail}`, token),
        "REQUEST_FAILED",
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
