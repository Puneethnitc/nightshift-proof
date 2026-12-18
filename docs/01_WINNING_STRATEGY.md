# Winning strategy

## 1. What the hackathon is really asking

The visible task is “automate a boring developer chore overnight.” The harder task in the brief is: **why should a team trust changes produced while nobody was watching?**

NightShift Proof therefore optimizes for trustworthy autonomy rather than the number of issues fixed. A single verified, recoverable, evidence-backed fix is more valuable than ten unverifiable changes.

### Non-negotiable qualification gates

| Requirement | Release-blocking evidence |
| --- | --- |
| Project created during Dec 17–23 hackathon | New public repo and new SonarQube Cloud project; honest commit history |
| Built primarily with Tirion | Tirion-assisted commits, headless session artifacts, demo segment, README disclosure |
| Agents run on Omega | Versioned dependency, workflow/team traces, checkpoint files, durable sessions |
| Public repo with open-source license and README | Apache-2.0 license; architecture, setup, safety, and reproduction instructions |
| No secrets committed | Secret scan, `.env.example`, redacted public artifacts, clean Git history |
| Event quality gate passes on `main` | SonarQube Cloud link and screenshot/API result; gate unchanged |
| At least six hours unattended | Continuous timestamped log with start/end, real activity, heartbeats, and summary |
| Pull-the-plug recovery | Real `SIGKILL` during work; resume from persisted checkpoint; no repeated completed stage |
| Demo at most three minutes | Rehearsed video showing Tirion, Omega agents, recovery, verification, and report |
| Feedback form | Specific Tirion and Omega feedback with reproduction details |
| Solo/team rules followed | All members registered; maximum four; no employer code/data/secrets |

A feature is irrelevant if any qualification gate fails.

## 2. Scorecard-to-design map

| Points | Judge's concern | Deliberate design response | Proof to show |
| --- | --- | --- | --- |
| 25 — Tirion and SonarQube | Real use, visible issue resolution, real code | Tirion is the only repair worker; SonarQube is both input and release authority; meaningful orchestrator code and tests | Headless result JSON/session ID, issue before/after, diff, real analysis ID and gate result |
| 25 — Omega | Clear roles, handoffs, durable progress, long run | Typed work orders; Scout, Planner, Repair Supervisor, Verifier, Publisher, Reporter; `AgentWorkflowRunner`; atomic checkpoint saver; supervised CLI worker | Omega trace, checkpoint history, agent/tool events, six-hour log, crash/resume test |
| 20 — tools together | Tools form one closed loop | SonarQube issue -> Tirion patch -> executed checks -> SonarQube gate -> evidence-backed draft PR | One clickable end-to-end receipt per PR |
| 20 — real team trust | Useful chore and safe operation | Risk allowlist, worktree isolation, diff budget, no auto-merge, no direct `main` push, secrets redaction, idempotent side effects, honest report | Policy rejection test, draft PR, failure/quarantine examples, reproduction commands |
| 10 — demo | Clear story in <=3 minutes | Open with crash/recovery outcome, then one vertical slice and morning report | 2:35–2:45 target video, large fonts, captions, no dead air |

## 3. Why this can stand out

Many entries will automate issue triage, dependency updates, or documentation. NightShift Proof focuses on a sharper, defensible invention:

### Proof-carrying pull requests (PCPR)

A PCPR is a draft PR plus a versioned evidence manifest. The publisher consumes the manifest, not an agent's prose. Missing, stale, mismatched, or failed evidence blocks publication.

### Evidence-only reporting

The Reporter receives structured ledger records and artifact links, not permission to inspect and reinterpret everything. Counts and statuses are computed deterministically. An LLM may phrase a summary, but cannot introduce claims absent from the evidence.

### Trust is tested with negative controls

The test suite proves the system refuses unsafe work: forbidden file changes, excessive diff size, failing tests, stale base SHA, missing SonarQube analysis, issue mismatch, and duplicate publication. This is stronger than a happy-path demo.

### Recovery includes external side effects

Omega checkpoints prevent completed workflow nodes from repeating. Deterministic work-item and branch IDs plus pre-publish reconciliation handle the uncertain in-flight step that Omega may repeat. This distinction is explicitly documented and tested.

### Tamper-evident, not overclaimed

Each ledger event includes the previous event hash and its own canonical-content hash. This helps detect local modification. It is not described as a blockchain, remote attestation, signature, or formal correctness proof.

## 4. Focused product scope

### Core chore

Remediate a narrow allowlist of real SonarQube reliability/maintainability issues in a real test-covered repository.

### Core vertical slice

1. Fetch unresolved issues and rule metadata from SonarQube Cloud.
2. Deterministically reject issues outside policy.
3. Planner creates a typed work order with acceptance criteria.
4. Repair Supervisor invokes headless Tirion in a fresh worktree.
5. Capture the exact patch and Tirion result/session evidence.
6. Re-run baseline/candidate checks and enforce diff policy.
7. Commit/capture the candidate and verify it from a fresh worktree at the exact SHA.
8. Trigger and await SonarQube analysis for that candidate. Use pre-PR branch analysis if supported; if PR analysis is required, a draft remains pending verification until its exact-head gate passes.
9. Confirm the targeted issue is resolved and no gate regression occurred.
10. Publish/reconcile one eligible draft PR with its evidence manifest; never auto-merge.
11. Generate the morning report from the ledger.
12. Save checkpoints after every workflow superstep and resume after process death.

### P0 — must ship

- One target repository, sequential processing, at most two attempts per work item.
- Typed TypeScript domain models and adapter interfaces.
- Real Tirion, Omega, SonarQube Cloud, GitHub integration.
- Deterministic policy and release gates.
- Atomic checkpoints, idempotent publisher, JSONL run log, evidence manifest.
- Unit/integration tests plus real crash test and negative controls.
- Six-hour run, Markdown morning report, <=3-minute video, complete submission.

### P1 — only after P0 is stable

- Static local HTML timeline with filtering and clickable receipts.
- Optional Slack/Discord morning report via webhook.
- Additional safe rule mappings backed by tests.

### P2 — cut

- Parallel repairs, multi-repo support, auto-merge, arbitrary issue types.
- Vector memory, custom web backend, Kubernetes, blockchain, voice/comic output.
- Large dashboards or animations that do not improve verification.

## 5. Target repository strategy

Prefer, in order:

1. A meaningful personal repository with tests and existing SonarQube issues.
2. A small active permissively licensed open-source project forked into the participant's account, with a documented reproducible target setup.
3. A realistic sample application only as a fallback for deterministic integration tests.

Selection checklist:

- The participant is authorized to modify it; no employer content.
- Real application logic and tests, not a nearly empty repo.
- Setup and tests complete in a few minutes.
- SonarQube finds several genuine issues in the agreed low-risk allowlist.
- Fixes have small, independently verifiable diffs.
- No production deployment, customer data, or live incident system.
- The orchestrator and target have separate SonarQube projects and clear roles.

Do not manufacture failures, hand-edit run logs, or precompute a fix and pretend Tirion produced it during the run.

## 6. Risk-based scope selection

The policy engine starts deny-by-default. Initially allow only rule mappings with a tested, mechanical remediation pattern and low blast radius. Each mapping declares permitted path patterns, verification commands, maximum changed files/lines, and whether a regression test is required.

Never autonomously touch authentication, authorization, cryptography, secrets, CI workflows, deployment configuration, database migrations, dependency lockfiles, or production infrastructure in the MVP.

## 7. Success measures

Use honest engineering metrics, not vanity counts:

- Percentage of published PRs whose evidence hashes match their exact diff and SHA.
- Number of duplicate PRs after recovery (target: zero).
- Number of completed stages repeated after recovery (target: zero).
- Number of unsafe negative-control patches published (target: zero).
- Number of failed/quarantined jobs accurately included in the report (target: all).
- Human interventions during the final six-hour run (target: zero).
- Quality gate on orchestrator `main` (required: pass).

No claim such as “100% correct fixes” is acceptable without sufficient evidence.

## 8. What not to sacrifice

When time gets tight, cut visual polish and extra integrations before cutting:

1. Real crash recovery and idempotency tests.
2. The six-hour uninterrupted run.
3. SonarQube gate on `main`.
4. Real Tirion usage and evidence.
5. Negative release-gate tests.
6. Honest documentation and feedback.

The winning asset is a small system whose claims survive inspection.
