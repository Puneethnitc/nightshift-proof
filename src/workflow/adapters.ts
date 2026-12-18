import type {
  CheckReceipt,
  PolicyDecision,
  Publication,
  Run,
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

/** Ports only. Production integrations are deliberately not implemented in Phase 1. */
export interface WalkingAdapters {
  readonly scout: ScoutAdapter;
  readonly policy: PolicyAdapter;
  readonly planner: PlannerAdapter;
  readonly repair: RepairAdapter;
  readonly verifier: VerifyAdapter;
  readonly publisher: PublishAdapter;
}
