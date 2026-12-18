import { z } from "zod";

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
const OptionsSchema = z.strictObject({
  baseUrl: z.url(),
  timeoutMs: z.int().min(1).max(60_000).default(10_000),
  pageSize: z.int().min(1).max(500).default(100),
  maxPages: z.int().min(1).max(100).default(10),
});

export type SonarQubeIssue = z.infer<typeof IssueSchema>;
export interface IssueSearchQuery {
  organization: string;
  projectKey: string;
  branch: string;
}
export interface IssueSearchResult {
  issues: SonarQubeIssue[];
  total: number;
  pages: number;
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
  | "PAGINATION_LIMIT";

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

  private async requestPage(
    query: IssueSearchQuery,
    page: number,
    token: string,
  ): Promise<z.infer<typeof PageSchema>> {
    const url = new URL("/api/issues/search", this.options.baseUrl);
    for (const [key, value] of Object.entries({
      organization: query.organization,
      componentKeys: query.projectKey,
      branch: query.branch,
      resolved: "false",
      ps: String(this.options.pageSize),
      p: String(page),
    })) {
      url.searchParams.set(key, value);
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
          `SonarQube issues search returned HTTP ${response.status}`,
          "HTTP_ERROR",
          response.status,
        );
      }
      const parsed = PageSchema.safeParse(await response.json());
      if (!parsed.success || parsed.data.paging.pageIndex !== page) {
        throw new SonarQubeClientError(
          "SonarQube issues search returned malformed data",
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
