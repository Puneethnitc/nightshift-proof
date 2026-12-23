# Feedback form response (ready to submit)

The feedback form is an external hackathon form that requires the human
account holder to open and submit it; no automated form submission is
attempted here. These answers are written for copy/paste and use only
sanitized, reproducible observations from this project. The fresh v9 run on final production source and the
hosted morning dashboard are complete. The final v9 live-capture demo cut uses
the project owner's own recorded narration for 10 of 11 scenes (no
synthetic/cloned TTS, with the 1:44–2:04 Exact-head proof scene intentionally
left silent at owner request) and awaits a human YouTube/Loom upload; the
earlier narrated 179.4-second v6 demo remains a disclosed historical fallback
and is not the submission video. Only the YouTube/Loom upload, social posts,
and the human form submission remain.

## Submission quick facts

| Field | Value |
| --- | --- |
| Project | **NightShift Proof** — autonomous repository maintenance with receipts |
| Hackathon | WeMakeDevs Night Shift (December 2026) |
| Orchestrator repo | https://github.com/Puneethnitc/nightshift-proof |
| Target repo | https://github.com/Puneethnitc/nightshift-target-morgan |
| Orchestrator SonarQube project | https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-proof |
| Target SonarQube project | https://sonarcloud.io/project/overview?id=Puneethnitc_nightshift-target-morgan |
| Clean six-hour run | `night-20261222-sixhour-v9` on final production source `704af8f` — qualifying, completed naturally `2026-12-22T06:43:45.225Z` → `2026-12-22T12:43:46.368Z` (6 h 0 m 1.143 s wall / 21,600,005 ms monotonic), 24 scans (19 completed, 5 transient SonarQube failures that recovered), 359 heartbeats, 446 ledger events, `verify ok: true`; earlier clean run v6 retained only as historical fallback |
| Verified draft PR from clean run | https://github.com/Puneethnitc/nightshift-target-morgan/pull/6 (candidate `f26256a35526f863afc07ccb64b0ca216163b887`; open draft, unmerged) |
| Demo video (≤180s) | **Primary v9 final cut (owner-recorded voice; ready to upload):** `docs/demo/nightshift-proof-demo-v9-final.mp4` — 176.0 s, 1920×1080, 30 fps, H.264 High + AAC stereo 48 kHz, 28,085,656 bytes, SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`; human narration recorded by the project owner for 10 of 11 scenes (no synthetic/cloned TTS), with the 1:44–2:04 Exact-head proof scene intentionally silent at owner request. Awaiting human YouTube/Loom upload (silent source `docs/demo/nightshift-proof-demo-v9-silent.mp4`; source clips `docs/demo/recordings/`; provenance `docs/evidence/demo-voiceover-v9.json`). **Earlier narrated fallback:** `docs/demo/nightshift-proof-demo.mp4` — 179.400 s, SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00` (shows v6/PR #4; disclosed). |
| Hosted morning dashboard | https://dontuknow.me/nightshift-proof/ (generated only from curated v9 export; repo copy `docs/demo/morning-dashboard.html`, 13,810 bytes, SHA-256 `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`) |
| Dashboard build evidence | `docs/evidence/dashboard-tirion-session.json` (Tirion session `sess_8d461670cc79a8e4`, ordered patch timeline, pre-fix 71/73, OpenCode integration fixes) |
| Tirion re-authoring evidence | `docs/evidence/tirion-reauthoring.json` — 28 production `src/**/*.ts` files written/re-authored via real headless Tirion sessions in isolated worktrees (6,501 insertions/deletions across 8,488 → 9,833 lines), validated 77/77 after the closed-PR fix; initial prototype/tests/docs used OpenCode |
| Latest code/evidence CI / SonarQube main gate | Production source `704af8f`: CI run `50992815611` success. Latest verified demo/docs commit `52ae9db`: CI run `51325955403` and Pages run `51325953408` success; SonarQube `main` gate **OK**, analysis `307faba3-b87c-47ca-be6a-814d615d5ec0`, revision `52ae9db`. The v9 docs-sync commit is re-verified in the progress log. |
| Target branch correction | Target repository default branch is `master` (not `main`); target SonarQube `master` gate `OK` |
| Other AI coding assistance | OpenCode coding-agent harness for initial prototype, 77-test suite, docs/demo, rewrite-session orchestration, closed-PR publisher fix, and verification; session model label `DeepSeek V4.1 Flash 1214 Free` (earlier labels not claimed where unrecorded) |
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
  - `sess_0808df2b1acf5450` (earlier clean v6, historical fallback): one-line
    change at `test/morgan.js:1053` (`parseFloat(line)` → `Number.parseFloat(line)`),
    completed with exit code 0, 17 model steps, 223,463 input tokens, 5,924
    output tokens (3,367 reasoning), and 190,080 cached input tokens; pinned
    checks and exact-head SonarQube analysis `7347dad7-7af6-41d6-9685-a6efeb23f47c`
    then finalized draft PR #4.
  - `sess_23e0302f241a077d` (v9 qualifying run, final production source
    `704af8f`): one-line change at `test/morgan.js:1122`
    (`parseFloat(line)` → `Number.parseFloat(line)`), completed with exit code
    0, 5 model steps, 59,978 input tokens, 1,304 output tokens, 508 reasoning
    tokens, and 42,240 cached input tokens; pinned fresh-worktree checks and
    exact-head SonarQube analysis `59e077d5-455b-451e-bee9-231db5e642ce`
    (gate OK, target patch verified) then produced/finalized draft PR #6.
    This is the submitted repair.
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
  passed 73/73 at the time (the suite is now 77/77 after four closed-PR
  publisher regression tests) and Markdown output remained byte-identical. Evidence:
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
- Clean-run receipt: `docs/evidence/pr6-tirion-result.json`,
  `docs/evidence/pr6-verification.json`, `docs/evidence/pr6-candidate.patch`,
  and `docs/evidence/v9-run-verification.json` (earlier v6/PR #4 evidence:
  `pr4-*`, `v6-run-verification.json`).
- Candidate SHA for clean v9: `f26256a35526f863afc07ccb64b0ca216163b887`.
- Draft PR: https://github.com/Puneethnitc/nightshift-target-morgan/pull/6
- Run log: `runs/night-20261222-sixhour-v9/` (public-safe export only; raw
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
  For v9, GNOME idle suspend was disabled and the run completed naturally at
  `2026-12-22T12:43:46.368Z`: 6 h 0 m 1.143 s continuous wall time,
  21,600,005 ms monotonic, 24 scans attempted (19 completed, 5 failed on
  SonarQube API timeouts / `fetch failed` and recovered on later scans), 359
  heartbeats, 1 published draft PR (#6), 18 `NEEDS_HUMAN` (15 rule-not-allowed,
  3 excluded because open drafts #2/#3/#4 cover those issues), and
  `verify ok: true` with 446 ledger events. No prompt, code/policy change,
  recovery, or process restart occurred. Earlier v6 also completed cleanly
  (`2026-12-21T13:58:27.520Z`, 24 scans, 0 failures, 447 events, PR #4).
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
- Clean run start metadata: `runs/night-20261222-sixhour-v9/events.jsonl`
  (`watch.started` event) records Omega `1.5.0`, workflow `4.0.0`, clean
  worktree, target base SHA, policy digests, and sandbox limitation.
- Target draft PR #6:
  https://github.com/Puneethnitc/nightshift-target-morgan/pull/6

## Other tools and model disclosure

- The **OpenCode** coding-agent harness was used to write the initial prototype
  and test suite (now 77 tests), orchestrate the rewrite worktrees/sessions,
  fix the closed-PR publisher bug, run final validation, and produce
  docs/demo/submission materials. Recorded model
  labels include **DeepSeek V4.1 Flash 1214 Free**; not every earlier session
  recorded a model label, so unverified attribution is not claimed.
- During the final preparation pass, all 28 production source files under
  `src/**/*.ts` were re-authored/refactored with real headless Tirion CLI
  sessions in isolated worktrees (primary model
  `nvidia/nemotron-3.5-super-vl-120b-a12b`; targeted syntax/lint continuations
  on `nvidia/nemotron-3.5-lightning-30b-a3b`):
  **6,501 insertions/deletions across 8,488 → 9,833 lines**. Sanitized
  sessions/outcomes/diff stats are in `docs/evidence/tirion-reauthoring.json`.
  The tests were not rewritten by Tirion (fixture ids and four closed-PR
  publisher regression tests were updated with OpenCode), and the pass is not
  claimed to have independently redesigned every line from scratch.
- A real headless Tirion session (`sess_8d461670cc79a8e4`) also drafted the
  morning-dashboard feature and was stopped after looping on failures; OpenCode
  then fixed two integration defects and ran final validation.
- The only live model inside the production NightShift Proof runtime is the
  headless Tirion worker, which actually served `qwen/qwen4-35b-a3b` on the
  local NVIDIA `openai_compatible` provider profile. Omega role nodes are
  deterministic tools executed by the real Omega workflow runtime.
- No GitHub Copilot, Cursor, Claude Code, or Codex runtime is part of the
  project. The final v9 live-capture demo uses human narration recorded by the
  project owner on a phone for 10 of 11 scenes (no synthetic/cloned TTS; the
  1:44–2:04 Exact-head proof scene is intentionally silent at owner request);
  the earlier narrated v6 demo used Google Text-to-Speech (`gTTS`). Demo
  assets and terminal recordings are real captures assembled with
  FFmpeg/Pillow. The crash segment explicitly labels itself as a test harness
  using a file-backed fake GitHub, not a production PR.

## Honest run-history disclosure

- **v4** (`night-20261219-sixhour-v4`) published draft PR #2, then was cut off
  by a host poweroff at 5h15m; aborted and not qualifying.
- **v5** (`night-20261220-sixhour-v5`) completed after a 7h45m host
  auto-suspend gap (13h45m wall time, 6h monotonic runtime), published draft
  PR #3, and is retained only as supplementary evidence; **not** claimed as
  the uninterrupted six-hour qualifying run.
- **v6** (`night-20261221-sixhour-v6`) completed cleanly on source `f84b439`
  (`2026-12-21T13:58:27.520Z`, 24 scans, 0 failures, 359 heartbeats, 447
  ledger events, PR #4, 17 `NEEDS_HUMAN`, 1 skipped by budget, `verify ok`).
  It is retained **only as disclosed historical fallback evidence**, not as
  the submitted qualifying run, because the final production source was
  re-authored afterwards in `e940e53` and v9 then ran on clean final source
  `704af8f`.
- **v7** was stopped after 14 minutes; its real 14-minute attempt published
  draft PR #5, which was later closed and its branch deleted before v9. It is
  **not qualifying**.
- **v8** (`night-20261222-sixhour-v8`) started on `e940e53` and failed fast
  after ~5 minutes because the publisher treated closed PR #5 as a live
  publication target
  (`PublisherError: Pull request 5 is closed, not open`). Fixed in commit
  `704af8f` (publisher matches only open PRs; four regression tests, 77/77
  tests). v8 is **not qualifying** and was not exported.
- **v9** (`night-20261222-sixhour-v9`) completed naturally at
  `2026-12-22T12:43:46.368Z` after 6 h 0 m 1.143 s continuous wall time
  (21,600,005 ms monotonic) on clean final production source `704af8f`:
  24 scans (19 completed, 5 transient SonarQube failures that recovered),
  359 heartbeats, 446 ledger events, 1 PUBLISHED draft PR (#6), 18
  `NEEDS_HUMAN` (15 rule-not-allowed, 3 excluded as already covered by open
  drafts #2/#3/#4), `verify ok: true` (3/3 artifacts), head
  `f3f03093bee3410bc36d2d40b4951a469f294188d21d1757b4f1e2ac42f54535`.
  This is the qualifying run. Exported to
  `runs/night-20261222-sixhour-v9/` and summarized in
  `docs/evidence/v9-run-verification.json`.
- **Accidental local watch run:** `night-20261221T154657-ebfc` was started
  locally around 15:46Z on Dec 21 and immediately SIGTERM'd; local state was
  removed, no target PR/branch or external side effect was created. It is not
  qualifying evidence.
- Earlier draft PR #1 came from the manual headless-repair integration spike.
  PRs #1–#4 and #6 are drafts and unmerged; PR #5 is closed historical
  evidence. A human decides what to do with them.

## Human-only remaining steps

1. Open the hackathon feedback form and paste the relevant Tirion and Omega
   sections above; submit it and save confirmation.
2. Upload `docs/demo/nightshift-proof-demo-v9-final.mp4` (176.0 s;
   28,085,656 bytes; SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`)
   to **YouTube or Loom** (public or unlisted), and copy the URL into the
   Demo video field. It has owner-recorded narration for 10 of 11 scenes, with
   the 1:44–2:04 Exact-head proof scene intentionally silent at owner request;
   confirm the intentional silence and clear audio for the other scenes while
   watching end-to-end logged out. The earlier narrated 179.4 s v6 file
   (`docs/demo/nightshift-proof-demo.mp4`) is fallback only, not the
   submission video, and is disclosed as showing v6/PR #4.
3. Post the truthful X and LinkedIn updates from `docs/SOCIAL_POSTS.md` with
   the required tags, then copy both public post URLs into the submission.
4. Fill the hackathon submission form using the exact fields in
   `docs/SUBMISSION_PACKET.md` (repo, orchestrator SonarQube project, run log,
   hosted demo URL, feedback answers, optional hosted morning dashboard link
   https://dontuknow.me/nightshift-proof/, social URLs, Omega star radio, and
   GitHub username `Puneethnitc`); save the confirmation.
5. Star the Omega repository if using that optional prize path.
