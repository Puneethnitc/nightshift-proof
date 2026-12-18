# Evidence and test plan

## 1. Evidence standard

Every claim must answer: **who executed it, on which immutable commit, when, with what result, and where is the external record?**

Evidence integrity and code correctness are different:

- Tests and SonarQube provide verification evidence, not a proof that code is defect-free.
- A hash-linked ledger detects some later modifications; it does not prove the original event was truthful.
- External GitHub commit/PR/check records and SonarQube analysis IDs strengthen authenticity.
- Human review remains mandatory before merge.

Never fill missing evidence with plausible prose. Use `UNKNOWN`, `PENDING`, `FAILED`, or `NEEDS_HUMAN` as appropriate; only explicit executed success is `PASSED`.

## 2. Test pyramid

### Unit tests — fast, deterministic, no credentials

| Area | Required cases |
| --- | --- |
| Identity | Stable work-item/attempt/branch IDs; issue or base SHA change creates new identity; sanitization cannot collide |
| Policy | Unknown rule denied; forbidden path denied; file/line budgets; symlink/submodule/CI/secrets/dependency changes denied |
| Work order | Schema validation, missing acceptance check, untrusted text remains data |
| Evidence | Required fields, canonical hashing, previous-hash continuity, missing artifact, artifact digest mismatch, candidate SHA mismatch |
| Release gate | Every predicate independently fails closed; `UNKNOWN` is not pass; stale base/branch head invalidates verdict |
| Redaction | Tokens, authorization headers, env assignments, URLs with credentials, bounded output, no false claim of complete secret detection |
| Report | Counts derived from events; failures and skipped items visible; unknown cost not reported as zero |
| SonarQube client | Pagination, API errors, analysis/SHA matching, pending/timeout, old `OK` rejected for new candidate |
| GitHub client | Existing head/base PR reused; API error after create triggers reconciliation, not blind retry |

### Integration tests — real local processes, fake external services where appropriate

1. Omega workflow executes expected nodes and typed handoffs in order.
2. Checkpoint saver survives a kill during a file write without destroying the previous checkpoint.
3. Supervised stand-in CLI receives only allowed environment variables and times out with its child-process group terminated.
4. Git worktree patch capture includes relevant untracked files and binds base/candidate SHAs.
5. Verification occurs in a **fresh worktree** from a clean immutable candidate commit, not the fixer's dirty workspace.
6. Test runner captures actual exit status and bounded output; a command that was not run cannot pass.
7. Publisher intent + remote fake GitHub state reconciles create response lost after success.
8. Report regeneration is byte-stable for identical structured inputs, except explicitly marked generated timestamps.

### Live smoke tests — small, real, labeled

- Tirion interactive and headless prompts return actual result JSON/session ID.
- Omega live provider runs a minimal agent with trace.
- SonarQube API reads a real issue and analysis.
- GitHub adapter creates/reuses a draft PR in an owned test target.
- Candidate analysis is tied to its head SHA.

Live outputs used in submission must never come from scripted fakes.

## 3. Crash matrix

Use real child processes and abrupt `SIGKILL` on Linux/macOS (or platform-equivalent abrupt termination), not graceful cancellation.

| Fault boundary | Expected recovery | Critical assertion |
| --- | --- | --- |
| During issue scan | Re-run read-only scan | No duplicate work item |
| During Tirion call | Inspect worktree/session and classify outcome | Never assume no edit; no blind duplicate if valid candidate exists |
| After candidate commit, before verification | Reuse exact candidate commit | Tirion is not invoked again to generate a different patch |
| During tests | Re-run verification in clean worktree | Completed earlier nodes not repeated |
| After branch push, before checkpoint | Discover deterministic remote branch | No second divergent branch/push |
| **After PR creation, before local publication checkpoint** | Search head/base and deterministic marker; recover existing PR | **Same PR number/URL, exactly one PR** |
| During report generation | Regenerate from evidence | No duplicated report entries |

P0 requires at least the Tirion/candidate boundary and the bold external-side-effect boundary. The strongest demo is the latter.

### Recovery receipt

Each recovery emits:

- Previous run/attempt and detected termination/lease state.
- Last durable workflow node and ledger head.
- Actual local/remote state discovered.
- Candidate/branch/PR reused, if any.
- Completed work intentionally not repeated.
- New run/attempt identity and resulting status.
- Duplicate-effect verification result.

This is evidence of reconciliation, not a claim of distributed exactly-once execution. The precise model is **at-least-once execution with effectively-once external side effects through deterministic identities and reconciliation**.

## 4. Negative controls

The system must demonstrate refusals as successful trust behavior:

- SonarQube rule not on allowlist.
- Patch changes a GitHub Actions workflow or secret-like file.
- Patch exceeds three files or 120 changed lines.
- Candidate contains a new suppression or changes quality-gate/test policy.
- Required test exits non-zero or was never executed.
- SonarQube result is pending, stale, unavailable, or belongs to another SHA.
- Evidence artifact hash does not match.
- A second supervisor tries to resume an actively leased job.
- Existing remote PR is reconciled rather than duplicated.

Each negative control asserts no eligible publication occurred.

## 5. Six-hour unattended run protocol

### Preconditions

- Real end-to-end vertical slice passed at least twice.
- Full tests, crash matrix P0, secret scan, and fresh-clone setup passed.
- Orchestrator `main` quality gate is green and unchanged.
- Target contains enough genuine eligible backlog for meaningful consideration; roughly 5–10 attempts is a planning target, not a quota.
- Policy, model budget, scan interval, and target base are frozen for the run.
- State directory is on persistent storage, with enough disk space.
- Optional automated chaos/restart is enabled only if thoroughly tested; otherwise leave it out of the soak and prove crash recovery separately.

### Start record

Capture before starting:

- UTC/local start time and monotonic clock origin.
- Git SHA of orchestrator and target base.
- Tirion, Omega, Node, OS, and model/provider identifiers (no keys).
- Policy and configuration digests.
- Run ID, process/session IDs, state directory, and log destination.
- Human statement: no prompts will be answered or code edited during the run.

Start external terminal/session recording where practical. It supplements, not replaces, machine logs.

### During the run

- One continuous supervisor/run window for at least six hours; scheduled scans and real work item attempts.
- Heartbeats at a bounded interval prove liveness and include current stage, queue counts, and next scan; they are explicitly not counted as work.
- Idle periods invoke no model and are labeled idle.
- Every accepted/rejected issue has a reason.
- No human answers, manual commits, policy edits, log edits, or convenience restarts.
- Any automated crash injection must be configured before start, logged by an independent parent/watchdog, and recovered automatically. Do not manually kill a run and still call the resulting combined log uninterrupted.

### End record

- Natural end after >=6 hours using both wall and monotonic time.
- Process exit status and final ledger head.
- Actual counts: scans, eligible issues, attempts, successful verified PRs, denials, failures, quarantines, recoveries, human interventions.
- External links and immutable SHAs for all claims.
- Model usage/cost if available, otherwise `unknown`.
- Quality-gate status for orchestrator `main` after the run.

### Disqualify and repeat if

- A human intervenes.
- Logs are missing a significant unexplained interval.
- Duration is under six continuous hours.
- The process was restarted manually and separate runs were spliced as one.
- Evidence was edited to hide a failure.
- Activity was generated by repeatedly reopening/modifying the same issue just to appear busy.

Preserve the failed run honestly for debugging; do not submit it as the qualifying run.

## 6. Runtime versus submitted evidence

Runtime state lives outside protected source in a configurable `NIGHTSHIFT_STATE_DIR`. This prevents the agent from modifying its own source/gate with runtime output.

After the run, a separate reviewed export step:

1. Stops the agents.
2. Redacts and bounds public artifacts.
3. Verifies ledger continuity and artifact hashes.
4. Exports a curated `runs/<run-id>/` log, summary, report, and manifests into the submission repo.
5. Optionally uploads larger sanitized artifacts to a GitHub Release and records immutable URLs/digests.
6. Commits the curated evidence as a human-reviewed release commit.
7. Re-runs CI and the unchanged quality gate on the resulting `main`.

Raw sessions, `.env`, worktrees, caches, and unreviewed transcripts are never exported.

## 7. Morning report validation

Before submission, independently check:

- Report run ID and ledger head match `summary.json`.
- Every success links to a real draft PR and exact candidate SHA.
- Every claimed check has an execution record and exit code.
- Every SonarQube `OK` links to the matching analysis.
- Failed, refused, and quarantined items are not omitted.
- Recovery receipt matches external PR/branch counts.
- “Needs you” appears before celebratory narrative.
- Limitations and skipped issue classes are explicit.
- No secrets/private paths/unredacted environment data are exposed.

## 8. Final scorecard audit

Score only evidence that exists; do not self-award intended points.

| Criterion | Auditor question |
| --- | --- |
| Tirion/SonarQube 25 | Can a judge trace real issue -> real Tirion patch -> real analysis on real code? |
| Omega 25 | Can a judge inspect roles/handoffs/traces and reproduce checkpoint recovery and six-hour execution? |
| Integration 20 | Does the closed loop require both tools, with SonarQube results driving agent action and Tirion verification? |
| Real-world trust 20 | Would a maintainer accept the safety boundaries, draft PRs, limitations, and failure visibility? |
| Demo 10 | Does the video show the strongest evidence clearly within three minutes? |

Any unsupported answer triggers work, not marketing copy.
