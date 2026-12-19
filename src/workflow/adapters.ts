import type {
  CheckReceipt,
  PolicyDecision,
  Publication,
  Run,
  SonarEvidence,
  WorkItem,
  WorkOrder,
} from "../domain/schemas.js";

export interface ScoutAdapter {
  discover(run: Run): Promise<WorkItem>;
}

export interface PolicyAdapter {
  decide(item: WorkItem): Promise<PolicyDecision>;
}

export interface PlannerAdapter {
  plan(item: WorkItem): Promise<WorkOrder>;
}

export interface RepairAdapter {
  repair(item: WorkItem, order: WorkOrder): Promise<{ candidateSha: string }>;
}

export interface VerifyAdapter {
  verify(item: WorkItem, order: WorkOrder): Promise<CheckReceipt[]>;
}

export interface PublishAdapter {
  readonly receiptKind: "REAL" | "TEST_FAKE";
  publish(item: WorkItem): Promise<Publication>;
}

export interface PendingPublisher {
  publishPending(item: WorkItem): Promise<Publication>;
}

export interface PublicationFinalizer {
  finalize(item: WorkItem): Promise<Publication>;
}

export interface SonarGatePort {
  verifyPullRequestGate(
    item: WorkItem,
    publication: Publication,
  ): Promise<SonarEvidence>;
}

/** Ports only. Production integrations are deliberately not implemented in Phase 1. */
export interface WalkingAdapters {
  readonly scout: ScoutAdapter;
  readonly policy: PolicyAdapter;
  readonly planner: PlannerAdapter;
  readonly repair: RepairAdapter;
  readonly verifier: VerifyAdapter;
  readonly publisher: PublishAdapter;
}

/** Production remediation graph: pending draft PR before exact-head gates. */
export interface ProductionAdapters extends WalkingAdapters {
  readonly pendingPublisher: PendingPublisher;
  readonly finalizer: PublicationFinalizer;
  readonly sonarGate: SonarGatePort;
}
