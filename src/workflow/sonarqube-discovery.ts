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

const execFileAsync = promisify(execFile);
const ALLOWED_RULE = "javascript:S7773";
const ALLOWED_PATH = "test/morgan.js";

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
    const [item] = await this.discoverAll(run);
    if (!item)
      throw new Error("No unresolved SonarQube issues were discovered");
    return item;
  }

  async discoverAll(runValue: Run): Promise<WorkItem[]> {
    const run = RunSchema.parse(runValue);
    const [baseSha, result] = await Promise.all([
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
    if (!/^[a-f0-9]{40}$/.test(baseSha)) {
      throw new TypeError(
        "Configured target HEAD is not a full lowercase Git SHA",
      );
    }
    const queriedAt = this.now().toISOString();
    const prefix = `${this.options.projectKey}:`;
    const items = new Map<string, WorkItem>();
    for (const issue of result.issues) {
      const source = {
        projectKey: this.options.projectKey,
        issueKey: issue.key,
        rule: issue.rule,
        component: issue.component.startsWith(prefix)
          ? issue.component.slice(prefix.length)
          : issue.component,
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
      items.set(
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
    return [...items.values()].sort((a, b) =>
      a.source.issueKey.localeCompare(b.source.issueKey),
    );
  }

  private async readGitHead(): Promise<string> {
    const baseRef = this.options.branch.startsWith("refs/")
      ? this.options.branch
      : `refs/heads/${this.options.branch}`;
    const { stdout } = await execFileAsync(
      "git",
      [
        "-C",
        this.options.repositoryRoot,
        "rev-parse",
        "--verify",
        `${baseRef}^{commit}`,
      ],
      { timeout: 5000, maxBuffer: 4096 },
    );
    return stdout.trim();
  }
}

const decision = (
  value: PolicyDecision["decision"],
  reason: string,
): PolicyDecision =>
  PolicyDecisionSchema.parse({
    schema: "nightshift-proof/policy-decision-v1",
    decision: value,
    reasons: [reason],
  });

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
    if (exclusion) {
      const suffix = exclusion.pullRequestUrl
        ? ` (${exclusion.pullRequestUrl})`
        : "";
      return decision(
        "NEEDS_HUMAN",
        `EXCLUDED_ALREADY_PUBLISHED: ${exclusion.reason}${suffix}`,
      );
    }
    const rule = this.config.rules.find(
      (candidate) => candidate.sonarRuleKey === item.source.rule,
    );
    if (item.source.rule !== ALLOWED_RULE || !rule?.enabled) {
      return decision("NEEDS_HUMAN", "RULE_NOT_ALLOWED");
    }
    if (
      item.source.component !== ALLOWED_PATH ||
      !rule.allowedPathPatterns.includes(ALLOWED_PATH) ||
      !this.config.paths.allowed.includes(ALLOWED_PATH)
    ) {
      return decision("NEEDS_HUMAN", "PATH_NOT_ALLOWED");
    }
    if (rule.maxChangedFiles > 1 || rule.maxChangedLines > 2) {
      return decision("NEEDS_HUMAN", "RULE_BUDGET_EXCEEDS_PHASE_3A_LIMIT");
    }
    return decision("ALLOW", "MORGAN_S7773_VERSIONED_POLICY_MATCH");
  }
}

export class MorganPlannerAdapter implements PlannerAdapter {
  private readonly config: PolicyConfig;
  constructor(config: PolicyConfig) {
    this.config = PolicyConfigSchema.parse(config);
  }

  async plan(itemValue: WorkItem): Promise<WorkOrder> {
    const item = WorkItemSchema.parse(itemValue);
    if (
      item.policyDecision?.decision !== "ALLOW" ||
      item.source.rule !== ALLOWED_RULE ||
      item.source.component !== ALLOWED_PATH
    ) {
      throw new TypeError(
        "Only an ALLOWed Morgan S7773 work item can be planned",
      );
    }
    const rule = this.config.rules.find(
      (candidate) =>
        candidate.enabled && candidate.sonarRuleKey === ALLOWED_RULE,
    );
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
      allowedPaths: [ALLOWED_PATH],
      forbiddenPaths: this.config.paths.forbidden,
      acceptanceChecks: [
        ...this.config.verification.commands
          .filter((command) => command.required)
          .map((command) => command.display),
        "SONARQUBE_QUALITY_GATE_OK",
        "SONARQUBE_ANALYSIS_MATCHES_CANDIDATE_SHA",
        "SONARQUBE_TARGET_ISSUE_RESOLVED",
      ],
      maxAttempts: this.config.limits.maxAttemptsPerWorkItem,
      maxChangedFiles: rule.maxChangedFiles,
      maxChangedLines: rule.maxChangedLines,
      timeoutSeconds: this.config.limits.tirionTimeoutSeconds,
      maxModelRequests: this.config.limits.tirionMaxModelRequests,
      stopOnAmbiguity: true,
    });
  }
}
