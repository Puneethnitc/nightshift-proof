# NightShift Proof

> Autonomous repository maintenance with receipts.

**Status (2026-12-21): qualifying six-hour run complete.** Run `night-20261221-sixhour-v6` ran continuously from `2026-12-21T07:58:26.885Z` to `2026-12-21T13:58:27.520Z` (6 h 0 m 0.635 s wall time; 21,600,003 ms monotonic), with **zero run interventions, zero restarts, 24 scans completed, 0 scan failures, 359 heartbeats, and 447 ledger events**. It published **one verified draft PR**: [PR #4](https://github.com/Puneethnitc/nightshift-target-morgan/pull/4) at candidate `fe2f32608f8868d57d6071f311f2a92f865cfcf6`; 17 items were quarantined for humans (15 rule-not-allowed, 2 already covered by earlier draft PRs) and 1 was skipped by the new-PR budget. Ledger verification passed (`ok: true`, 3/3 artifacts, head `71642f4ce5927fc3b59ac68585a379054d7f198bbbeb1eb3b7f4ed537d9cbe87`). Curated run export: [`runs/night-20261221-sixhour-v6/`](runs/night-20261221-sixhour-v6/).

The final demo is [`docs/demo/nightshift-proof-demo.mp4`](docs/demo/nightshift-proof-demo.mp4) (**179.4 s**, 1920×1080, 30 fps, H.264/AAC, SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`). It includes the real headless Tirion dashboard build session, the hosted evidence-only morning dashboard at [`https://dontuknow.me/nightshift-proof/`](https://dontuknow.me/nightshift-proof/) (generated from the curated v6 export; copy at [`docs/demo/morning-dashboard.html`](docs/demo/morning-dashboard.html)), and the clearly labeled crash harness. The orchestrator test suite passes **73/73 tests** (`npm run check`). Current `main` CI and orchestrator SonarQube `main` quality-gate results are recorded in [`docs/AGENT_PROGRESS_LOG.md`](docs/AGENT_PROGRESS_LOG.md). No pull request has been merged; PRs #1–#4 are all open drafts.

**Run-history honesty:** v4 was cut off by a host poweroff at 5 h 15 m and v5 completed after a 7 h 45 m host auto-suspend gap; both are retained as supplementary, **non-qualifying** evidence. Only v6 is claimed as the uninterrupted six-hour qualifying run. During v6, no prompts were answered, no code or policy was changed, and no process was restarted. The host charger was briefly disconnected mid-run and reconnected at about `13:11Z` before battery exhaustion; no run process, state, policy, target, or timing was touched, and the run remained continuous. Details are in [`docs/AGENT_PROGRESS_LOG.md`](docs/AGENT_PROGRESS_LOG.md) and [`docs/evidence/v6-run-verification.json`](docs/evidence/v6-run-verification.json).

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

## Qualifying run result (v6)

| Fact | Recorded value |
| --- | --- |
| Run ID | `night-20261221-sixhour-v6` |
| Start / natural end | `2026-12-21T07:58:26.885Z` / `2026-12-21T13:58:27.520Z` |
| Wall / monotonic duration | 21,600,635 ms / 21,600,003 ms (target 21,600 s) |
| Scans / failures | 24 / 0 |
| Heartbeats | 359; max gap 60.099 s (liveness only, not counted as work) |
| Ledger | 447 events, head `71642f4ce5927fc3b59ac68585a379054d7f198bbbeb1eb3b7f4ed537d9cbe87`; `verify ok: true`, 3/3 artifacts |
| Work items | 1 `PUBLISHED`, 17 `NEEDS_HUMAN`, 1 `SKIPPED: NEW_PR_BUDGET_REACHED (1)` |
| Published draft PR | [#4](https://github.com/Puneethnitc/nightshift-target-morgan/pull/4), issue `AaKJ47iBvqd8CN3Eg_tG`, rule `javascript:S7773`, `test/morgan.js:1053` |
| Candidate SHA | `fe2f32608f8868d57d6071f311f2a92f865cfcf6` (1 file, +1/-1) |
| Tirion repair | session `sess_0808df2b1acf5450`, outcome `completed`, exit 0, 17 model steps, served model `qwen/qwen4-35b-a3b`, `sandbox_degraded: true` |
| Independent checks | fresh-worktree `PROCESS` checks `install` / `tests` / `lint` all `PASSED` at candidate SHA |
| SonarQube PR gate | analysis `7347dad7-7af6-41d6-9685-a6efeb23f47c`, analyzed SHA `fe2f32608f8868d57d6071f311f2a92f865cfcf6`, gate `OK`, target issue patch verified |
| Target CI | `Analyze (javascript)`, `verify`, and `CodeQL` all `SUCCESS` |
| Draft state | open, draft, unmerged; human review required |

Supporting curated evidence:

- [`runs/night-20261221-sixhour-v6/`](runs/night-20261221-sixhour-v6/) — public-safe run export (`report.md`, `summary.json`, `watch.json`, `events.jsonl`, `run.json`, `export-manifest.json`; hashes match manifest, secret-pattern scan clean).
- [`docs/evidence/v6-run-verification.json`](docs/evidence/v6-run-verification.json) — completion, verify, item counts, and open-draft-PR snapshot.
- [`docs/evidence/pr4-verification.json`](docs/evidence/pr4-verification.json), [`pr4-tirion-result.json`](docs/evidence/pr4-tirion-result.json), [`pr4-candidate.patch`](docs/evidence/pr4-candidate.patch) — curated PR #4 evidence and sanitized Tirion subset.
- [`docs/evidence/pr3-verification.json`](docs/evidence/pr3-verification.json) and [`runs/night-20261220-sixhour-v5/`](runs/night-20261220-sixhour-v5/) — supplementary, non-qualifying v5/PR #3 evidence.
- [`docs/evidence/v5-host-suspend-incident.md`](docs/evidence/v5-host-suspend-incident.md) — honest disclosure of the v5 host suspend gap.
- [`docs/evidence/dashboard-tirion-session.json`](docs/evidence/dashboard-tirion-session.json) — sanitized evidence for the real headless Tirion dashboard build session (`sess_8d461670cc79a8e4`), its ordered patch timeline, the pre-fix 71/73 result, and the two OpenCode integration fixes that followed.
- [`docs/evidence/tirion-reauthoring.json`](docs/evidence/tirion-reauthoring.json) — sanitized evidence of the 28-file production `src/` re-authoring pass with real headless Tirion sessions, models, outcomes, and diff statistics.
- [`docs/demo/morning-dashboard.html`](docs/demo/morning-dashboard.html) and [`docs/index.html`](docs/index.html) — self-contained HTML morning dashboard generated only from the curated v6 export (13,639 bytes, SHA-256 `57c951ed6a59249194ee86a28660b1791bf04611c1caa2a5d6576cea1b01616c`), hosted at `https://dontuknow.me/nightshift-proof/`.

## Demo

[`docs/demo/nightshift-proof-demo.mp4`](docs/demo/nightshift-proof-demo.mp4) is the produced **179.4-second** demo (≤180 s). It combines real v6 evidence views (PR #4, exported Omega ledger/Tirion result, verification commands, morning report + `verify`), the real Tirion dashboard build session trace and dashboard generation command, the hosted morning dashboard, and a **clearly labeled crash-recovery test harness** segment: a deterministic file-backed fake GitHub, a real detached child process, and a real `SIGKILL`/resume showing one PR before and the same PR after, with no duplicate PR. The harness never touches production GitHub or target branches. Narration is synthetic (gTTS); no secrets, private desktop windows, or notifications are shown. See [`docs/06_DEMO_AND_STORY.md`](docs/06_DEMO_AND_STORY.md) and [`docs/demo/README.md`](docs/demo/README.md).

### Morning dashboard

The `dashboard` command renders the same shared report model as Markdown into one self-contained HTML file with no external assets or JavaScript:

```bash
node dist/src/nightshift.js dashboard night-20261221-sixhour-v6 --out morning-dashboard.html
```

The hosted copy at `https://dontuknow.me/nightshift-proof/` is generated from the curated v6 export only; the Markdown report remains byte-identical (`abdaa22384d483bbe381e51012bfa6a8c53da47a48b129889f0d59f5b82bf371`). A real headless Tirion session (`sess_8d461670cc79a8e4`, served model `qwen/qwen4-35b-a3b`) authored the initial shared model, Markdown refactor, HTML renderer, CLI wiring, and tests. It was stopped after looping on failures; OpenCode then fixed two integration defects (payload field extraction in the shared model and unsafe-URL handling/test ordering) and ran the final validation. This is disclosed as a Tirion-drafted feature completed with OpenCode fixes, not a single uninterrupted Tirion turn.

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
node dist/src/nightshift.js run --duration-hours 6 --run-id night-20261221-sixhour-v6
node dist/src/nightshift.js verify night-20261221-sixhour-v6
node dist/src/nightshift.js report night-20261221-sixhour-v6
node dist/src/nightshift.js dashboard night-20261221-sixhour-v6 --out morning-dashboard.html
node dist/src/nightshift.js export night-20261221-sixhour-v6
node dist/src/nightshift.js resume <run-id>
```

`.env` is loaded locally and never committed. `doctor` checks configs, target base, tokens, SonarQube reachability, Tirion, and state-directory separation without printing secrets. The watch runner scans on its configured interval, renews a single-writer lease, records heartbeats (liveness only, not work), enforces `maxNewPullRequests`, and resumes an interrupted attempt from Omega checkpoints with remote-publication reconciliation.

### Production workflow and agent roles

The production graph runs through Omega tools with explicit roles and typed handoffs:

`Scout → Policy → Planner → RepairSupervisor (Tirion) → Publisher (pending draft) → Verifier → SonarVerifier → Publisher (finalize) → Reporter`

- **Pending draft before eligibility:** the publisher pushes the immutable candidate SHA to a deterministic `nightshift/...` branch and creates a draft PR without evidence claims.
- **Independent verification:** a fresh detached worktree runs locked install, tests, and lint at the candidate SHA; `PROCESS` receipts are hash-bound to the output artifacts.
- **Exact-head SonarQube gate:** waits for PR analysis at the exact candidate SHA with quality gate `OK` and Sonar analysis ID; pending/stale/error results fail closed.
- **Targeted issue patch check:** because SonarCloud PR issue queries only expose issues introduced or changed by the PR, the gate separately verifies the exact candidate tree replaces bare `parseFloat(` with `Number.parseFloat(` on the source issue line. The base-branch Sonar issue closes after a human merges the PR; it is not claimed closed before merge.
- **Finalize in place:** only after all gates pass is the same draft PR body updated with the verified evidence summary. No merge and no push to the base branch are implemented.
- **Role transparency:** the production Omega role nodes are deterministic tool boundaries executed by the real Omega workflow runtime, not independent free-form LLM personas. Live model reasoning in the production graph happens inside the supervised headless Tirion repair worker.

### Crash and recovery model

Execution is at-least-once; external effects are reconciled to be effectively-once using deterministic publication markers, branches, and IDs. If the process is abruptly killed after PR creation but before a local checkpoint, resume reuses the same marked draft PR and branch without creating another PR. Interrupted repair worktrees are classified `INTERRUPTED_WORKTREE` and never silently cleaned or retried. Verification can use a new unique worktree path after a crash conflict rather than reusing stale paths. The test suite includes real `SIGKILL` child-process tests (`tests/integration/crash-recovery.test.ts`), and the demo uses the explicitly labeled test harness `scripts/demo-crash-recovery.mjs`.

### Limitations and honest scope

- No autonomous merge; all output is a draft PR for human review. PRs #1–#4 remain open and unmerged.
- Passing tests and automated analysis are evidence, not formal correctness proof.
- Model token usage/cost is recorded as `UNKNOWN` unless the provider exposes attributable pricing; the PR #4 Tirion result recorded token counts but pricing was unknown/unattributed.
- Unprivileged user namespaces are restricted on this host, so Omega runs Tirion with explicit full network and no shell confinement (`sandbox_degraded: true`); the run metadata records this limitation and the Tirion worker never receives publisher or SonarQube tokens.
- Local hash-linked ledgers are tamper-evident, not remotely immutable or signed.
- The watch runner is not a cluster scheduler; one lease-guarded supervisor owns a run.
- The watch deadline is monotonic; a host suspend can therefore pause rather than invalidate elapsed runtime. That is why v5 is disclosed as non-qualifying (wall time 13 h 45 m with a 7 h 45 m suspend gap) and v6 is qualified on both continuous wall time and monotonic time.
- The demo's crash segment is a labeled test harness, not a production GitHub crash. Speech narration was generated with gTTS; video was assembled with FFmpeg/Pillow.

## Tool and model disclosure

- **Tirion:** `tirion 0.5.0.983+a793bae22837`, invoked headlessly by the Omega-supervised repair adapter with stdin prompt, `--format result-json`, `fail-on-ask`, timeout/request limits, and `--no-subagents`. Real target repairs were performed by Tirion sessions `sess_755bcdc071a34f09` (v4/PR #2), `sess_4b090e7962299d90` (v5/PR #3), and `sess_0808df2b1acf5450` (v6/PR #4). A separate real headless Tirion session `sess_8d461670cc79a8e4` (same served model, low reasoning effort) drafted the morning-dashboard feature: shared report model, Markdown refactor, self-contained HTML renderer, CLI wiring, and tests. Actual served model: `qwen/qwen4-35b-a3b` via the local NVIDIA `openai_compatible` profile after the default `moonshotai/kimi-k3.1-pro` profile returned HTTP 429. The host's restricted unprivileged user namespaces caused `sandbox_degraded: true`.
- **Final production source re-authored with Tirion:** during the final preparation pass, all 28 production source files under `src/**/*.ts` were written/re-authored with real headless Tirion CLI sessions in isolated Git worktrees (primary rewrite model `nvidia/nemotron-3.5-super-vl-120b-a12b`, with targeted syntax/lint continuations on `nvidia/nemotron-3.5-lightning-30b-a3b`). This produced **6,501 insertions/deletions across 8,488 → 9,833 source lines** (not a claim that every line is unique from the earlier draft). Sanitized per-file sessions, outcomes, models, and diff counts are in [`docs/evidence/tirion-reauthoring.json`](docs/evidence/tirion-reauthoring.json). The combined result passes `npm run check` **73/73** tests.
- **Omega:** `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` 1.5.0; real `AgentWorkflowRunner` with durable checkpoints, typed handoffs, `LocalSandbox`/subagent supervision, lease-guarded watch runtime, ledger, and deterministic report.
- **Other AI coding assistance:** the **OpenCode** coding-agent harness was used to architect and write the initial prototype and the 73-test suite, orchestrate the Tirion re-authoring worktrees/sessions, run final validation, and produce the docs/demo/submission materials. Session model labels include **DeepSeek V4.1 Flash 1214 Free**; earlier labels were not recorded in repository artifacts and are not claimed. No GitHub Copilot, Cursor, Claude Code, or Codex runtime is part of the project.
- **Honest authorship and limits:** the final production `src/` implementation was re-authored through real Tirion sessions in this hackathon, and Tirion performed every live target repair. The initial prototype, test suite, docs, demo, and verification pipeline originated in OpenCode and the tests were not rewritten by Tirion (one test fixture id was updated with OpenCode after adding the disclosed PR #4 exclusion to `config/policy.json`). The earlier dashboard draft also required two OpenCode integration fixes and final validation. This is disclosed plainly rather than overstating sole authorship.
- **Speech/media:** Google Text-to-Speech (`gTTS`) for narration; FFmpeg/Pillow for capture assembly. The crash segment is the labeled fake-GitHub test harness.
- Full feedback: [`docs/TOOL_FEEDBACK.md`](docs/TOOL_FEEDBACK.md) and [`docs/FEEDBACK_FORM_RESPONSE.md`](docs/FEEDBACK_FORM_RESPONSE.md).

## Documentation map

| Document | Purpose |
| --- | --- |
| [Winning strategy](docs/01_WINNING_STRATEGY.md) | Requirement analysis, scorecard mapping, innovation, and scope cuts |
| [Product specification](docs/02_PRODUCT_SPEC.md) | User journeys, functional requirements, policies, and acceptance criteria |
| [Architecture](docs/03_ARCHITECTURE.md) | Agent graph, durable state, integrations, security, evidence schema, and repository design |
| [Build plan](docs/04_BUILD_PLAN.md) | Five-day execution sequence, milestones, and cut line |
| [Evidence and test plan](docs/05_EVIDENCE_AND_TEST_PLAN.md) | Test matrix, six-hour run protocol, crash proof, and submission evidence |
| [Demo and story](docs/06_DEMO_AND_STORY.md) | Produced demo, narrative, social post drafts, and judge Q&A |
| [Submission checklist](docs/07_SUBMISSION_CHECKLIST.md) | Agent-completed vs human-required release checklist |
| [Architecture red-team review](docs/08_ARCHITECTURE_REVIEW.md) | Attack scenarios, precise claims, and design corrections |
| [Publisher design](docs/09_PUBLISHER_DESIGN.md) | Idempotent draft-PR publication and reconciliation design |
| [Tool feedback](docs/TOOL_FEEDBACK.md) | Tirion/Omega observations, friction, and suggestions |
| [Feedback form response](docs/FEEDBACK_FORM_RESPONSE.md) | Copy/paste hackathon feedback response |
| [Submission packet](docs/SUBMISSION_PACKET.md) | Final links, facts, and human-only submission steps |
| [Social post drafts](docs/SOCIAL_POSTS.md) | Truthful X/LinkedIn drafts ready for human posting |
| [Progress log](docs/AGENT_PROGRESS_LOG.md) | Chronological record including v4/v5 non-qualifying disclosures |
| [Tirion build runbook](prompts/TIRION_BUILD_PROMPT.md) | Phased instructions used during implementation |

## Scope discipline

The submission requires one excellent vertical slice, not a platform:

- **In scope:** one repository chore, one target repository at a time, one repair at a time, low-risk SonarQube rules, draft PRs, Markdown evidence report, a self-contained HTML morning dashboard from the same model, deterministic gates, six-hour unattended run, and crash recovery.
- **Explicitly cut unless everything else is complete:** Slack/Discord delivery, multi-repo fleets, automatic merging, arbitrary vulnerability remediation, Kubernetes infrastructure, vector databases, blockchain, mobile apps, voice reports, and broad “fix any issue” claims.

## Target selection

The headline run operates on a real repository the team is allowed to modify: [Puneethnitc/nightshift-target-morgan](https://github.com/Puneethnitc/nightshift-target-morgan), an MIT-licensed Express Morgan fork with 101 passing tests and genuine SonarQube findings. The policy lane is restricted to `javascript:S7773` in `test/morgan.js`, max one file / two changed lines; other rule classes remain denied or quarantined. A deterministic fixture is used for automated tests and negative controls, never to fabricate the six-hour result.

The orchestrator itself contains production TypeScript, tests, and CI; its public `main` branch must pass the event-assigned SonarQube quality gate without weakening that gate.

## Compliance and tooling

Do not commit credentials, raw unredacted worker transcripts, employer code, or private data. Do not fake logs, stage a fake recovery, recycle an old project, or claim checks that were not executed. The curated v6 export contains only allowlisted public-safe files; secret-pattern scans are clean and raw worker transcripts stay external.

## Quickstart

Prerequisites: Node.js 22.18+, Git, Tirion, Omega 1.5.x, a model provider, GitHub CLI, and SonarQube Cloud for live phases.

```bash
npm ci --ignore-scripts
npm run check
```

`npm run check` runs Prettier check, ESLint, TypeScript typecheck, build, and **73 tests** using the real Omega engine with explicitly labeled fake external adapters where credentials would otherwise be required. It does not require credentials and is not presented as live repair evidence. The v6 run above is the live evidence.
