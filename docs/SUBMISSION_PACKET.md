# Submission packet — NightShift Proof

Prepared 2026-12-21 by the agent. **External submission, social posting, and
the feedback form require human accounts/credentials and are not performed by
the agent.**

Deadline: **Wednesday, December 23, 2026 at 11:59 PM IST**.

## Core submission fields

| Field | Value |
| --- | --- |
| Project | **NightShift Proof** — autonomous repository maintenance with receipts |
| Hackathon | WeMakeDevs Night Shift (December 2026) |
| One-line pitch | Selected low-risk SonarQube findings become verified draft PRs with executed checks, exact-head SonarQube evidence, crash reconciliation, and an evidence-only morning report. No autonomous merge. |
| Orchestrator repo | https://github.com/Puneethnitc/nightshift-proof |
| Target repo | https://github.com/Puneethnitc/nightshift-target-morgan |
| Orchestrator SonarQube | https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-proof |
| Target SonarQube | https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-target-morgan |
| Qualifying run | `night-20261221-sixhour-v6` |
| Run export | https://github.com/Puneethnitc/nightshift-proof/tree/main/runs/night-20261221-sixhour-v6 |
| Run log (events) | https://github.com/Puneethnitc/nightshift-proof/blob/main/runs/night-20261221-sixhour-v6/events.jsonl |
| Run completion evidence | `docs/evidence/v6-run-verification.json` |
| Verified draft PR | https://github.com/Puneethnitc/nightshift-target-morgan/pull/4 |
| Candidate SHA | `fe2f32608f8868d57d6071f311f2a92f865cfcf6` |
| Demo video | `docs/demo/nightshift-proof-demo.mp4` (179.400 s, 1920×1080, 30 fps, SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`) |
| Hosted morning dashboard | https://dontuknow.me/nightshift-proof/ (generated only from curated v6 export; repo copy `docs/demo/morning-dashboard.html`) |
| Dashboard build evidence | `docs/evidence/dashboard-tirion-session.json` (Tirion session `sess_8d461670cc79a8e4` + OpenCode integration fixes) |
| Tirion source re-authoring evidence | `docs/evidence/tirion-reauthoring.json` (28 production `src/**/*.ts` files, real headless Tirion sessions, 6,501 insertions/deletions across 8,488 → 9,833 lines; tests/docs initially OpenCode) |
| Feedback response | `docs/FEEDBACK_FORM_RESPONSE.md` |
| Tool feedback | `docs/TOOL_FEEDBACK.md` |
| Social drafts | `docs/SOCIAL_POSTS.md` |
| Progress log | `docs/AGENT_PROGRESS_LOG.md` |

## Qualifying-run facts to quote

- Start `2026-12-21T07:58:26.885Z`; natural end
  `2026-12-21T13:58:27.520Z`.
- Wall elapsed 21,600,635 ms; monotonic elapsed 21,600,003 ms against a
  21,600,000 ms target.
- 24 scans completed, 0 scan failures; 359 heartbeats (max gap 60.099 s;
  liveness only, not work).
- 447 ledger events; head
  `71642f4ce5927fc3b59ac68585a379054d7f198bbbeb1eb3b7f4ed537d9cbe87`;
  `verify ok: true`, 3/3 artifacts checked and OK.
- 19 work items: 1 `PUBLISHED` (PR #4), 17 `NEEDS_HUMAN` (15 rule-not-allowed,
  2 excluded because open draft PRs #2/#3 already cover those issues), 1
  `SKIPPED: NEW_PR_BUDGET_REACHED (1)`.
- PR #4: issue `AaKJ47iBvqd8CN3Eg_tG`, rule `javascript:S7773`,
  `test/morgan.js:1053`, candidate `fe2f32608f8868d57d6071f311f2a92f865cfcf6`
  (1 file, +1/-1), fresh-worktree `PROCESS` checks `install` / `tests` / `lint`
  all `PASSED`, SonarQube PR analysis
  `7347dad7-7af6-41d6-9685-a6efeb23f47c` at the exact candidate SHA with gate
  `OK` and target patch verified, target CI `Analyze (javascript)` / `verify` /
  `CodeQL` all `SUCCESS`.
- Tirion session `sess_0808df2b1acf5450`: completed, exit 0, 17 model steps,
  served model `qwen/qwen4-35b-a3b`, `sandbox_degraded: true`; 223,463 input /
  5,924 output (3,367 reasoning) / 190,080 cached input tokens; pricing
  unknown.
- All target PRs #1–#4 are open drafts and unmerged.

## Honest disclosures to include

- **Run history:** v4 was cut off by host poweroff at 5 h 15 m; v5 completed
  after a 7 h 45 m host auto-suspend gap. Both are supplementary and
  **non-qualifying**. Only v6 qualifies.
- **Accidental local watch run:** a local watch invocation
  `night-20261221T154657-ebfc` was started briefly at about 15:46Z, immediately
  stopped with SIGTERM, its local state removed, and no target PR/branch or
  external side effect was created; target PRs remained #1–#4. It is not
  qualifying evidence.
- **v6 host note:** no prompts, code/policy changes, or restarts occurred
  during v6. The host charger was briefly disconnected mid-run and reconnected
  around `13:11Z` before battery exhaustion; no run process, state, policy,
  target, or timing was touched, and the run remained continuous.
- **Tool/model disclosure:** the OpenCode coding-agent harness was used for the
  initial prototype, the 73-test suite, docs/demo, rewrite orchestration, and
  final validation; recorded model labels include **DeepSeek V4.1 Flash 1214
  Free** (earlier labels are not claimed where unrecorded). During the final
  preparation pass, all 28 production source files under `src/**/*.ts` were
  re-authored/refactored with real headless Tirion CLI sessions in isolated
  worktrees (primary rewrite model
  `nvidia/nemotron-3.5-super-vl-120b-a12b`; targeted syntax/lint continuations
  on `nvidia/nemotron-3.5-lightning-30b-a3b`): 6,501 insertions/deletions
  across 8,488 → 9,833 lines; sanitized evidence in
  `docs/evidence/tirion-reauthoring.json`. Tests were not rewritten by Tirion
  (one fixture id was updated with OpenCode for the v7 PR #4 exclusion config),
  and this pass is not claimed to have uniquely rewritten every line from
  scratch. Tirion also performed all live target repairs (v6 served
  `qwen/qwen4-35b-a3b`) and a separate real headless Tirion session
  (`sess_8d461670cc79a8e4`, low reasoning effort) drafted the morning-dashboard
  feature, was stopped after looping on failures, and OpenCode fixed two
  integration defects and ran final validation (pre-fix 71/73, post-fix 73/73).
  Omega role nodes are deterministic tool boundaries executed by the real Omega
  runtime, with live model reasoning inside Tirion. Demo narration is gTTS;
  crash footage is an explicitly labeled fake-GitHub test harness using a real
  SIGKILL/resume.
- **Branch naming correction:** the target repository's default branch is
  **`master`** (not `main`). Target SonarQube `master` gate is `OK`; do not
  claim target `main` branch gate evidence. The orchestrator repository default
  branch is `main` and its event-assigned SonarQube `main` gate is the one
  submitted.
- **Limits:** no autonomous merge; local hash-linked ledger is tamper-evident,
  not signed/remotely immutable; tests/SonarQube are evidence, not formal
  correctness proof; host restricts unprivileged user namespaces so
  `sandbox_degraded: true` / full network / no shell confinement; execution is
  at-least-once with effectively-once external effects via reconciliation, not
  magical exactly-once.

## Agent-completed verification

- Curated v6 export hashes match `export-manifest.json`; secret-pattern scan
  found 0 hits; no raw sessions/transcripts/env files in `runs/`.
- `report` regenerates identically from exported run (Markdown SHA-256
  `abdaa22384d483bbe381e51012bfa6a8c53da47a48b129889f0d59f5b82bf371`).
- `dashboard` generates the self-contained HTML artifact from the curated v6
  export only: 13,639 bytes, SHA-256
  `57c951ed6a59249194ee86a28660b1791bf04611c1caa2a5d6576cea1b01616c`;
  hosted at https://dontuknow.me/nightshift-proof/ (HTTP 200, matching SHA).
- Demo is 179.400 s (≤180 s), decodes cleanly, includes audio and captions,
  and was frame-QC'd across all segments including the new Tirion dashboard
  and hosted dashboard segments.
- `npm run check` passes 73/73 tests. Dashboard code/evidence commit `afd3bae`
  passed CI run `50856708157`; orchestrator SonarQube `main` gate is **OK**
  (analysis `3386eb18-7f15-487c-9a59-f91a42a313e3`, revision `afd3bae`).
  Final docs/demo refresh commit CI/Sonar verification is recorded in
  `docs/AGENT_PROGRESS_LOG.md`.

## Exact live submission form fields (from hackathon API)

The hackathon form uses these fields (verified 2026-12-21):

| Form field | Type | What to enter |
| --- | --- | --- |
| Project title | short, required | `NightShift Proof` |
| Demo video | link, required | **YouTube or Loom URL** (public/unlisted, ≤3 min). Human must upload `docs/demo/nightshift-proof-demo.mp4` first; a raw repo file path is not a valid link field. |
| GitHub repository | link, required | `https://github.com/Puneethnitc/nightshift-proof` |
| SonarQube Cloud project | link, required | `https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-proof` (quality gate passing on `main`) |
| Run log | link, required | `https://github.com/Puneethnitc/nightshift-proof/blob/main/runs/night-20261221-sixhour-v6/events.jsonl` (or the `runs/night-20261221-sixhour-v6/` folder link) |
| What chore do your agents take care of, and how do they work? | long, required | Use the copy/paste answer below. |
| How far did you take Tirion, Omega and SonarQube? | radio, required | **`Best: Omega agents hand every code change to Tirion, and nothing merges until SonarQube passes it`** (nothing merges autonomously at all; draft PRs await human review after exact-head SonarQube gate `OK`). |
| Your morning report | link, optional | `https://dontuknow.me/nightshift-proof/` (hosted HTML morning dashboard; repo copy `docs/demo/morning-dashboard.html`). |
| What did you like about Tirion, and what would you improve? | long, required | Paste the Tirion feedback section from `docs/FEEDBACK_FORM_RESPONSE.md`. |
| What did you like about Omega, and what would you improve? | long, required | Paste the Omega feedback section from `docs/FEEDBACK_FORM_RESPONSE.md`. |
| Links to your social media posts | links, optional (bonus) | Public X and LinkedIn post URLs after posting drafts from `docs/SOCIAL_POSTS.md`. |
| Did you star Omega GitHub Repository? | radio, required | `Yes, I want to participate in the Apple HomeView giveaway!` after starring https://github.com/future-agi/omega (or the honest "No" option). |
| Your GitHub username | link, required | `Puneethnitc` |

### Copy/paste answer: chore and agent workflow

> My agents take care of low-risk SonarQube Cloud repository maintenance overnight: they turn selected `javascript:S7773` findings into proof-carrying draft PRs and leave everything else for a human. The Omega crew has explicit roles and typed, hash-linked handoffs: Scout reads real SonarQube Cloud issues; Policy admits only a narrow allowlist (`javascript:S7773` in `test/morgan.js`, max 1 file / 2 changed lines) and quarantines everything else as `NEEDS_HUMAN`; Planner creates a bounded work order; RepairSupervisor runs a real headless Tirion CLI session in an isolated Git worktree; Publisher creates a pending draft PR; Verifier checks out the immutable candidate SHA in a fresh detached worktree and runs pinned `npm ci`, tests, and lint; SonarVerifier waits for exact-head SonarQube PR analysis with quality gate `OK` and verifies the target patch on the exact candidate tree; Publisher finalizes the same draft PR in place only after every gate passes; Reporter emits a deterministic morning report from the hash-linked ledger. Nothing merges and nothing is pushed to the base branch. Execution is at-least-once with effectively-once external effects via deterministic IDs/reconciliation: if the process is killed after PR creation but before its local checkpoint, resume reconciles and reuses the same PR without calling Tirion again or creating a duplicate. The qualifying six-hour run (`night-20261221-sixhour-v6`) completed naturally with zero interventions: 24 scans, 0 failures, 359 heartbeats, 447 ledger events, 1 verified draft PR (#4), 17 `NEEDS_HUMAN`, 1 skipped by new-PR budget, and ledger `verify ok`. Earlier v4/v5 runs are disclosed as non-qualifying due to host poweroff/suspend. A separate real headless Tirion session drafted the HTML morning dashboard feature; OpenCode fixed two integration issues and validated the final 73/73 test suite. Omega role nodes are deterministic tool boundaries executed by the real Omega runtime, with live model reasoning inside Tirion.

## Human-only remaining steps

1. Upload `docs/demo/nightshift-proof-demo.mp4` to **YouTube or Loom**
   (public or unlisted; the form requires a video link and the file is
   179.4 s / under 3 minutes); copy that URL into the Demo video field.
2. Open the hackathon feedback form and paste the relevant Tirion and Omega
   sections from `docs/FEEDBACK_FORM_RESPONSE.md`; submit and save
   confirmation.
3. Post the X and LinkedIn drafts from `docs/SOCIAL_POSTS.md` with required
   tags and truthful links; copy both public post URLs into the submission.
4. Fill the hackathon submission form using the exact fields above (repo,
   orchestrator SonarQube project, run log, hosted demo URL, feedback answers,
   optional hosted morning dashboard link, social URLs, Omega star radio, and
   GitHub username); save the confirmation.
5. Optionally star the Omega repository for the HomeView draw.

## Short submission summary (copy/paste)

> NightShift Proof is a trust system for unattended coding agents. It reads
> real SonarQube Cloud issues, admits only a narrow low-risk policy lane,
> delegates repairs to real headless Tirion sessions supervised by Omega,
> verifies the immutable candidate in a fresh worktree, requires exact-head
> SonarQube analysis and gate `OK`, and publishes only draft PRs with
> hash-linked evidence. Its qualifying six-hour run
> (`night-20261221-sixhour-v6`) completed continuously with zero run
> interventions: 24 scans, 0 failures, 359 heartbeats, 447 ledger events,
> `verify ok`, and one verified draft PR (#4); 17 items were quarantined for
> humans and 1 was skipped by budget. The 179.4-second demo includes a real
> headless Tirion dashboard build-session trace, the hosted evidence-only
> morning dashboard, and a clearly labeled fake-GitHub crash harness with real
> SIGKILL/resume and no duplicate PR. No autonomous merge. Earlier v4/v5 runs
> are disclosed as non-qualifying due to host poweroff/suspend. Final
> production `src/` (28 files; 6,501 insertions/deletions across 8,488 → 9,833
> lines) was re-authored/refactored through real headless Tirion sessions
> (evidence `docs/evidence/tirion-reauthoring.json`); the initial prototype,
> 73-test suite, docs/demo, orchestration, and validation used the OpenCode
> harness (label DeepSeek V4.1 Flash 1214 Free); real repairs were served by
> Tirion model `qwen/qwen4-35b-a3b`; the dashboard feature was drafted by a
> real headless Tirion session (`sess_8d461670cc79a8e4`) and completed by
> OpenCode with two integration fixes; Omega role nodes are deterministic tool
> boundaries.
