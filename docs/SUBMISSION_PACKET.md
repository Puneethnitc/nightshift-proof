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
| Run completion evidence | `docs/evidence/v6-run-verification.json` |
| Verified draft PR | https://github.com/Puneethnitc/nightshift-target-morgan/pull/4 |
| Candidate SHA | `fe2f32608f8868d57d6071f311f2a92f865cfcf6` |
| Demo video | `docs/demo/nightshift-proof-demo.mp4` (173.621 s, 1920×1080, 30 fps) |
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
- **v6 host note:** no prompts, code/policy changes, or restarts occurred
  during v6. The host charger was briefly disconnected mid-run and reconnected
  around `13:11Z` before battery exhaustion; no run process, state, policy,
  target, or timing was touched, and the run remained continuous.
- **Tool/model disclosure:** implementation and verification used OpenCode
  coding-agent sessions; the final session model label is **DeepSeek V4.1
  Flash 1214 Free**, and earlier session model labels are not claimed where not
  recorded. Tirion performed the live target repairs and served
  `qwen/qwen4-35b-a3b`; Omega role nodes are deterministic tool boundaries
  executed by the real Omega runtime, with live model reasoning inside Tirion.
  Orchestrator code was primarily built through OpenCode sessions, not solely
  by Tirion. Demo narration is gTTS; crash footage is an explicitly labeled
  fake-GitHub test harness using a real SIGKILL/resume.
- **Limits:** no autonomous merge; local hash-linked ledger is tamper-evident,
  not signed/remotely immutable; tests/SonarQube are evidence, not formal
  correctness proof; host restricts unprivileged user namespaces so
  `sandbox_degraded: true` / full network / no shell confinement; execution is
  at-least-once with effectively-once external effects via reconciliation, not
  magical exactly-once.

## Agent-completed verification

- Curated v6 export hashes match `export-manifest.json`; secret-pattern scan
  found 0 hits; no raw sessions/transcripts/env files in `runs/`.
- `report` regenerates identically from exported run.
- Demo is 173.621 s (≤180 s), decodes cleanly, includes audio and captions,
  and was frame-QC'd across all segments.
- `npm run check` passes 69/69 tests; final evidence commit `f0f43b0` passed
  CI run `50831840345` and orchestrator SonarQube `main` gate is **OK**
  (analysis `4adf862a-6f82-4cae-a651-b394ed3be46e`, revision `f0f43b0`).
  A subsequent docs-only commit records this verification; final HEAD
  CI/Sonar results are reported in the submission session.

## Human-only remaining steps

1. Upload/publish `docs/demo/nightshift-proof-demo.mp4` to a host accepted by
   the submission form if a hosted video URL is required; copy the URL into
   the packet/form.
2. Open the hackathon feedback form and paste the relevant Tirion and Omega
   sections from `docs/FEEDBACK_FORM_RESPONSE.md`; submit and save
   confirmation.
3. Post the X and LinkedIn drafts from `docs/SOCIAL_POSTS.md` with required
   tags and truthful links; copy both public post URLs into the submission.
4. Fill the hackathon submission form with repo, SonarQube project(s), run
   log/export, demo URL, feedback confirmation, and social URLs; save the
   confirmation.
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
> humans and 1 was skipped by budget. The 173.6-second demo includes a clearly
> labeled fake-GitHub crash harness with real SIGKILL/resume and no duplicate
> PR. No autonomous merge. Earlier v4/v5 runs are disclosed as non-qualifying
> due to host poweroff/suspend. Orchestrator implementation used OpenCode
> coding-agent sessions (final session label: DeepSeek V4.1 Flash 1214 Free);
> real repairs were served by Tirion model `qwen/qwen4-35b-a3b`; Omega role
> nodes are deterministic tool boundaries.
