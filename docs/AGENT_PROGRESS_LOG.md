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
