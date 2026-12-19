import { execFile } from "node:child_process";
import { isAbsolute, resolve } from "node:path";
import { promisify } from "node:util";
import {
  SonarQubeClient,
  redactSecret,
  type SonarQubeClientOptions,
} from "../adapters/sonarqube.js";
import {
  PublicationSchema,
  WorkItemSchema,
  type Publication,
  type SonarEvidence,
  type WorkItem,
} from "../domain/schemas.js";

const execFileAsync = promisify(execFile);
const BARE_PARSE_FLOAT = /(?:^|[^.\w])parseFloat\s*\(/;

export interface SonarGateAdapter {
  verifyPullRequestGate(
    item: WorkItem,
    publication: Publication,
  ): Promise<SonarEvidence>;
}

export interface SonarQubeGateOptions {
  organization: string;
  projectKey: string;
  repositoryRoot: string;
  environment?: NodeJS.ProcessEnv;
  clientOptions?: Omit<SonarQubeClientOptions, "baseUrl">;
  baseUrl?: string;
  client?: SonarQubeClient;
}

export interface TargetIssuePatchInput {
  repositoryRoot: string;
  candidateSha: string;
  baseSha: string;
  rule: string;
  component: string;
  line: number | undefined;
  issueKey: string;
}

async function gitShow(
  repositoryRoot: string,
  revision: string,
  component: string,
): Promise<string[]> {
  const { stdout } = await execFileAsync(
    "git",
    ["-C", repositoryRoot, "show", `${revision}:${component}`],
    { timeout: 10_000, maxBuffer: 1024 * 1024, encoding: "utf8" },
  );
  return String(stdout).split(/\r?\n/);
}

/**
 * Verify the exact candidate tree replaces the flagged parseFloat call on the
 * source issue's line. SonarCloud PR analysis only exposes issues introduced
 * or changed by the PR, so absence from `/api/issues/search?pullRequest=...`
 * is not proof that a base-branch issue was fixed. This check is deliberately
 * narrow to the single policy-allowed rule and fails closed otherwise.
 */
export async function assertTargetIssuePatch(
  input: TargetIssuePatchInput,
): Promise<void> {
  if (input.rule !== "javascript:S7773") {
    throw new Error(
      `Target issue patch verification is not implemented for rule ${input.rule}`,
    );
  }
  if (
    !input.component ||
    isAbsolute(input.component) ||
    input.component.split(/[\\/]+/).includes("..")
  ) {
    throw new Error("Source issue component is not a safe repository path");
  }
  if (!Number.isInteger(input.line) || (input.line ?? 0) < 1) {
    throw new Error("Source issue line is required for patch verification");
  }
  const lineNumber = input.line as number;
  const repositoryRoot = resolve(input.repositoryRoot);
  const [baseLines, candidateLines] = await Promise.all([
    gitShow(repositoryRoot, input.baseSha, input.component),
    gitShow(repositoryRoot, input.candidateSha, input.component),
  ]);
  const baseLine = baseLines[lineNumber - 1];
  const candidateLine = candidateLines[lineNumber - 1];
  if (baseLine === undefined || candidateLine === undefined) {
    throw new Error(
      `Source issue line ${lineNumber} is missing from base or candidate tree`,
    );
  }
  if (!BARE_PARSE_FLOAT.test(baseLine)) {
    throw new Error(
      `Source issue ${input.issueKey} line ${lineNumber} does not contain the expected parseFloat pattern at the base SHA`,
    );
  }
  if (candidateLine === baseLine) {
    throw new Error(
      `Candidate ${input.candidateSha} does not change source issue ${input.issueKey} line ${lineNumber}`,
    );
  }
  if (BARE_PARSE_FLOAT.test(candidateLine)) {
    throw new Error(
      `Candidate ${input.candidateSha} still contains a bare parseFloat call at source issue ${input.issueKey} line ${lineNumber}`,
    );
  }
  if (!candidateLine.includes("Number.parseFloat(")) {
    throw new Error(
      `Candidate ${input.candidateSha} does not replace parseFloat with Number.parseFloat at source issue ${input.issueKey} line ${lineNumber}`,
    );
  }
}

/** Exact-head PR gate adapter. Pending/unknown/error results fail closed. */
export class SonarQubeGateAdapter implements SonarGateAdapter {
  private readonly environment: NodeJS.ProcessEnv;
  private readonly client: SonarQubeClient;

  constructor(private readonly options: SonarQubeGateOptions) {
    this.environment = options.environment ?? process.env;
    this.client =
      options.client ??
      new SonarQubeClient({
        baseUrl: options.baseUrl ?? "https://sonarcloud.io",
        ...options.clientOptions,
      });
  }

  async verifyPullRequestGate(
    itemValue: WorkItem,
    publicationValue: Publication,
  ): Promise<SonarEvidence> {
    const item = WorkItemSchema.parse(itemValue);
    const publication = PublicationSchema.parse(publicationValue);
    if (!item.candidateSha) {
      throw new TypeError(
        "Exact-head SonarQube verification requires a candidate SHA",
      );
    }
    if (
      publication.kind !== "draft_pull_request" ||
      publication.draft !== true
    ) {
      throw new TypeError(
        "Exact-head SonarQube verification requires a draft pull request",
      );
    }
    try {
      const analysis = await this.client.verifyPullRequest(
        {
          candidateSha: item.candidateSha,
          source: { issueKey: item.source.issueKey },
        },
        {
          organization: this.options.organization,
          projectKey: this.options.projectKey,
          pullRequest: publication.id,
        },
        this.environment,
      );
      await assertTargetIssuePatch({
        repositoryRoot: this.options.repositoryRoot,
        candidateSha: item.candidateSha,
        baseSha: item.source.baseSha,
        rule: item.source.rule,
        component: item.source.component,
        line: item.source.line,
        issueKey: item.source.issueKey,
      });
      return {
        analysisId: analysis.analysisId,
        analyzedSha: analysis.analyzedSha,
        qualityGate: "OK",
        targetIssuePatched: true,
        projectUrl: analysis.projectUrl,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown SonarQube failure";
      throw new Error(
        `Exact-head SonarQube gate failed: ${redactSecret(
          message,
          this.environment.SONARQUBE_TOKEN,
        )}`,
      );
    }
  }
}
