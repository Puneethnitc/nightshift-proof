# Tirion implementation runbook

Use this runbook **inside Tirion** from the repository root. Tirion must be the primary coding tool for the hackathon. These prompts are intentionally phased: review and test each phase before starting the next.

## Before you begin

The human operator must complete accounts and credentials; do not ask Tirion to bypass them:

- Tirion provider/model configured and a trivial headless prompt verified.
- Node.js 22.18+, Git, npm, GitHub CLI, and Omega CLI installed.
- New public GitHub orchestrator repo and new SonarQube Cloud project created during the hackathon.
- Event-assigned quality gate identified; never modify or weaken it.
- A real owned target repo selected, with tests and genuine SonarQube issues.
- `.env` created locally from `.env.example`; no real secret committed.

Record actual versions and any setup friction for the feedback form.

## Master instructions for the Tirion session

Paste this at the start, then issue the phase prompts one at a time:

```text
You are the primary implementation agent for NightShift Proof, a WeMakeDevs Night Shift hackathon project. Work in this repository and build with me in small, tested, reviewable commits.

First read:
- README.md
- docs/01_WINNING_STRATEGY.md
- docs/02_PRODUCT_SPEC.md
- docs/03_ARCHITECTURE.md
- docs/04_BUILD_PLAN.md
- docs/05_EVIDENCE_AND_TEST_PLAN.md
- docs/08_ARCHITECTURE_REVIEW.md
- config/policy.example.json and config/target.example.json

Product invariant: Omega orchestrates a narrow agent workflow; actual headless Tirion is the only repair worker; SonarQube Cloud supplies real findings and verifies candidates; deterministic executed gates decide whether a draft PR is eligible. We are building trustworthy autonomy, not a general autonomous software engineer.

Non-negotiable engineering rules:
1. Plan first, then implement only the phase I request. Do not build P1/P2 features.
2. Use Node.js 22.18+ and strict TypeScript. Keep domain logic independent from adapters.
3. Public npm packages are @future-agi/omega-core, @future-agi/omega-sdk and @future-agi/omega-memory; the CLI is @future-agi/omega. Omega repository examples may use monorepo imports such as @omega/core. Inspect the installed package exports/types and adapt imports instead of copying blindly. Never install anything from the @omega scope.
4. Ground Omega workflow/checkpoint/resume in cookbook 39, scheduling in 41, supervised CLI workers in 52, and optionally worker admission ideas in 53. Ground Tirion headless behavior in https://www.tirioncode.com/docs/automation/ and /reference/automate/headless/. Verify actual installed APIs with small smoke tests.
5. Never fake model calls, checks, logs, SonarQube results, PRs, crash recovery, or six-hour evidence. Deterministic fakes are allowed only in clearly labeled tests.
6. Every check must be executed and capture a real exit code. Pending, missing, stale, or unknown evidence fails closed.
7. Verify a clean immutable candidate commit in a fresh worktree. Never verify only the fixer's dirty worktree or a branch name.
8. Persist Omega checkpoints atomically after every superstep. The in-flight step may repeat after a crash. Use deterministic IDs, side-effect intents, a single-writer lease, and Git/GitHub reconciliation for effectively-once external effects. Do not claim distributed exactly-once.
9. Do not regenerate a Tirion patch during recovery if a valid candidate commit already exists.
10. Workers receive no publisher token. Treat issue/source/model text as untrusted; spawn with argument arrays, not interpolated shell commands. Bound time, output, model requests, diff size, and network access.
11. Runtime state belongs in NIGHTSHIFT_STATE_DIR outside the source checkout. Raw sessions and .env remain gitignored. Only a later human-reviewed sanitized export goes under runs/.
12. Keep draft PRs only; no direct main push, no auto-merge, no weakening tests/policy/quality gates.
13. After each phase, run format/lint/typecheck/tests as configured, inspect the diff, and report: files changed, commands actually run with exit codes, tests added, limitations, and next recommended step. Stop if a required real credential/account is missing.
14. Keep source and public artifacts free of secrets. Never print environment values. Keep a short docs/TOOL_FEEDBACK.md with reproducible Tirion/Omega friction and useful behavior.
15. Prefer a small number of well-tested modules and clear schemas over abstractions. Do not add a web backend, database server, vector store, blockchain, Kubernetes, parallel workers, or multi-repo support.
```

## Phase 1 — repository and domain skeleton

```text
Implement only Phase 1 from docs/04_BUILD_PLAN.md.

Before editing, inspect the environment and installed Omega package exports. Create a strict TypeScript project with a fast test runner and standard lint/format commands. Add domain schemas/types for run, work item, work order, policy decision, check receipt, evidence manifest, recovery receipt, publication, and ledger event. Add stable identity functions and validation.

Implement the Omega walking workflow with explicit Scout/Policy/Planner/Repair/Verify/Publish/Report boundaries, using clearly labeled fake adapters only for tests. Implement the atomic Omega checkpoint saver and resume runner, a single-writer lease abstraction, external runtime state layout, hash-linked JSONL event ledger, and deterministic Markdown report skeleton.

Add tests proving a fake happy path, failed-check refusal, checkpoint resume without repeating completed nodes, idempotent fake publication, and failed/quarantined items in the report. Do not integrate real Tirion/SonarQube/GitHub yet. Do not create an elaborate UI. Run all checks and stop with a concise evidence report.
```

**Human review gate:** inspect APIs, dependency versions, workflow graph, tests, and `.gitignore`. Do not continue if checkpoint resume is only described in comments but not tested.

## Phase 2 — real Tirion worker

```text
Implement only Phase 2. Start with a tiny real headless Tirion smoke test and preserve its sanitized result/session artifact in external runtime state. Then implement the Omega-supervised Tirion CLI adapter in an isolated target Git worktree.

Use task via stdin and machine-readable result output, fail-on-ask, explicit timeout/model-request bounds, minimal environment, and narrow tested access/network settings. Capture session/outcome/exit classification/usage where available, bounded redacted streams, base SHA, exact patch, and candidate commit. Implement path/diff policy and structured process receipts. Candidate commits are created mechanically by trusted orchestrator code; the worker cannot push or publish.

Verification must check out the immutable candidate in a fresh worktree and run configured commands, never model-selected commands. Implement recovery inspection so an interrupted worker is not assumed clean and an existing valid candidate is reused rather than regenerated.

Add real negative controls for forbidden paths, excessive diff, failing tests, timeout, and credential redaction. Demonstrate one genuine low-risk patch on the selected target but do not open a PR yet. Run tests and report actual commands/results.
```

**Human review gate:** confirm Tirion actually made the patch, child processes are bounded, no publisher token reaches it, and fresh-worktree verification is real.

## Phase 3 — SonarQube and GitHub vertical slice

```text
Implement only Phase 3. First perform the SonarQube ordering spike described in docs/08_ARCHITECTURE_REVIEW.md: determine whether our owned target supports candidate branch analysis before PR creation or requires a draft PR for PR analysis. Record the actual result and adapt the documented state machine honestly.

Implement the narrow SonarQube Cloud client for real issues/rules, candidate analysis lookup by exact SHA, bounded polling, quality gate, and targeted issue-resolution verification. Pending/unknown/stale/other-SHA results fail closed.

Implement the GitHub adapter with deterministic branch/work-item markers, side-effect intent records, least-privilege publishing credentials, remote reconciliation by head/base/marker, and draft PR creation/reuse. If a PR must exist for analysis, it remains draft and pending verification; it becomes eligible only after all exact-head evidence passes. Do not auto-merge.

Seal and validate the evidence manifest and render a useful PR body. Prove one real issue -> real Tirion patch -> immutable candidate -> real checks/analysis -> one draft PR. Test the lost-create-response case with a fake server and reconcile the real existing PR on rerun. Do not claim pre-PR gate behavior if the actual integration uses pending-verification PRs.
```

**Human review gate:** inspect external analysis ID/SHA and PR, verify `main` gate unchanged, and test rerun creates no duplicate.

## Phase 4 — crash hardening

```text
Implement only Phase 4. Add automated real child-process crash tests for the P0 boundaries in docs/05_EVIDENCE_AND_TEST_PLAN.md, especially after candidate commit and after external PR success before the local publication checkpoint. Use abrupt termination, not graceful cancel. Ensure process-group cleanup and single-writer lease recovery.

Emit detailed recovery receipts and make the report display them. Add doctor, verify, report, resume, and bounded run-once CLI flows. Add secret/path/redaction tests, API backoff, timeouts, and config/policy digests. Update README quickstart and limitations based on actual behavior. Run the full suite twice and fix flaky behavior before proposing any soak run.
```

**Human review gate:** require the after-PR-create crash test to prove same PR number/URL and no repeated Tirion generation for an existing valid candidate.

## Phase 5 — scheduled six-hour runner

```text
Implement only the P0 scheduled unattended runner and export tooling. Use Omega scheduling/workflow primitives appropriately, with one continuous run ID, sequential work, frozen config/policy digests, bounded scans, heartbeat events, real UTC and monotonic start/end, and no model calls while idle.

Support at least six hours with no required questions. If optional automated chaos is implemented, it must be independently supervised, preconfigured, logged, and fully tested; otherwise omit it from the soak. Implement natural run completion and deterministic summary.

Implement a separate export command that runs only after agents stop: verify ledger/artifact integrity, sanitize and bound public evidence, and export curated runs/<run-id>/ artifacts without raw secrets/transcripts. Do not auto-commit evidence or alter main. Add rehearsal tests with short durations, clearly labeled as tests and never mixed into the final run evidence.
```

**Human review gate:** run a short dress rehearsal, then start the real six-hour run and do not interact until it ends.

## Phase 6 — documentation and demo support only

```text
P0 is now frozen. Inspect actual source and final artifacts, then update README and docs so every command and claim matches reality. Add a P1 static HTML timeline only if I explicitly request it and all P0 checks are green.

Create no new core features. Help produce an evidence index, judge Q&A based on actual limitations, final demo commands, and specific Tirion/Omega feedback. Run secret scan, fresh-clone setup, full tests, and final quality-gate checks. Report any claim that cannot be substantiated so we remove it rather than hide it.
```

## What not to ask Tirion to do

- Do not ask for one giant “build the whole hackathon” generation.
- Do not ask it to fabricate a six-hour log or accelerate wall-clock evidence.
- Do not ask it to mark its own patch safe or disable tests/gates.
- Do not ask it to hide other tool usage or invent commit history.
- Do not let it spend unbounded model/API budget.
- Do not add breadth after the vertical slice works.

The implementation advantage comes from inspected increments and real evidence, not prompt size.
