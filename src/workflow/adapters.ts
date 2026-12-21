import type {
  CheckReceipt,
  PolicyDecision,
  Publication,
  Run,
  SonarEvidence,
  WorkItem,
  WorkOrder,
} from "../domain/schemas.js";

/**
 * Discovers the single work item that a run should act on.
 */
export interface ScoutAdapter {
  discover(run: Run): Promise<WorkItem>;
}

/**
 * Evaluates a work item against policy and returns a decision.
 */
export interface PolicyAdapter {
  decide(item: WorkItem): Promise<PolicyDecision>;
}

/**
 * Turns a work item into a concrete remediation work order.
 */
export interface PlannerAdapter {
  plan(item: WorkItem): Promise<WorkOrder>;
}

/**
 * Performs the repair described by a work order and reports the candidate sha.
 */
export interface RepairAdapter {
  repair(item: WorkItem, order: WorkOrder): Promise<{ candidateSha: string }>;
}

/**
 * Verifies a work item against its work order and emits check receipts.
 */
export interface VerifyAdapter {
  verify(item: WorkItem, order: WorkOrder): Promise<CheckReceipt[]>;
}

/**
 * Publishes a work item, stamped with the kind of receipt it produces.
 */
export interface PublishAdapter {
  readonly receiptKind: "REAL" | "TEST_FAKE";
  publish(item: WorkItem): Promise<Publication>;
}

/**
 * Publishes a pending work item without an existing publication.
 */
export interface PendingPublisher {
  publishPending(item: WorkItem): Promise<Publication>;
}

/**
 * Finalizes an in-progress publication for a work item.
 */
export interface PublicationFinalizer {
  finalize(item: WorkItem): Promise<Publication>;
}

/**
 * Verifies the pull-request sonar gate for an item and its publication.
 */
export interface SonarGatePort {
  verifyPullRequestGate(
    item: WorkItem,
    publication: Publication,
  ): Promise<SonarEvidence>;
}

/**
 * The complete set of walking (remediation) adapter ports.
 */
export interface WalkingAdapters {
  readonly scout: ScoutAdapter;
  readonly policy: PolicyAdapter;
  readonly planner: PlannerAdapter;
  readonly repair: RepairAdapter;
  readonly verifier: VerifyAdapter;
  readonly publisher: PublishAdapter;
}

/**
 * Production remediation graph: pending draft PR before exact-head gates.
 * Extends the walking ports with publication finalization and sonar gating.
 */
export interface ProductionAdapters extends WalkingAdapters {
  readonly pendingPublisher: PendingPublisher;
  readonly finalizer: PublicationFinalizer;
  readonly sonarGate: SonarGatePort;
}
