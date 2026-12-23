# Submission packet — NightShift Proof

Prepared 2026-12-22 and synchronized to v9 on 2026-12-23 by the agent. **External submission, social posting, and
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
| Qualifying run | `night-20261222-sixhour-v9` (final production source `704af8f`) |
| Run export | https://github.com/Puneethnitc/nightshift-proof/tree/main/runs/night-20261222-sixhour-v9 |
| Run log (events) | https://github.com/Puneethnitc/nightshift-proof/blob/main/runs/night-20261222-sixhour-v9/events.jsonl |
| Run completion evidence | `docs/evidence/v9-run-verification.json` |
| Verified draft PR | https://github.com/Puneethnitc/nightshift-target-morgan/pull/6 |
| Candidate SHA | `f26256a35526f863afc07ccb64b0ca216163b887` |
| Demo video (ready to upload) | **Primary v9 cut (owner-recorded voice, awaiting YouTube/Loom upload):** `docs/demo/nightshift-proof-demo-v9-final.mp4` — **176.0 s**, 1920×1080, 30 fps, H.264 High/yuv420p + AAC stereo 48 kHz, 28,085,656 bytes, SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`. Human narration recorded by the project owner for 10 of 11 scenes (no synthetic/cloned TTS); the **1:44–2:04 Exact-head proof scene is intentionally silent** at owner request. Shows v9 run/ledger, real Tirion scratch repair capture (labeled separate), real CLI verification, live public PR #6 proof, labeled crash harness, live hosted v9 dashboard. **Human YouTube/Loom upload remains** before submission. Silent source retained as `docs/demo/nightshift-proof-demo-v9-silent.mp4`; source clips in `docs/demo/recordings/`, provenance in `docs/evidence/demo-voiceover-v9.json`. |
| Hosted morning dashboard | https://dontuknow.me/nightshift-proof/ (generated only from curated v9 export; repo copy `docs/demo/morning-dashboard.html`) |
| Dashboard build evidence | `docs/evidence/dashboard-tirion-session.json` (Tirion session `sess_8d461670cc79a8e4` + OpenCode integration fixes) |
| Tirion source re-authoring evidence | `docs/evidence/tirion-reauthoring.json` (28 production `src/**/*.ts` files, real headless Tirion sessions, 6,501 insertions/deletions across 8,488 → 9,833 lines; tests/docs initially OpenCode) |
| Feedback response | `docs/FEEDBACK_FORM_RESPONSE.md` |
| Tool feedback | `docs/TOOL_FEEDBACK.md` |
| Social drafts | `docs/SOCIAL_POSTS.md` |
| Progress log | `docs/AGENT_PROGRESS_LOG.md` |

## Qualifying-run facts to quote (v9)

- Run ID `night-20261222-sixhour-v9`, production source commit
  `704af8fd38ea9df4785f686f5686668a248742dd` (clean worktree).
- Start `2026-12-22T06:43:45.225Z`; natural end
  `2026-12-22T12:43:46.368Z`.
- Wall elapsed 21,601,143 ms; monotonic elapsed 21,600,005 ms against a
  21,600,000 ms target.
- 24 scans attempted: 19 completed and 5 failed on transient SonarQube API
  timeouts / `fetch failed` (scans 8, 9, 10, 22, 24); every following scan
  recovered. 359 heartbeats (max gap 60.595 s; liveness only, not work).
- 446 ledger events; head
  `f3f03093bee3410bc36d2d40b4951a469f294188d21d1757b4f1e2ac42f54535`;
  `verify ok: true`, 3/3 artifacts checked and OK. Report regenerates
  byte-identically (SHA-256
  `e07d0bcd0858d1ccd8d0a5d4c00e902eb3ece931456e27d811bd97e20befa97d`).
- 19 work items: 1 `PUBLISHED` (PR #6), 18 `NEEDS_HUMAN` (15 rule-not-allowed,
  3 excluded because open draft PRs #2/#3/#4 already cover those issues).
  After the single budgeted publication, later scans honestly reported
  `eligible: 0` while continuing to scan and heartbeat.
- PR #6: issue `AaKJ47iBvqd8CN3Eg_tH`, rule `javascript:S7773`,
  `test/morgan.js:1122`, candidate `f26256a35526f863afc07ccb64b0ca216163b887`
  (1 file, +1/-1; `parseFloat` → `Number.parseFloat`), fresh-worktree
  `PROCESS` checks `install` / `tests` / `lint` all `PASSED`, SonarQube PR
  analysis `59e077d5-455b-451e-bee9-231db5e642ce` at the exact candidate SHA
  with gate `OK` and target patch verified, target CI `Analyze (javascript)` /
  `verify` / `CodeQL` all `SUCCESS`.
- Tirion session `sess_23e0302f241a077d`: completed, exit 0, 5 model steps,
  served model `qwen/qwen4-35b-a3b`, `sandbox_degraded: true`; 59,978 input /
  1,304 output (508 reasoning) / 42,240 cached input tokens; pricing unknown.
- Target PRs #1–#4 and #6 are open drafts and unmerged; PR #5 is closed
  historical evidence from the stopped 14-minute v7 attempt.
- Source validation: `npm run check` passes Prettier, ESLint
  `--max-warnings=0`, `tsc --noEmit`, build, and **77/77 tests**. Source commit
  `704af8f` passed CI run `50992815611`; orchestrator SonarQube `main` gate is
  **OK** (analysis `de6ffe38-c72d-4b92-9354-f723ab262c1a`, revision `704af8f`).

## Earlier clean six-hour run (v6, historical fallback only; not the submitted run)

- `night-20261221-sixhour-v6`, `2026-12-21T07:58:26.885Z` →
  `2026-12-21T13:58:27.520Z`, 24 scans / 0 failures, 359 heartbeats,
  447 events, 1 verified draft PR #4 (issue `AaKJ47iBvqd8CN3Eg_tG`,
  `test/morgan.js:1053`, candidate
  `fe2f32608f8868d57d6071f311f2a92f865cfcf6`, Sonar analysis
  `7347dad7-7af6-41d6-9685-a6efeb23f47c`), 17 `NEEDS_HUMAN`, 1 skipped by
  budget, `verify ok`.
- v6 ran on source `f84b439`, before the final Tirion re-authoring commit
  `e940e53`; v9 was launched to align the six-hour log, final production
  source, and published draft PR on the same codebase.

## Honest disclosures to include

- **Run history:** v4 was cut off by host poweroff at 5 h 15 m; v5 completed
  after a 7 h 45 m host auto-suspend gap. Both are supplementary and
  **non-qualifying**. v6 completed cleanly on pre-re-authoring source, but is
  retained only as disclosed historical fallback evidence and is **not** the
  submitted qualifying run. v7 was stopped after 14 minutes (real draft PR #5, closed and branch
  deleted before v9; not qualifying). v8 failed fast after ~5 minutes because
  the publisher treated closed PR #5 as a live target; fixed in `704af8f`
  (closed PRs are history only; four regression tests added) and v8 is not
  qualifying/exported. **v9 is the qualifying run on final production source.**
- **v9 network events:** 5 scans failed on SonarQube API timeouts / fetch
  failure and recovered on later scans; the watch kept heartbeating and did not
  restart. No prompts, code/policy changes, recoveries, or process restarts
  occurred during v9.
- **Tool/model disclosure:** the OpenCode coding-agent harness was used for the
  initial prototype, the test suite, docs/demo, rewrite orchestration, and
  final validation; recorded model labels include **DeepSeek V4.1 Flash 1214
  Free** (earlier labels are not claimed where unrecorded). During the final
  preparation pass, all 28 production source files under `src/**/*.ts` were
  re-authored/refactored with real headless Tirion CLI sessions in isolated
  worktrees (primary rewrite model
  `nvidia/nemotron-3.5-super-vl-120b-a12b`; targeted syntax/lint continuations
  on `nvidia/nemotron-3.5-lightning-30b-a3b`): 6,501 insertions/deletions
  across 8,488 → 9,833 lines; sanitized evidence in
  `docs/evidence/tirion-reauthoring.json`. Tests were not rewritten by Tirion
  (fixture ids and the closed-PR publisher regression tests were updated with
  OpenCode), and this pass is not claimed to have uniquely rewritten every line
  from scratch. Tirion also performed all live target repairs (v9 served
  `qwen/qwen4-35b-a3b`) and a separate real headless Tirion session
  (`sess_8d461670cc79a8e4`, low reasoning effort) drafted the morning-dashboard
  feature, was stopped after looping on failures, and OpenCode fixed two
  integration defects and ran final validation (pre-fix 71/73, post-fix 77/77).
  Omega role nodes are deterministic tool boundaries executed by the real Omega
  runtime, with live model reasoning inside Tirion. The final v9 live-capture
  demo uses human narration recorded by the project owner on a phone for 10 of
  11 scenes (no synthetic/cloned TTS; the 1:44–2:04 Exact-head proof scene was
  intentionally left silent at the owner's request); the earlier v6 narrated
  cut used gTTS and is historical fallback only, not the submission video.
  Crash footage is an explicitly labeled fake-GitHub test harness using a real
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

- Curated v9 export hashes match `export-manifest.json`; secret-pattern scan
  found 0 hits; no raw sessions/transcripts/env files in `runs/`.
- `report` regenerates identically from the exported v9 run (Markdown SHA-256
  `e07d0bcd0858d1ccd8d0a5d4c00e902eb3ece931456e27d811bd97e20befa97d`).
- `dashboard` generates the self-contained HTML artifact from the curated v9
  export only: 13,810 bytes, SHA-256
  `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`;
  repo copies `docs/demo/morning-dashboard.html` and `docs/index.html`; hosted
  at https://dontuknow.me/nightshift-proof/ after the docs commit deploys.
- Primary v9 live-capture demo final cut
  `docs/demo/nightshift-proof-demo-v9-final.mp4` is 176.0 s (≤180 s;
  1920×1080, 30 fps, H.264 High/yuv420p, 5,280 frames, AAC stereo 48 kHz),
  28,085,656 bytes, SHA-256
  `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`; full
  decode clean. Human narration was recorded by the project owner for 10 of 11
  scenes (no synthetic/cloned TTS); the 1:44–2:04 Exact-head proof scene is
  intentionally silent at owner request. Video stream copied from the silent
  source cut `docs/demo/nightshift-proof-demo-v9-silent.mp4` (176.0 s,
  24,513,121 bytes, SHA-256
  `fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`); source
  recordings in `docs/demo/recordings/` and timing/processing evidence in
  `docs/evidence/demo-voiceover-v9.json`. YouTube/Loom upload remains a human
  step.
- Earlier narrated demo `docs/demo/nightshift-proof-demo.mp4` is 179.400 s
  (≤180 s), decodes cleanly, includes gTTS audio and captions; it shows v6
  evidence, is disclosed as such, and is **not** the submission video.
- `npm run check` passes 77/77 tests. Source commit `704af8f` passed CI run
  `50992815611`; orchestrator SonarQube `main` gate is **OK** (analysis
  `de6ffe38-c72d-4b92-9354-f723ab262c1a`, revision `704af8f`).
  Latest verified demo/docs commit `52ae9db` passed CI run `51325955403` and
  Pages run `51325953408`; orchestrator SonarQube `main` gate is **OK**
  (analysis `307faba3-b87c-47ca-be6a-814d615d5ec0`, revision `52ae9db`).
  Hosted dashboard returned HTTP 200 and matched `docs/index.html`
  byte-for-byte. The v9 docs-sync commit is re-verified in the progress log.

## Exact live submission form fields (from hackathon API)

The hackathon form uses these fields (verified 2026-12-21):

| Form field | Type | What to enter |
| --- | --- | --- |
| Project title | short, required | `NightShift Proof` |
| Demo video | link, required | **YouTube or Loom URL** (public/unlisted, ≤3 min). The final narrated v9 cut `docs/demo/nightshift-proof-demo-v9-final.mp4` (176.0 s, SHA-256 `38fb38da…`) is ready; a human must upload it to YouTube/Loom and copy that URL here. A raw repo path is not a valid link field. Do not substitute the older narrated v6 fallback (`docs/demo/nightshift-proof-demo.mp4`, 179.4 s; PR #4). |
| GitHub repository | link, required | `https://github.com/Puneethnitc/nightshift-proof` |
| SonarQube Cloud project | link, required | `https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-proof` (quality gate passing on `main`) |
| Run log | link, required | `https://github.com/Puneethnitc/nightshift-proof/blob/main/runs/night-20261222-sixhour-v9/events.jsonl` (or the `runs/night-20261222-sixhour-v9/` folder link) |
| What chore do your agents take care of, and how do they work? | long, required | Use the copy/paste answer below. |
| How far did you take Tirion, Omega and SonarQube? | radio, required | **`Best: Omega agents hand every code change to Tirion, and nothing merges until SonarQube passes it`** (nothing merges autonomously at all; draft PRs await human review after exact-head SonarQube gate `OK`). |
| Your morning report | link, optional | `https://dontuknow.me/nightshift-proof/` (hosted HTML morning dashboard; repo copy `docs/demo/morning-dashboard.html`). |
| What did you like about Tirion, and what would you improve? | long, required | Paste the Tirion feedback section from `docs/FEEDBACK_FORM_RESPONSE.md`. |
| What did you like about Omega, and what would you improve? | long, required | Paste the Omega feedback section from `docs/FEEDBACK_FORM_RESPONSE.md`. |
| Links to your social media posts | links, optional (bonus) | Public X and LinkedIn post URLs after posting drafts from `docs/SOCIAL_POSTS.md`. |
| Did you star Omega GitHub Repository? | radio, required | `Yes, I want to participate in the Apple HomeView giveaway!` after starring https://github.com/future-agi/omega (or the honest "No" option). |
| Your GitHub username | link, required | `Puneethnitc` |

### Copy/paste answer: chore and agent workflow

> My agents take care of low-risk SonarQube Cloud repository maintenance overnight: they turn selected `javascript:S7773` findings into proof-carrying draft PRs and leave everything else for a human. The Omega crew has explicit roles and typed, hash-linked handoffs: Scout reads real SonarQube Cloud issues; Policy admits only a narrow allowlist (`javascript:S7773` in `test/morgan.js`, max 1 file / 2 changed lines) and quarantines everything else as `NEEDS_HUMAN`; Planner creates a bounded work order; RepairSupervisor runs a real headless Tirion CLI session in an isolated Git worktree; Publisher creates a pending draft PR; Verifier checks out the immutable candidate SHA in a fresh detached worktree and runs pinned `npm ci`, tests, and lint; SonarVerifier waits for exact-head SonarQube PR analysis with quality gate `OK` and verifies the target patch on the exact candidate tree; Publisher finalizes the same draft PR in place only after every gate passes; Reporter emits a deterministic morning report from the hash-linked ledger. Nothing merges and nothing is pushed to the base branch. Execution is at-least-once with effectively-once external effects via deterministic IDs/reconciliation: if the process is killed after PR creation but before its local checkpoint, resume reconciles and reuses the same PR without calling Tirion again or creating a duplicate. The qualifying six-hour run (`night-20261222-sixhour-v9`) ran on final production source `704af8f` and completed naturally with zero interventions: 24 scans (19 completed, 5 transient SonarQube timeouts/fetch failures that recovered), 359 heartbeats, 446 ledger events, 1 verified draft PR (#6), 18 `NEEDS_HUMAN`, and ledger `verify ok`. Earlier v4/v5/v7/v8 attempts are disclosed as non-qualifying (host poweroff, host suspend, stopped attempt, closed-PR publisher bug fixed in `704af8f`); v6 is retained only as disclosed historical fallback. A separate real headless Tirion session drafted the HTML morning dashboard feature; OpenCode fixed two integration issues and validated the final 77/77 test suite. Omega role nodes are deterministic tool boundaries executed by the real Omega runtime, with live model reasoning inside Tirion.

## Human-only remaining steps

1. Upload the final narrated v9 file
   `docs/demo/nightshift-proof-demo-v9-final.mp4` (176.0 s; 28,085,656 bytes;
   SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`)
   to **YouTube or Loom** (public or unlisted); copy that URL into the Demo
   video field. It has owner-recorded human narration for 10 of 11 scenes,
   with the 1:44–2:04 Exact-head proof scene intentionally silent at owner
   request — confirm that silence looks deliberate and the other audio is
   clear when watching it end-to-end logged out. The earlier narrated v6 file
   `docs/demo/nightshift-proof-demo.mp4` (179.4 s) is only a fallback, is not
   the submission video, and is disclosed as showing v6/PR #4.
2. Open the hackathon feedback form and paste the relevant Tirion and Omega
   sections from `docs/FEEDBACK_FORM_RESPONSE.md`; submit and save
   confirmation.
3. Post the X and LinkedIn drafts from `docs/SOCIAL_POSTS.md` with required
   tags and truthful links; copy both public post URLs into the submission.
4. Fill the hackathon submission form using the exact fields above (repo,
   orchestrator SonarQube project, run log, uploaded v9 YouTube/Loom demo
   video URL, feedback answers,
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
> (`night-20261222-sixhour-v9`, on final production source `704af8f`) ran
> continuously with zero run interventions: 24 scans (5 transient SonarQube
> failures that recovered), 359 heartbeats, 446 ledger events, `verify ok`,
> and one verified draft PR (#6); 18 items were quarantined for humans. The
> primary 176.0-second v9 live-capture demo cut (owner-recorded human narration
> for 10 of 11 scenes, with the 1:44–2:04 Exact-head proof scene intentionally
> silent; awaiting YouTube/Loom upload) shows the v9 run and real ledger
> handoffs, a labeled scratch-repo headless Tirion repair capture, live CLI
> verification, live public PR #6 exact-head proof, the hosted v9 morning
> dashboard, and a clearly labeled fake-GitHub crash harness with real
> SIGKILL/resume and no duplicate PR. The earlier 179.400-second narrated demo
> shows v6/PR #4 and a real headless Tirion dashboard build-session trace; it
> is a disclosed historical fallback and is **not** the submission video. No autonomous merge. Earlier v4/v5/v7/v8 attempts
> are disclosed as non-qualifying. Final production `src/` (28 files;
> 6,501 insertions/deletions across 8,488 → 9,833 lines) was
> re-authored/refactored through real headless Tirion sessions (evidence
> `docs/evidence/tirion-reauthoring.json`); the initial prototype, test suite,
> docs/demo, orchestration, and validation used the OpenCode harness (label
> DeepSeek V4.1 Flash 1214 Free); real repairs were served by Tirion model
> `qwen/qwen4-35b-a3b`; the dashboard feature was drafted by a real headless
> Tirion session (`sess_8d461670cc79a8e4`) and completed by OpenCode with two
> integration fixes; Omega role nodes are deterministic tool boundaries.
