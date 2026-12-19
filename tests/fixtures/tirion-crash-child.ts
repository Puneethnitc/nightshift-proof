// TEST ONLY: runs the production Omega workflow until the real supervised
// Tirion adapter launches the deterministic stand-in, so the parent can
// abruptly SIGKILL the whole process group mid-repair.
import { readFile } from "node:fs/promises";
import {
  RunSchema,
  WorkItemSchema,
  WorkOrderSchema,
} from "../../src/domain/schemas.js";
import type { ProductionAdapters } from "../../src/workflow/adapters.js";
import { SupervisedTirionRepairAdapter } from "../../src/workflow/tirion-repair.js";
import { NightShiftOmegaRunner } from "../../src/workflow/runner.js";

const jobPath = process.argv[2];
if (!jobPath) throw new Error("Missing job file path");
const job = JSON.parse(await readFile(jobPath, "utf8")) as {
  stateDir: string;
  runId: string;
  repositoryRoot: string;
  worktreeRoot: string;
  artifactDir: string;
  executable: string;
  executableArgs: string[];
  environment: Record<string, string>;
  item: unknown;
  workOrder: unknown;
  leaseTtlMs: number;
};
const item = WorkItemSchema.parse(job.item);
const workOrder = WorkOrderSchema.parse(job.workOrder);
const unavailable = async (): Promise<never> => {
  throw new Error("TEST ONLY: adapter unavailable in Tirion crash boundary");
};
const adapters: ProductionAdapters = {
  scout: {
    async discover() {
      return structuredClone(item);
    },
  },
  policy: {
    async decide() {
      return {
        schema: "nightshift-proof/policy-decision-v1",
        decision: "ALLOW",
        reasons: ["TEST ONLY: policy allowed"],
      };
    },
  },
  planner: {
    async plan() {
      return structuredClone(workOrder);
    },
  },
  repair: new SupervisedTirionRepairAdapter({
    repositoryRoot: job.repositoryRoot,
    worktreeRoot: job.worktreeRoot,
    artifactDir: job.artifactDir,
    executable: job.executable,
    executableArgs: job.executableArgs,
    environment: job.environment,
    network: "full",
    confineShell: "off",
    processGraceMs: 100,
  }),
  verifier: { verify: unavailable },
  publisher: { receiptKind: "REAL", publish: unavailable },
  pendingPublisher: { publishPending: unavailable },
  finalizer: { finalize: unavailable },
  sonarGate: { verifyPullRequestGate: unavailable },
};
const run = RunSchema.parse({
  schema: "nightshift-proof/run-v1",
  runId: job.runId,
  workflowVersion: "4.0.0",
  status: "RUNNING",
  startedAt: new Date().toISOString(),
});
await new NightShiftOmegaRunner({
  stateDir: job.stateDir,
  run,
  adapters,
  workflow: "production",
  layoutRunId: job.runId,
  leaseTtlMs: job.leaseTtlMs,
}).run();
