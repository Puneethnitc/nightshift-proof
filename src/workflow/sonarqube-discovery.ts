import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { workItemId } from "../domain/identity.js";
import {
  PolicyDecisionSchema,
  RunSchema,
  WorkItemSchema,
  WorkOrderSchema,
  type PolicyDecision,
  type Run,
  type WorkItem,
  type WorkOrder,
} from "../domain/schemas.js";
import {
  PolicyConfigSchema,
  type PolicyConfig,
} from "../config/configuration.js";
import type { IssueSearchClient } from "../adapters/sonarqube.js";
import type {
  PlannerAdapter,
  PolicyAdapter,
  ScoutAdapter,
} from "./adapters.js";

const runExecFile = promisify(execFile);
const MORGAN_RULE_KEY = "javascript:S7773";
const MORGAN_TARGET_PATH = "test/morgan.js";
const GIT_TIMEOUT_MS = 5000;
const GIT_MAX_BUFFER = 4096;

export interface SonarQubeScoutOptions {
  client: IssueSearchClient;
  repositoryRoot: string;
  organization: string;
  projectKey: string;
  branch: string;
  environment?: NodeJS.ProcessEnv;
  now?: () => Date;
  headReader?: () => Promise<string>;
}

function isCompleteSha(value: string): boolean {
  return /^[a-f0-9]{40}$/.test(value);
}

function stripProjectPrefix(component: string, prefix: string): string {
  return component.startsWith(prefix)
    ? component.slice(prefix.length)
    : component;
}

function policyVerdict(
  decision: PolicyDecision["decision"],
  reason: string,
): PolicyDecision {
  return PolicyDecisionSchema.parse({
    schema: "nightshift-proof/policy-decision-v1",
    decision,
    reasons: [reason],
  });
}

export class SonarQubeScoutAdapter implements ScoutAdapter {
  private readonly environment: NodeJS.ProcessEnv;
  private readonly now: () => Date;
  private readonly readHead: () => Promise<string>;

  constructor(private readonly options: SonarQubeScoutOptions) {
    this.environment = options.environment ?? process.env;
    this.now = options.now ?? (() => new Date());
    this.readHead = options.headReader ?? (() => this.readGitHead());
  }

  async discover(run: Run): Promise<WorkItem> {
    const items = await this.discoverAll(run);
    if (items.length === 0) {
      throw new Error("No unresolved SonarQube issues were discovered");
    }
    return items[0]!;
  }

  async discoverAll(runValue: Run): Promise<WorkItem[]> {
    const run = RunSchema.parse(runValue);
    const [baseSha, searchResult] = await Promise.all([
      this.readHead(),
      this.options.client.searchIssues(
        {
          organization: this.options.organization,
          projectKey: this.options.projectKey,
          branch: this.options.branch,
        },
        this.environment,
      ),
    ]);

    if (!isCompleteSha(baseSha)) {
      throw new TypeError(
        "Configured target HEAD is not a full lowercase Git SHA",
      );
    }

    const queriedAt = this.now().toISOString();
    const prefix = `${this.options.projectKey}:`;
    const workItems = new Map<string, WorkItem>();

    for (const issue of searchResult.issues) {
      const source = {
        projectKey: this.options.projectKey,
        issueKey: issue.key,
        rule: issue.rule,
        component: stripProjectPrefix(issue.component, prefix),
        message: issue.message,
        severity: issue.severity,
        line: issue.line,
        status: issue.status,
        issueUrl: this.options.client.issueUrl(
          this.options.projectKey,
          issue.key,
        ),
        baseSha,
        queriedAt,
      };
      const id = workItemId(source.projectKey, source.issueKey, baseSha);
      workItems.set(
        id,
        WorkItemSchema.parse({
          schema: "nightshift-proof/work-item-v1",
          runId: run.runId,
          workItemId: id,
          source,
          status: "DISCOVERED",
          checks: [],
          reasons: [],
        }),
      );
    }

    return [...workItems.values()].sort((left, right) =>
      left.source.issueKey.localeCompare(right.source.issueKey),
    );
  }

  private async readGitHead(): Promise<string> {
    const baseRef = this.options.branch.startsWith("refs/")
      ? this.options.branch
      : `refs/heads/${this.options.branch}`;
    const { stdout } = await runExecFile(
      "git",
      [
        "-C",
        this.options.repositoryRoot,
        "rev-parse",
        "--verify",
        `${baseRef}^{commit}`,
      ],
      { timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER },
    );
    return stdout.trim();
  }
}

export class MorganPolicyAdapter implements PolicyAdapter {
  private readonly config: PolicyConfig;

  constructor(config: PolicyConfig) {
    this.config = PolicyConfigSchema.parse(config);
  }

  async decide(itemValue: WorkItem): Promise<PolicyDecision> {
    const item = WorkItemSchema.parse(itemValue);

    const exclusion = this.config.excludedIssues.find(
      (candidate) => candidate.issueKey === item.source.issueKey,
    );
    if (exclusion !== undefined) {
      return this.exclusionVerdict(exclusion);
    }

    const rule = this.config.rules.find(
      (candidate) => candidate.sonarRuleKey === item.source.rule,
    );
    if (
      item.source.rule !== MORGAN_RULE_KEY ||
      rule === undefined ||
      !rule.enabled
    ) {
      return policyVerdict("NEEDS_HUMAN", "RULE_NOT_ALLOWED");
    }
    if (!this.morganPathAllowed(item, rule)) {
      return policyVerdict("NEEDS_HUMAN", "PATH_NOT_ALLOWED");
    }
    if (this.morganBudgetExceeded(rule)) {
      return policyVerdict("NEEDS_HUMAN", "RULE_BUDGET_EXCEEDS_PHASE_3A_LIMIT");
    }
    return policyVerdict("ALLOW", "MORGAN_S7773_VERSIONED_POLICY_MATCH");
  }

  private exclusionVerdict(
    entry: NonNullable<PolicyConfig["excludedIssues"][number]>,
  ): PolicyDecision {
    const suffix = entry.pullRequestUrl ? ` (${entry.pullRequestUrl})` : "";
    return policyVerdict(
      "NEEDS_HUMAN",
      `EXCLUDED_ALREADY_PUBLISHED: ${entry.reason}${suffix}`,
    );
  }

  private morganPathAllowed(
    item: WorkItem,
    rule: NonNullable<PolicyConfig["rules"][number]>,
  ): boolean {
    return (
      item.source.component === MORGAN_TARGET_PATH &&
      rule.allowedPathPatterns.includes(MORGAN_TARGET_PATH) &&
      this.config.paths.allowed.includes(MORGAN_TARGET_PATH)
    );
  }

  private morganBudgetExceeded(
    rule: NonNullable<PolicyConfig["rules"][number]>,
  ): boolean {
    return rule.maxChangedFiles > 1 || rule.maxChangedLines > 2;
  }
}

export class MorganPlannerAdapter implements PlannerAdapter {
  private readonly config: PolicyConfig;

  constructor(config: PolicyConfig) {
    this.config = PolicyConfigSchema.parse(config);
  }

  async plan(itemValue: WorkItem): Promise<WorkOrder> {
    const item = WorkItemSchema.parse(itemValue);

    this.requireMorganPlannable(item);

    const rule = this.morganRule();
    if (!rule || rule.maxChangedFiles > 1 || rule.maxChangedLines > 2) {
      throw new TypeError(
        "Morgan S7773 policy is missing or exceeds its budget",
      );
    }

    return WorkOrderSchema.parse({
      schema: "nightshift-proof/work-order-v1",
      workItemId: item.workItemId,
      idempotencyKey: `plan-${item.workItemId}`,
      source: item.source,
      targetBranch: this.config.repository.baseBranch,
      allowedPaths: [MORGAN_TARGET_PATH],
      forbiddenPaths: this.config.paths.forbidden,
      acceptanceChecks: this.buildAcceptanceChecks(),
      maxAttempts: this.config.limits.maxAttemptsPerWorkItem,
      maxChangedFiles: rule.maxChangedFiles,
      maxChangedLines: rule.maxChangedLines,
      timeoutSeconds: this.config.limits.tirionTimeoutSeconds,
      maxModelRequests: this.config.limits.tirionMaxModelRequests,
      stopOnAmbiguity: true,
    });
  }

  private requireMorganPlannable(item: WorkItem): void {
    if (
      item.policyDecision?.decision !== "ALLOW" ||
      item.source.rule !== MORGAN_RULE_KEY ||
      item.source.component !== MORGAN_TARGET_PATH
    ) {
      throw new TypeError(
        "Only an ALLOWed Morgan S7773 work item can be planned",
      );
    }
  }

  private morganRule(): PolicyConfig["rules"][number] | undefined {
    return this.config.rules.find(
      (candidate) =>
        candidate.enabled && candidate.sonarRuleKey === MORGAN_RULE_KEY,
    );
  }

  private buildAcceptanceChecks(): string[] {
    const required = this.config.verification.commands
      .filter((command) => command.required)
      .map((command) => command.display);
    return [
      ...required,
      "SONARQUBE_QUALITY_GATE_OK",
      "SONARQUBE_ANALYSIS_MATCHES_CANDIDATE_SHA",
      "SONARQUBE_TARGET_ISSUE_RESOLVED",
    ];
  }
}
