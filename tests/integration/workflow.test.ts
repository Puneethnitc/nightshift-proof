import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { WORKFLOW_NODES } from "../../src/workflow/context.js";
import { NightShiftOmegaRunner } from "../../src/workflow/runner.js";
import { fakeAdapters, FakePublisher } from "../fakes/adapters.js";
import { item, run } from "../fixtures/domain.js";

async function stateDir(t: TestContext): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "nightshift-omega-test-"));
  t.after(async () => rm(path, { recursive: true, force: true }));
  return path;
}

test("fake happy path crosses every Omega boundary to one draft PR", async (t) => {
  const adapters = fakeAdapters({ candidate: item() });
  const result = await new NightShiftOmegaRunner({
    stateDir: await stateDir(t),
    run: run(),
    adapters,
  }).run();
  assert.equal(result.omega.status, "succeeded");
  assert.equal(result.context.item?.status, "PUBLISHED");
  assert.equal(result.context.item?.publication?.id, "fake-pr-1");
  assert.equal(result.context.item?.publication?.draft, true);
  assert.equal(adapters.publisher.calls, 1);
  assert.deepEqual(
    result.omega.steps
      .map((step) => step.nodeId)
      .filter((id) => WORKFLOW_NODES.includes(id as never)),
    WORKFLOW_NODES,
  );
  assert.match(
    result.context.report ?? "",
    /TEST ONLY: fake draft PR reconciled/,
  );
});

test("a failed check refuses publication", async (t) => {
  const adapters = fakeAdapters({ candidate: item(), exitCode: 1 });
  const result = await new NightShiftOmegaRunner({
    stateDir: await stateDir(t),
    run: run(),
    adapters,
  }).run();
  assert.equal(result.omega.status, "succeeded");
  assert.equal(result.context.item?.status, "FAILED");
  assert.equal(adapters.publisher.calls, 0);
  assert.match(result.context.report ?? "", /FAILED/);
  assert.match(result.context.report ?? "", /Check refused publication/);
});

test("real Omega resume after a durable Repair checkpoint does not repeat completed nodes", async (t) => {
  const dir = await stateDir(t);
  const adapters = fakeAdapters({ candidate: item() });
  const crashed = new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters,
    crashAfterNode: "Repair",
  });
  await assert.rejects(crashed.run(), /Injected crash after Repair checkpoint/);
  assert.equal(adapters.repair.calls, 1);
  assert.equal(adapters.verifier.calls, 0);

  const resumed = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters,
  }).resume();
  assert.equal(resumed.omega.status, "succeeded");
  assert.equal(resumed.context.item?.status, "PUBLISHED");
  assert.equal(adapters.scout.calls, 1);
  assert.equal(adapters.policy.calls, 1);
  assert.equal(adapters.planner.calls, 1);
  assert.equal(adapters.repair.calls, 1);
  assert.equal(adapters.verifier.calls, 1);
  assert.equal(adapters.publisher.calls, 1);
  assert.equal(resumed.context.item?.candidateSha, "b".repeat(40));
  assert.match(
    resumed.context.report ?? "",
    /Recovery timeline[\s\S]*Resume Verify/,
  );
  const checkpoint = JSON.parse(
    await readFile(
      join(dir, "runs/night-test/checkpoints/latest.json"),
      "utf8",
    ),
  ) as { checkpoint: { completedNodeIds: string[] } };
  assert.ok(checkpoint.checkpoint.completedNodeIds.includes("Report"));
});

test("repeated publication reconciles the same fake draft PR", async (t) => {
  const publisher = new FakePublisher();
  const dir = await stateDir(t);
  const first = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: fakeAdapters({ candidate: item(), publisher }),
  }).run();
  const second = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: fakeAdapters({ candidate: item(), publisher }),
  }).run();
  assert.deepEqual(
    first.context.item?.publication,
    second.context.item?.publication,
  );
  assert.equal(publisher.creates, 1);
  assert.equal(publisher.calls, 2);
});

test("deterministic report includes failed and quarantined items", async (t) => {
  const dir = await stateDir(t);
  const failed = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: fakeAdapters({ candidate: item("AX-FAIL"), exitCode: 1 }),
  }).run();
  const quarantined = await new NightShiftOmegaRunner({
    stateDir: dir,
    run: run(),
    adapters: fakeAdapters({ candidate: item("AX-QUARANTINE"), allow: false }),
  }).run();
  assert.match(failed.context.report ?? "", /AX-FAIL|FAILED/);
  assert.match(quarantined.context.report ?? "", /FAILED/);
  assert.match(quarantined.context.report ?? "", /QUARANTINED/);
  assert.match(quarantined.context.report ?? "", /Unknown rule needs a human/);
  const reportPath = join(dir, "runs/night-test/report.md");
  assert.equal(await readFile(reportPath, "utf8"), quarantined.context.report);
});
