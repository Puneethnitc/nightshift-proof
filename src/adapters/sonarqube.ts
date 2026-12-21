import { z } from "zod";
import type { EvidenceManifest } from "../domain/schemas.js";

// --- Runtime validation schemas (behavior preserved, names re-chosen) ---

const sonarqubeIssueSchema = z.looseObject({
  key: z.string().min(1),
  rule: z.string().min(1),
  severity: z.string().min(1),
  component: z.string().min(1),
  message: z.string(),
  line: z.int().positive().optional(),
  status: z.string().min(1),
});

const pageEnvelopeSchema = z.looseObject({
  paging: z.strictObject({
    pageIndex: z.int().positive(),
    pageSize: z.int().positive(),
    total: z.int().nonnegative(),
  }),
  issues: z.array(sonarqubeIssueSchema),
  components: z
    .array(z.looseObject({ key: z.string(), path: z.string().optional() }))
    .default([]),
});

const analysisDateSchema = z
  .string()
  .min(1)
  .refine(
    (value) => Number.isFinite(Date.parse(value)),
    "Invalid analysis date",
  );

const pullRequestSchema = z.looseObject({
  key: z.string().min(1),
  pullRequestId: z.uuid(),
  analysisDate: analysisDateSchema,
  commit: z.looseObject({
    sha: z.string().regex(/^[a-f0-9]{40}$/),
  }),
  status: z.looseObject({
    qualityGateStatus: z.enum(["OK", "ERROR", "NONE", "PENDING"]),
  }),
});

const pullRequestListSchema = z.looseObject({
  pullRequests: z.array(pullRequestSchema),
});

const verificationItemSchema = z.looseObject({
  candidateSha: z.string().regex(/^[a-f0-9]{40}$/),
  source: z.looseObject({ issueKey: z.string().min(1) }),
});

const verificationQuerySchema = z.strictObject({
  organization: z.string().min(1),
  projectKey: z.string().min(1),
  pullRequest: z.string().min(1),
});

const clientOptionsSchema = z.strictObject({
  baseUrl: z.url(),
  timeoutMs: z.int().min(1).max(60_000).default(10_000),
  pageSize: z.int().min(1).max(500).default(100),
  maxPages: z.int().min(1).max(100).default(10),
  pollAttempts: z.int().min(1).max(120).default(30),
  pollIntervalMs: z.int().min(0).max(60_000).default(10_000),
});

// --- Public types ---

export type SonarQubeIssue = z.infer<typeof sonarqubeIssueSchema>;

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

export type PullRequestAnalysisEvidence = Omit<
  EvidenceManifest["sonarqube"],
  "targetIssuePatched"
> & { qualityGate: "OK" };

export type SonarQubeErrorCode =
  | "MISSING_TOKEN"
  | "TIMEOUT"
  | "REQUEST_FAILED"
  | "HTTP_ERROR"
  | "INVALID_RESPONSE"
  | "PAGINATION_LIMIT"
  | "PR_NOT_FOUND"
  | "STALE_ANALYSIS"
  | "QUALITY_GATE_FAILED";

// --- Helpers ---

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

// --- Client ---

export class SonarQubeClient implements IssueSearchClient {
  private readonly resolvedOptions: z.infer<typeof clientOptionsSchema>;
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(options: SonarQubeClientOptions) {
    this.resolvedOptions = clientOptionsSchema.parse({
      baseUrl: options.baseUrl,
      timeoutMs: options.timeoutMs,
      pageSize: options.pageSize,
      maxPages: options.maxPages,
      pollAttempts: options.pollAttempts,
      pollIntervalMs: options.pollIntervalMs,
    });

    const origin = new URL(this.resolvedOptions.baseUrl);
    const isInvalidOrigin =
      origin.protocol !== "https:" ||
      Boolean(origin.username) ||
      Boolean(origin.password) ||
      Boolean(origin.search) ||
      Boolean(origin.hash);
    if (isInvalidOrigin) {
      throw new TypeError(
        "SonarQube base URL must be an HTTPS origin without credentials",
      );
    }

    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  issueUrl(projectKey: string, issueKey: string): string {
    const target = new URL("/project/issues", this.resolvedOptions.baseUrl);
    target.searchParams.set("id", projectKey);
    target.searchParams.set("open", issueKey);
    return target.toString();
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

    const collected: SonarQubeIssue[] = [];
    let total = 0;

    for (let page = 1; page <= this.resolvedOptions.maxPages; page += 1) {
      const envelope = await this.fetchIssuePage(query, page, token);
      total = envelope.paging.total;
      collected.push(...envelope.issues);

      if (collected.length >= total) {
        return { issues: collected, total, pages: page };
      }

      if (envelope.issues.length === 0) {
        throw new SonarQubeClientError(
          "SonarQube pagination stalled before all issues were read",
          "INVALID_RESPONSE",
        );
      }
    }

    throw new SonarQubeClientError(
      `SonarQube result exceeds the ${this.resolvedOptions.maxPages}-page scan bound`,
      "PAGINATION_LIMIT",
    );
  }

  async verifyPullRequest(
    itemValue: PullRequestVerificationItem,
    queryValue: PullRequestVerificationQuery,
    environment: NodeJS.ProcessEnv = process.env,
  ): Promise<PullRequestAnalysisEvidence> {
    const item = verificationItemSchema.parse(itemValue);
    const query = verificationQuerySchema.parse(queryValue);

    const token = environment.SONARQUBE_TOKEN;
    if (!token) {
      throw new SonarQubeClientError(
        "SONARQUBE_TOKEN is required for read-only PR verification",
        "MISSING_TOKEN",
      );
    }

    let lastFailure: SonarQubeClientError | undefined;

    for (
      let attempt = 1;
      attempt <= this.resolvedOptions.pollAttempts;
      attempt += 1
    ) {
      const list = await this.fetchJson(
        "/api/project_pull_requests/list",
        { project: query.projectKey },
        token,
        pullRequestListSchema,
        "SonarQube pull request list",
      );

      const pullRequest = list.pullRequests.find(
        (candidate) => candidate.key === query.pullRequest,
      );

      const gatePassed =
        pullRequest !== undefined &&
        pullRequest.commit.sha === item.candidateSha &&
        pullRequest.status.qualityGateStatus === "OK";

      if (gatePassed && pullRequest !== undefined) {
        const dashboard = new URL("/dashboard", this.resolvedOptions.baseUrl);
        dashboard.searchParams.set("id", query.projectKey);
        dashboard.searchParams.set("pullRequest", query.pullRequest);
        return {
          analysisId: pullRequest.pullRequestId,
          analyzedSha: pullRequest.commit.sha,
          qualityGate: "OK",
          projectUrl: dashboard.toString(),
        };
      }

      if (pullRequest === undefined) {
        lastFailure = new SonarQubeClientError(
          `SonarQube PR ${query.pullRequest} was not found`,
          "PR_NOT_FOUND",
        );
      } else if (pullRequest.commit.sha !== item.candidateSha) {
        lastFailure = new SonarQubeClientError(
          `SonarQube PR ${query.pullRequest} analysis SHA does not exactly match the candidate`,
          "STALE_ANALYSIS",
        );
      } else {
        lastFailure = new SonarQubeClientError(
          `SonarQube PR ${query.pullRequest} quality gate is ${pullRequest.status.qualityGateStatus}, not OK`,
          "QUALITY_GATE_FAILED",
        );
      }

      if (attempt < this.resolvedOptions.pollAttempts) {
        await this.sleep(this.resolvedOptions.pollIntervalMs);
      }
    }

    throw lastFailure!;
  }

  private sleep(delayMs: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  private async fetchIssuePage(
    query: IssueSearchQuery,
    page: number,
    token: string,
  ): Promise<z.infer<typeof pageEnvelopeSchema>> {
    const envelope = await this.fetchJson(
      "/api/issues/search",
      {
        organization: query.organization,
        componentKeys: query.projectKey,
        branch: query.branch,
        pullRequest: query.pullRequest,
        issues: query.issueKey,
        resolved: "false",
        ps: String(this.resolvedOptions.pageSize),
        p: String(page),
      },
      token,
      pageEnvelopeSchema,
      "SonarQube issues search",
    );

    if (envelope.paging.pageIndex !== page) {
      throw new SonarQubeClientError(
        "SonarQube issues search returned malformed data",
        "INVALID_RESPONSE",
      );
    }

    return envelope;
  }

  private async fetchJson<Schema extends z.ZodType>(
    path: string,
    parameters: Record<string, string | undefined>,
    token: string,
    schema: Schema,
    operation: string,
  ): Promise<z.infer<Schema>> {
    const url = new URL(path, this.resolvedOptions.baseUrl);
    for (const [key, value] of Object.entries(parameters)) {
      if (value !== undefined) {
        url.searchParams.set(key, value);
      }
    }

    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;

    const timeoutRejection = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(
          new SonarQubeClientError(
            `SonarQube request exceeded ${this.resolvedOptions.timeoutMs}ms`,
            "TIMEOUT",
          ),
        );
      }, this.resolvedOptions.timeoutMs);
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
        timeoutRejection,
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
          `SonarQube request exceeded ${this.resolvedOptions.timeoutMs}ms`,
          "TIMEOUT",
        );
      }

      if (error instanceof SonarQubeClientError) {
        throw error;
      }

      const detail =
        error instanceof Error ? error.message : "Unknown fetch failure";
      throw new SonarQubeClientError(
        redactSecret(`SonarQube request failed: ${detail}`, token),
        "REQUEST_FAILED",
      );
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }
}
