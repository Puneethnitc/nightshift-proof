# NightShift Proof

> Autonomous repository maintenance with receipts.

**Status:** Phase 5 production wiring is implemented and verified — **68 tests pass**, including production Omega workflow, publisher pending→verify→Sonar gate→finalize ordering, typed agent handoffs, watch budget enforcement, and real child-process `SIGKILL` crash/recovery tests. Live `doctor` passes against the real target and credentials. [Draft PR #1](https://github.com/Puneethnitc/nightshift-target-morgan/pull/1) from the earlier manually-driven spike remains unmerged and untouched. The six-hour unattended production run has **not** completed yet; this status will be updated only after its real wall-clock completion and sanitized export.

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

## Production commands

```bash
npm ci --ignore-scripts
npm run build
node dist/src/nightshift.js doctor
node dist/src/nightshift.js run --duration-hours 6 --run-id night-20261219-sixhour
node dist/src/nightshift.js verify <run-id>
node dist/src/nightshift.js report <run-id>
node dist/src/nightshift.js export <run-id>
node dist/src/nightshift.js resume <run-id>
```

`.env` is loaded locally and never committed. `doctor` checks configs, target base,
tokens, SonarQube reachability, Tirion, and state-directory separation without printing
secrets. The watch runner scans on its configured interval, renews a single-writer lease,
records heartbeats (liveness only, not work), enforces `maxNewPullRequests`, and resumes
an interrupted attempt from Omega checkpoints with remote-publication reconciliation.

### Production workflow and agent roles

The production graph runs through Omega tools with explicit roles and typed handoffs:

`Scout → Policy → Planner → RepairSupervisor (Tirion) → Publisher (pending draft) → Verifier → SonarVerifier → Publisher (finalize) → Reporter`

- **Pending draft before eligibility:** the publisher pushes the immutable candidate SHA
  to a deterministic `nightshift/...` branch and creates a draft PR without evidence claims.
- **Independent verification:** a fresh detached worktree runs locked install, tests, and
  lint at the candidate SHA; `PROCESS` receipts are hash-bound to the output artifacts.
- **Exact-head SonarQube gate:** waits for PR analysis at the exact candidate SHA with
  quality gate `OK` and Sonar analysis ID; pending/stale/error results fail closed.
- **Targeted issue patch check:** because SonarCloud PR issue queries only expose issues
  introduced or changed by the PR, the gate separately verifies the exact candidate tree
  replaces bare `parseFloat(` with `Number.parseFloat(` on the source issue line. The
  base-branch Sonar issue closes after a human merges the PR; it is not claimed closed
  before merge.
- **Finalize in place:** only after all gates pass is the same draft PR body updated with
  the verified evidence summary. No merge and no push to the base branch are implemented.

### Crash and recovery model

Execution is at-least-once; external effects are reconciled to be effectively-once using
deterministic publication markers, branches, and IDs. If the process is abruptly killed
after PR creation but before a local checkpoint, resume reuses the same marked draft PR
and branch without creating another PR. Interrupted repair worktrees are classified
`INTERRUPTED_WORKTREE` and never silently cleaned or retried. Verification can use a new
unique worktree path after a crash conflict rather than reusing stale paths. The test
suite includes real `SIGKILL` child-process tests (`tests/integration/crash-recovery.test.ts`).

### Limitations and honest scope

- No autonomous merge; all output is a draft PR for human review.
- Passing tests and automated analysis are evidence, not formal correctness proof.
- Model token usage/cost is recorded as `UNKNOWN` unless the provider exposes it.
- Unprivileged user namespaces are restricted on this host, so Omega runs Tirion with
  explicit full network and no shell confinement; the run metadata records this limitation
  and the Tirion worker never receives publisher or SonarQube tokens.
- Local hash-linked ledgers are tamper-evident, not remotely immutable or signed.
- The watch runner is not a cluster scheduler; one lease-guarded supervisor owns a run.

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
