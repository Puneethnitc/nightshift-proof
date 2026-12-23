# Tool feedback

## Phase 1 environment inspection

- Node.js 22.23.3, npm 10.9.9, Git 2.43.0, GitHub CLI 2.107.0, Omega CLI 1.5.0, and global TypeScript 7.0.2 were found.
- `@future-agi/omega-core@1.5.0` exports `AgentWorkflowRunner` from `@future-agi/omega-core/workflow`; its declarations support awaited `onCheckpoint`, synchronous durability, and checkpoint resume with graph fingerprints.
- The headless network posture initially denied npm registry access, including `npm install --offline` before cache extraction. The core, Zod, and Node type tarballs were available in the local npm cache; `@future-agi/omega-memory` was metadata-only, so the first real Omega workflow smoke test was blocked on that transitive dependency. The pinned dependency tree and `package-lock.json` were subsequently installed externally with lifecycle scripts disabled; no later install or network call was needed.
- Useful behavior: Omega declarations explicitly state that completed nodes are not re-run and that an in-flight failed node can run again, matching the recovery design. Root-import smoke tests confirmed `defineWorkflow`, `tool`, and `AgentWorkflowRunner`; a two-node smoke test established the tool-result envelope and checkpoint state shape used by the implementation.

## Phase 1 completed evidence

- The walking workflow uses the real `@future-agi/omega-core@1.5.0` `AgentWorkflowRunner` with Scout, Policy, Planner, Repair, Verify, Publish, and Report tool boundaries. No real Tirion, SonarQube, GitHub, model, or external publication adapter is present.
- `onCheckpoint` is awaited with `durability: "sync"`. Each envelope contains the original input, full Omega checkpoint, previous steps, and previous checkpoints; the latest file is replaced atomically and metadata is appended to history.
- The crash/resume integration test injects a failure only after the durable Repair checkpoint is saved, constructs a fresh runner, and calls real Omega `resume()`. Scout, Policy, Planner, and Repair each remain at one invocation; Verify and Publish then execute once. The existing candidate SHA is retained and the recovery event appears in the report.
- `npm test` completed with exit code 0: 11 tests passed, 0 failed. These include all five required workflow behaviors plus identity/schema, evidence SHA binding, canonical/tamper-evident ledger, lease contention/release/expiry, external-state validation, and deterministic failed/quarantined reporting. All external outcomes are explicitly marked `TEST_FAKE`; they are not live-run evidence.
- `npm run typecheck` completed with exit code 0. `npm run format` completed with exit code 0 and formatted 14 files. The first lint pass found one unused destructured variable in the ledger hash helper; it was replaced with explicit key filtering, with no behavior redesign.
- Earlier execution time limits interrupted the run after the 11-test pass but before formatting and the aggregate check. The final verification pass was resumed without adding features or starting later phases.
- Final `npm run check` completed with exit code 0: Prettier check, ESLint, TypeScript typecheck, build, and all 11 tests passed.

## Phase 2A supervised Tirion adapter and live smoke

- Seven deterministic stand-in tests were added for patch/base binding, argument/stdin/environment safety, publisher and unsafe-loader rejection, invalid results, interrupted worktrees, forbidden paths, diff bounds, and timeout capture. A stand-in mismatch was corrected after comparing it with real Tirion `result-json`: `outcome` is an object whose `status` becomes the receipt outcome. `npm run check` passes with 18 tests.
- The first live repair attempt failed closed before Tirion started because this host cannot enforce Omega's `egress` network mode with restricted unprivileged user namespaces. No code changed. The controlled-target retry explicitly used `network: "full"` and `confineShell: "off"`; this is a host limitation, not a claim of full sandbox isolation.
- Real Tirion session `sess_635d49aefdd676db` completed successfully in Omega subagent session `subagent_session_cc18f3c6-a759-4580-9e13-a12d3e6166c7`. It changed only Morgan issue `AaKJ47iBvqd8CN3Eg_tF` (`javascript:S7773`) from `parseFloat(line)` to `Number.parseFloat(line)` at `test/morgan.js:826`.
- Candidate `a01015d2b4684bcbcf8e9263d2c31fbde6c4b63f` is bound to base `b1272e70812dbc504321eeb5a43d14b0822c150d`; the patch has SHA-256 `0b6d7931b2a9f62ebb5dc13b1fbfb551ef8e0ebfc50f95a29156af16ffdd51ea` and exactly one insertion plus one deletion in one file.
- A separate fresh verification worktree was checked out at the immutable candidate and initially verified clean. `npm test` passed 95 + 6 tests and `npm run lint` passed. The candidate was not pushed and no PR was created. Curated public-safe evidence is in `docs/evidence/phase2a-live-smoke.json` and `docs/evidence/phase2a-candidate.patch`.

## Phase 3A/3B live discovery and exact-head analysis

- The read-only SonarQube client uses HTTP Basic token authentication, bounded pagination/timeouts, schema validation, and token redaction. The Morgan policy allows only `javascript:S7773` in `test/morgan.js` with a one-file/two-line limit; every other finding defaults to `NEEDS_HUMAN`.
- Live `npm run scan` discovered 19 issues: 4 allowed and 15 denied. A real bug was found when the checkout was on a candidate branch: Scout initially used its HEAD instead of the configured base. A regression fix/test now resolves `master` explicitly; the verified scan used base `38c189bb7a039f53f3dbad0c218d9d49a5c14772`. The full suite now has 24 passing tests.
- Standalone branch Automatic Analysis did not analyze the candidate. A draft pending-verification PR was created for the analysis-order spike, but Automatic Analysis did not produce a PR result. Explicit CI-based PR analysis was therefore configured. The first CI scan failed because Automatic Analysis was still enabled; it was disabled only for the target, not for the orchestrator.
- CI setup initially introduced two `master` gate failures: an unpinned action and unlocked dependency installation. These were fixed without suppression: all three actions are pinned to full commit SHAs, the SonarQube action uses v8.0.0 with signature verification support, `package-lock.json` is tracked, and CI runs `npm ci --ignore-scripts`. The unnecessary legacy Node matrix was disabled on the fork.
- [Draft PR #1](https://github.com/Puneethnitc/nightshift-target-morgan/pull/1) now has candidate `7daa3ecac6cae5bd1666264a688ae1068bab87c7`, base `38c189bb7a039f53f3dbad0c218d9d49a5c14772`, real Tirion session `sess_635d49aefdd676db`, successful [test/lint/SonarQube CI](https://github.com/Puneethnitc/nightshift-target-morgan/actions/runs/50366867769), and exact-head PR quality gate `OK`. The PR issue query returned zero open issues and the targeted issue is absent. Target `master` also returns `OK`. The PR remains a draft and is not merged.
- Public-safe receipts are in `docs/evidence/phase3a-live-discovery.json` and `docs/evidence/pr1-verification.json`.

## Phase 3C independent process verification

- `VerifierAdapter` requires an immutable candidate, creates a fresh detached worktree outside the target, verifies exact HEAD/clean state, and executes only configured argv commands. It captures timestamps, actual exit codes, bounded redacted output artifacts/digests, `freshWorktree: true`, and `executor: PROCESS`; failed/unspawned commands cannot yield a pass.
- Seven focused tests cover successful fresh verification, failing and unspawned commands, missing/unknown candidates, existing path refusal, timeout, and bounded secret redaction. The full suite now has 31 passing tests.
- Live verification of PR candidate `7daa3ecac6cae5bd1666264a688ae1068bab87c7` produced passing `PROCESS` receipts for `npm ci --ignore-scripts`, `npm test`, and `npm run lint`, all at that exact SHA. Public-safe receipt hashes are in `docs/evidence/phase3c-process-verification.json`.

## Phase 3D exact-head SonarQube PR verification

- Added bounded, read-only PR polling with exact candidate SHA and `OK` gate requirements, PR-scoped source-issue absence checks, strict response validation, and token redaction. Evidence uses the API `pullRequestId` (alongside its required `analysisDate`) as `analysisId`; stale/other-SHA analyses, non-OK gates, present target issues, timeouts, malformed data, and API errors fail closed.
- Added `npm run verify-pr -- <pull-request> <candidate-sha> <source-issue-key> [target-config]` for operator checks such as PR 1. Mocked fetch tests cover success/polling and all required failure classes; no GitHub publishing or live model calls were added.
- Live check caught a real API contract mismatch: `api/project_pull_requests/list` requires the `project` query parameter, not `projectKey` (HTTP 400 otherwise). After fixing the parameter and tightening the test assertion, live verification of PR 1 succeeded: exact candidate SHA `7daa3ecac6cae5bd1666264a688ae1068bab87c7`, gate `OK`, target issue resolved, `analysisId` `b14d5fec-6820-4cd6-b9dd-6dc2792ff767`. Full suite: 38/38. Public-safe receipt: `docs/evidence/phase3d-pr-verification.json`.

## Phase 4 idempotent GitHub draft-PR publisher

- Added `GitHubPublisher` (`PublishAdapter`, `receiptKind: REAL`) with recomputed release-gate refusals, deterministic branch identity, an atomic side-effect intent written before any GitHub call, remote PR/branch reconciliation, create-outcome reconciliation, deterministic PR marker, and strict draft/head/base validation. It never merges and never pushes to the base branch.
- Added `GitHubRestRemote` (bounded fetch-based REST client) and `GitCliPusher` (argv-only git push with token passed via `GIT_CONFIG_*` env, never argv, and redacted errors). Token resolution accepts real `GITHUB_TOKEN`/`GH_TOKEN` values and falls back to `gh auth token` in memory, rejecting placeholder values.
- `npm run check` passes with **54 tests** (38 existing + 16 new publisher tests), covering fresh publish with intent-before-push proof, idempotent reuse, lost create response, pre-store create failure, existing branch/PR reconciliation, unmarked-PR refusal, branch mismatch, non-draft refusal, refused work item, push failure, intent mismatch, token resolution, redaction, REST contract, and git-push guards.
- Read-only live check of `GitHubRestRemote` against the target repo succeeded: resolved branch `nightshift/analysis-spike-a01015` to `7daa3ecac6cae5bd1666264a688ae1068bab87c7` and listed draft PR #1 with no marker (so the publisher correctly will not hijack it).
- Tooling note: Tirion was given this Phase 4 implementation task with a 1200s/80-request budget, but the session stalled on a provider stream-reconnect retry (`moonshotai/kimi-k3.1-pro`) and timed out after 20 minutes with no tool calls or file changes. The orchestrating agent implemented and tested Phase 4 directly from `docs/09_PUBLISHER_DESIGN.md`. After the earlier misconfigured 1-second background launch, a second proper launch was used.

## Phase 2A deterministic adapter evidence

- Added seven focused integration tests using a clearly labeled deterministic Tirion stand-in and temporary Git repositories. They cover argument/stdin/environment safety, result and session capture, exact patch/base/candidate binding, publisher and unsafe environment rejection, invalid results, existing-worktree preservation, forbidden paths, diff bounds, and supervised timeout classification.
- The tests exposed a concrete Omega `LocalSandbox` behavior: its command allowlist rejects child-level `PATH` and `HOME` overrides. Removing those two overrides fixed stand-in startup; explicit task-specific environment values and host publisher-secret exclusion remain tested.
- `npm run format && npm run check` completed with exit code 0: formatting, ESLint, TypeScript typecheck, build, and all 18 tests passed. No live model, SonarQube, GitHub, push, or PR operation was used; the real Tirion smoke test remains for the operator.

## Phase 3C independent process verification

- Added a real argv-only process verifier with exact-candidate detached worktrees, locked installation, fail-closed existing paths, bounded timeouts, and hashed redacted output artifacts. Temporary-Git negative controls cover failed, missing, stale, unspawned, and timed-out commands; no SonarQube gate lookup, GitHub publishing, or model calls were added.

## Phase 3A read-only SonarQube discovery

- Added a strict `api/issues/search` client with explicit SonarQube Cloud base URL, call-time environment token, HTTP Basic authentication (`token:`), bounded timeout/page limits, and parsed responses. Mocked tests cover success, paging and page refusal, malformed data, timeout, HTTP/fetch failures, and token redaction.
- Added real-issue Scout conversion with configured target Git HEAD binding, deterministic default-denied Morgan policy, and typed Planner work orders. Only `javascript:S7773` in `test/morgan.js` can be ALLOWed, with a one-file/two-changed-line budget.
- Added safe target/policy configuration and a sanitized `npm run scan` CLI. It prints counts and candidate decisions only; it does not write analysis, query candidate gates, call a model, or publish to GitHub. The live read-only scan remains an operator action.

## Phase 5 production run, provider fallback, and submission feedback

### What worked

- **Tirion (0.5.0.983+a793bae22837):** headless `--prompt - --format result-json
  --prompt-permission-mode fail-on-ask --timeout ... --max-model-requests ...
  --no-subagents` is a good governed-worker interface. The real repair session
  `sess_755bcdc071a34f09` changed exactly one line in `test/morgan.js` and
  produced a parseable result. Its `result-json` usage block exposed token
  counts and the actual served model, which made evidence honest.
- **Omega (`@future-agi/omega-core@1.5.0`):** typed workflow nodes, awaited
  checkpoints, `LocalSandbox`, `SubagentSupervisor`, and child-process
  termination behavior supported a real at-least-once workflow with explicit
  handoffs. The workflow quarantined failed attempts rather than silently
  retrying them, and the local ledger/report retained those failures.
- **Exact-head publication order:** a pending draft PR was created before
  verification, then finalized in place only after the exact candidate SHA had
  passing checks and an `OK` SonarQube PR analysis. The target PR #2 remained a
  draft and no merge or base-branch push occurred.

### Exact friction and failures observed

- **Omega `LocalSandbox` reserved environment:** passing `HOME` or `PATH` in a
  call-level environment is rejected with
  `Sandbox command is not in commandAllowlist: the call's environment sets
  PATH...`. The production adapter now passes only model credentials/provider
  settings; the sandbox supplies its own `HOME`/`PATH`. This is sensible but
  easy to trip over when porting a CLI worker.
- **Tirion provider retry/timeout masking:** with the local NVIDIA
  `moonshotai/kimi-k3.1-pro` profile returning HTTP `429 Too Many Requests`,
  Tirion retried stream reconnects until its 10-minute limit and reported
  `timed_out/1` or `failed/143`; the underlying 429 was only visible in stderr.
  Three real attempts were therefore quarantined. A structured
  provider/status classification in `result-json` would make this failure
  diagnosable without raw logs.
- **Fallback model needed:** the same API key returned HTTP `200` for
  `qwen/qwen4-35b-a3b` and `nvidia/nemotron-3.5-lightning-30b-a3b`.
  `TIRION_BUILD_BASE_MODEL=qwen/qwen4-35b-a3b` worked with the existing NVIDIA
  provider profile; the real v4 run then completed the repair. A documented
  model-fallback path or a clear model-specific quota error would have avoided
  two aborted launches.
- **Offline worktree behavior:** a clean worktree has no `node_modules`, so a
  model that decides to run `npm install` can hit `fail-on-ask` and lose an
  otherwise correct patch. The task prompt now explicitly says dependencies
  are absent, forbids install/network/test execution, and permits only offline
  syntax/diff checks; independent verification runs the pinned checks later.
- **Test fixture race:** the SIGKILL crash fixture used an unresolved promise
  with no referenced handles; under full-suite load Node could exit with code
  13 before the parent killed it. A referenced interval fixed the test. This
  was a test harness issue, not a production recovery failure.

### Missing capabilities / suggestions

- Tirion: expose the final provider HTTP status and retry cause in
  `result-json`, and distinguish model quota/rate-limit from generic timeout.
- Tirion: support a first-class fallback model/profile chain for unattended
  runs, or fail immediately with a non-retryable classification on 429.
- Omega: allow an explicit, documented way for a shell worker to inherit the
  sandbox's normal process environment without manually re-listing `PATH` and
  `HOME`; the current failure is safe but the diagnostic is low-level.
- Omega: provide a bounded "test-only" sandbox profile that can run a worker
  with dependencies available, so agents do not try to install packages inside
  a clean worktree.
- Both: surface machine-readable failure classes in the checkpoint/event
  stream so a morning report can say "provider rate-limited" rather than only
  "timed out".

### Sanitized reproduction references

- Orchestrator commit: `b5171599cd66e470e4867bec3e60761f859f9838`
- Run ID: `night-20261219-sixhour-v4`
- Real Tirion session: `sess_755bcdc071a34f09`
- Candidate SHA: `678957bbd40d08c7399994136e774f5a3d41df4e`
- Draft PR: https://github.com/Puneethnitc/nightshift-target-morgan/pull/2
- SonarQube PR analysis: `742f7228-01c9-4b69-af45-e18450d6f115`
- Aborted provider-outage run: `night-20261219-sixhour-v2` (external state/log;
  not submitted as qualifying evidence)

## Phase 5B clean v6 six-hour run (historical fallback) and integration observations

### What worked

- **Natural uninterrupted completion:** `night-20261221-sixhour-v6` ran from
  `2026-12-21T07:58:26.885Z` to `2026-12-21T13:58:27.520Z` under
  `systemd-inhibit` with GNOME idle suspend disabled. Wall elapsed was
  21,600,635 ms and monotonic elapsed 21,600,003 ms against a 21,600,000 ms
  target. The run recorded 359 heartbeats (max gap 60.099 s), 24 completed
  scans, 0 scan failures, and 447 ledger events.
- **End-to-end publication stayed fail-closed and idempotent:** scan 1 selected
  `AaKJ47iBvqd8CN3Eg_tG`; real headless Tirion session
  `sess_0808df2b1acf5450` completed one-line candidate
  `fe2f32608f8868d57d6071f311f2a92f865cfcf6`; fresh-worktree `PROCESS` checks
  (`install`, `tests`, `lint`) passed; exact-head SonarQube PR analysis
  `7347dad7-7af6-41d6-9685-a6efeb23f47c` returned `OK` with the target patch
  verified; draft PR #4 was created pending verification and finalized in
  place. No merge or base-branch push occurred.
- **Budget and exclusions behaved as designed:** after PR #4 the new-PR budget
  of 1 suppressed further publication; `_tH` became
  `SKIPPED: NEW_PR_BUDGET_REACHED (1)`. Policy exclusions kept `_tE` (PR #2)
  and `_tF` (PR #3) as `NEEDS_HUMAN: EXCLUDED_ALREADY_PUBLISHED`, preventing
  duplicate PRs across runs. The final report showed 1 PUBLISHED,
  17 NEEDS_HUMAN (15 rule-not-allowed + 2 already-published exclusions), and
  1 SKIPPED.
- **Evidence integrity:** `verify` returned `ok: true`, 447 ledger events,
  3/3 artifacts checked and OK, head
  `71642f4ce5927fc3b59ac68585a379054d7f198bbbeb1eb3b7f4ed537d9cbe87`.
  `report` regenerated byte-for-byte identically from the exported run.
  Export wrote only allowlisted public-safe files with matching manifest hashes
  and zero secret-pattern hits.
- **Actual served model stayed attributable:** the Tirion result recorded
  `qwen/qwen4-35b-a3b`, 17 model steps, 223,463 input tokens, 5,924 output
  tokens (3,367 reasoning), 190,080 cached input tokens, and
  `sandbox_degraded: true`; pricing remained unknown rather than guessed.

### Exact friction and host notes

- **Tirion result/token details are useful but noisy:** the memory-extraction
  request noted earlier still makes raw usage ledgers noisier than task-only
  requests. The curated evidence keeps the task session, model, and totals and
  omits raw transcripts. Provider pricing remained unattributed.
- **Host power is part of unattended operations:** v5 was spoiled by GNOME
  auto-suspend; v6 disabled idle suspend and used `systemd-inhibit`. The host
  charger was briefly disconnected mid-run and reconnected around `13:11Z`
  before battery exhaustion (battery was 100%/Full and `ADP1 online=1`
  afterward). No run process, state, policy, target, or timing was touched and
  the run remained continuous. This is disclosed for transparency; an
  unattended production deployment should monitor AC power and battery
  independently.
- **Monotonic deadlines need wall-clock disclosure:** monotonic timing is the
  right way to measure active runtime across suspend, but it can mask a wall
  gap unless exports also report wall elapsed and heartbeat gaps. v5 is
  explicitly non-qualifying because its wall time included a 7h45m suspend
  gap; v6 also completed continuously on wall and monotonic time with
  continuous heartbeats (historical fallback only).
- **Four open draft PRs were expected at the end of v6, not duplicates:**
  PR #1 is the earlier manual integration spike, PR #2 came from
  non-qualifying v4, PR #3 from non-qualifying v5, and PR #4 from the earlier
  clean v6 run (historical fallback). Each targets a distinct
  `javascript:S7773` site; all remain open drafts and unmerged for human
  review (PR #6 was later added by v9).

### Final reproduction references

- v6 run export (historical fallback only; **not** the submitted run): `runs/night-20261221-sixhour-v6/`
- Completion/verify snapshot: `docs/evidence/v6-run-verification.json`
- PR #4 evidence: `docs/evidence/pr4-verification.json`,
  `docs/evidence/pr4-tirion-result.json`,
  `docs/evidence/pr4-candidate.patch`
- Demo: final v9 live-capture cut `docs/demo/nightshift-proof-demo-v9-final.mp4` (176.0 s; owner-recorded human narration for 10 of 11 scenes, 1:44–2:04 Exact-head proof scene intentionally silent at owner request; awaiting YouTube/Loom upload; provenance in `docs/evidence/demo-voiceover-v9.json`). Silent source: `docs/demo/nightshift-proof-demo-v9-silent.mp4`; script/production record: `docs/demo/narration-script-v9.md`; scene map: `docs/demo/README.md`. Earlier narrated v6 fallback: `docs/demo/nightshift-proof-demo.mp4` (179.4 s; gTTS; shows v6/PR #4, disclosed as such).
- Open draft PRs: [#1](https://github.com/Puneethnitc/nightshift-target-morgan/pull/1),
  [#2](https://github.com/Puneethnitc/nightshift-target-morgan/pull/2),
  [#3](https://github.com/Puneethnitc/nightshift-target-morgan/pull/3),
  [#4](https://github.com/Puneethnitc/nightshift-target-morgan/pull/4)

## Phase 6 morning dashboard feature (historical v6 build) and integration observations

### What worked

- **Headless Tirion drafted a real feature:** in session
  `sess_8d461670cc79a8e4` (served model `qwen/qwen4-35b-a3b`, low reasoning
  effort, NVIDIA `openai_compatible` profile, `fail-on-ask`,
  `--no-subagents`, publisher/Sonar tokens removed from child env), Tirion
  authored the initial `src/reporting/model.ts`, refactored
  `src/reporting/markdown.ts` onto it, created the self-contained HTML renderer
  `src/reporting/html.ts`, wired the `dashboard` CLI command in
  `src/nightshift.ts`, and created `tests/unit/html-report.test.ts`.
- The sanitized stream tool counts were 81 started calls (`read_slice` 43,
  `shell` 22, `apply_patch` 8, `grep` 7, `diff_context` 1). The ordered
  `apply_patch` create/edit timeline and successful `tsc --noEmit` checks are
  preserved in `docs/evidence/dashboard-tirion-session.json`.
- Historical v6 build note: the generated HTML dashboard was 13,639 bytes,
  self-contained, generated only from the curated v6 export, and matched the
  Markdown report's shared report model; Markdown output stayed byte-identical
  and post-fix `npm run check` passed **73/73**. The submitted v9 dashboard is
  later regenerated from the curated v9 export (13,810 bytes) below.

### Exact friction and failures

- **Resumed-run token cost and looping:** the resumed dashboard run used 45
  model steps, 51 tool calls (48 successes, 3 errors), 2,775,353 input tokens,
  31,304 output tokens (20,590 reasoning), and 2,270,400 cached input tokens
  (estimated cost null). It looped on a failing-workflow diagnosis and was
  stopped by SIGTERM after about 43 minutes of stream time.
- **Tool-schema feedback:** an earlier attempt (`sess_bf2c625940af2439`) was
  stopped after repeated `read_slice` argument-schema errors with a clean
  worktree. Clearer per-tool argument diagnostics would save a wasted attempt.
- **Two integration defects remained for the operator:** OpenCode fixed
  payload field extraction in `model.ts` (`optionalString`/`optionalBoolean`
  read the input payload, restoring byte-identical Markdown/production
  workflow behavior) and unsafe-URL handling/test ordering in `html.ts`/
  `html-report.test.ts`. Before those fixes the suite was 71/73. The feature is
  therefore honestly disclosed as Tirion-drafted but completed by OpenCode, not
  a single uninterrupted Tirion turn.

### Suggestions

- Give Tirion a configurable repeated-failure/loop stop budget that ends with
  a concise structured failure summary instead of consuming tokens on the same
  failing check.
- Include bounded per-tool argument-schema diagnostics in the stream/result,
  and offer a safe high-level tool-trace export for evidence curation without
  exposing raw transcripts.
- Preserve `result-json` usage fields and pricing-unavailable status; the
  dashboard evidence keeps pricing unknown rather than guessing.


## Phase 5C fresh v9 six-hour run on final production source and closed-PR fix

- **Why v9:** v6 was a clean six-hour run on `f84b439`, before the final
  Tirion re-authoring commit `e940e53`. To align the six-hour log, final
  production source, and published draft PR on one commit, v9 ran on clean
  source `704af8f`. Earlier v7 was stopped after 14 minutes (real draft PR #5,
  later closed and branch deleted; not qualifying). v8 failed fast after ~5
  minutes on a real publisher edge bug and is not qualifying.
- **Closed-PR publisher bug found in v8:** the publisher queried pull requests
  with `state=all` and matched the closed PR #5 marker as a live publication
  target, failing with `PublisherError: Pull request 5 is closed, not open`.
  Fix in `src/workflow/github-publisher.ts`: `findMarkedPullRequest` filters to
  `state === "open"` so closed PRs are history and cannot wedge future runs;
  closed unmarked PRs also no longer block a new draft. Four regression tests
  added; `npm run check` passes **77/77**.
- **v9 natural completion:** `night-20261222-sixhour-v9` ran
  `2026-12-22T06:43:45.225Z` → `2026-12-22T12:43:46.368Z` (6 h 0 m 1.143 s
  wall, 21,600,005 ms monotonic), 24 scans attempted (19 completed, 5
  transient SonarQube timeouts / `fetch failed`; all recovered on later scans),
  359 heartbeats (max gap 60.595 s), 446 ledger events, 8 agent handoffs,
  0 recoveries, 1 verified draft PR (#6), 18 `NEEDS_HUMAN` (15 rule-not-allowed,
  3 excluded because open drafts #2/#3/#4 cover them), `verify ok: true`
  (3/3 artifacts, ledger head
  `f3f03093bee3410bc36d2d40b4951a469f294188d21d1757b4f1e2ac42f54535`).
- **Real Tirion repair in v9:** session `sess_23e0302f241a077d` (Omega session
  `subagent_session_e824aa54-e6e1-46ba-9f92-8ac42f9da06a`) completed exit 0
  in 5 model steps, served model `qwen/qwen4-35b-a3b`, `sandbox_degraded:
  true`; changed `test/morgan.js:1122` `parseFloat(line)` →
  `Number.parseFloat(line)`, one file +1/-1; usage 59,978 input / 1,304 output
  (508 reasoning) / 42,240 cached input tokens; pricing unattributed/unknown.
- **Exact-head evidence for PR #6:** fresh-worktree `PROCESS` checks
  `install` / `tests` / `lint` all PASSED at candidate
  `f26256a35526f863afc07ccb64b0ca216163b887`; SonarQube PR analysis
  `59e077d5-455b-451e-bee9-231db5e642ce` at exact candidate SHA with gate `OK`
  and target patch verified; target CI `Analyze (javascript)` / `verify` /
  `CodeQL` all SUCCESS; PR remains draft and unmerged.
- **Network resilience observation:** the 5 failed scans were all SonarQube API
  timeouts (`10000ms`) or `fetch failed`; heartbeats continued every minute and
  the next scan recovered. This is the intended fail-soft scan behavior, with
  failures recorded honestly in the ledger rather than hidden.
- **Source CI/Sonar:** commit `704af8f` passed CI run `50992815611`; main
  SonarQube gate `OK` (analysis `de6ffe38-c72d-4b92-9354-f723ab262c1a`,
  revision `704af8f`). Earlier v9 exported run, evidence JSONs, and v9
  dashboard are committed after the run; source files were not changed during
  or after v9. Evidence files: `runs/night-20261222-sixhour-v9/`,
  `docs/evidence/v9-run-verification.json`,
  `docs/evidence/pr6-verification.json`,
  `docs/evidence/pr6-tirion-result.json`,
  `docs/evidence/pr6-candidate.patch`.
- **Note on video:** the final v9 live-capture demo cut
  (`docs/demo/nightshift-proof-demo-v9-final.mp4`, 176.0 s, 28,085,656 bytes,
  SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`)
  uses the project owner's recorded human narration for 10 of 11 scenes (no
  synthetic/cloned TTS), with the 1:44–2:04 Exact-head proof scene
  intentionally left silent at owner request; it awaits YouTube/Loom upload.
  The silent source `docs/demo/nightshift-proof-demo-v9-silent.mp4` (176.0 s)
  is retained for provenance. This final cut is distinct from the earlier
  narrated 179.4 s v6 demo (`docs/demo/nightshift-proof-demo.mp4`, gTTS,
  shows v6/PR #4, disclosed as fallback). The hosted dashboard
  (`docs/index.html`, 13,810 bytes, SHA-256
  `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`) is
  regenerated from the curated v9 export. Latest verified demo/docs commit
  `52ae9db` passed CI `51325955403` / Pages `51325953408`; main gate `OK`
  (analysis `307faba3-b87c-47ca-be6a-814d615d5ec0`, revision `52ae9db`); the
  v9 docs-sync commit is re-verified in the progress log.
