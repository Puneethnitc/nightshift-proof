# NightShift Proof

> Autonomous repository maintenance with receipts.

**Status (2026-12-23): qualifying six-hour run v9 complete on the final production source; submission docs point to v9/PR #6.** Run `night-20261222-sixhour-v9` ran continuously from `2026-12-22T06:43:45.225Z` to `2026-12-22T12:43:46.368Z` (6 h 0 m 1.143 s wall time; 21,600,005 ms monotonic) on clean source commit `704af8fd38ea9df4785f686f5686668a248742dd`, with **zero run interventions and zero restarts**. It recorded **24 scans (19 completed, 5 failed on transient SonarQube timeouts/fetch errors and recovered), 359 heartbeats, and 446 ledger events**. It published **one verified draft PR**: [PR #6](https://github.com/Puneethnitc/nightshift-target-morgan/pull/6) at candidate `f26256a35526f863afc07ccb64b0ca216163b887`; 18 items were quarantined for humans (15 rule-not-allowed, 3 already covered by earlier open draft PRs #2/#3/#4). Ledger verification passed (`ok: true`, 3/3 artifacts, head `f3f03093bee3410bc36d2d40b4951a469f294188d21d1757b4f1e2ac42f54535`). Curated run export: [`runs/night-20261222-sixhour-v9/`](runs/night-20261222-sixhour-v9/).

The primary v9 demo cut is [`docs/demo/nightshift-proof-demo-v9-final.mp4`](docs/demo/nightshift-proof-demo-v9-final.mp4) (**176.0 s**, 1920×1080, 30 fps, H.264 High/AAC stereo 48 kHz, **28,085,656 bytes**, SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`). It shows the v9 qualifying run and ledger handoffs, a real headless Tirion repair capture (clearly labeled scratch session, distinct from the v9 production session), real CLI verification (`npm test` 77/77, `verify`, `report`, `dashboard`), live public GitHub PR #6 proof, the labeled crash-recovery test harness, and a live capture of the hosted v9 morning dashboard at [`https://dontuknow.me/nightshift-proof/`](https://dontuknow.me/nightshift-proof/). Its narration is **recorded by the project owner** (human voice, 10 of 11 scenes; no synthetic/cloned TTS in the final cut), with the **1:44–2:04 Exact-head proof scene intentionally left without narration** at the owner's request and disclosed here. Source recordings are in [`docs/demo/recordings/`](docs/demo/recordings/), the transcript/timing reference is [`docs/demo/narration-script-v9.md`](docs/demo/narration-script-v9.md), and provenance/processing is in [`docs/evidence/demo-voiceover-v9.json`](docs/evidence/demo-voiceover-v9.json). The final file is **not yet uploaded** to YouTube/Loom. The earlier narrated [`docs/demo/nightshift-proof-demo.mp4`](docs/demo/nightshift-proof-demo.mp4) (**179.4 s**, 1920×1080, 30 fps, H.264/AAC, SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`) shows the earlier v6 run and PR #4 (and the Tirion dashboard build session); it is retained only as a disclosed historical fallback and is **not** the submission video. The orchestrator test suite passes **77/77 tests** (`npm run check`). Current `main` CI and orchestrator SonarQube `main` quality-gate results are recorded in [`docs/AGENT_PROGRESS_LOG.md`](docs/AGENT_PROGRESS_LOG.md). No pull request has been merged; PRs #1–#4 and #6 are open drafts, and PR #5 is closed historical evidence from the stopped 14-minute v7 attempt.

**Run-history honesty:** v4 was cut off by a host poweroff at 5 h 15 m and v5 completed after a 7 h 45 m host auto-suspend gap; both are retained as supplementary, **non-qualifying** evidence. v6 completed cleanly for six hours on `f84b439` before the final Tirion re-authoring pass, but it is retained only as disclosed historical fallback evidence and is **not** the submitted qualifying run. v7 was stopped after 14 minutes (real draft PR #5, later closed), and v8 failed fast after ~5 minutes on a publisher bug that treated closed PR #5 as a live target; the fix is commit `704af8f` (closed PRs are history only) and neither v7 nor v8 is qualifying. **v9 is the sole submitted qualifying six-hour run on the final production source.** During v9, no prompts were answered, no code or policy was changed, and no process was restarted. Details are in [`docs/AGENT_PROGRESS_LOG.md`](docs/AGENT_PROGRESS_LOG.md) and [`docs/evidence/v9-run-verification.json`](docs/evidence/v9-run-verification.json).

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

## Qualifying run result (v9, final production source)

| Fact | Recorded value |
| --- | --- |
| Run ID | `night-20261222-sixhour-v9` |
| Production source commit | `704af8fd38ea9df4785f686f5686668a248742dd` (clean worktree) |
| Start / natural end | `2026-12-22T06:43:45.225Z` / `2026-12-22T12:43:46.368Z` |
| Wall / monotonic duration | 21,601,143 ms / 21,600,005 ms (target 21,600,000 ms) |
| Scans / failures | 24 attempted: 19 completed, 5 failed on transient SonarQube timeouts/fetch errors; later scans recovered |
| Heartbeats | 359; max gap 60.595 s (liveness only, not counted as work) |
| Ledger | 446 events, head `f3f03093bee3410bc36d2d40b4951a469f294188d21d1757b4f1e2ac42f54535`; `verify ok: true`, 3/3 artifacts |
| Work items | 1 `PUBLISHED`, 18 `NEEDS_HUMAN` (15 rule-not-allowed, 3 already covered by open drafts #2/#3/#4) |
| Published draft PR | [#6](https://github.com/Puneethnitc/nightshift-target-morgan/pull/6), issue `AaKJ47iBvqd8CN3Eg_tH`, rule `javascript:S7773`, `test/morgan.js:1122` |
| Candidate SHA | `f26256a35526f863afc07ccb64b0ca216163b887` (1 file, +1/-1) |
| Tirion repair | session `sess_23e0302f241a077d`, outcome `completed`, exit 0, 5 model steps, served model `qwen/qwen4-35b-a3b`, `sandbox_degraded: true` |
| Independent checks | fresh-worktree `PROCESS` checks `install` / `tests` / `lint` all `PASSED` at candidate SHA |
| SonarQube PR gate | analysis `59e077d5-455b-451e-bee9-231db5e642ce`, analyzed SHA `f26256a35526f863afc07ccb64b0ca216163b887`, gate `OK`, target issue patch verified |
| Target CI | `Analyze (javascript)`, `verify`, and `CodeQL` all `SUCCESS` |
| Draft state | open, draft, unmerged; human review required |

Earlier clean six-hour run (historical fallback only; not the submitted run): `night-20261221-sixhour-v6` completed `2026-12-21T07:58:26.885Z` → `2026-12-21T13:58:27.520Z` on source `f84b439` with 24 scans / 0 failures / 359 heartbeats / 447 ledger events and draft PR #4 (issue `AaKJ47iBvqd8CN3Eg_tG`, `test/morgan.js:1053`, candidate `fe2f32608f8868d57d6071f311f2a92f865cfcf6`, Tirion session `sess_0808df2b1acf5450`). It was superseded by v9, which is the submitted qualifying run on the final production source.

Supporting curated evidence:

- [`runs/night-20261222-sixhour-v9/`](runs/night-20261222-sixhour-v9/) — public-safe run export (`report.md`, `summary.json`, `watch.json`, `events.jsonl`, `run.json`, `export-manifest.json`; hashes match manifest, secret-pattern scan clean).
- [`docs/evidence/v9-run-verification.json`](docs/evidence/v9-run-verification.json) — completion, verify, item counts, scan-failure details, and open-draft-PR snapshot.
- [`docs/evidence/pr6-verification.json`](docs/evidence/pr6-verification.json), [`pr6-tirion-result.json`](docs/evidence/pr6-tirion-result.json), [`pr6-candidate.patch`](docs/evidence/pr6-candidate.patch) — curated PR #6 evidence and sanitized Tirion subset.
- [`runs/night-20261221-sixhour-v6/`](runs/night-20261221-sixhour-v6/), [`docs/evidence/v6-run-verification.json`](docs/evidence/v6-run-verification.json), [`docs/evidence/pr4-verification.json`](docs/evidence/pr4-verification.json), [`pr4-tirion-result.json`](docs/evidence/pr4-tirion-result.json), [`pr4-candidate.patch`](docs/evidence/pr4-candidate.patch) — earlier v6 evidence retained only for historical context/fallback.
- [`docs/evidence/pr3-verification.json`](docs/evidence/pr3-verification.json) and [`runs/night-20261220-sixhour-v5/`](runs/night-20261220-sixhour-v5/) — supplementary, non-qualifying v5/PR #3 evidence.
- [`docs/evidence/v5-host-suspend-incident.md`](docs/evidence/v5-host-suspend-incident.md) — honest disclosure of the v5 host suspend gap.
- [`docs/evidence/dashboard-tirion-session.json`](docs/evidence/dashboard-tirion-session.json) — sanitized evidence for the real headless Tirion dashboard build session (`sess_8d461670cc79a8e4`), its ordered patch timeline, the pre-fix 71/73 result, and the two OpenCode integration fixes that followed.
- [`docs/evidence/tirion-reauthoring.json`](docs/evidence/tirion-reauthoring.json) — sanitized evidence of the 28-file production `src/` re-authoring pass with real headless Tirion sessions, models, outcomes, and diff statistics.
- [`docs/demo/morning-dashboard.html`](docs/demo/morning-dashboard.html) and [`docs/index.html`](docs/index.html) — self-contained HTML morning dashboard generated only from the curated v9 export (13,810 bytes, SHA-256 `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`), hosted at `https://dontuknow.me/nightshift-proof/`.

## Demo

[`docs/demo/nightshift-proof-demo-v9-final.mp4`](docs/demo/nightshift-proof-demo-v9-final.mp4) is the **176.0-second narrated v9 live-capture cut** (≤180 s; 1920×1080, 30 fps, H.264 High/yuv420p + AAC stereo 48 kHz, 28,085,656 bytes). It combines concise v9 evidence cards with real working shown live: exported v9 ledger handoffs, a real PTY capture of a headless Tirion session repairing S7773 in a scratch repo (replayed at 1.5× and explicitly labeled separate from the v9 production repair session), real CLI verification (`npm test` 77/77 replayed at 2.5×, `verify` `ok: true` 3/3 artifacts, `report` + `dashboard` hashes), a live headless-browser capture of public GitHub PR #6 and its exact-head SonarQube proof, a **clearly labeled crash-recovery test harness** (file-backed fake GitHub, real detached child process, real `SIGKILL`/resume, one PR before and the same PR after, no duplicate), and a live capture of the hosted v9 morning dashboard at `https://dontuknow.me/nightshift-proof/`. The harness never touches production GitHub or target branches. The narration is the project owner's real recorded voice for 10 of 11 scenes (no synthetic/cloned TTS); the **1:44–2:04 Exact-head proof scene is intentionally left without narration** at the owner's request and remains a visual live-capture/evidence-card segment. The silent source cut is retained as [`docs/demo/nightshift-proof-demo-v9-silent.mp4`](docs/demo/nightshift-proof-demo-v9-silent.mp4), source clips are in [`docs/demo/recordings/`](docs/demo/recordings/), the timed script is [`docs/demo/narration-script-v9.md`](docs/demo/narration-script-v9.md), provenance is [`docs/evidence/demo-voiceover-v9.json`](docs/evidence/demo-voiceover-v9.json), and the scene-by-scene map is in [`docs/demo/README.md`](docs/demo/README.md). A human YouTube/Loom upload is still required.

[`docs/demo/nightshift-proof-demo.mp4`](docs/demo/nightshift-proof-demo.mp4) is the earlier **179.4-second** narrated fallback (≤180 s). It combines real v6 evidence views (PR #4, exported Omega ledger/Tirion result, verification commands, morning report + `verify`), the real Tirion dashboard build session trace and dashboard generation command, the hosted morning dashboard, and the labeled crash harness. Its narration is synthetic (gTTS). It is disclosed throughout as showing v6/PR #4, is **not** the submitted v9 video, and does not present itself as v9 evidence. See [`docs/06_DEMO_AND_STORY.md`](docs/06_DEMO_AND_STORY.md) and [`docs/demo/README.md`](docs/demo/README.md). No secrets, private desktop windows, or notifications are shown.

### Morning dashboard

The `dashboard` command renders the same shared report model as Markdown into one self-contained HTML file with no external assets or JavaScript:

```bash
node dist/src/nightshift.js dashboard night-20261222-sixhour-v9 --out morning-dashboard.html
```

The hosted copy at `https://dontuknow.me/nightshift-proof/` is generated from the curated v9 export only; the v9 Markdown report remains byte-identical (`e07d0bcd0858d1ccd8d0a5d4c00e902eb3ece931456e27d811bd97e20befa97d`). A real headless Tirion session (`sess_8d461670cc79a8e4`, served model `qwen/qwen4-35b-a3b`) authored the initial shared model, Markdown refactor, HTML renderer, CLI wiring, and tests. It was stopped after looping on failures; OpenCode then fixed two integration defects (payload field extraction in the shared model and unsafe-URL handling/test ordering) and ran the final validation. This is disclosed as a Tirion-drafted feature completed with OpenCode fixes, not a single uninterrupted Tirion turn.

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
node dist/src/nightshift.js run --duration-hours 6 --run-id night-20261222-sixhour-v9
node dist/src/nightshift.js verify night-20261222-sixhour-v9
node dist/src/nightshift.js report night-20261222-sixhour-v9
node dist/src/nightshift.js dashboard night-20261222-sixhour-v9 --out morning-dashboard.html
node dist/src/nightshift.js export night-20261222-sixhour-v9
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

- No autonomous merge; all output is a draft PR for human review. Open draft PRs #1–#4 and #6 remain unmerged; PR #5 is closed historical evidence from the stopped v7 attempt.
- Passing tests and automated analysis are evidence, not formal correctness proof.
- Model token usage/cost is recorded as `UNKNOWN` unless the provider exposes attributable pricing; the PR #6 and PR #4 Tirion results recorded token counts but pricing was unknown/unattributed.
- Unprivileged user namespaces are restricted on this host, so Omega runs Tirion with explicit full network and no shell confinement (`sandbox_degraded: true`); the run metadata records this limitation and the Tirion worker never receives publisher or SonarQube tokens.
- Local hash-linked ledgers are tamper-evident, not remotely immutable or signed.
- The watch runner is not a cluster scheduler; one lease-guarded supervisor owns a run.
- The watch deadline is monotonic; a host suspend can therefore pause rather than invalidate elapsed runtime. That is why v5 is disclosed as non-qualifying (wall time 13 h 45 m with a 7 h 45 m suspend gap). v6 also completed continuously on wall and monotonic time but is retained only as historical fallback; v9 is the submitted qualifying run on both measures (0 recoveries, no process restarts; its 5 failed scans were transient SonarQube API timeouts/fetch errors that recovered on later scans).
- The demo's crash segment is a labeled test harness, not a production GitHub crash. The v9 live-capture cut has owner-recorded human narration for 10 of 11 scenes (the 1:44–2:04 Exact-head proof scene is intentionally silent at the owner's request); the earlier v6 demo's narration was synthetic (gTTS). Both cuts were assembled with FFmpeg/Pillow.

## Tool and model disclosure

- **Tirion:** `tirion 0.5.0.983+a793bae22837`, invoked headlessly by the Omega-supervised repair adapter with stdin prompt, `--format result-json`, `fail-on-ask`, timeout/request limits, and `--no-subagents`. The submitted v9 repair was performed by real headless Tirion session `sess_23e0302f241a077d` (PR #6); earlier real repairs were sessions `sess_755bcdc071a34f09` (v4/PR #2), `sess_4b090e7962299d90` (v5/PR #3), and `sess_0808df2b1acf5450` (v6/PR #4). v7's real 14-minute attempt also used Tirion (PR #5, closed). A separate real headless Tirion session `sess_8d461670cc79a8e4` (same served model, low reasoning effort) drafted the morning-dashboard feature: shared report model, Markdown refactor, self-contained HTML renderer, CLI wiring, and tests. Actual served model: `qwen/qwen4-35b-a3b` via the local NVIDIA `openai_compatible` profile after the default `moonshotai/kimi-k3.1-pro` profile returned HTTP 429. The host's restricted unprivileged user namespaces caused `sandbox_degraded: true`.
- **Final production source re-authored with Tirion:** during the final preparation pass, all 28 production source files under `src/**/*.ts` were written/re-authored with real headless Tirion CLI sessions in isolated Git worktrees (primary rewrite model `nvidia/nemotron-3.5-super-vl-120b-a12b`, with targeted syntax/lint continuations on `nvidia/nemotron-3.5-lightning-30b-a3b`). This produced **6,501 insertions/deletions across 8,488 → 9,833 source lines** (not a claim that every line is unique from the earlier draft). Sanitized per-file sessions, outcomes, models, and diff counts are in [`docs/evidence/tirion-reauthoring.json`](docs/evidence/tirion-reauthoring.json). The combined result passes `npm run check` **77/77** tests after the closed-PR publisher fix in commit `704af8f`.
- **Omega:** `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` 1.5.0; real `AgentWorkflowRunner` with durable checkpoints, typed handoffs, `LocalSandbox`/subagent supervision, lease-guarded watch runtime, ledger, and deterministic report.
- **Other AI coding assistance:** the **OpenCode** coding-agent harness was used to architect and write the initial prototype and the 77-test suite, orchestrate the Tirion re-authoring worktrees/sessions, run final validation, and produce the docs/demo/submission materials. Session model labels include **DeepSeek V4.1 Flash 1214 Free**; earlier labels were not recorded in repository artifacts and are not claimed. No GitHub Copilot, Cursor, Claude Code, or Codex runtime is part of the project.
- **Honest authorship and limits:** the final production `src/` implementation was re-authored through real Tirion sessions in this hackathon, and Tirion performed every live target repair. The initial prototype, test suite, docs, demo, and verification pipeline originated in OpenCode and the tests were not rewritten by Tirion (test fixture ids and the closed-PR publisher regression tests were updated with OpenCode, including the v8 closed-PR publisher fix). The earlier dashboard draft also required two OpenCode integration fixes and final validation. This is disclosed plainly rather than overstating sole authorship.
- **Speech/media:** the final v9 live-capture demo uses the project owner's recorded human narration for 10 of 11 scenes (source phone clips in `docs/demo/recordings/`; 1:44–2:04 Exact-head proof intentionally left silent; no synthetic/cloned TTS in the final cut). The earlier v6 narrated demo used Google Text-to-Speech (`gTTS`). Both were captured/assembled with FFmpeg/Pillow. The crash segment is the labeled fake-GitHub test harness.
- Full feedback: [`docs/TOOL_FEEDBACK.md`](docs/TOOL_FEEDBACK.md) and [`docs/FEEDBACK_FORM_RESPONSE.md`](docs/FEEDBACK_FORM_RESPONSE.md).

## Documentation map

| Document | Purpose |
| --- | --- |
| [Winning strategy](docs/01_WINNING_STRATEGY.md) | Requirement analysis, scorecard mapping, innovation, and scope cuts |
| [Product specification](docs/02_PRODUCT_SPEC.md) | User journeys, functional requirements, policies, and acceptance criteria |
| [Architecture](docs/03_ARCHITECTURE.md) | Agent graph, durable state, integrations, security, evidence schema, and repository design |
| [Build plan](docs/04_BUILD_PLAN.md) | Five-day execution sequence, milestones, and cut line |
| [Evidence and test plan](docs/05_EVIDENCE_AND_TEST_PLAN.md) | Test matrix, six-hour run protocol, crash proof, and submission evidence |
| [Demo README](docs/demo/README.md) | Primary v9 narrated live-capture cut, scene provenance, replay/harness labeling, upload steps |
| [v9 demo narration script](docs/demo/narration-script-v9.md) | Timed narration reference, source-clip mapping, mux/QC commands, and on-screen accuracy notes |
| [Demo and story](docs/06_DEMO_AND_STORY.md) | Narrative arc, v9 demo pointers, historical v6 storyboard, and judge Q&A |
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

Do not commit credentials, raw unredacted worker transcripts, employer code, or private data. Do not fake logs, stage a fake recovery, recycle an old project, or claim checks that were not executed. The curated v9 and v6 exports contain only allowlisted public-safe files; secret-pattern scans are clean and raw worker transcripts stay external.

## Quickstart

Prerequisites: Node.js 22.18+, Git, Tirion, Omega 1.5.x, a model provider, GitHub CLI, and SonarQube Cloud for live phases.

```bash
npm ci --ignore-scripts
npm run check
```

`npm run check` runs Prettier check, ESLint, TypeScript typecheck, build, and **77 tests** using the real Omega engine with explicitly labeled fake external adapters where credentials would otherwise be required. It does not require credentials and is not presented as live repair evidence. The v9 run above is the submitted live evidence; v6 is retained only as historical fallback evidence.
