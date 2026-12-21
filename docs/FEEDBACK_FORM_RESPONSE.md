# Feedback form response (ready to submit)

The feedback form is an external hackathon form that requires the human
account holder to open and submit it; no automated form submission is
attempted here. These answers are written for copy/paste and use only
sanitized, reproducible observations from this project. The clean v6 run, the
179.4-second demo, and the hosted morning dashboard are complete; only a
YouTube/Loom video upload, social posts, and the human form submission remain.

## Submission quick facts

| Field | Value |
| --- | --- |
| Project | **NightShift Proof** — autonomous repository maintenance with receipts |
| Hackathon | WeMakeDevs Night Shift (December 2026) |
| Orchestrator repo | https://github.com/Puneethnitc/nightshift-proof |
| Target repo | https://github.com/Puneethnitc/nightshift-target-morgan |
| Orchestrator SonarQube project | https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-proof |
| Target SonarQube project | https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-target-morgan |
| Clean six-hour run | `night-20261221-sixhour-v6` — qualifying, completed naturally `2026-12-21T07:58:26.885Z` → `2026-12-21T13:58:27.520Z` (6 h 0 m 0.635 s wall / 21,600,003 ms monotonic), 24 scans, 0 failures, 359 heartbeats, 447 ledger events, `verify ok: true` |
| Verified draft PR from clean run | https://github.com/Puneethnitc/nightshift-target-morgan/pull/4 (candidate `fe2f32608f8868d57d6071f311f2a92f865cfcf6`; open draft, unmerged) |
| Demo video (≤180s) | `docs/demo/nightshift-proof-demo.mp4` — 179.400 s, 1920×1080, 30 fps, SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00` (upload to YouTube or Loom for the form link) |
| Hosted morning dashboard | https://dontuknow.me/nightshift-proof/ (generated only from curated v6 export; repo copy `docs/demo/morning-dashboard.html`) |
| Dashboard build evidence | `docs/evidence/dashboard-tirion-session.json` (Tirion session `sess_8d461670cc79a8e4`, ordered patch timeline, pre-fix 71/73, OpenCode integration fixes) |
| Tirion re-authoring evidence | `docs/evidence/tirion-reauthoring.json` — 28 production `src/**/*.ts` files written/re-authored via real headless Tirion sessions in isolated worktrees (6,501 insertions/deletions across 8,488 → 9,833 lines), validated 73/73; initial prototype/tests/docs used OpenCode |
| Latest code/evidence CI / SonarQube main gate | CI run `50856708157` success on `afd3bae`; SonarQube `main` gate **OK**, analysis `3386eb18-7f15-487c-9a59-f91a42a313e3`, revision `afd3bae`; final docs/demo HEAD re-verified in progress log |
| Target branch correction | Target repository default branch is `master` (not `main`); target SonarQube `master` gate `OK` |
| Other AI coding assistance | OpenCode coding-agent harness for initial prototype, 73-test suite, docs/demo, rewrite-session orchestration, and verification; session model label `DeepSeek V4.1 Flash 1214 Free` (earlier labels not claimed where unrecorded) |
| Actual Tirion served model | `qwen/qwen4-35b-a3b` (NVIDIA provider profile, `openai_compatible`) |

## Tirion feedback

### Version and invocation

- **Version:** `tirion 0.5.0.983+a793bae22837`.
- **Repair mode:** non-interactive headless CLI, prompt on stdin, `--format
  result-json --result-file <external-artifact> --prompt-permission-mode
  fail-on-ask --timeout ... --max-model-requests ... --no-subagents`, launched
  inside an isolated Git worktree by the Omega-supervised repair adapter.
- **Model metadata:** local NVIDIA provider profile; explicit
  `TIRION_BUILD_BASE_MODEL=qwen/qwen4-35b-a3b` override after the default
  `moonshotai/kimi-k3.1-pro` profile returned HTTP 429. The machine-readable
  result exposed `effective_model: qwen/qwen4-35b-a3b`. The agent's filesystem
  sandbox reported `sandbox_degraded: true` because this host restricts
  unprivileged user namespaces; network was not isolated.

### What worked

- Headless stdin prompting plus `--format result-json` is a genuinely useful
  governed-worker contract. The orchestrator captured a session ID, structured
  outcome, exit code, effective model, model-step count, token usage, filesystem
  sandbox status, and the exact patch without scraping a terminal.
- `fail-on-ask` prevented silent approval prompts. It also exposed a real
  integration lesson: a model working in a fresh worktree without
  `node_modules` tried to install dependencies and hit an interactive approval.
  The production task prompt now states up front that dependencies are absent,
  forbids installs/network/test execution inside the worker, and leaves
  independent verification to pinned orchestrator commands. Every real repair
  after that change completed offline within the worktree.
- Real repairs produced minimal, correct patches and structured receipts:
  - `sess_755bcdc071a34f09` (pre-qualifying v4): changed `parseFloat(line)` to
    `Number.parseFloat(line)` in `test/morgan.js`, leading to draft PR #2.
  - `sess_4b090e7962299d90` (supplementary v5): the same one-line rule fix at
    another `javascript:S7773` site, leading to draft PR #3.
  - `sess_0808df2b1acf5450` (clean v6): one-line change at
    `test/morgan.js:1053` (`parseFloat(line)` → `Number.parseFloat(line)`),
    completed with exit code 0, 17 model steps, 223,463 input tokens, 5,924
    output tokens, and 3,367 reasoning tokens; pinned checks and exact-head
    SonarQube verification then produced draft PR #4.
- Usage data was machine-readable. Pricing was explicitly unattributed/
  unavailable rather than guessed, so the report correctly leaves cost unknown
  instead of fabricating a dollar figure.
- The same headless contract also worked for a real **dashboard feature build**:
  session `sess_8d461670cc79a8e4` (served model `qwen/qwen4-35b-a3b`, low
  reasoning effort, `fail-on-ask`, `--no-subagents`, publisher/Sonar tokens
  removed from child env) authored the initial shared report model
  (`src/reporting/model.ts`), Markdown refactor (`src/reporting/markdown.ts`),
  self-contained HTML renderer (`src/reporting/html.ts`), CLI wiring
  (`src/nightshift.ts`), and tests (`tests/unit/html-report.test.ts`). The
  sanitized tool stream shows 81 tool starts (`read_slice` 43, `shell` 22,
  `apply_patch` 8, `grep` 7, `diff_context` 1), ordered `apply_patch`
  create/edit events, successful `tsc` checks, and `npm run check` at 71/73
  before OpenCode fixed two integration defects (payload field extraction in
  the shared model; unsafe-URL handling/test ordering). Post-fix validation
  passed 73/73 and Markdown output remained byte-identical. Evidence:
  `docs/evidence/dashboard-tirion-session.json`.

### Exact friction and failures

- **HTTP 429 masked as retry/timeout:** the default `moonshotai/kimi-k3.1-pro`
  profile returned HTTP 429 from the provider. Tirion retried stream
  reconnects until its timeout and reported `timed_out`/exit 143, with the real
  429 visible only in stderr (three quarantined attempts). `result-json` did not
  carry a structured provider-status/retry-cause field.
- **No fallback profile chain in the CLI configuration used here:** switching
  to the existing NVIDIA provider profile with
  `TIRION_BUILD_BASE_MODEL=qwen/qwen4-35b-a3b` worked, but the operator had to
  discover and set the override manually. There was no declared fallback order
  or model-specific quota classification.
- **Offline worktree friction:** in a clean worktree without `node_modules`, a
  worker naturally considers installing dependencies. With `fail-on-ask` that
  becomes a dead end. The prompt-side workaround works, but an explicit
  offline/no-dependency worker mode would be safer and clearer.
- **Memory extraction request in usage data:** one late memory-extraction
  request appeared in the usage ledger against the default provider/profile
  with `usage_unavailable_reason: attempt_not_accepted`. It did not affect the
  completed repair, but it made the request ledger noisier than the actual task
  model requests. The evidence subset records the task model and totals; raw
  transcripts are not committed.
- **Result schema naming:** `result.json` uses snake_case fields
  (`session_id`, `effective_model`, `model_steps`, `exit_code`) while project
  schemas and docs often use camelCase. A published schema/version would reduce
  adapter guesswork.
- **Long debugging loops and token amplification:** in the dashboard session,
  the resumed run used 45 model steps, 51 tool calls (48 successes, 3 errors),
  2,775,353 input / 31,304 output / 20,590 reasoning tokens (estimated cost
  null) over about 43 minutes of stream time, including an initial attempt
  `sess_bf2c625940af2439` stopped after repeated `read_slice` argument-schema
  errors. The main session still looped on a failing-test diagnosis and was
  stopped by SIGTERM; two OpenCode integration fixes completed it. Better
  argument validation feedback and a built-in stop/loop budget would save
  substantial tokens and operator time.

### Missing capabilities / suggestions

1. Put provider HTTP status, request attempt, retry cause, and whether an error
   is retryable/quota-related directly in `result-json` instead of only stderr.
2. Support a first-class ordered fallback model/profile chain with per-model
   quota failure classes, so an unattended six-hour run can fail over without
   operator intervention.
3. Add an explicit "no dependencies installed / offline inspection only" prompt
   or mode, and keep `fail-on-ask` behavior distinct from model tool errors.
4. Publish versioned JSON schemas for `result-json` (and a camelCase option),
   including clear `task` vs auxiliary `memory_extraction` request accounting.
5. Expose an easy way to inspect a session's high-level tool trace without
   reading raw transcript files, so evidence curation does not require handling
   sensitive transcript data.
6. Add clear per-tool argument-schema diagnostics and a configurable
   repeated-failure/loop budget so an unattended session stops with a concise
   failure summary instead of burning tokens on the same failing check.

### Sanitized reproduction references

- Dry-run/real repair command shape:
  `tirion --prompt - --cd <fresh-worktree> --format result-json --result-file
  <external-state>/result.json --prompt-permission-mode fail-on-ask --timeout
  600 --max-model-requests 20 --no-subagents`
- Clean-run receipt: `docs/evidence/pr4-tirion-result.json`,
  `docs/evidence/pr4-verification.json`, `docs/evidence/pr4-candidate.patch`,
  and `docs/evidence/v6-run-verification.json`.
- Candidate SHA for clean v6: `fe2f32608f8868d57d6071f311f2a92f865cfcf6`.
- Draft PR: https://github.com/Puneethnitc/nightshift-target-morgan/pull/4
- Run log: `runs/night-20261221-sixhour-v6/` (public-safe export only; raw
  sessions stay external).

## Omega feedback

### Version and usage

- **Packages:** `@future-agi/omega-core@1.5.0`,
  `@future-agi/omega-sdk@1.5.0`, `@future-agi/omega-memory@1.5.0`; Omega CLI
  `1.5.0`.
- **Production workflow:** `defineWorkflow` + `tool` definitions executed by
  `AgentWorkflowRunner` with `durability: "sync"`, awaited `onCheckpoint`,
  serialized hash-linked evidence ledger, file checkpoints, and single-writer
  leases. Explicit role boundaries and typed, hashed handoffs connect:
  `Scout → Policy → Planner → RepairSupervisor → Publisher (pending) →
  Verifier → SonarVerifier → Publisher (finalize) → Reporter`.
- **Transparency note:** the role nodes are deterministic Omega tools, not
  independent free-form LLM personas. Live model reasoning in the production
  graph occurs inside the supervised headless Tirion repair worker. Omega
  provides the actual workflow runtime, role boundaries, checkpoint/resume, and
  sandboxed supervision.

### What worked

- `AgentWorkflowRunner` completed-node semantics were useful and testable:
  resume did not re-execute completed nodes, while an externally completed
  effect (draft PR) was reconciled from the publisher's durable intent and
  deterministic branch/marker instead of creating a duplicate PR.
- Awaited `onCheckpoint` made atomic checkpoint persistence straightforward.
  The crash suite kills a real detached child with `SIGKILL` after the remote
  draft PR exists but before the local publication checkpoint, then resumes.
  Result: one PR before, same PR after, one create call, one push call, zero
  duplicate PRs.
- The workflow/schema/ledger stack made the morning report deterministic:
  counts, failures, skips, and handoffs came from structured records, not from
  an LLM summarizing its own claims.
- Omega's sandbox behavior was safe but strict: it rejected call-level `PATH`
  and `HOME` overrides with a clear allowlist error. Removing those overrides
  and passing only model credentials/provider settings fixed the production
  adapter while keeping publisher/SonarQube secrets out of the worker.

### Exact friction and failures

- **Host sandbox degradation:** this host restricts unprivileged user
  namespaces, so Omega could not enforce local egress isolation. Production run
  metadata records `network: "full"`, `confineShell: "off"`, and the host
  limitation instead of claiming full confinement.
- **Environment override ergonomics:** `LocalSandbox` refused child-level
  `PATH`/`HOME` overrides. That is a defensible safety property, but adapting a
  CLI worker required another test-driven iteration and should be documented
  prominently with the exact error.
- **Host suspend was an OS/host event, not an Omega crash:** v5's Node process
  survived a 7h45m GNOME auto-suspend and continued after resume; because the
  watch deadline is monotonic it still recorded 6h active runtime, but wall
  time was 13h45m. We do **not** claim v5 as an uninterrupted qualifying run.
  For v6, GNOME idle suspend was disabled and the run completed naturally at
  `2026-12-21T13:58:27.520Z`: 6 h 0 m 0.635 s continuous wall time,
  21,600,003 ms monotonic, 24 scans, 0 failures, 359 heartbeats, 1 published
  draft PR (#4), 17 `NEEDS_HUMAN`, 1 skipped by budget, and `verify ok: true`
  with 447 ledger events. The host charger was briefly disconnected mid-run
  and reconnected around `13:11Z` before battery exhaustion; no run process,
  state, policy, target, or timing was touched, and the run remained
  continuous. One scan immediately after resume in v5 failed with `fetch
  failed` before networking returned; later scans succeeded, while v6 had zero
  scan failures.
- **No built-in general external-effect outbox:** correct reconciliation of a
  side effect performed just before a crash required project-level
  intent/marker/branch logic in the publisher. Omega's checkpoint recovery
  alone cannot know about external GitHub effects.

### Missing capabilities / suggestions

1. Ship a documented reference pattern (or helper) for at-least-once workflow
   recovery with external effects: durable intent before the call, deterministic
   idempotency identity, reconciliation on resume, and a recovery receipt.
2. Provide a clear compatibility matrix and examples for sandbox environment
   inheritance (`PATH`, `HOME`) versus explicit per-call environment. Explain
   how a worker that needs the host toolchain should be configured when local
   egress/namespace confinement is unavailable.
3. Surface more actionable sandbox diagnostics in checkpoint/event metadata
   (attempted mode, fallback, reason) so reports can distinguish
   `sandbox_degraded` from an ordinary tool failure.
4. Add a small operator-facing inspect command for checkpoints/step summaries
   (without raw prompts) to make crash forensics faster.
5. Offer a simple workflow-version migration/compatibility story; resume
   correctly refuses incompatible workflow versions, but operators need a
   documented upgrade path.

### Sanitized reproduction references

- Orchestrator repository: https://github.com/Puneethnitc/nightshift-proof
- Crash harness (clearly labeled test-only fake GitHub, real detached child and
  real `SIGKILL`): `scripts/demo-crash-recovery.mjs`.
- Integration tests: `tests/integration/crash-recovery.test.ts`,
  `tests/integration/workflow.test.ts`, `tests/integration/github-publisher.test.ts`.
- Clean run start metadata: `runs/night-20261221-sixhour-v6/events.jsonl`
  (`watch.started` event) records Omega `1.5.0`, workflow `4.0.0`, clean
  worktree, target base SHA, policy digests, and sandbox limitation.
- Target draft PR #4:
  https://github.com/Puneethnitc/nightshift-target-morgan/pull/4

## Other tools and model disclosure

- The **OpenCode** coding-agent harness was used to write the initial prototype
  and the 73-test suite, orchestrate the rewrite worktrees/sessions, run final
  validation, and produce docs/demo/submission materials. Recorded model
  labels include **DeepSeek V4.1 Flash 1214 Free**; not every earlier session
  recorded a model label, so unverified attribution is not claimed.
- During the final preparation pass, all 28 production source files under
  `src/**/*.ts` were re-authored/refactored with real headless Tirion CLI
  sessions in isolated worktrees (primary model
  `nvidia/nemotron-3.5-super-vl-120b-a12b`; targeted syntax/lint continuations
  on `nvidia/nemotron-3.5-lightning-30b-a3b`):
  **6,501 insertions/deletions across 8,488 → 9,833 lines**. Sanitized
  sessions/outcomes/diff stats are in `docs/evidence/tirion-reauthoring.json`.
  The tests were not rewritten by Tirion (one fixture id was updated with
  OpenCode for the fresh-run PR #4 exclusion config), and the pass is not
  claimed to have independently redesigned every line from scratch.
- A real headless Tirion session (`sess_8d461670cc79a8e4`) also drafted the
  morning-dashboard feature and was stopped after looping on failures; OpenCode
  then fixed two integration defects and ran final validation.
- The only live model inside the production NightShift Proof runtime is the
  headless Tirion worker, which actually served `qwen/qwen4-35b-a3b` on the
  local NVIDIA `openai_compatible` provider profile. Omega role nodes are
  deterministic tools executed by the real Omega workflow runtime.
- No GitHub Copilot, Cursor, Claude Code, or Codex runtime is part of the
  project. Speech narration for the demo was generated with Google
  Text-to-Speech (`gTTS`); demo assets and terminal recordings are real
  captures assembled with FFmpeg/Pillow. The crash segment explicitly labels
  itself as a test harness using a file-backed fake GitHub, not a production
  PR.

## Honest run-history disclosure

- **v4** (`night-20261219-sixhour-v4`) published draft PR #2, then was cut off
  by a host poweroff at 5h15m; aborted and not qualifying.
- **v5** (`night-20261220-sixhour-v5`) completed after a 7h45m host
  auto-suspend gap (13h45m wall time, 6h monotonic runtime), published draft
  PR #3, and is retained only as supplementary evidence; **not** claimed as
  the uninterrupted six-hour qualifying run.
- **v6** (`night-20261221-sixhour-v6`) completed naturally at
  `2026-12-21T13:58:27.520Z` after 6 h 0 m 0.635 s continuous wall time
  (21,600,003 ms monotonic), with zero run interventions/restarts: 24 scans
  completed, 0 scan failures, 359 heartbeats, 447 ledger events, 1 PUBLISHED
  draft PR (#4), 17 `NEEDS_HUMAN` (15 rule-not-allowed, 2 already covered by
  PRs #2/#3), and 1 `SKIPPED: NEW_PR_BUDGET_REACHED (1)`. `verify` passed
  (`ok: true`, 3/3 artifacts); exported to `runs/night-20261221-sixhour-v6/`
  and summarized in `docs/evidence/v6-run-verification.json`. The charger was
  briefly disconnected mid-run and reconnected around `13:11Z`; no run state
  or process was touched. This is the qualifying run.
- **Accidental local watch run:** `night-20261221T154657-ebfc` was started
  locally around 15:46Z and immediately SIGTERM'd; local state was removed, no
  target PR/branch or external side effect was created, and target PRs remained
  #1–#4. It is not qualifying evidence.
- Earlier draft PR #1 came from the manual headless-repair integration spike.
  PRs #1–#4 are all drafts and unmerged; a human decides what to do with them.

## Human-only remaining steps

1. Open the hackathon feedback form and paste the relevant Tirion and Omega
   sections above; submit it and save confirmation.
2. Publish the final video (`docs/demo/nightshift-proof-demo.mp4`, 179.4 s) to
   **YouTube or Loom** (public or unlisted) and copy the URL into the Demo
   video field.
3. Post the truthful X and LinkedIn updates from `docs/SOCIAL_POSTS.md` with
   the required tags, then copy both public post URLs into the submission.
4. Fill the hackathon submission form using the exact fields in
   `docs/SUBMISSION_PACKET.md` (repo, orchestrator SonarQube project, run log,
   hosted demo URL, feedback answers, optional hosted morning dashboard link
   https://dontuknow.me/nightshift-proof/, social URLs, Omega star radio, and
   GitHub username `Puneethnitc`); save the confirmation.
5. Star the Omega repository if using that optional prize path.
