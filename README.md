# NightShift Proof

> Autonomous repository maintenance with receipts.

**Status:** Phase 4 complete — 54 tests pass; live SonarQube discovery found 19 real issues with 4 allowed and 15 denied; [draft PR #1](https://github.com/Puneethnitc/nightshift-target-morgan/pull/1) has a real Tirion patch, exact-head SonarQube gate **OK**, fresh-worktree `PROCESS` receipts for locked install/tests/lint, and an independent read-only PR verifier. The idempotent GitHub draft-PR publisher is implemented and tested with side-effect intent, remote branch/PR reconciliation, deterministic markers, token redaction, and no merge/base-branch push. The PR remains unmerged. Production workflow/CLI wiring, explicit Omega agent roles, crash hardening, and the six-hour run are still pending.

NightShift Proof is a focused entry for the WeMakeDevs Night Shift hackathon. An Omega agent crew reads real SonarQube Cloud issues, selects only low-risk work, delegates each fix to Tirion's headless coding agent in an isolated Git worktree, independently verifies the result, and opens a draft pull request only when every release gate passes.

The project is not “an LLM fixes bugs all night.” It is a **trust system for unattended coding agents**.

## The innovation: proof-carrying pull requests

Every candidate change carries a machine-checkable evidence bundle linking:

`SonarQube issue -> work order -> Tirion session -> exact diff -> executed checks -> SonarQube analysis/gate -> draft PR`

A local hash-linked event ledger makes the run timeline tamper-evident. The morning report is generated exclusively from recorded events and artifacts; the reporting agent cannot turn a failed or unverified job into a claimed success. “Proof” here means reproducible evidence, **not a formal proof of program correctness**.

Three rules define the product:

1. **No executed evidence, no PR.**
2. **Uncertain work is quarantined for a human, never presented as a win.**
3. **A crash may repeat an in-flight attempt, but must never repeat completed work or create a duplicate PR.**

## Why this fits Night Shift

- **Tirion + SonarQube:** Tirion performs the code changes; SonarQube both supplies the work and independently verifies the result.
- **Omega:** clearly scoped agents hand structured work to one another; supervised Tirion CLI sessions, durable checkpoints, scheduled runs, traces, and crash resume are first-class features.
- **Deep integration:** Omega agents act on SonarQube findings and invoke Tirion as a governed worker. Nothing is published until tests, diff policy, and the SonarQube quality gate pass.
- **Real-world trust:** bounded blast radius, no direct pushes to `main`, draft PRs only, honest failure reporting, redacted logs, budgets, and an auditable recovery trail.
- **Demoable innovation:** kill the process during a real repair, resume without repeating completed stages, reject an unsafe negative-control patch, and inspect the resulting evidence timeline.

## Workflow

```text
SonarQube issues
      |
      v
[Scout] -- candidates --> [Policy gate] -- safe work --> [Planner]
                                                        |
                                                        v
                                              [Repair supervisor]
                                                        |
                                                headless Tirion
                                                in Git worktree
                                                        |
                                                        v
                                                  [Verifier]
                                           tests + diff policy + gate
                                                        |
                                             pass       |       fail
                                              |         |         |
                                              v         v         v
                                        [Publisher]  retry   [Needs human]
                                              |
                                              v
                                        draft PR + receipt
                                              |
                                              v
                                   evidence-only morning report
```

## Documentation map

| Document | Purpose |
| --- | --- |
| [Winning strategy](docs/01_WINNING_STRATEGY.md) | Requirement analysis, scorecard mapping, innovation, and scope cuts |
| [Product specification](docs/02_PRODUCT_SPEC.md) | User journeys, functional requirements, policies, and acceptance criteria |
| [Architecture](docs/03_ARCHITECTURE.md) | Agent graph, durable state, integrations, security, evidence schema, and repository design |
| [Build plan](docs/04_BUILD_PLAN.md) | Five-day execution sequence, milestones, and cut line |
| [Evidence and test plan](docs/05_EVIDENCE_AND_TEST_PLAN.md) | Test matrix, six-hour run protocol, crash proof, and submission evidence |
| [Demo and story](docs/06_DEMO_AND_STORY.md) | Three-minute demo, morning report, and social post plan |
| [Submission checklist](docs/07_SUBMISSION_CHECKLIST.md) | Compliance and final release checklist |
| [Architecture red-team review](docs/08_ARCHITECTURE_REVIEW.md) | Attack scenarios, precise claims, and design corrections |
| [Tirion build runbook](prompts/TIRION_BUILD_PROMPT.md) | Phased instructions for implementing the project with Tirion |

## Scope discipline

The submission requires one excellent vertical slice, not a platform:

- **In scope:** one repository chore, one target repository at a time, one repair at a time, low-risk SonarQube rules, draft PRs, Markdown evidence report, deterministic gates, six-hour unattended run, and crash recovery.
- **After the vertical slice works:** a local HTML timeline and optional Slack/Discord delivery.
- **Explicitly cut unless everything else is complete:** multi-repo fleets, automatic merging, arbitrary vulnerability remediation, Kubernetes infrastructure, vector databases, blockchain, mobile apps, voice reports, and broad “fix any issue” claims.

## Target selection

The headline run must operate on a real repository the team is allowed to modify: preferably a small active open-source fork or a meaningful personal project with tests and genuine SonarQube findings. A separate deterministic fixture may be used for automated tests and negative controls, but it must not be used to fabricate the six-hour result.

The orchestrator itself must contain substantial production-quality TypeScript and tests. Its public `main` branch must pass the event-assigned SonarQube quality gate without weakening that gate.

## Compliance and tooling

The implementation must be driven primarily through **Tirion**, with agents running on **Omega**. This workspace currently contains planning documents only. Record tool usage honestly in the final README, retain meaningful Tirion-assisted commit history, and disclose any other coding assistance used.

Do not commit credentials, raw unredacted worker transcripts, employer code, or private data. Do not fake logs, stage a fake recovery, recycle an old project, or claim checks that were not executed.

## Quickstart

Prerequisites: Node.js 22.18+, Git, Tirion, Omega 1.5.x, a model provider, GitHub CLI, and SonarQube Cloud for live phases.

```bash
npm ci --ignore-scripts
npm run check
```

The current suite runs the real Omega engine with explicitly labeled fake external adapters. It does not require credentials and is not presented as live repair evidence. See the [build plan](docs/04_BUILD_PLAN.md) for upcoming live-integration milestones and [tool feedback](docs/TOOL_FEEDBACK.md) for actual implementation evidence.

The selected live target candidate is [Puneethnitc/nightshift-target-morgan](https://github.com/Puneethnitc/nightshift-target-morgan), an MIT-licensed Express Morgan fork with 101 passing tests. The initial policy lane is restricted to four genuine `javascript:S7773` findings in `test/morgan.js`; other rule classes remain denied.
