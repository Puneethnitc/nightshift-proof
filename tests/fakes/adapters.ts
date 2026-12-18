import { digest } from "../../src/domain/identity.js";
import type {
  CheckReceipt,
  Publication,
  WorkItem,
} from "../../src/domain/schemas.js";
import type { WalkingAdapters } from "../../src/workflow/adapters.js";
import { order, CANDIDATE_SHA, START } from "../fixtures/domain.js";

class FakeScout {
  calls = 0;
  constructor(private readonly candidate: WorkItem) {}
  async discover() {
    this.calls += 1;
    return structuredClone(this.candidate);
  }
}
class FakePolicy {
  calls = 0;
  constructor(private readonly allow: boolean) {}
  async decide() {
    this.calls += 1;
    return {
      schema: "nightshift-proof/policy-decision-v1" as const,
      decision: this.allow ? ("ALLOW" as const) : ("NEEDS_HUMAN" as const),
      reasons: [
        this.allow
          ? "Rule is allowlisted by the test policy"
          : "Unknown rule needs a human",
      ],
    };
  }
}
class FakePlanner {
  calls = 0;
  async plan(value: WorkItem) {
    this.calls += 1;
    return order(value);
  }
}
class FakeRepair {
  calls = 0;
  async repair() {
    this.calls += 1;
    return { candidateSha: CANDIDATE_SHA };
  }
}
class FakeVerifier {
  calls = 0;
  constructor(private readonly exitCode: number) {}
  async verify(value: WorkItem): Promise<CheckReceipt[]> {
    this.calls += 1;
    if (!value.candidateSha) throw new Error("Missing fake candidate");
    return [
      {
        schema: "nightshift-proof/check-receipt-v1",
        id: "fake-tests",
        commandDisplay: "TEST ONLY: deterministic fake verifier",
        argv: ["test-only-fake-verifier"],
        candidateSha: value.candidateSha,
        startedAt: START,
        finishedAt: START,
        exitCode: this.exitCode,
        status: this.exitCode === 0 ? "PASSED" : "FAILED",
        freshWorktree: true,
        executor: "TEST_FAKE",
        outputSha256: digest("deterministic test-only output"),
      },
    ];
  }
}
export class FakePublisher {
  calls = 0;
  creates = 0;
  readonly receiptKind = "TEST_FAKE" as const;
  private readonly publications = new Map<string, Publication>();
  async publish(value: WorkItem): Promise<Publication> {
    this.calls += 1;
    const key = value.workOrder?.idempotencyKey;
    if (!key) throw new Error("Missing idempotency key");
    const existing = this.publications.get(key);
    if (existing) return existing;
    this.creates += 1;
    const publication: Publication = {
      schema: "nightshift-proof/publication-v1",
      kind: "draft_pull_request",
      idempotencyKey: key,
      id: "fake-pr-1",
      url: "https://fake.invalid/pulls/1",
      draft: true,
      receiptKind: "TEST_FAKE",
    };
    this.publications.set(key, publication);
    return publication;
  }
}

export function fakeAdapters(options: {
  candidate: WorkItem;
  exitCode?: number;
  allow?: boolean;
  publisher?: FakePublisher;
}) {
  return {
    scout: new FakeScout(options.candidate),
    policy: new FakePolicy(options.allow ?? true),
    planner: new FakePlanner(),
    repair: new FakeRepair(),
    verifier: new FakeVerifier(options.exitCode ?? 0),
    publisher: options.publisher ?? new FakePublisher(),
  } satisfies WalkingAdapters;
}
