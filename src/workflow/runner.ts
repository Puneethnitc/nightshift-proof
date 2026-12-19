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

class CheckpointPersistence {
  private readonly checkpoints: AgentWorkflowCheckpoint[];

  constructor(
    private readonly store: CheckpointStore,
    private readonly input: JsonObject,
    private readonly workflowVersion: string,
    previousCheckpoints: readonly AgentWorkflowCheckpoint[] = [],
  ) {
    this.checkpoints = [...previousCheckpoints];
  }

  async save(
    checkpoint: AgentWorkflowCheckpoint,
    identity: { workflowId: string; workflowRunId: string },
  ): Promise<void> {
    const previousSteps = Array.isArray(checkpoint.state.steps)
      ? (checkpoint.state.steps as unknown as AgentWorkflowStepResult[])
      : [];
    this.checkpoints.push(checkpoint);
    await this.store.save({
      schema: "nightshift-proof/checkpoint-v1",
      workflowVersion: this.workflowVersion,
      workflowId: identity.workflowId,
      omegaRunId: identity.workflowRunId,
      savedAt: new Date().toISOString(),
      input: this.input,
      checkpoint,
      previousSteps,
      previousCheckpoints: this.checkpoints,
    });
  }
}

function contextFromStep(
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

export class NightShiftOmegaRunner {
  private readonly layout: ReturnType<typeof runLayout>;
  private readonly ledger: HashLinkedLedger;
  private readonly store: CheckpointStore;
  private readonly workflowId: string;
  private readonly workflowVersion: string;
  private readonly nodes: readonly string[];
  private readonly layoutId: string;
  private readonly leaseTtlMs: number;
  private crashed = false;

  constructor(private readonly options: OmegaRunnerOptions) {
    this.layoutId = options.layoutRunId ?? options.run.runId;
    this.layout = runLayout(options.stateDir, this.layoutId);
    this.leaseTtlMs = options.leaseTtlMs ?? 30_000;
    if (!Number.isInteger(this.leaseTtlMs) || this.leaseTtlMs < 50) {
      throw new TypeError("leaseTtlMs must be an integer of at least 50ms");
    }
    this.ledger = new HashLinkedLedger(
      options.ledgerPath ?? this.layout.events,
    );
    this.store = new CheckpointStore(
      this.layout.checkpoint,
      this.layout.history,
    );
    const profile = options.workflow ?? "walking";
    if (profile === "production") {
      this.workflowId = "nightshift-proof-production";
      this.workflowVersion = PRODUCTION_WORKFLOW_VERSION;
      this.nodes = PRODUCTION_NODES;
    } else {
      this.workflowId = "nightshift-proof-walking-skeleton";
      this.workflowVersion = WORKFLOW_VERSION;
      this.nodes = WORKFLOW_NODES;
    }
  }

  async run(): Promise<WorkflowResult> {
    const input = parseContext({
      run: this.options.run,
      revision: 0,
    }) as JsonObject;
    const persistence = new CheckpointPersistence(
      this.store,
      input,
      this.workflowVersion,
    );
    await atomicWrite(
      this.layout.runFile,
      `${JSON.stringify(this.options.run, null, 2)}\n`,
    );
    return this.execute(input, persistence);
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
    const persistence = new CheckpointPersistence(
      this.store,
      envelope.input,
      this.workflowVersion,
      envelope.previousCheckpoints,
    );
    return this.execute(envelope.input, persistence, envelope);
  }

  private async execute(
    input: JsonObject,
    persistence: CheckpointPersistence,
    resume?: CheckpointEnvelope,
  ): Promise<WorkflowResult> {
    const lease = new FileSingleWriterLease(
      this.layout.lease,
      `${this.options.run.runId}:${process.pid}:${randomUUID()}`,
      this.leaseTtlMs,
    );
    await lease.acquire();
    const renewal = setInterval(
      () => {
        void lease.renew().catch(() => undefined);
      },
      Math.max(25, Math.min(10_000, Math.floor(this.leaseTtlMs / 3))),
    );
    renewal.unref?.();
    try {
      const definition =
        (this.options.workflow ?? "walking") === "production"
          ? createProductionWorkflow(
              this.options.adapters as ProductionAdapters,
              this.ledger,
            )
          : createWalkingWorkflow(
              this.options.adapters as WalkingAdapters,
              this.ledger,
            );
      const app = createOmega({ tools: definition.tools });
      const runner = new AgentWorkflowRunner({
        runtime: app.runtime,
        journal: false,
        durability: "sync",
        maxConcurrency: 1,
        maxSupersteps: 32,
        onEvent: async (event) => this.onEvent(event),
        onCheckpoint: async (checkpoint, identity) => {
          await persistence.save(checkpoint, identity);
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
      clearInterval(renewal);
      await lease.release();
    }
  }

  private async onEvent(event: AgentWorkflowStreamEvent): Promise<void> {
    if (
      event.kind !== "workflow.step.finished" ||
      !event.step ||
      !this.nodes.includes(event.nodeId ?? "")
    ) {
      return;
    }
    const context = contextFromStep(event.step);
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
      message: `${event.nodeId}: ${context.item.status}`,
      payload: {
        status: context.item.status,
        reason: context.item.reasons.at(-1) ?? "UNKNOWN",
        url: context.item.publication?.url ?? null,
        revision: context.revision,
        ...(context.item.candidateSha
          ? { candidateSha: context.item.candidateSha }
          : {}),
        issueKey: context.item.source.issueKey,
        issueUrl: context.item.source.issueUrl,
        rule: context.item.source.rule,
        component: context.item.source.component,
        baseSha: context.item.source.baseSha,
        ...(context.item.publication
          ? {
              publicationId: context.item.publication.id,
              publicationDraft: context.item.publication.draft,
            }
          : {}),
        ...(context.item.sonar
          ? {
              sonarAnalysisId: context.item.sonar.analysisId,
              sonarAnalyzedSha: context.item.sonar.analyzedSha,
              sonarQualityGate: context.item.sonar.qualityGate,
              sonarTargetIssuePatched: context.item.sonar.targetIssuePatched,
              sonarProjectUrl: context.item.sonar.projectUrl,
            }
          : {}),
        checks: context.item.checks.map((check) => ({
          id: check.id,
          status: check.status,
          exitCode: check.exitCode,
          freshWorktree: check.freshWorktree,
          candidateSha: check.candidateSha,
        })),
      },
      idempotencyKey: `${context.run.runId}/${this.layoutId}/${context.item.workItemId}/${context.revision}`,
    });
  }

  private async recordRecovery(envelope: CheckpointEnvelope): Promise<void> {
    const context = envelope.previousSteps
      .map(contextFromStep)
      .findLast((item) => item?.item);
    const item = context?.item;
    if (!item || !context) return;
    const receipt = RecoveryReceiptSchema.parse({
      schema: "nightshift-proof/recovery-v1",
      runId: context.run.runId,
      workItemId: item.workItemId,
      previousCheckpointId: envelope.checkpoint.id,
      resumedNode: envelope.checkpoint.nextNodeIds[0] ?? "UNKNOWN",
      completedNodesNotRepeated: envelope.checkpoint.completedNodeIds,
      reusedCandidateSha: item.candidateSha,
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
