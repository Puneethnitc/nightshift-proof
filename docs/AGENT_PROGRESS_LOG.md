# Agent progress log (append-only)

This file is the durable, chronological record of work performed by agents on
NightShift Proof. **Append** a new entry at the bottom after each work session.
Never rewrite or delete earlier entries. Keep secrets, raw Tirion/Omega sessions,
tokens, and unredacted logs out of this file.

Each entry must record:

- UTC date/time
- What was done
- Exact commands run and their result
- Current commit and push state
- What is running (usually nothing)
- Exact next steps and any blockers

---

## 2026-12-19 — Resume: Phase 3D review, live PR verification, commit

### Starting state

- Branch `main` at `ea8c89f docs: preserve implementation handoff`.
- Phase 3D implemented but uncommitted:
  `package.json`, `src/adapters/sonarqube.ts`, `docs/TOOL_FEEDBACK.md`,
  `src/verify-pr.ts`, `tests/unit/sonarqube-pr.test.ts`.
- No background jobs running.

### Steps performed

1. Inspected `git status --short`, `git log -3 --oneline`, and the full
   uncommitted diff for `src/adapters/sonarqube.ts`, `src/verify-pr.ts`,
   `tests/unit/sonarqube-pr.test.ts`, and `package.json`.
2. Confirmed the discovery path still uses `branch`, not `pullRequest`, and that
   the PR-verification path is additive.
3. Ran `npm run check` → formatting, lint, typecheck, build, **38/38 tests
   pass**.
4. Ran the live read-only verifier:
   `set -a; . ./.env; set +a; npm run verify-pr -- 1 <candidate> <issueKey>`
   → failed with `HTTP 400` from `api/project_pull_requests/list`.
5. Diagnosed with a read-only API probe: the endpoint requires the `project`
   parameter, not `projectKey`. Confirmed live that PR `1` is at the candidate
   SHA with gate `OK` and `pullRequestId`
   `b14d5fec-6820-4cd6-b9dd-6dc2792ff767`.
6. Fixed `src/adapters/sonarqube.ts` to send `project`, and tightened
   `tests/unit/sonarqube-pr.test.ts` to assert `project` is present and
   `projectKey` is absent.
7. Re-ran `npm run check` → **38/38 pass**.
8. Re-ran the live verifier → success:
   - `analyzedSha` = `7daa3ecac6cae5bd1666264a688ae1068bab87c7`
   - `qualityGate` = `OK`
   - `targetIssueResolved` = `true`
   - `analysisId` = `b14d5fec-6820-4cd6-b9dd-6dc2792ff767`
9. Wrote `docs/evidence/phase3d-pr-verification.json` with the public-safe
   receipt and the `project`-parameter contract note.

### Verified facts

- Orchestrator suite: 38/38.
- PR #1 remains **draft and unmerged**.
- Exact-head PR SonarQube gate: **OK**.
- Targeted `javascript:S7773` issue is resolved in the PR analysis.

### Commit

- `feat: verify exact-head SonarQube PR analysis` (Phase 3D) — committed and
  pushed to `main`.

### Running

- Nothing. No Tirion/Omega session, no six-hour run.

### Next steps (in order)

1. Implement the idempotent GitHub publisher: side-effect intent record,
   head/base/marker reconciliation, deterministic branch identity, draft-PR
   reuse, **no merge**, **no direct `main` push**.
2. Wire the workflow so a pending draft PR triggers analysis, then exact-head
   SonarQube verification gates eligibility on the **same** PR.
3. Add explicit Omega agent roles with typed handoffs.
4. Real abrupt `SIGKILL` crash/recovery tests at the PR-creation boundary.
5. Six-hour unattended run with honest heartbeats and sanitized log export.
6. Morning report from the structured ledger only.
7. Demo (≤3 min), feedback form, social posts, final submission.

### Blockers / cautions

- None technical.
- Do not claim the six-hour quorum until it is genuinely run.
- Do not commit `.env`, tokens, raw sessions, or unredacted logs.
- Unprivileged user namespaces are restricted on this host; do not claim
  stronger sandboxing/egress isolation than is actually available.

---

## 2026-12-19 — Phase 4: idempotent GitHub draft-PR publisher

### Steps performed

1. Wrote `docs/09_PUBLISHER_DESIGN.md` defining the publisher contract,
   safety invariants, production adapters, and required test cases.
2. Launched Tirion headless for Phase 4. First launch was accidentally given a
   1-second shell timeout and was killed immediately (no file changes). Second
   launch ran for the full 20-minute limit but produced no tool calls or file
   changes because the provider repeatedly stalled on stream reconnect
   (`moonshotai/kimi-k3.1-pro`).
3. Implemented `src/workflow/github-publisher.ts` directly:
   - `GitHubPublisher` implementing `PublishAdapter` (`receiptKind = REAL`)
   - `GitHubRestRemote` (fetch-based GitHub REST, timeout, token redaction)
   - `GitCliPusher` (argv-only push, auth via `GIT_CONFIG_*` env, no force,
     refuses base/non-nightshift branches)
   - `resolveGitHubToken` (valid env token or `gh auth token`; rejects
     placeholder values)
4. Added `tests/integration/github-publisher.test.ts` with 16 tests covering all
   12 required design cases plus token/redaction/push-guard negatives.
5. Ran `npm run format && npm run check` → **54/54 tests pass**.
6. Ran a read-only live check of `GitHubRestRemote` against the target repo:
   - branch `nightshift/analysis-spike-a01015` resolves to
     `7daa3ecac6cae5bd1666264a688ae1068bab87c7`
   - PR #1 is `draft`, `open`, head/base match, and has **no** publication
     marker (publisher will fail closed / not hijack it).

### Important facts for the next agent

- `.env` contains **placeholder** `GITHUB_*` values, not real credentials.
  Real GitHub auth is via the local `gh` keyring; `resolveGitHubToken` accepts
  only real token prefixes and falls back to `gh auth token` in memory.
- PR #1 was created with branch `nightshift/analysis-spike-a01015` and has no
  marker. Do not modify the publisher to hijack it. A new run will use the
  deterministic branch from `branchName()` and its own marked draft PR.
- Publisher is implemented and unit/integration-tested, but **not yet wired
  into the walking workflow/CLI** (`nodes.ts` still uses whatever adapter is
  injected; no production CLI wiring yet). It also does not yet incorporate
  the pending-PR → SonarQube exact-head verification → eligible ordering.

### Next steps

1. Wire the production workflow adapters/CLI (Scout, Policy, Planner, Repair,
   Verify, Publisher) and wire SonarQube PR verification into the run so the
   pending draft PR is only marked eligible after exact-head gate OK.
2. Add explicit Omega agent roles with typed handoffs.
3. Real abrupt `SIGKILL` crash/recovery tests, including after PR creation but
   before local publication checkpoint.
4. Six-hour unattended run with honest heartbeats and sanitized log export.
5. Morning report, demo (≤3 min), feedback form, final submission.

---

## 2026-12-19 — Phase 5: production wiring, typed roles, watch runner, crash hardening

### Steps performed

1. Implemented explicit Omega agent roles and typed handoffs in
   `src/agents/roles.ts` with deterministic role graph enforcement and tests
   (`tests/unit/roles.test.ts`).
2. Added pending-publish → exact-head verification → Sonar gate → finalize
   ordering to `GitHubPublisher` and production workflow adapters, keeping the
   same draft PR and refusing finalization without exact-head `OK` evidence.
3. Implemented production Omega graph and watch runner:
   - `src/workflow/production.ts`, `src/workflow/production-adapters.ts`,
     `src/workflow/sonar-gate.ts`
   - `src/watch/watch.ts`, `src/watch/state.ts`, `src/watch/export.ts`
   - CLI `doctor`, `run`, `run-once`, `resume`, `report`, `verify`, `export`
     in `src/nightshift.ts` and `npm run nightshift` script.
4. Hardened state/evidence:
   - serialized ledger appends across all instances per ledger path so
     heartbeats cannot fork the hash chain;
   - renewable lease TTL support for runner and watch;
   - fresh verification worktree path on crash conflict;
   - immutable selection of target base branch ref (not checked-out HEAD).
5. Added real child-process `SIGKILL` crash tests:
   - killed after remote draft PR creation before local publication checkpoint;
     resume reused the same PR/branch with exactly one create/push;
   - killed during a real supervised Tirion stand-in call; resume classified
     `INTERRUPTED_WORKTREE` and did not blindly retry.
6. Live `doctor` initially failed GitHub token resolution because loading `.env`
   placed a placeholder `GITHUB_TOKEN` in the environment, which `gh auth token`
   echoed back instead of the keyring token. Fixed `runGhAuthToken` to strip
   `GITHUB_TOKEN`/`GH_TOKEN` from the child environment only for the read-only
   keyring lookup. Re-ran live `doctor` successfully: SonarQube reachable with
   19 open issues, Tirion `0.5.0.983+a793bae22837`, GitHub token usable, target
   base `38c189bb7a039f53f3dbad0c218d9d49a5c14772`.
7. Soundness correction discovered during live API probe:
   - `/api/issues/search?pullRequest=1` on SonarCloud returned 0 issues even
     when the PR head still contained other open base-branch issues, so absence
     from that query was **not** evidence that the targeted issue was fixed.
   - Replaced the unsound absence check in `SonarQubeClient.verifyPullRequest`
     with exact candidate-tree patch verification in `SonarQubeGateAdapter`
     for the single allowed rule (`javascript:S7773`), requiring the issue's
     exact line to change from bare `parseFloat(` to `Number.parseFloat(` at
     the candidate SHA in addition to exact-head PR analysis gate `OK`.
   - Renamed evidence field `targetIssueResolved` to `targetIssuePatched` and
     adjusted docs/PR/report wording: the source Sonar issue remains OPEN on
     `master` until a human merges the draft PR.
8. Set `config/target.json` `run.maxNewPullRequests` to `1` for the qualifying
   run; scan interval remains `900s`, duration `6h`, attempts `2`.
9. Orchestrator CI workflow added at `.github/workflows/ci.yml` (full history,
   locked install, `npm run check`). Orchestrator SonarQube Cloud project
   `Puneethnitc_nightshift-proof` remains on its unchanged event gate and is
   analyzed automatically on `main` pushes.
10. `npm run check` passes: formatting, lint, typecheck, build, **68/68 tests**.
    Crash tests include real `SIGKILL` of detached child process groups.

### Planned qualifying run

- Run ID: `night-20261219-sixhour`
- State dir: configured external `NIGHTSHIFT_STATE_DIR`
- Start: after commit/push and confirming orchestrator `main` quality gate is OK.
- No human interventions, no manual restarts, no log edits, no target base edits.
- Note for morning review: the earlier unmarked spike PR #1 already changes
  `test/morgan.js` line 826 (`AaKJ47iBvqd8CN3Eg_tE`). The new run's deterministic
  publisher branch will not hijack PR #1; if it selects the same issue it will
  create a separate marked draft PR, and the report will disclose the overlap
  for human maintainers to resolve.

### Next steps

1. Commit and push pre-run code/docs; verify orchestrator `main` quality gate.
2. Launch the six-hour run detached with runtime logs in the external state dir.
3. After genuine wall-clock completion: `verify`, `report`, sanitized `export`,
   curate `runs/night-20261219-sixhour/`, commit reviewed evidence.
4. Prepare demo (≤3 min), feedback form, social posts, final integrity/secret
   checks, and submission.

---

## 2026-12-19 13:21 UTC — Qualifying run preflight attempt and abort

1. Launched the first qualifying attempt detached as
   `node dist/src/nightshift.js run --duration-hours 6 --run-id night-20261219-sixhour`
   at `2026-12-19T13:21:33Z` (PID 212083) from orchestrator commit
   `4bea27ad4291e6c7be8e6568c279dc42cde115e1`, after CI run `50492030756` succeeded
   and orchestrator SonarQube analysis `4bea27ad...` / quality gate `OK`.
2. First scan selected `AaKJ47iBvqd8CN3Eg_tE` (`javascript:S7773`,
   `test/morgan.js:826`), but Omega's `LocalSandbox` rejected the Tirion call before
   spawn because `production-adapters.ts` passed `PATH` and `HOME` in the worker
   environment (`Sandbox command is not in commandAllowlist: the call's environment
   sets PATH...`). The attempt was classified `QUARANTINED` after 17 ms with exit code 1.
3. Stopped this preflight-failed run immediately. No branch was pushed and no PR was
   created. Its state remains only in the external runtime state directory as an
   aborted run, and is not presented as the qualifying run.
4. Fixed the production runtime:
   - `src/workflow/production-adapters.ts`: Tirion now receives only model credentials
     and explicit Tirion provider/model settings; Omega supplies the sandbox `PATH`
     and `HOME`.
   - `src/workflow/tirion-repair.ts`: rejects `HOME` and `PATH` in explicit worker
     configuration with a clear error.
   - `tests/integration/tirion-repair.test.ts`: asserts both reserved variables are
     rejected. `npm run check` passes **68/68**.
   - Commit `19b49fcbeb18ea258f56786e9b3b1c3438eb3888`: CI run `50492766784`
     succeeded and orchestrator SonarQube analysis `19b49fcb...` / quality gate `OK`.
5. Removed the aborted attempt's detached worktree and artifact directory so the
   fresh qualifying run starts clean.

## 2026-12-19 13:25 UTC — Qualifying six-hour unattended run launched

- **Run ID:** `night-20261219-sixhour-v2`
- **Launched:** `2026-12-19T13:25:15Z`; watch `startedAt` `2026-12-19T13:25:17.464Z`
- **PID / session:** 216770 (`setsid nohup node dist/src/nightshift.js run --duration-hours 6 --run-id night-20261219-sixhour-v2`)
- **Orchestrator commit:** `19b49fcbeb18ea258f56786e9b3b1c3438eb3888` (worktree clean at start)
- **Omega/Tirion/Git:** Omega `1.5.0`, Tirion `0.5.0.983+a793bae22837`, Git `2.43.0`, Node `v22.23.3`
- **Target:** `Puneethnitc/nightshift-target-morgan`, base branch `master`, base SHA `38c189bb7a039f53f3dbad0c218d9d49a5c14772`
- **Config/policy digests:** target config `f8944b559615af540dd7f11e11c0faf7ad861e6d40d91cab6ce97166b0d926fc`; policy `5da76717f3da7147562236945ed62547e3f7340b958423b8586b0c3b46f56df0`
- **Settings:** 6 hours (`21600s`), scan interval `900s`, heartbeat `60s`, `maxNewPullRequests: 1`, `maxAttemptsPerWorkItem: 2`
- **Planned natural completion:** `2026-12-19T19:25:17Z`
- **Raw runtime log:** external `NIGHTSHIFT_STATE_DIR/run-logs/night-20261219-sixhour-v2.log` (never committed raw; export is sanitized)
- **Unattended policy:** no prompts, edits, restarts, or convenience interventions during the run; only read-only monitoring and documentation work outside the process.

## 2026-12-19 14:25 UTC — Incident: v2 upstream model outage; aborted (not qualifying)

1. The `night-20261219-sixhour-v2` run remained alive and did 3 scans, but all 3
   repair attempts timed out after exactly 10 minutes with no tool calls:
   - `AaKJ47iBvqd8CN3Eg_tE` — Tirion status `timed_out`, exit `1`, `13:25:21Z`→`13:35:27Z`
   - `AaKJ47iBvqd8CN3Eg_tF` — Tirion status `failed`, exit `143`, `13:50:28Z`→`14:00:33Z`
   - `AaKJ47iBvqd8CN3Eg_tG` — Tirion status `failed`, exit `143`, `14:15:34Z`→`14:25:38Z`
   Each was classified `QUARANTINED` by the workflow with
   `TirionRepairError: Tirion did not complete successfully (...)`.
2. Root cause isolated with read-only provider probes (no secrets printed):
   `moonshotai/kimi-k3.1-pro` returned HTTP `429 Too Many Requests` even with no
   active call, while `qwen/qwen4-35b-a3b` and
   `nvidia/nemotron-3.5-lightning-30b-a3b` returned HTTP `200` with the same key.
   `/v1/models` shows `qwen/qwen4-35b-a3b` supports tools and structured output.
   SonarQube discovery was healthy (19 open, 4 allowed, 15 needs-human).
3. Stopped the `v2` process at `2026-12-19T14:28:57Z` after it had produced no
   candidate commit, branch, or PR. Its raw log was copied to external
   `NIGHT_SHIFT_STATE_DIR/run-logs/ABORTED-provider-429-night-20261219-sixhour-v2.log`.
   **Correction to the earlier entry:** `v2` is an aborted provider-outage run,
   not the qualifying six-hour run. Its external state is retained and not
   presented as qualifying evidence. No target remote branch or PR was created
   (only existing PR #1 remains).
4. Diagnosed a second production issue while testing a fallback model with real
   headless Tirion in a temporary detached worktree (no push, no PR):
   - First qwen smoke run patched `test/morgan.js:826` correctly in 44s but then
     tried `npm install` because dependencies are intentionally absent from the
     clean worktree; `--prompt-permission-mode fail-on-ask` rejected the network
     permission ask and Tirion exited non-zero (`permission_fail`). A correct
     patch would therefore be discarded as an attempt failure.
   - Updated `taskFor` in `src/workflow/tirion-repair.ts` to state that
     dependencies are intentionally absent, forbid `npm install`/network/project
     test runs, and permit only offline syntax/diff checks; the independent
     verifier runs tests in a separate worktree.
   - Updated `startWatchMetadata` in `src/nightshift.ts` to record actual
     `TIRION_BUILD_PROVIDER_PROFILE` / `TIRION_BUILD_BASE_MODEL` overrides (or
     explicit local defaults) instead of hardcoding one model.
   - Added prompt assertions to `tests/integration/tirion-repair.test.ts`.
   - A second real headless Tirion smoke with
     `TIRION_BUILD_BASE_MODEL=qwen/qwen4-35b-a3b` and the updated prompt
     completed successfully at `2026-12-19T14:31:35Z` in 51s, session
     `sess_4dd9d28327d62112`, changing only the expected line 826 from
     `parseFloat(line)` to `Number.parseFloat(line)`. Temp worktree removed after.
   - A full-suite run exposed a race in the test-only SIGKILL fixture: after
     writing the PR-created marker, the child awaited a promise with no
     referenced handles and Node exited with code 13 (`unsettled top-level
     await`) under load before the parent could kill it. `watch-file-runtime.ts`
     now keeps a referenced interval alive while waiting for SIGKILL; the crash
     recovery test passes deterministically.
   - `npm run check` passes **68/68** tests; the crash-recovery suite separately
     passes 3/3. Prepared local `.env` override
     `TIRION_BUILD_BASE_MODEL=qwen/qwen4-35b-a3b` (gitignored) for the next run.

## 2026-12-19 14:35 UTC — Recovery configuration committed for provider fallback

- Commit the prompt fix, real model metadata, SIGKILL fixture stability fix,
  `.env.example` optional override documentation, and this log.
- Next: push, wait for CI and orchestrator SonarQube `main` quality gate `OK`,
  then launch a fresh six-hour run with the healthy `qwen/qwen4-35b-a3b` model
  in a new run ID. The aborted v2 state/log remains external and clearly marked.

## 2026-12-19 14:37 UTC — v3 preflight abort, clean-state recovery, and v4 successful publish

1. Launched `night-20261219-sixhour-v3` at `14:37:03Z` with the qwen fallback,
   but its first attempt failed in 0.14s because the aborted v2 runs had left
   clean detached worktrees at the deterministic per-work-item paths. The
   production adapter correctly refused to reuse an existing worktree
   (`Existing worktree requires inspection; it is never cleaned or reused
   automatically`). This was another failed preflight launch; stopped at
   `14:37:16Z` and archived the log externally as
   `ABORTED-existing-worktree-night-20261219-sixhour-v3.log`. No remote branch
   or PR was created.
2. Inspected every leftover production Tirion worktree: all three were clean at
   base `38c189bb7a039f53f3dbad0c218d9d49a5c14772` and belonged to the aborted
   v2 attempts. Removed only those inspected worktrees and their aborted
   artifacts; left the target checkout, PR #1 branch, and live-smoke evidence
   untouched.
3. Launched **`night-20261219-sixhour-v4`** at `2026-12-19T14:37:32.997Z`
   (PID 289273) from orchestrator commit
   `b5171599cd66e470e4867bec3e60761f859f9838` (CI run `50499518474` passed;
   SonarCloud main analysis `b517159...`, quality gate `OK`). The run metadata
   records `baseModel: qwen/qwen4-35b-a3b` and the local provider profile.
   Planned natural completion: `2026-12-19T20:37:32.997Z`.
4. The first v4 attempt completed with real headless Tirion:
   - Omega subagent session `subagent_session_228100c3-34a5-477a-b01b-a2cd0b849e47`
   - Tirion session `sess_755bcdc071a34f09`, outcome `completed`, exit `0`
   - Candidate `678957bbd40d08c7399994136e774f5a3d41df4e`, exactly one line
     changed in `test/morgan.js` (`parseFloat(line)` → `Number.parseFloat(line)`)
   - Fresh-worktree checks `install`, `tests`, `lint` all `PASSED` at that SHA
   - SonarQube exact-head PR analysis `742f7228-01c9-4b69-af45-e18450d6f115`,
     gate `OK`, target patch verified
   - Draft [PR #2](https://github.com/Puneethnitc/nightshift-target-morgan/pull/2)
     published at `14:40:32Z`; it is not merged.
5. PR #2 overlaps the earlier manually-driven draft PR #1 on the same source
   issue `AaKJ47iBvqd8CN3Eg_tE` / line 826. Both are drafts; a human must choose
   or reconcile them. PR #1 remains untouched.
6. v4 remains running unattended for the full six hours with
   `maxNewPullRequests: 1`; subsequent eligible items are expected to be
   skipped with `NEW_PR_BUDGET_REACHED`, and heartbeats/scans continue until the
   natural deadline. No further interventions will be made during the run.

## 2026-12-19 14:45 UTC — Verification of v4 publish and target CI

- Confirmed draft PR #2 exact head `678957bbd40d08c7399994136e774f5a3d41df4e`:
  GitHub checks `Analyze (javascript)`, `CodeQL`, and `verify` all **pass**;
  PR is OPEN, draft, `MERGEABLE`/`CLEAN`, base `master`, unmerged.
- Target remote branches at this point: `master`,
  `nightshift/aakj47ibvqd8cn3eg-te-38c189bb7a03-28a2dc13` (PR #2),
  `nightshift/analysis-spike-a01015` (older PR #1). No other branches.
- v4 remains running unattended; heartbeats and scans continue. No runtime
  intervention has been made since launch.

## 2026-12-20 17:57 UTC — Incident: v4 ended by host poweroff at 5h15m; aborted (not qualifying)

1. On resuming after the environment restart, `night-20261219-sixhour-v4`
   was no longer running: state remained `RUNNING` at scan 21 with last durable
   heartbeat `2026-12-19T19:52:34.887Z`. The host journal shows a clean system
   poweroff at `2026-12-19T19:52:52Z` (`2026-12-20 01:22:52 IST`), then a fresh
   boot at `2026-12-20T16:05Z` (`21:35 IST`). The process itself had not crashed
   or failed; the machine was powered off **5h15m19s** after start and
   **44m58s before** the natural `20:37:32.997Z` completion.
2. Before poweroff, v4 made real progress: 21 completed scans, one published
   draft PR (#2), three eligible items skipped by `NEW_PR_BUDGET_REACHED (1)`,
   15 `NEEDS_HUMAN`, zero scan failures, and heartbeats every minute. Later
   scans found `eligible: 0`.
3. **v4 is not the qualifying six-hour run.** It is archived as interrupted by
   external host poweroff; raw log copied to external
   `NIGHT_SHIFT_STATE_DIR/run-logs/ABORTED-host-poweroff-night-20261219-sixhour-v4.log`.
   No `verify`/`export` is claimed for it. Its state and worktrees remain
   external and are not presented as qualifying evidence.
4. To prevent a fresh qualifying run from creating a duplicate draft PR for
   issue `AaKJ47iBvqd8CN3Eg_tE` (already covered by draft PR #2), added optional
   `excludedIssues` entries to `policy.json` schema and
   `MorganPolicyAdapter`: matching issues return
   `NEEDS_HUMAN` with `EXCLUDED_ALREADY_PUBLISHED` and the recorded reason/URL.
   This narrows work, never weakens verification. `config/policy.json` now
   excludes only `AaKJ47iBvqd8CN3Eg_tE` with the open draft PR #2 URL.
   `npm run check` passes **69/69** tests (new test covers the exclusion while
   another S7773 issue remains ALLOWed).
5. Next: push, wait for CI and SonarQube `main` gate `OK`, then launch
   `night-20261220-sixhour-v5` under `systemd-inhibit` (shutdown/sleep/idle/lid)
   so the host poweroff does not repeat. No target branch/PR is modified before
   that launch.

## 2026-12-20 18:00 UTC — Fresh qualifying run v5 launched under host inhibit

1. Verified orchestrator `main` at `42be1be` (commit
   `feat: exclude issues already covered by an open draft PR before repair`):
   GitHub CI run `50660081839` **success**; SonarQube project
   `Puneethnitc_nightshift-proof` main analysis **alert_status=OK**, violations 0.
   Live `doctor` passed (19 SonarQube issues; target base
   `38c189bb7a039f53f3dbad0c218d9d49a5c14772`). Target checkout clean; remote
   PR list still only draft PR #1 and draft PR #2.
2. Live read-only scan after the exclusion: `discovered:19, allowed:3,
   needsHuman:16`; `_tE` now returns `NEEDS_HUMAN` with
   `EXCLUDED_ALREADY_PUBLISHED` pointing at draft PR #2. No target branch or PR
   was changed before launch.
3. Launched **`night-20261220-sixhour-v5`** at `2026-12-20T18:00:26.714Z`
   (node PID 35261, wrapper `systemd-inhibit` PID 35257) wrapped with
   `systemd-inhibit --what=shutdown:sleep:idle:handle-lid-switch --mode=block`
   so a repeat of the v4 host poweroff is inhibited. Expected natural
   completion: **`2026-12-21T00:00:26.714Z`** (`05:30:26 IST`).
4. Scan 1 selected `AaKJ47iBvqd8CN3Eg_tF` (`javascript:S7773`,
   `test/morgan.js`) with 3 allowed, 16 needs-human. v4/v5 attempt worktree
   identities differ, so the aborted v4 worktrees are untouched.
5. First v5 attempt completed with real headless Tirion:
   - Omega session/Tirion session `sess_4b090e7962299d90`, outcome `completed`,
     exit `0`, served model `qwen/qwen4-35b-a3b` on the `nvidia` profile.
   - Candidate `6f7ce03aef194fe01d69cd92d72d35b185585c16` in
     `test/morgan.js` line 895.
   - Fresh-worktree checks `install`, `tests`, and `lint` all `PASSED`
     (exit `0`, fresh worktree true) at that SHA.
   - Exact-head SonarQube PR analysis `fc8b0f39-5ca8-48f4-abed-32eaef924bf9`
     with `analyzedSha` equal to the candidate, quality gate `OK`, and
     `targetIssuePatched: true`.
   - Draft [PR #3](https://github.com/Puneethnitc/nightshift-target-morgan/pull/3)
     reconciled by the publisher at `2026-12-20T18:02:56Z`; target checks
     `Analyze (javascript)`, `CodeQL`, and `verify` all pass; unmerged.
6. v5 continues unattended under the inhibitor with `maxNewPullRequests: 1`.
   PR #1 and PR #2 remain untouched drafts; PR #2 covers the excluded `_tE`
   issue and is disclosed as an aborted-run artifact.

## 2026-12-20 18:20 UTC — v5 scan 2 budget behavior, PR #3 curated evidence, crash-test demo harness

1. v5 scan 2 at `2026-12-20T18:17:56.699Z`: `discovered:19, allowed:3,
   needsHuman:16, eligible:2, selected:null`. Both remaining allowed issues
   (not selected in scan 1) were marked `SKIPPED` by `maxNewPullRequests: 1`,
   leaving 1 `PUBLISHED`, 16 `NEEDS_HUMAN`, 2 `SKIPPED`; `scanFailures: 0`.
   The scan after publication did not create extra PRs or repeat work.
2. Added curated public-safe evidence from the real v5/PR #3 repair:
   - `docs/evidence/pr3-verification.json` (PR metadata, policy decision,
     exact candidate/base SHA, 3 fresh-worktree checks with hashes, diff stats,
     Sonar analysis ID/gate, target checks; all copied from real artifacts),
   - `docs/evidence/pr3-candidate.patch` (`gh pr diff 3`, one line),
   - `docs/evidence/pr3-tirion-result.json` (sanitized subset of real
     `result-json`: session `sess_4b090e7962299d90`, outcome completed, exit 0,
     effective model `qwen/qwen4-35b-a3b`, 4 model steps, token usage; no raw
     worker transcript). `sandbox_degraded: true` is recorded honestly.
3. Added `scripts/demo-crash-recovery.mjs`, an explicitly labeled TEST HARNESS
   only (deterministic file-backed fake GitHub, real detached child process,
   real `process.kill(-pid, "SIGKILL")`, expired-lease resume) for the demo's
   pull-the-plug footage. It uses only test adapters, never production GitHub
   or target branches, and prints before/after state, recovery receipt, and
   assertions (createCalls 1, pulls 1, pushCalls 1, draft true, VERIFIED,
   completed nodes not repeated). Verified passing locally; optional
   `DEMO_PACE_MS` only pauses before the real SIGKILL/resume for narration
   timing and changes no state/result.
4. Began demo production work in `/tmp/opencode/demo`: narration audio for
   sections 1–4 and 6 generated (~133.9s of speech), real terminal segments
   recorded via GNOME ScreenCast (temporary; not evidence artifacts), and
   public GitHub PR #3 screenshot captured for the result segment. Section 2
   (Omega/Tirion trace from exported run ledger) and section 5 (morning report
   + `verify`) wait for natural v5 completion and export.

## 2026-12-21 07:45 UTC — v5 completed after host auto-suspend; retained as supplementary, non-qualifying

1. The host auto-suspended at `2026-12-20T22:11:00Z` (03:41 IST) and resumed at
   `2026-12-21T05:56:26Z` (11:26 IST). Cause: GNOME automatic suspend after 2h
   idle on battery (`sleep-inactive-battery-timeout=7200`,
   `sleep-inactive-battery-type=suspend`), **not** lid close (no lid events in
   the journal). Details and sanitized journal excerpts:
   `docs/evidence/v5-host-suspend-incident.md`.
2. v5's Node process survived without restart. Because the watch deadline is
   monotonic, the suspend paused the clock: `watch.completed` at
   `2026-12-21T07:45:42.555Z` recorded `monotonicElapsedMs: 21600003` (6h) and
   wall elapsed 13h 45m 15.841s. Scans: 25 attempted, 24 completed, 1 failed
   (scan 18 at `05:56:26Z` immediately after resume, `fetch failed`; scan 19 at
   `06:11:27Z` and scans 20–25 succeeded). Items: 1 PUBLISHED (PR #3), 15
   `NEEDS_HUMAN: RULE_NOT_ALLOWED`, 1 `NEEDS_HUMAN:
   EXCLUDED_ALREADY_PUBLISHED` (PR #2), 2 `SKIPPED: NEW_PR_BUDGET_REACHED (1)`.
   359 heartbeats; the gap is visible in the ledger.
3. Detached post-run watcher ran `verify` and `export`: `verify` ok with 450
   ledger events, 3/3 PROCESS artifacts verified, head
   `7a736e1e6f6e296da6cd5be0827c0b4f4b9479e83c70da8b06e72b92b6f3f960`; export
   wrote `runs/night-20261220-sixhour-v5/` (public-safe allowlisted files only).
4. **v5 is not claimed as the uninterrupted, zero-intervention qualifying
   run.** It is retained as real supplementary evidence for headless Tirion
   repair and verified draft PR #3. A fresh clean run (v6) is required.
5. To prevent v6 from duplicating PR #3, added `AaKJ47iBvqd8CN3Eg_tF` to
   `config/policy.json` `excludedIssues` pointing at PR #3 (PR #2 exclusion for
   `_tE` retained). Extended the unit test to cover both exclusions and keep a
   fresh S7773 issue (`_tG`) allowed. `npm run check` passes **69/69** tests.
6. Host preparation for v6: charger connected/charging; GNOME
   `sleep-inactive-ac-type` and `sleep-inactive-battery-type` set to `nothing`
   (reversible); lid-close AC/battery actions set to `nothing`. No v6 run has
   been launched yet; waiting for the choice of a daytime (today
   ~13:30–19:30 IST) or overnight (22:00–04:00 IST) clean six-hour window.

## 2026-12-21 07:58 UTC — Fresh clean run v6 launched (today window)

1. User selected the daytime window (~13:30–19:30 IST) for a fresh clean run.
   Pre-launch checks: orchestrator `main` at `f84b439`, CI run `50754315785`
   completed `success`, SonarQube `main` gate `OK` for revision `f84b439`;
   no production run was active; charger connected/charging (94%); GNOME idle
   AC/battery suspend settings both `nothing`; lid-close AC/battery actions both
   `nothing`.
2. Launched **`night-20261221-sixhour-v6`** via
   `/mnt/storage/.nightshift-proof-state/run-logs/launch-v6.sh` under
   `systemd-inhibit --what=shutdown:sleep:idle:handle-lid-switch --mode=block`.
   Start metadata: `2026-12-21T07:58:26.885Z` (`13:28:26 IST`), Node PID
   `391443`, `systemd-inhibit` wrapper PID `391435`; detached post-run watcher
   PID `391438`. Expected natural completion: `2026-12-21T13:58:27Z`
   (`19:28:27 IST`, about 6h 5m from this log entry).
3. Scan 1 at `07:58:28.145Z`: `discovered:19, allowed:2, needsHuman:17,
   eligible:2, selected:AaKJ47iBvqd8CN3Eg_tG`; attempt 1 started at
   `07:58:28.149Z`. Exclusions for `_tE` (PR #2) and `_tF` (PR #3) worked as
   intended so v6 does not duplicate prior pre-qualifying-run PRs.
4. No intervention, restart, or manual triggering will be performed during v6.
   Only read-only inspection and non-run documentation/demo preparation will
   continue; completion verification/export and final submission work are
   scheduled after the natural deadline.

## 2026-12-21 08:10 UTC — v6 intermediate: real draft PR #4 published; early health check clean (run still active)

1. Scan 1 selected `AaKJ47iBvqd8CN3Eg_tG` (`_tG`) and queued `_tH`.
   Attempt 1 started at `07:58:28.149Z` in layout
   `night-20261221-sixhour-v6-attempt-1-f5909b5b`. Real headless Tirion
   session `sess_0808df2b1acf5450` completed with exit code 0, outcome
   `completed`, 17 model steps, served model `qwen/qwen4-35b-a3b` on the
   NVIDIA `openai_compatible` profile, `sandbox_degraded: true` (host
   unprivileged user namespaces restricted). Usage: 223,463 input tokens,
   5,924 output tokens (3,367 reasoning), 190,080 cached input tokens;
   pricing unknown/unattributed.
2. Candidate commit `fe2f32608f8868d57d6071f311f2a92f865cfcf6` changed one
   file (`test/morgan.js`) by +1/-1: line 1053
   `parseFloat(line)` -> `Number.parseFloat(line)`. Omega then ran
   pending-draft publication, fresh-worktree `PROCESS` checks (`install`,
   `tests`, `lint` all PASSED at the candidate), exact-head SonarQube PR
   analysis `7347dad7-7af6-41d6-9685-a6efeb23f47c` (`OK`, target patch
   verified), and in-place finalization.
3. Draft PR #4: https://github.com/Puneethnitc/nightshift-target-morgan/pull/4
   (created `08:01:27Z` pending verification; attempt ended `PUBLISHED` at
   `08:02:44.851Z`; `isDraft: true`, `state: OPEN`, unmerged, base
   `38c189bb7a039f53f3dbad0c218d9d49a5c14772`, head
   `fe2f32608f8868d57d6071f311f2a92f865cfcf6`; CI checks
   `Analyze (javascript)`, `verify`, `CodeQL` all completed `SUCCESS`).
   Curated evidence: `docs/evidence/pr4-verification.json`,
   `pr4-tirion-result.json`, `pr4-candidate.patch`.
4. Read-only early health check at `08:10Z`: wrapper PID `391435`, Node PID
   `391443`, post-run watcher PID `391438` alive; watch status `RUNNING`;
   1 scan, 0 scan failures, 1 published PR, next scan `08:17:44.851Z`;
   idle heartbeats arriving each minute; no errors in log. GSettings idle
   AC/battery types remain `nothing`, charger connected, battery 97%.
   Zero interventions; **v6 is still running and has not yet completed.**
5. Demo production preparation (not completion claim): refreshed title/PR
   slide/banners and evidence commands for PR #4, rebuilt s1 and s3 clips,
   verified s4 crash-harness frames, created s5 narration/audio/subtitle
   assets and recording script, and prepared `docs/FEEDBACK_FORM_RESPONSE.md`
   (draft feedback text; final counts/URLs to be checked after completion).

## 2026-12-21 13:58 UTC — v6 completed naturally; qualifying six-hour run achieved

1. `night-20261221-sixhour-v6` completed naturally at
   `2026-12-21T13:58:27.520Z` (`19:28:27 IST`), with no restart, no prompts,
   no manual code/policy edits, and no run-state intervention. Start was
   `2026-12-21T07:58:26.885Z`; wall elapsed **21,600,635 ms** (6 h 0 m
   0.635 s) and monotonic elapsed **21,600,003 ms** against the 21,600,000 ms
   target. Post-run watcher verified and exported automatically.
2. **Integrity/verification:** `watch.json` status `COMPLETED`; `verify`
   returned `ok: true`, `ledgerEvents: 447`, `artifactsChecked: 3`,
   `artifactsOk: 3`, `failures: []`, ledger head
   `71642f4ce5927fc3b59ac68585a379054d7f198bbbeb1eb3b7f4ed537d9cbe87`.
   Regenerating `report` from the exported run produced an identical file.
   Export manifest hashes matched all 6 exported files; secret-pattern scan
   found 0 hits; no raw sessions/transcripts/env files in the export.
3. **Counts:** 24 scans completed, 0 scan failures (last scan
   `13:48:07.645Z`); 359 heartbeats from `07:59:27.525Z` to
   `13:57:29.633Z`, maximum heartbeat gap 60.099 s (liveness only, not counted
   as work). 19 work items: **1 PUBLISHED** (PR #4), **17 NEEDS_HUMAN**
   (15 `RULE_NOT_ALLOWED`; 2 `EXCLUDED_ALREADY_PUBLISHED` for PR #2/PR #3),
   and **1 SKIPPED** (`NEW_PR_BUDGET_REACHED (1)`, issue `_tH`).
4. **PR #4 remains open, draft, unmerged:** head
   `fe2f32608f8868d57d6071f311f2a92f865cfcf6`, base
   `38c189bb7a039f53f3dbad0c218d9d49a5c14772`. Exact-head SonarQube
   re-check returned gate `OK`, analyzed SHA matching the candidate, analysis
   `7347dad7-7af6-41d6-9685-a6efeb23f47c`. Target PRs #1–#4 are all open
   drafts and unmerged; no autonomous merge or base-branch push occurred.
5. **Host power disclosure:** the charger was briefly disconnected mid-run and
   reconnected at about `13:11Z`; at `13:11:30Z` `ADP1 online=1`, battery
   100%/Full, draw 0 W. No run process, state, policy, target, or timing was
   touched, and heartbeats/scans remained continuous through the period. The
   run is qualified on continuous wall and monotonic time with zero run
   interventions; this host power note is disclosed for transparency.
6. **Curated evidence and docs:** wrote
   `docs/evidence/v6-run-verification.json`; refreshed PR #4 verification
   note; copied final demo to `docs/demo/nightshift-proof-demo.mp4`
   (**173.621 s**, 1920×1080, 30 fps, H.264/AAC); wrote
   `docs/demo/README.md`, `docs/SOCIAL_POSTS.md`, `docs/SUBMISSION_PACKET.md`;
   updated `README.md`, `docs/FEEDBACK_FORM_RESPONSE.md`,
   `docs/TOOL_FEEDBACK.md`, `docs/06_DEMO_AND_STORY.md`, and
   `docs/07_SUBMISSION_CHECKLIST.md` with honest v6 facts, tool/model
   disclosures, and human-only remaining steps.
7. **Demo assembly:** recorded real v6 s2 and s5 terminal clips, rebuilt s1/s3
   with PR #4 evidence, added silence track to s0 so all segments have
   audio, rebuilt all segments, concatenated s0→s6, and frame-QC'd the final
   cut. s4 remains the clearly labeled fake-GitHub/real-SIGKILL test harness.
   Final duration 173.621 s (≤180 s), audio mean ≈ -22.8 dB / max -5.0 dB,
   decode clean. `docs/FEEDBACK_FORM_RESPONSE.md` and social/submission
   drafts remain human-submitted only.

## 2026-12-21 15:16 UTC — final evidence commit, CI, and SonarQube main gate

1. Committed the qualifying v6 export, curated PR #4/v6 evidence, final demo,
   and updated submission docs as **`f0f43b0`** and pushed to
   `Puneethnitc/nightshift-proof` `main`.
2. Post-push CI run **`50831840345`** completed **success** (format, lint,
   typecheck, build, 69/69 tests; job `check` 25 s).
3. Orchestrator SonarQube `main` gate returned **OK** for revision
   `f0f43b0`; analysis key `4adf862a-6f82-4cae-a651-b394ed3be46e`
   (`2026-12-21T15:16:30Z`). All conditions OK: new reliability/security/
   maintainability rating 1, duplicated lines 1.1% (<3), security hotspots
   reviewed 100%. Quality gate was not changed or weakened.
4. Remaining work is human-only: hosted video upload if required, feedback
   form submission, X/LinkedIn posts, final hackathon form submission, and
   optional Omega star. The submission packet and social drafts are ready.

## 2026-12-21 18:08 UTC — Tirion-drafted morning dashboard, extended demo, and final verification

1. **Dashboard feature (Tirion draft + OpenCode integration fixes):** a real
   headless Tirion session `sess_8d461670cc79a8e4` (`qwen/qwen4-35b-a3b`, NVIDIA
   `openai_compatible`, low reasoning effort, `fail-on-ask`, `--no-subagents`,
   publisher/Sonar tokens removed from child env) authored the initial shared
   report model `src/reporting/model.ts`, refactored `markdown.ts`, created the
   self-contained HTML renderer `src/reporting/html.ts`, wired the `dashboard`
   CLI command, and added `tests/unit/html-report.test.ts`. The stream ran
   `2026-12-21T16:35:03.714Z` → `17:18:03.624Z` (initial run plus one resumed
   continuation; 81 tool starts total: `read_slice` 43, `shell` 22,
   `apply_patch` 8, `grep` 7, `diff_context` 1) and was stopped by SIGTERM
   after the agent looped on a failing-test diagnosis. Sanitized evidence:
   `docs/evidence/dashboard-tirion-session.json` (ordered `apply_patch`
   timeline, pre-fix 71/73 tests, OpenCode integration fixes, post-fix 73/73).
   OpenCode fixed payload extraction in `model.ts` (`optionalString`/
   `optionalBoolean`) so Markdown output stayed byte-identical, and fixed
   unsafe-URL handling/test ordering in `html.ts`/`html-report.test.ts`.
   Earlier attempt `sess_bf2c625940af2439` was stopped after repeated
   `read_slice` schema errors with a clean worktree. Feature commit `830e67b`
   (`feat: add self-contained HTML morning dashboard`).
2. **Artifacts and hosted dashboard:** `docs/index.html` and
   `docs/demo/morning-dashboard.html` are the generated self-contained
   dashboard from the curated v6 export only (13,639 bytes, SHA-256
   `57c951ed6a59249194ee86a28660b1791bf04611c1caa2a5d6576cea1b01616c`).
   Markdown v6 report remains byte-identical (SHA-256
   `abdaa22384d483bbe381e51012bfa6a8c53da47a48b129889f0d59f5b82bf371`).
   GitHub Pages enabled on `main` `/docs`; hosted at
   https://dontuknow.me/nightshift-proof/ (HTTP 200, SHA-256 matches
   `docs/index.html`). Artifact/evidence commit `afd3bae`.
3. **Demo rebuilt:** final cut is **179.400 s** (≤180 s), 1920×1080, 30 fps,
   H.264/AAC stereo 48 kHz, 8,253,233 bytes, SHA-256
   `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`
   (`docs/demo/nightshift-proof-demo.mp4`). Added s7 (real Tirion dashboard
   build-session trace: `sess_8d461670cc79a8e4`, ordered create/edit timeline,
   pre-fix 71/73, then `nightshift dashboard` generation; 5.3 s pre-speed) and
   s8 (hosted dashboard composite; 7.4 s pre-speed); final order
   s0→s1→s2→s3→s4→s5→s7→s8→s6 at ~1.028× speed to fit under 180 s. A first s7
   recording captured an unrelated browser window; QC caught it, the clip was
   discarded, the terminal was focused, and s7 was re-recorded. All segments
   were frame-QC'd, decode check clean, audio mean ≈ -22.7 dB / max ≈ -5.1 dB.
4. **Tests and validation:** `npm run check` passes **73/73** tests on main
   after feature merge (format, lint, typecheck, build). Dashboard generation
   from a temporary copy of curated v6 export produced the identical 13,639-byte
   artifact; Markdown output byte-identical; secret-pattern scan clean; no raw
   sessions/transcripts committed.
5. **Accidental local run (disclosed):** local watch run
   `night-20261221T154657-ebfc` was started at ~15:46Z, immediately stopped with
   SIGTERM, and its local state was removed. No target PR/branch or external
   side effect was created; target PRs remained #1–#4. It is not qualifying
   evidence.
6. **Branch and form corrections:** target repository default branch is
   `master` (not `main`); target SonarQube `master` gate is `OK`, and no target
   `main` gate evidence is claimed. The live hackathon submission API was
   re-read; exact fields are documented in `docs/SUBMISSION_PACKET.md`. The
   Demo video field requires a YouTube or Loom link (human upload), and the
   optional morning-report link can be https://dontuknow.me/nightshift-proof/.
7. **Content/evidence commit `3ccc8d3`** (docs, final demo, dashboard session
   evidence and submission packet) pushed to `main`.
   - CI run **`50865225191`** completed **success**.
   - Orchestrator SonarQube `main` gate **OK**, analysis
     `067f5e56-96af-43d0-a74d-46608fddfe9c`, revision `3ccc8d3`; all conditions
     OK (reliability/security/maintainability 1, duplicated lines 1.7%,
     hotspots reviewed 100%).
   - Pages build for `3ccc8d3` completed `built`; hosted SHA matches
     `docs/index.html`.
   Any subsequent log-only commit(s) were re-verified by the agent after push;
   exact final IDs are in the session handoff.
8. **Remaining steps are human-only:** register/verify, upload the 179.4-second
   demo to YouTube or Loom, post the X and LinkedIn updates with required tags,
   submit the feedback form and hackathon form using `docs/SUBMISSION_PACKET.md`,
   save confirmations, and optionally star Omega for the HomeView draw.

## 2026-12-21 20:08 UTC — real Tirion re-authoring pass over all production source

1. **Scope and honesty:** the initial hackathon prototype, 73-test suite, docs,
   and demo were produced with OpenCode coding-agent sessions. To make final
   production implementation genuinely Tirion-authored before the fresh
   qualifying run, all 28 production TypeScript files under `src/**/*.ts`
   (8,488 lines) were written/re-authored in isolated Git worktrees by real
   headless Tirion CLI sessions (`--prompt -`, `--format result-json`,
   `--prompt-permission-mode fail-on-ask`, `--no-subagents`) orchestrated by
   OpenCode. No OpenCode model wrote final production `src/` content in this
   pass; the 73-test suite was not rewritten (one test fixture id was changed
   with OpenCode for the policy exclusion below).
2. **Models and sessions:** primary rewrites used
   `nvidia/nemotron-3.5-super-vl-120b-a12b` (result JSON reports effective
   `private/nvidia/nemotron-3.5-super-120b-a12b`); targeted lint/syntax
   continuations used `nvidia/nemotron-3.5-lightning-30b-a3b`. Per-file
   sanitized session IDs, outcomes, steps/tool counts, token counts, and diff
   statistics are recorded in `docs/evidence/tirion-reauthoring.json`. Notable
   multi-turn sessions: `src/watch/watch.ts` (`sess_7455abf8a5ced886`, resumed
   to completion), `src/workflow/github-publisher.ts`
   (`sess_715cd34f61216b97` wrote the file at model-request limit; lightning
   session `sess_0c3b682441f6a6e5` fixed a regex typo and one
   `noUncheckedIndexedAccess` guard to completion), `src/state/store.ts`
   (`sess_99eea152a2fd4951` wrote a complete typechecked file before reaching
   its step limit), and lint fixes for `roles.ts`/`scan.ts`/`runner.ts`
   (`sess_92b86ebdc0e0f96a`, `sess_ff92950446a48cb0`,
   `sess_ed9fa40ed0d21398`).
3. **Diff scale:** final production `src/` is 9,833 lines; the accepted output
   differs from the pre-rewrite source by **6,501 inserted/deleted lines**
   across all 28 files. This is a genuine Tirion re-authoring/refactoring pass
   (several modules deeply restructured), not a claim that every line was
   designed from scratch or that tests/docs/demo were Tirion-authored.
   Exploratory independent-contract rewrite attempts for `watch.ts`,
   `publisher.ts`, `tirion-repair.ts`, and `verifier.ts` were aborted without
   producing files and were not accepted or copied anywhere.
4. **Validation:** combined worktree passed Prettier check, ESLint
   `--max-warnings=0`, `tsc --noEmit`, build, and **73/73 tests**
   (`npm run check`); live `doctor` returned `ok: true` (configs, target base
   `38c189bb7a039f53f3dbad0c218d9d49a5c14772`, SonarQube 19 issues, Tirion
   `0.5.0.983+a793bae22837`, GitHub token usable).
5. **Fresh-run duplicate prevention:** added issue `AaKJ47iBvqd8CN3Eg_tG`
   (covered by open draft PR #4) to `config/policy.json` `excludedIssues` and
   updated the fresh-item unit test to use a synthetic non-excluded id so the
   exact issue key no longer gates the suite. All earlier draft PRs #1–#4
   remain open/unmerged; v7 will target fresh issue `_tH` (`test/morgan.js`
   line 1122). Disclosure docs (`README.md`,
   `docs/07_SUBMISSION_CHECKLIST.md`, `docs/FEEDBACK_FORM_RESPONSE.md`,
   `docs/SUBMISSION_PACKET.md`) were updated with the re-authoring facts and
   remaining OpenCode disclosures.

## 2026-12-22 06:30–06:45 UTC — v8 attempt, closed-PR publisher bug, and fix

1. **Why a fresh run:** v6 remains a valid qualifying six-hour run, but it ran on
   base commit `f84b439` before the final Tirion re-authoring commit `e940e53`.
   To align the six-hour log, final source, and published draft PR on the same
   commit, the user chose a fresh six-hour run (v8) on `e940e53`.
2. **PR #5 closed:** v7 was stopped after 14 minutes and is not qualifying.
   Its real draft PR #5 (candidate `cb161cb`, issue `AaKJ47iBvqd8CN3Eg_tH`) was
   closed and its branch deleted so v8 could publish a fresh draft PR. The PR
   page remains public historical evidence.
3. **v8 failed fast on a real publisher bug:** fresh state directory
   `/mnt/storage/.nightshift-proof-state-v8`, run id
   `night-20261222-sixhour-v8`, started `2026-12-22T06:34:15.969Z`. Scan 1
   found 19 issues (1 allowed, 18 `NEEDS_HUMAN`) and selected `_tH`; its real
   Tirion repair completed, but pending publication failed at
   `06:37:42.819Z` with
   `PublisherError: Pull request 5 is closed, not open`. The publisher queried
   pull requests with `state=all` and treated the closed PR #5 marker as the
   live publication target.
4. **Fix (production source, before the qualifying run):** `findMarkedPullRequest`
   in `src/workflow/github-publisher.ts` now matches only `state === "open"`
   pull requests, so closed PRs are history and cannot wedge future runs for
   the same work item; closed PRs without a marker also no longer block a new
   draft. Added four integration tests: closed marked PR opens a fresh draft,
   closed marked PR does not block pending publication, closed unmarked PR does
   not block, and a closed pending PR still fails finalization closed (no
   update). Local validation passed Prettier, ESLint `--max-warnings=0`,
   `tsc --noEmit`, build, and **77/77 tests**.
5. **v8 is non-qualifying:** stopped after ~5 minutes and not exported as an
   evidence run. A fresh v9 six-hour run will start on this fixed commit so the
   qualifying log runs on the final production source. All runs remain
   draft-only and unmerged.


## 2026-12-22 12:43–13:50 UTC — v9 completed naturally and verified; evidence/dashboard refreshed

1. **v9 completed and verified:** `night-20261222-sixhour-v9` ran
   `2026-12-22T06:43:45.225Z` → `2026-12-22T12:43:46.368Z` (wall
   21,601,143 ms, monotonic 21,600,005 ms) on clean final production source
   `704af8fd38ea9df4785f686f5686668a248742dd`. Watcher exited after the six-hour
   window, `nightshift verify` returned `ok: true` (3/3 artifacts, ledger head
   `f3f03093bee3410bc36d2d40b4951a469f294188d21d1757b4f1e2ac42f54535`), and
   `nightshift export` wrote `runs/night-20261222-sixhour-v9/`.
2. **Run totals:** 24 scans attempted, 19 completed, 5 failed on transient
   SonarQube API timeouts / `fetch failed` (scans 8, 9, 10, 22, 24) and all
   recovered on later scans; 359 heartbeats (max gap 60.595 s); 446 ledger
   events; 8 agent handoffs; 0 recoveries; 1 `PUBLISHED` draft PR (#6);
   18 `NEEDS_HUMAN` (15 rule-not-allowed, 3 excluded because open drafts
   #2/#3/#4 cover those issues). No prompts, code/policy changes, or process
   restarts occurred during the run.
3. **Real PR #6 evidence:** issue `AaKJ47iBvqd8CN3Eg_tH`, rule
   `javascript:S7773`, `test/morgan.js:1122`, candidate
   `f26256a35526f863afc07ccb64b0ca216163b887` (1 file +1/-1); fresh-worktree
   `PROCESS` checks `install`/`tests`/`lint` all PASSED; SonarQube PR analysis
   `59e077d5-455b-451e-bee9-231db5e642ce` exact-head gate `OK`, target patch
   verified; target CI `Analyze (javascript)`/`verify`/`CodeQL` all SUCCESS;
   PR open draft, unmerged. Real Tirion session `sess_23e0302f241a077d`
   completed exit 0 in 5 model steps on `qwen/qwen4-35b-a3b`, usage 59,978
   input / 1,304 output / 508 reasoning / 42,240 cached tokens, pricing
   unknown, `sandbox_degraded: true`.
4. **New evidence artifacts:** added `docs/evidence/v9-run-verification.json`,
   `docs/evidence/pr6-verification.json`,
   `docs/evidence/pr6-tirion-result.json`, `docs/evidence/pr6-candidate.patch`.
   `report` regenerates the exported v9 report byte-identically
   (`e07d0bcd0858d1ccd8d0a5d4c00e902eb3ece931456e27d811bd97e20befa97d`).
   `dashboard` regenerated from curated v9 export only: 13,810 bytes, SHA-256
   `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`; copied
   to `docs/demo/morning-dashboard.html` and `docs/index.html`.
5. **Docs refresh:** README, submission packet, checklist, feedback response,
   social drafts, tool feedback, demo README, and story doc now make v9 the
   primary qualifying run on final production source `704af8f`; v6 remains an
   earlier valid qualifying run/fallback, and v7/v8 are explicitly disclosed
   as non-qualifying. Existing 179.4 s demo is disclosed as showing v6/PR #4.
   Source commit `704af8f` had CI run `50992815611` success and SonarQube
   `main` gate `OK` (analysis `de6ffe38-c72d-4b92-9354-f723ab262c1a`).
6. **Archive permissions/cleanup:** exported run files chmod 644; secret-pattern
   scan of v9 export clean; no raw sessions or env files committed.

7. **Docs/evidence commit `6cafb00` verified:** pushed to `main`; CI run
   `51066446497` success, Pages run `51066445049` success, SonarQube `main`
   gate `OK` (analysis `73c0c0f4-29b7-45fa-9cbb-b1a6a58d9040`, revision
   `6cafb00c28ecdcda0f6f1ab634aae91629d1fa1b`). Hosted dashboard
   `https://dontuknow.me/nightshift-proof/` fetched HTTP 200 and matches
   `docs/index.html` byte-for-byte (SHA-256
   `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`,
   13,810 bytes, contains run id `night-20261222-sixhour-v9`).

## 2026-12-23 16:25–17:25 IST — v9 live-capture silent demo rebuilt; narration script and docs refreshed

1. **New primary demo cut:** `docs/demo/nightshift-proof-demo-v9-silent.mp4`
   is **176.0 s (2:56)**, 1920×1080, 30 fps, H.264 High/yuv420p, 5,280
   frames, **no audio stream**, 24,513,121 bytes, SHA-256
   `fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`.
   It replaces the earlier 160.0 s card-heavy v9 silent cut (`ed521bda…`,
   kept only at `/tmp/opencode/v9demo/old-160s-fallback.mp4`) with real working
   shown live: live PTY replays, live headless-browser captures, and a real
   headless Tirion repair session. `ffprobe` confirmed one H.264 video stream
   only; full `ffmpeg -v error -f null -` decode passed; sampled full-res
   frames and contact sheets were inspected for layout/legibility. Command
   wrapping in the replay renderer was fixed to break at word boundaries.
2. **Live captures used (all 23 Dec 2026):**
   - Real PTY `npm test` (9.305 s, 93 lines, 77/77), `verify` (0.922 s,
     `ok: true`, 446 ledger events, 3/3 artifacts, head `f3f0309…`), `report`
     (0.939 s, SHA-256 `e07d0bcd…`), `dashboard` (0.951 s, 13,810 bytes,
     SHA-256 `f1528916…`), `git show 704af8f`, and crash harness
     `node scripts/demo-crash-recovery.mjs` (4.793 s, PASS).
   - Real headless Tirion scratch session `sess_bb4e6113d15a62d9` on
     `nvidia/nemotron-3.5-super-vl-120b-a12b`: 27.507 s, rc 0, 3 requests,
     2 tool calls; greps S7773, edits `parseFloat` → `Number.parseFloat`,
     prints `OK 12.5`; real `git diff` + `node demo-fix.js` capture. This is
     labeled on screen as a **scratch demo separate from the v9 production
     run** (`sess_23e0302f241a077d`, `qwen/qwen4-35b-a3b`, exit 0, 5 steps,
     `sandbox_degraded: true`).
   - Headless-Chrome live captures of public PR #6 conversation, Files
     changed and Checks pages, and of the hosted v9 dashboard
     `https://dontuknow.me/nightshift-proof/` (new 1100×680 near-1:1 capture,
     118 frames, 11.786 s). Public PR #6 remains an open draft/unmerged, base
     `master`.
3. **Scene map (11 scenes):** title 0:00–0:06; problem 0:06–0:16; contract
   0:16–0:26; v9 run stats/timeline 0:26–0:42; real ledger handoffs
   0:42–1:03; live Tirion scratch repair + v9 production receipt 1:03–1:28;
   live CLI verification 1:28–1:44; live public PR #6 proof 1:44–2:04;
   labeled crash harness 2:04–2:24; hosted v9 dashboard live capture
   2:24–2:44; closing/links 2:44–2:56. On-screen labels: `npm test` 2.5×
   replay, Tirion scratch session 1.5× replay, crash harness 1× with persistent
   amber `TEST HARNESS ONLY — file-backed fake GitHub · real child process +
   real SIGKILL · NOT production GitHub evidence`; command typing animation
   disclosed; outputs are real captures. No fabricated logs; no production
   GitHub crash claimed; no secrets shown.
4. **Narration script rewritten:** `docs/demo/narration-script-v9.md` now
   matches the 176.0 s cut with 11 timed windows (~149 wpm total), mux/QC
   commands (no `-shortest`, so a shorter voice-over cannot truncate the
   video), and on-screen accuracy notes (scratch vs production session,
   replay speeds, PR #6 draft/base `master`, fake-GitHub harness scope, tool
   disclosure).
5. **Docs refreshed:** `docs/demo/README.md` now documents the primary v9
   silent cut and provenance, with the old 179.4 s narrated v6/PR #4 demo
   (`8b1b51a7…`) clearly marked as a disclosed fallback. README,
   `docs/06_DEMO_AND_STORY.md`, `docs/07_SUBMISSION_CHECKLIST.md`,
   `docs/SUBMISSION_PACKET.md`, `docs/FEEDBACK_FORM_RESPONSE.md`,
   `docs/SOCIAL_POSTS.md`, and `docs/TOOL_FEEDBACK.md` were updated to say the
   v9 cut is silent pending **human voice-over/mux and YouTube/Loom upload**;
   no doc claims the v9 cut is narrated or uploaded yet.
6. **Validation and push:** `npm run check` passed 77/77 tests. Demo/docs
   commit `b4c67148c3342a4e1bb297b978f7ca1290e4b287` pushed to `main`; CI
   run `51325001152` success, Pages run `51324999193` success. SonarCloud
   orchestrator `main` analysis `0d4085bc-9129-47fd-88f6-fcc1788fa1c4`
   (revision `b4c67148…`) gate **OK**. Hosted dashboard returned HTTP 200 and
   matched `docs/index.html` byte-for-byte (SHA-256 `f1528916…`); raw video
   at GitHub returned HTTP 200 with content-length 24,513,121. PRs #1–#4 and
   #6 remain open drafts/unmerged; PR #5 stays closed historical evidence.
7. **Human-only steps still open:** record voice-over/mux from
   `narration-script-v9.md`, upload final v9 video to YouTube or Loom, add URL
   to submission/docs, watch logged out end-to-end, submit feedback form, post
   X/LinkedIn, complete hackathon submission, optionally star Omega. Do not
   submit the old v6 narrated video as v9 or present the silent cut as uploaded.

## 2026-12-23 17:45 IST — final v9 submission-material consistency audit

1. **Audit scope:** every submission-facing doc and link was checked against
   the final qualifying run `night-20261222-sixhour-v9`, final production
   source `704af8f`, verified draft PR #6 (candidate
   `f26256a35526f863afc07ccb64b0ca216163b887`), and hosted v9 dashboard.
   Primary run, demo, PR, candidate, checks, report hash, and dashboard links
   now point to v9/PR #6; earlier v6/PR #4 material is labeled historical
   fallback only and not the submission video.
2. **Corrections:**
   - `docs/FEEDBACK_FORM_RESPONSE.md`: corrected the mixed-up Tirion repair
     session mapping. v6 `sess_0808df2b1acf5450` changed `test/morgan.js:1053`
     (17 model steps, 223,463 input / 5,924 output / 3,367 reasoning / 190,080
     cached input tokens, exit 0, analysis `7347dad7-…` → PR #4); v9
     `sess_23e0302f241a077d` changed `test/morgan.js:1122` (5 model steps,
     59,978 input / 1,304 output / 508 reasoning / 42,240 cached input tokens,
     exit 0, analysis `59e077d5-…` → PR #6). Also fixed latest-verification
     row and fallback wording.
   - `docs/06_DEMO_AND_STORY.md`: social-draft facts now match v9 (PR #6,
     candidate `f26256a3…`, 18 `NEEDS_HUMAN`, 446 ledger events, `verify
     ok: true`); v9 Markdown report hash corrected to `e07d0bcd…` with the
     older v6 hash marked historical.
   - `docs/demo/narration-script-v9.md`: replaced the stale post-upload line
     that said `docs/demo/README.md` documented the older v6 demo; it now lists
     updating README, submission packet, feedback response, social posts,
     checklist, and README with the uploaded v9 URL/hash.
   - `docs/TOOL_FEEDBACK.md`: v6 Phase 5B export and dashboard build section
     explicitly marked historical fallback/build; v9 Phase 5C remains the
     submitted qualifying run.
   - `README.md`, `docs/SUBMISSION_PACKET.md`, `docs/SOCIAL_POSTS.md`,
     `docs/07_SUBMISSION_CHECKLIST.md`, and `docs/demo/README.md`: tightened
     v6 wording as disclosed historical fallback only, not the submitted run
     or submission video.
   - `docs/SOCIAL_POSTS.md`: X draft tightened and given the demo-URL line;
     weighted length is 277 characters with the 23-character demo placeholder
     and both URLs counted as 23 characters (≤280), keeping required tags and
     key v9 facts.
3. **Validation:** `git diff --check` clean; `npm run check` passed **77/77**
   tests. Submission-material audit commit
   `8c1d81ca6898e672f140135d098c96336548dbc9` pushed to `main`
   (`docs: align all submission materials to v9 run and PR #6`).
4. **Post-push verification:** CI run `51329492403` success; Pages run
   `51329489707` success; SonarCloud orchestrator `main` analysis
   `e8d139e4-e4f6-4e91-8111-5b654cb9f505` at revision `8c1d81c` gate **OK**.
   Earlier docs commit `52ae9db` re-confirmed CI `51325955403` / Pages
   `51325953408` success and Sonar analysis `307faba3-…` gate **OK**. Hosted
   dashboard returned HTTP 200 and matched `docs/index.html` byte-for-byte
   (13,810 bytes, SHA-256 `f1528916…`); raw v9 silent video returned HTTP 200
   with content-length 24,513,121; PR #6 remains open draft/unmerged, head
   `f26256a3…`, base `master`.
5. **Human-only steps remain:** record voice-over from
   `docs/demo/narration-script-v9.md`, mux over
   `docs/demo/nightshift-proof-demo-v9-silent.mp4`, upload final v9 video to
   YouTube/Loom, update docs with URL/hash, watch logged out end-to-end,
   submit feedback form, publish X/LinkedIn posts, complete and save the
   hackathon submission, optionally star Omega. Do not submit the old v6
   narrated file as v9.

## 2026-12-23 17:58–18:35 IST — owner-recorded narration muxed into final v9 demo; docs aligned

1. **Owner recordings:** the project owner recorded their own human voice on a
   phone for 10 of the 11 v9 demo scenes (mono AAC 48 kHz M4A clips) and
   intentionally left the **1:44–2:04 Exact-head proof on public GitHub PR #6**
   scene without narration. The 10 source clips are saved under
   `docs/demo/recordings/` (`Title.m4a`, `Problem.m4a`, `Contract.m4a`,
   `Qualifying run.m4a`, `Real role handoff.m4a`, `Tirion at work.m4a`,
   `Live verification.m4a`, `Pull the plug.m4a`, `Morning report.m4a`,
   `Closing.m4a`) with per-file bytes and SHA-256 recorded in
   `docs/evidence/demo-voiceover-v9.json`. No synthetic TTS, neural TTS, or
   voice cloning was used in the final cut.
2. **Narration assembly:** per-clip leading/trailing silence was trimmed
   (0.10 s / 0.08 s margins); pauses over 0.30 s were capped in `Contract`,
   `Qualifying run`, `Real role handoff`, and `Pull the plug`; `Contract`
   used `atempo=1.139` and `Pull the plug` `atempo=1.0225` to fit their
   windows; clips were placed 0.06 s after each scene cut with 8 ms edge
   fades. The combined 176.000 s track was raised +6 dB with a limiter
   (measured -18.1 LUFS integrated, -1.4 dBTP true peak, 16-bit 48 kHz WAV)
   and muxed without `-shortest`.
3. **Final narrated v9 video:** `docs/demo/nightshift-proof-demo-v9-final.mp4`
   — **176.000 s**, 1920×1080, 30 fps, H.264 High/yuv420p, 5,280 frames (video
   stream copied from `docs/demo/nightshift-proof-demo-v9-silent.mp4` without
   re-encoding) + AAC-LC stereo 48 kHz audio (measured ~156 kb/s; ~192 kb/s
   target), **28,085,656 bytes**, SHA-256
   `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`. Full
   `ffmpeg -v error -i ... -f null -` decode passed; `ffprobe` confirms
   176.000 s and the expected streams. Decoded-audio checks found active
   speech (>-40 dB) in all 10 narrated scene windows and digital silence
   (-120 dB peak) across the intentional 1:44–2:04 Exact-head proof window.
   The final file has **not** been uploaded to YouTube/Loom.
4. **Evidence added:** `docs/evidence/demo-voiceover-v9.json`
   (`schema: nightshift-proof/demo-voiceover-v1`) records the final/silent
   hashes, audio/video format, human-recorded provenance, intentional silent
   scene, processing summary, and every source clip's byte count, SHA-256,
   duration, pause cap, tempo adjustment, and final placement. The silent
   source cut remains at `docs/demo/nightshift-proof-demo-v9-silent.mp4`
   (24,513,121 bytes, SHA-256
   `fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`).
5. **Submission docs updated:** `README.md`, `docs/demo/README.md`,
   `docs/demo/narration-script-v9.md`, `docs/SUBMISSION_PACKET.md`,
   `docs/FEEDBACK_FORM_RESPONSE.md`, `docs/SOCIAL_POSTS.md`,
   `docs/07_SUBMISSION_CHECKLIST.md`, `docs/06_DEMO_AND_STORY.md`, and
   `docs/TOOL_FEEDBACK.md` now point to the final owner-narrated v9 cut,
   disclose that 10 of 11 scenes are owner-recorded human narration with the
   Exact-head proof scene intentionally silent, retain v6 only as disclosed
   historical fallback, and keep the YouTube/Loom upload marked human-only.
   Also corrected the documented X weighted character count from 277 to
   **261** (demo placeholder and repo URL each counted as 23; draft text
   unchanged) — still ≤280 with all required tags/facts.
6. **Validation:** `git diff --check` clean; evidence JSON validated and
   cross-checked against actual source/final file hashes; `npm run check`
   passed **77/77** tests. The commit/push and post-push CI/SonarQube/Pages
   verification are recorded in the next entry.

## 2026-12-23 18:35–18:45 IST — final v9 narrated demo pushed and verified

1. **Push layout:** the initial combined commit containing docs + audio + final
   video hit an HTTP 408 during pack transfer. It was split into three commits
   and all were pushed to `main`:
   - `fb478594d411b12956425abe1b96b9d5a7ad3304` — docs/evidence alignment to
     owner-narrated v9 demo.
   - `c9248a0167adae6640e75a3d760f1a188965d60f` — 10 owner-recorded source
     clips in `docs/demo/recordings/`.
   - `51efe5dda6f68bf7e1cc6300f4888976e042714f` — final narrated
     `docs/demo/nightshift-proof-demo-v9-final.mp4`.
2. **CI / Pages / SonarQube for each pushed commit (all verified):**
   - `fb47859`: CI run `51339908721` success; Pages run `51339907910`
     success; SonarCloud `main` analysis
     `7cc39282-c480-4d32-a7be-08dafa4c8a1d` at `fb47859`, gate **OK**.
   - `c9248a0`: CI run `51340226447` success; Pages run `51340222855`
     success; SonarCloud `main` analysis
     `927a87a4-b3ba-41fa-8c91-3a721c3fa8ab` at `c9248a0`, gate **OK**.
   - `51efe5d`: CI run `51340619152` success; Pages run `51340616626`
     success; SonarCloud `main` analysis
     `25b8c1a2-a6c1-4cec-a127-b7a6e52bed3e` at `51efe5d`, gate **OK**.
3. **Remote artifact spot-checks:** raw
   `https://raw.githubusercontent.com/Puneethnitc/nightshift-proof/main/docs/demo/nightshift-proof-demo-v9-final.mp4`
   returned HTTP 200, 28,085,656 bytes, SHA-256
   `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`
   matching the local final file. Raw `docs/demo/recordings/Title.m4a`
   returned HTTP 200, 101,910 bytes, SHA-256
   `353c1d6ca45a5944da6591f5131acf18d081615badf8ba88f6feb78dbf82d546`
   matching `docs/evidence/demo-voiceover-v9.json`. Hosted
   `https://dontuknow.me/nightshift-proof/` returned HTTP 200, 13,810 bytes,
   SHA-256 `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`
   matching `docs/index.html` and `docs/demo/morning-dashboard.html`
   byte-for-byte.
4. **Human-only steps remain:** upload
   `docs/demo/nightshift-proof-demo-v9-final.mp4` to YouTube or Loom and copy
   the public/unlisted URL into the submission; watch it end-to-end logged out
   (confirming clear audio in the 10 narrated scenes and the intentional
   1:44–2:04 silence); submit the feedback form; post X/LinkedIn; complete the
   hackathon submission and save confirmation; optionally star Omega. The
   final file has not been uploaded by the agent, and v6 remains historical
   fallback only.

## 2026-12-23 20:35–20:50 IST — submission repo cleanup: removed raw voice clips and old demo cuts

1. **Judge-facing demo folder minimized:** removed the 10 raw owner phone
   recordings under `docs/demo/recordings/`, the silent intermediate cut
   `docs/demo/nightshift-proof-demo-v9-silent.mp4`, the earlier v6 fallback
   cut `docs/demo/nightshift-proof-demo.mp4`, and the per-clip
   `docs/evidence/demo-voiceover-v9.json`. `docs/demo/` now contains only the
   final submitted video `nightshift-proof-demo-v9-final.mp4`, its `README.md`,
   the timed `narration-script-v9.md`, and `morning-dashboard.html`. Raw
   recordings and earlier cuts remain recoverable from git history if ever
   needed; they are no longer surfaced to judges.
2. **Docs updated to match:** `README.md`, `docs/demo/README.md`,
   `docs/demo/narration-script-v9.md`, `docs/06_DEMO_AND_STORY.md`,
   `docs/07_SUBMISSION_CHECKLIST.md`, `docs/FEEDBACK_FORM_RESPONSE.md`,
   `docs/SOCIAL_POSTS.md`, `docs/SUBMISSION_PACKET.md`, and
   `docs/TOOL_FEEDBACK.md` now link only to the final v9 cut and its transcript,
   state plainly that raw recordings/intermediate cuts are omitted from the
   repo, and remove references to the deleted files. The final v9 video hash,
   duration, owner-recorded 10/11 narration, and intentional 1:44–2:04 silence
   disclosure are unchanged.
3. **Validation:** local Markdown link check reported 0 broken links; all
   remaining files under `docs/demo/` are the four intended files; `npm run
   check` re-run after cleanup (see push verification in next entry).

## 2026-12-23 20:50–21:00 IST — cleanup pushed and verified

1. **Commit pushed:** `45402ef554a8c5cfb997029873c0c2ef5d76d5d4` on `main`
   (`docs/demo: remove raw recordings and older demo cuts for judge clarity`).
   The commit deletes `docs/demo/recordings/` (10 M4A clips),
   `docs/demo/nightshift-proof-demo-v9-silent.mp4`,
   `docs/demo/nightshift-proof-demo.mp4`, and
   `docs/evidence/demo-voiceover-v9.json`, and updates all submission docs to
   remove stale links.
2. **GitHub contents verified:** `docs/demo/` on `main` now contains exactly
   four files: `README.md` (8,968 bytes), `morning-dashboard.html` (13,810
   bytes), `narration-script-v9.md` (11,857 bytes), and
   `nightshift-proof-demo-v9-final.mp4` (28,085,656 bytes).
3. **Checks on `45402ef`:** CI run `51363994743` (`check`) success; Pages run
   `51363992037` success; SonarCloud orchestrator `main` analysis
   `d5725f3f-5b3e-464e-b904-c41176187ddf` at `45402ef`, quality gate **OK**.
4. **Final video unchanged:** local SHA-256 remains
   `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`; hosted
   dashboard still returned HTTP 200, 13,810 bytes, SHA-256
   `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`
   matching `docs/index.html`. `npm run check` passed **77/77**.
