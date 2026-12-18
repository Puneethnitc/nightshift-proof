# Five-day build plan

Current planning date: **December 18, 2026**. Submission deadline: **December 23, 2026, 11:59 PM IST**.

The goal is a stable vertical slice by December 20, not a feature-complete platform on December 23.

## Operating rules

- Use **Tirion as the primary implementation tool**. Work in small reviewed commits with useful messages.
- Follow the phased [Tirion build runbook](../prompts/TIRION_BUILD_PROMPT.md), not one giant code-generation prompt.
- Run tests after every phase. Do not build the next adapter on a broken skeleton.
- Keep a decision/feedback log while Tirion and Omega issues are fresh.
- Commit only sanitized artifacts. Never commit `.env`, tokens, raw transcripts, or worktrees.
- No deadline-day feature work. December 23 is buffer and submission only.

## Phase 0 — environment and evidence foundation (Dec 18, 2–3 hours)

### Actions

1. Register every team member and confirm one team.
2. Install Tirion; complete provider sign-in/API configuration; run a trivial prompt and one headless prompt.
3. Verify Node >=22.18 and install Omega CLI/packages. Record actual versions.
4. Create new public orchestrator repo with Apache-2.0 license and new SonarQube Cloud project during the hackathon.
5. Select the real target repo using the strategy checklist; configure its own analysis and verify tests locally.
6. Spike candidate branch versus PR-based SonarQube analysis and exact-head gate lookup; record which publication ordering is real.
7. Star Omega before the deadline; keep Discord/help links available.
8. Establish GitHub Actions test + SonarQube scan on `main` with the event gate unchanged.

### Exit gate

- Tirion interactive and headless modes both work.
- Omega keyless example works; live provider smoke test works within budget.
- `main` has a real CI + quality-gate result.
- Target tests run and genuine SonarQube issues are visible.
- No production/private repository selected.

## Phase 1 — walking skeleton with fake adapters (Dec 18–19, 4–6 hours)

Implement through Tirion:

- TypeScript project, strict config, test runner, lint/format, env validation.
- Domain schemas and IDs.
- Omega workflow with Scout/Planner/Repair/Verify/Publish/Report boundaries.
- Atomic checkpoint saver and resume runner, plus a single-writer lease.
- In-memory/filesystem fake SonarQube, worker, and publisher adapters.
- JSONL evidence ledger and deterministic Markdown report.
- One simulated work item solely for automated tests.

### Exit gate

`npm test` proves:

- A passing fake candidate flows through all gates to one fake draft PR.
- A failed check cannot publish.
- A crash after a completed node resumes at the next node.
- A repeated publish call returns the same fake PR identity.
- The report includes a failed/quarantined item.

This is test scaffolding, not submission evidence of a real run.

## Phase 2 — real Tirion worker and patch verification (Dec 19, 4–6 hours)

- Supervised headless Tirion profile in a clean worktree.
- Bounded task prompt, environment, timeout, model requests, and permissions.
- Result JSON/session capture and redaction.
- Git diff capture, path and line budgets, immutable candidate commit and SHA binding.
- Real process runner with structured check receipts in a fresh verification worktree.
- First real low-risk issue fix on the selected target.

### Exit gate

- Tirion visibly creates a minimal patch.
- Deliberate negative-control edits to forbidden paths are rejected.
- Failing tests block publication.
- Interrupted Tirion attempt is classified/reconciled without assuming a clean tree.
- Real session and diff artifacts support the demo.

## Phase 3 — real SonarQube and GitHub loop (Dec 19–20, 4–6 hours)

- SonarQube issue/rule client, exact candidate analysis lookup, gate polling.
- Issue-resolution verification.
- GitHub branch/push/draft-PR adapter with deterministic identity and reconciliation.
- Evidence manifest validation and PR body rendering.
- End-to-end real draft PR with checks and source links.

### Exit gate

- One real issue produces one verified draft PR.
- Re-running the same work item does not create a duplicate branch/PR.
- An old `OK` gate cannot be attached to a new candidate SHA.
- The orchestrator's own `main` quality gate remains green.

## Phase 4 — hardening and recovery proof (Dec 20, 3–5 hours)

- Automated child-process `SIGKILL` tests at worker and publication boundaries.
- Crash/restart recovery documentation and visible timeline.
- Secret/path/redaction tests, timeouts, API backoff, budget caps.
- Doctor command and fresh-clone setup instructions.
- Full unit/integration suite and SonarQube fixes in the orchestrator itself.

### Feature freeze gate

Proceed to the six-hour run only if:

- The real vertical slice succeeds twice without manual code edits.
- Recovery tests pass.
- No P0 bug is open.
- Logs are public-safe.
- Expected model spend is affordable for six hours.

If not ready, fix P0 only. Do not add HTML or Slack.

## Phase 5 — final six-hour unattended run (Start Dec 20 or early Dec 21)

Use the protocol in [Evidence and test plan](05_EVIDENCE_AND_TEST_PLAN.md).

- Start a new run ID and continuous terminal/session recording where practical.
- Do not answer agent questions, edit files, restart for convenience, or alter policy mid-run.
- Let idle periods remain idle; heartbeat without model calls.
- Allow the process to end naturally after at least six continuous hours.
- Verify logs, ledger, artifacts, PRs, failures, and report immediately afterward.
- If disqualified by an intervention or crash, document it and repeat early enough; never splice logs.

### Exit gate

- Start/end and monotonic duration prove >=6 hours.
- Zero human interventions.
- All claimed work has real evidence.
- Report includes failures, skipped work, recoveries, and limitations.

## Phase 6 — polish, demo, and submission (Dec 21–22)

1. Generate final Markdown report; add static HTML timeline only if P0 is complete.
2. Record demo segments using actual artifacts; target 2:35–2:45, hard maximum 3:00.
3. Finish README quickstart, architecture, policy, limitations, tool disclosure, and evidence links.
4. Run clean-clone reproduction and full CI on a second environment if available.
5. Complete Tirion/Omega feedback with actionable details.
6. Publish X and LinkedIn posts with required tags before the deadline; save URLs.
7. Create submission draft and verify every link while logged out.

## Phase 7 — deadline buffer (Dec 23)

- Re-run tests and verify orchestrator `main` quality gate.
- Check video duration, sound, legibility, and all required scenes.
- Confirm repo license, no secrets, six-hour evidence, feedback form, and social links.
- Submit several hours before 11:59 PM IST.
- Save confirmation screenshots/IDs.

## Daily cut line

At the end of each day, classify work:

- **P0 bug:** fix immediately.
- **P1 improvement:** schedule only if all P0 exit gates pass.
- **P2 idea:** record in `docs/FUTURE.md` and stop thinking about it.

## Contingency plan

| Problem | Response |
| --- | --- |
| Tirion cannot reliably fix multiple rule types | Reduce to one rule type with an excellent verified loop |
| SonarQube candidate analysis is flaky | Use owned repo + deterministic CI PR analysis; keep exact analysis evidence |
| Target has no suitable issues | Switch target early; do not manufacture fake successes |
| HTML report slips | Submit polished Markdown; visuals are optional |
| Crash recovery bug appears late | Disable autonomous publication and show verified evidence/quarantine path; fix P0 before run |
| Six-hour run fails | Preserve honest failed log, diagnose, repeat with time buffer |
| Model cost too high | Cheaper/local model, fewer candidates, deterministic planning, longer idle intervals |

## Minimum credible final submission

If time collapses, the cut-down version still has: one real SonarQube issue, one real Tirion repair, one Omega checkpointed workflow, deterministic tests/gate, one crash/resume proof, one draft PR, a six-hour honest watch log, and an evidence-only Markdown report. That is stronger than a broad unfinished dashboard.
