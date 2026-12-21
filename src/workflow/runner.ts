import {
  AgentWorkflowRunner,
  createOmega,
  type AgentWorkflowCheckpoint,
  type AgentWorkflowRunOutput,
  type AgentWorkflowStepResult,
  type AgentWorkflowStreamEvent,
  type JsonObject,
} from "@future-agi/omega-core";
import { randomUUID } from "node:crypto";
import { HashLinkedLedger } from "../evidence/ledger.js";
import {
  atomicWrite,
  CheckpointStore,
  FileSingleWriterLease,
  runLayout,
  type CheckpointEnvelope,
} from "../state/store.js";
import { RecoveryReceiptSchema, type Run } from "../domain/schemas.js";
import type { ProductionAdapters, WalkingAdapters } from "./adapters.js";
import {
  parseContext,
  WORKFLOW_NODES,
  WORKFLOW_VERSION,
  type WorkflowContext,
} from "./context.js";
import { createWalkingWorkflow } from "./nodes.js";
import {
  createProductionWorkflow,
  PRODUCTION_NODES,
  PRODUCTION_WORKFLOW_VERSION,
} from "./production.js";

export interface WorkflowResult {
  readonly omega: AgentWorkflowRunOutput;
  readonly context: WorkflowContext;
}

export type WorkflowProfile = "walking" | "production";

export interface OmegaRunnerOptions {
  readonly stateDir: string;
  readonly run: Run;
  readonly adapters: WalkingAdapters | ProductionAdapters;
  readonly workflow?: WorkflowProfile;
  readonly crashAfterNode?: string;
  /** Filesystem key for checkpoints/work items; defaults to run.runId. */
  readonly layoutRunId?: string;
  /** Shared evidence ledger; defaults to the layout's own events.jsonl. */
  readonly ledgerPath?: string;
  /** Single-writer attempt lease TTL; defaults to 30 seconds. */
  readonly leaseTtlMs?: number;
}

const DEFAULT_LEASE_TTL_MS = 30_000;
const MIN_LEASE_TTL_MS = 50;
const RENEWAL_FLOOR_MS = 25;
const RENEWAL_CEIL_MS = 10_000;
const MAX_CONCURRENCY = 1;
const MAX_SUPERSTEPS = 32;

type ProfileScheme = {
  readonly workflowId: string;
  readonly workflowVersion: string;
  readonly nodeIds: readonly string[];
};

const PROFILE_SCHEMES: Record<WorkflowProfile, ProfileScheme> = {
  production: {
    workflowId: "nightshift-proof-production",
    workflowVersion: PRODUCTION_WORKFLOW_VERSION,
    nodeIds: PRODUCTION_NODES,
  },
  walking: {
    workflowId: "nightshift-proof-walking-skeleton",
    workflowVersion: WORKFLOW_VERSION,
    nodeIds: WORKFLOW_NODES,
  },
};

function selectScheme(profile: WorkflowProfile): ProfileScheme {
  return PROFILE_SCHEMES[profile];
}

/**
 * Accumulates every checkpoint accepted during one attempt so the store can
 * persist the growing history alongside each individual save.
 */
class CheckpointJournal {
  private readonly entries: AgentWorkflowCheckpoint[];

  constructor(
    private readonly store: CheckpointStore,
    private readonly workflowVersion: string,
    private readonly input: JsonObject,
    prior: readonly AgentWorkflowCheckpoint[] = [],
  ) {
    this.entries = [...prior];
  }

  async record(
    checkpoint: AgentWorkflowCheckpoint,
    identity: { workflowId: string; workflowRunId: string },
    previousSteps: AgentWorkflowStepResult[],
  ): Promise<void> {
    this.entries.push(checkpoint);
    await this.store.save({
      schema: "nightshift-proof/checkpoint-v1",
      workflowVersion: this.workflowVersion,
      workflowId: identity.workflowId,
      omegaRunId: identity.workflowRunId,
      savedAt: new Date().toISOString(),
      input: this.input,
      checkpoint,
      previousSteps,
      previousCheckpoints: this.entries,
    });
  }
}

/**
 * Holds the single-writer lease for one execution attempt, refreshing it on a
 * timer and always releasing it when the attempt finishes.
 */
class LeaseSession {
  private renewal: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly lease: FileSingleWriterLease,
    private readonly ttlMs: number,
  ) {}

  async acquire(): Promise<void> {
    await this.lease.acquire();
  }

  startRenewal(): void {
    this.renewal = setInterval(
      () => void this.lease.renew().catch(() => undefined),
      Math.max(
        RENEWAL_FLOOR_MS,
        Math.min(RENEWAL_CEIL_MS, Math.floor(this.ttlMs / 3)),
      ),
    );
    this.renewal.unref?.();
  }

  async release(): Promise<void> {
    if (this.renewal !== undefined) {
      clearInterval(this.renewal);
      this.renewal = undefined;
    }
    await this.lease.release();
  }
}

function workflowContextFromStep(
  step: AgentWorkflowStepResult,
): WorkflowContext | undefined {
  if (
    typeof step.output !== "object" ||
    step.output === null ||
    Array.isArray(step.output)
  ) {
    return undefined;
  }
  const content = "content" in step.output ? step.output.content : step.output;
  try {
    return parseContext(content);
  } catch {
    return undefined;
  }
}

function stepResultsOf(
  state: AgentWorkflowCheckpoint["state"],
): AgentWorkflowStepResult[] {
  return Array.isArray(state.steps)
    ? (state.steps as unknown as AgentWorkflowStepResult[])
    : [];
}

type StatusEventContext = WorkflowContext & {
  item: NonNullable<WorkflowContext["item"]>;
};

function statusEventPayload(context: StatusEventContext): JsonObject {
  const item = context.item;
  return {
    status: item.status,
    reason: item.reasons.at(-1) ?? "UNKNOWN",
    url: item.publication?.url ?? null,
    revision: context.revision,
    ...(item.candidateSha ? { candidateSha: item.candidateSha } : {}),
    issueKey: item.source.issueKey,
    issueUrl: item.source.issueUrl,
    rule: item.source.rule,
    component: item.source.component,
    baseSha: item.source.baseSha,
    ...(item.publication
      ? {
          publicationId: item.publication.id,
          publicationDraft: item.publication.draft,
        }
      : {}),
    ...(item.sonar
      ? {
          sonarAnalysisId: item.sonar.analysisId,
          sonarAnalyzedSha: item.sonar.analyzedSha,
          sonarQualityGate: item.sonar.qualityGate,
          sonarTargetIssuePatched: item.sonar.targetIssuePatched,
          sonarProjectUrl: item.sonar.projectUrl,
        }
      : {}),
    checks: item.checks.map((check) => ({
      id: check.id,
      status: check.status,
      exitCode: check.exitCode,
      freshWorktree: check.freshWorktree,
      candidateSha: check.candidateSha,
    })),
  };
}

export class NightShiftOmegaRunner {
  private readonly layout: ReturnType<typeof runLayout>;
  private readonly ledger: HashLinkedLedger;
  private readonly store: CheckpointStore;
  private readonly workflowId: string;
  private readonly workflowVersion: string;
  private readonly nodeIds: readonly string[];
  private readonly layoutId: string;
  private readonly leaseTtlMs: number;
  private crashed = false;

  constructor(private readonly options: OmegaRunnerOptions) {
    this.layoutId = options.layoutRunId ?? options.run.runId;
    this.layout = runLayout(options.stateDir, this.layoutId);
    this.leaseTtlMs = options.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
    if (
      !Number.isInteger(this.leaseTtlMs) ||
      this.leaseTtlMs < MIN_LEASE_TTL_MS
    ) {
      throw new TypeError("leaseTtlMs must be an integer of at least 50ms");
    }
    this.ledger = new HashLinkedLedger(
      options.ledgerPath ?? this.layout.events,
    );
    this.store = new CheckpointStore(
      this.layout.checkpoint,
      this.layout.history,
    );
    const scheme = selectScheme(options.workflow ?? "walking");
    this.workflowId = scheme.workflowId;
    this.workflowVersion = scheme.workflowVersion;
    this.nodeIds = scheme.nodeIds;
  }

  async run(): Promise<WorkflowResult> {
    const input = parseContext({
      run: this.options.run,
      revision: 0,
    }) as JsonObject;
    const journal = new CheckpointJournal(
      this.store,
      this.workflowVersion,
      input,
    );
    await atomicWrite(
      this.layout.runFile,
      `${JSON.stringify(this.options.run, null, 2)}\n`,
    );
    return this.execute(input, journal);
  }

  async hasCheckpoint(): Promise<boolean> {
    try {
      await this.store.load();
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }

  async resume(): Promise<WorkflowResult> {
    const envelope = await this.store.load();
    if (
      envelope.workflowVersion !== this.workflowVersion ||
      envelope.workflowId !== this.workflowId
    ) {
      throw new Error("Checkpoint workflow version is incompatible");
    }
    await this.recordRecovery(envelope);
    const journal = new CheckpointJournal(
      this.store,
      this.workflowVersion,
      envelope.input,
      envelope.previousCheckpoints,
    );
    return this.execute(envelope.input, journal, envelope);
  }

  private async execute(
    input: JsonObject,
    journal: CheckpointJournal,
    resume?: CheckpointEnvelope,
  ): Promise<WorkflowResult> {
    const holder = `${this.options.run.runId}:${process.pid}:${randomUUID()}`;
    const session = new LeaseSession(
      new FileSingleWriterLease(this.layout.lease, holder, this.leaseTtlMs),
      this.leaseTtlMs,
    );
    await session.acquire();
    session.startRenewal();
    try {
      const definition = this.buildDefinition();
      const app = createOmega({ tools: definition.tools });
      const runner = new AgentWorkflowRunner({
        runtime: app.runtime,
        journal: false,
        durability: "sync",
        maxConcurrency: MAX_CONCURRENCY,
        maxSupersteps: MAX_SUPERSTEPS,
        onEvent: (event) => this.onEvent(event),
        onCheckpoint: async (checkpoint, identity) => {
          await journal.record(
            checkpoint,
            identity,
            stepResultsOf(checkpoint.state),
          );
          if (
            !this.crashed &&
            this.options.crashAfterNode &&
            checkpoint.completedNodeIds.includes(this.options.crashAfterNode)
          ) {
            this.crashed = true;
            throw new Error(
              `Injected crash after ${this.options.crashAfterNode} checkpoint`,
            );
          }
        },
      });
      const omega = resume
        ? await runner.resume(
            definition.workflow,
            { input },
            {
              checkpoint: resume.checkpoint,
              previousSteps: resume.previousSteps,
              previousCheckpoints: resume.previousCheckpoints,
              runId: resume.omegaRunId,
            },
          )
        : await runner.run(definition.workflow, { input });
      const context = parseContext(omega.output);
      if (omega.status === "succeeded" && context.report) {
        await atomicWrite(this.layout.report, context.report);
      }
      return { omega, context };
    } finally {
      await session.release();
    }
  }

  private buildDefinition() {
    return (this.options.workflow ?? "walking") === "production"
      ? createProductionWorkflow(
          this.options.adapters as ProductionAdapters,
          this.ledger,
        )
      : createWalkingWorkflow(
          this.options.adapters as WalkingAdapters,
          this.ledger,
        );
  }

  private async onEvent(event: AgentWorkflowStreamEvent): Promise<void> {
    if (
      event.kind !== "workflow.step.finished" ||
      !event.step ||
      !this.nodeIds.includes(event.nodeId ?? "")
    ) {
      return;
    }
    const nodeId = event.nodeId ?? "";
    const context = workflowContextFromStep(event.step);
    if (!context?.item) return;

    await atomicWrite(
      `${this.layout.workItems}/${context.item.workItemId}/item.json`,
      `${JSON.stringify(context.item, null, 2)}\n`,
    );
    await this.ledger.append({
      timestamp: event.timestamp,
      runId: context.run.runId,
      workItemId: context.item.workItemId,
      type: "work_item.status",
      message: `${nodeId}: ${context.item.status}`,
      payload: statusEventPayload(context as StatusEventContext),
      idempotencyKey: `${context.run.runId}/${this.layoutId}/${context.item.workItemId}/${context.revision}`,
    });
  }

  private async recordRecovery(envelope: CheckpointEnvelope): Promise<void> {
    const context = envelope.previousSteps
      .map(workflowContextFromStep)
      .findLast(
        (candidate): candidate is WorkflowContext =>
          candidate !== undefined && candidate.item !== undefined,
      );
    if (!context?.item) return;
    const receipt = RecoveryReceiptSchema.parse({
      schema: "nightshift-proof/recovery-v1",
      runId: context.run.runId,
      workItemId: context.item.workItemId,
      previousCheckpointId: envelope.checkpoint.id,
      resumedNode: envelope.checkpoint.nextNodeIds[0] ?? "UNKNOWN",
      completedNodesNotRepeated: envelope.checkpoint.completedNodeIds,
      reusedCandidateSha: context.item.candidateSha,
      duplicateEffectCheck: "NOT_APPLICABLE",
      status: "RESUMING",
    });
    await this.ledger.append({
      timestamp: new Date().toISOString(),
      runId: receipt.runId,
      workItemId: receipt.workItemId,
      type: "recovery",
      message: `Resume ${receipt.resumedNode} without repeating completed nodes`,
      payload: {
        receipt: {
          ...receipt,
          reusedCandidateSha: receipt.reusedCandidateSha ?? null,
        },
      },
      idempotencyKey: `recovery/${this.layoutId}/${envelope.checkpoint.id}`,
    });
  }
}
