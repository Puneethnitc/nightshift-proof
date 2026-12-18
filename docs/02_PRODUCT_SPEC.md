# Product specification

## 1. Product statement

For maintainers who cannot review every maintenance task during the day, NightShift Proof is an unattended repair crew that turns selected SonarQube findings into verified draft pull requests overnight. Unlike a coding agent that simply reports “done,” it binds every change to executed evidence and stops when confidence or policy is insufficient.

## 2. Primary users and jobs

### Maintainer

- Wake up to a concise account of what changed, what failed, and what needs review.
- Inspect one draft PR and reproduce every claimed check.
- Trust that no agent pushed to `main`, merged code, exceeded its lane, or hid a failure.

### Platform engineer / SRE

- Run the crew for hours without supervising prompts.
- Kill and restart the process without repeating completed work or duplicating side effects.
- Inspect traces, checkpoints, and a chronological operational log.

### Security-conscious reviewer

- See exactly which files and commands were allowed.
- Verify that credentials were not included in public artifacts.
- Reject patches whose actual diff differs from the approved work order.

## 3. User stories and acceptance criteria

### US-01: Discover actionable work

**As a maintainer**, the crew reads real unresolved SonarQube issues rather than scanning for arbitrary LLM suggestions.

- Query issues for a configured project and branch.
- Store issue key, rule, component, severity, message, line, status, and source URL.
- Record the target base SHA and query timestamp.
- Deduplicate by `(projectKey, issueKey, baseSHA)`.
- If SonarQube cannot be reached, record a failed scan and do not invent candidates.

### US-02: Admit only safe work

**As a maintainer**, only explicitly supported low-risk issues enter the repair lane.

- Default decision is `needs_human`.
- Rule must have a versioned local policy mapping.
- Component path must match the allowed scope.
- Work exceeding file/line/time/model budgets is refused.
- Policy decision includes machine-readable reasons, not only LLM rationale.

### US-03: Plan a bounded repair

**As a reviewer**, each candidate has a typed work order before code changes begin.

The work order contains:

- Stable work-item ID and idempotency key.
- Source issue and rule metadata.
- Base SHA and target branch.
- Allowed paths and forbidden paths.
- Acceptance checks and required SonarQube conditions.
- Maximum attempts, patch size, timeout, and model-request budget.
- A requirement to stop and report ambiguity instead of broad refactoring.

### US-04: Repair with Tirion

**As a judge**, Tirion visibly performs the implementation work.

- Create a clean Git worktree at the recorded base SHA.
- Invoke `tirion --prompt - --cd <worktree> --format result-json` through Omega's supervised CLI mechanism.
- Use `--prompt-permission-mode fail-on-ask`, an explicit timeout, bounded model requests, and the narrowest practical access/network settings.
- Pass the task on stdin; do not interpolate untrusted issue text into a shell command.
- Save result JSON, session ID, exit classification, timing, usage if available, stdout/stderr redactions, and the patch hash.
- Trusted orchestrator code captures and commits the candidate mechanically so verification can use an immutable SHA.
- Do not let the worker publish, push, or alter policy/evidence files.

### US-05: Verify independently

**As a maintainer**, agent claims never constitute a passing check.

- Validate that the worktree base and candidate SHA match the manifest.
- Check out the immutable candidate commit in a **fresh verification worktree**, separate from the fixer's dirty workspace; invalidate the verdict if the branch head moves.
- Reject forbidden paths, submodules, symlinks escaping the workspace, oversized diffs, and unrelated edits.
- Execute orchestrator-pinned tests/checks and record command, start/end, exit code, and bounded redacted output; the model cannot choose arbitrary verification commands.
- Compare baseline and candidate behavior where applicable; a pre-existing failure is not claimed as a new regression or a successful fix.
- Trigger analysis for the exact candidate and wait for its quality gate result.
- Verify the source issue is resolved or no longer present in the candidate analysis and no prohibited new issue appears.
- A reviewer model may explain findings but cannot override a deterministic failure.

### US-06: Publish once

**As a maintainer**, passing work becomes a draft PR, never an automatic merge.

- Recompute all release-gate inputs immediately before eligible publication.
- Require a complete evidence manifest for the exact diff and candidate SHA.
- Use deterministic branch/work-item identity and persist side-effect intent before calling GitHub.
- Before push/PR creation, reconcile local and remote state to handle a crash after an external side effect; a single-writer lease prevents two supervisors from publishing the same job.
- Search for an existing branch/PR with the idempotency identity; reuse it instead of duplicating.
- Prefer candidate branch analysis before PR creation when supported. If SonarQube requires a PR for analysis, create only a **draft pending-verification PR**, then mark it eligible only after exact-head analysis and all other gates pass.
- PR body links the source issue, checks, SonarQube result, recovery history, limitations, and reproduction commands.
- Any mismatch blocks eligible publication and records `needs_human`.

### US-07: Survive a crash

**As an operator**, a killed process resumes from durable progress.

- Persist Omega checkpoints atomically after every superstep.
- Include workflow version and registered component versions needed for safe resume.
- Completed nodes do not execute again.
- An interrupted in-flight node may execute again; all its external effects are idempotent or reconciled.
- If a valid immutable candidate already exists, resume by verifying/reconciling it rather than invoking Tirion to generate a different patch.
- Test at least a kill during Tirion execution and, critically, after successful PR creation but before its local publication checkpoint.
- Report recovery as an operational event, not as a fake “successful fix.”

### US-08: Receive an honest morning report

**As a maintainer**, the report prioritizes decisions and includes failures.

Required sections:

1. One-line operational summary and run window.
2. **Needs you first:** draft PRs awaiting review, quarantined items, failures, and stale work.
3. Verified changes with links to issue, diff, checks, SonarQube analysis, and PR.
4. Attempted but rejected work with concrete reasons.
5. Recovery timeline, including kill time, last checkpoint, resumed stage, and duplicate-effect check.
6. Coverage and limitations: issues skipped by policy, unavailable checks, cost/usage if known.
7. Reproduction commands and artifact integrity summary.

The report generator derives counts and statuses from structured events. If evidence is incomplete, the report says so.

## 4. Policy defaults

| Control | MVP default |
| --- | --- |
| Repair concurrency | 1 |
| Attempts per work item | 2, second attempt includes first verification failure |
| Changed files | <=3, including tests |
| Changed lines | <=120 added+deleted; per-rule policy may be lower |
| Direct push to `main` | Forbidden |
| Auto-merge | Forbidden |
| CI/workflow/deployment/secret files | Forbidden |
| Dependency manifests and lockfiles | Forbidden in MVP |
| Network for worker | Denied except explicitly required registry/model endpoints |
| Raw worker transcript publication | Forbidden; publish bounded redacted artifacts only |
| Model/API spending | Hard cap and per-task request/timeout limits |
| Unverifiable result | Quarantine / needs human |

These are starting values, not claims about Tirion's own sandbox guarantees. Test the effective configuration on the actual machine.

## 5. Operational modes

- `doctor`: read-only dependency, authentication, target, and policy checks.
- `scan`: read-only candidate discovery and policy decisions.
- `run-once`: process at most one work item; intended for development.
- `run --duration 6h`: continuous scheduled unattended watch with bounded scans and heartbeats.
- `resume <run-id>`: resume the latest compatible checkpoint after reconciliation.
- `verify <run-id>`: verify ledger hashes and artifact references; does not claim code correctness.
- `report <run-id>`: regenerate Markdown/HTML from recorded evidence.
- `chaos-test`: automated child-process crash/resume integration test; never used to fabricate the six-hour run.

## 6. Non-functional requirements

### Reliability

- Atomic checkpoint and manifest writes using temporary file + rename.
- Monotonic duration measurement plus UTC wall-clock timestamps.
- Bounded retries and exponential backoff for transient API errors.
- Every long-running external call has a timeout.

### Security

- Secrets only from environment/secret manager; never in Git or issue prompts.
- Treat issue text and repository content as untrusted input; no shell interpolation.
- Worktree isolation and least-privilege tokens.
- Publisher credentials are unavailable to the Tirion worker.
- Public artifacts pass secret detection and size limits.

### Usability

- Setup from a fresh clone documented and tested.
- `doctor` gives actionable errors.
- Report readable in two minutes.
- Draft PR explains what remains for a human.

### Cost

- Discovery and policy are deterministic wherever possible.
- Model calls only for planning/repair/optional wording.
- Idle watch does not repeatedly invoke a model.
- Usage unknown is reported as unknown, not zero.

## 7. Explicit non-goals

- Fully autonomous merging or production deployment.
- Fixing arbitrary bugs or vulnerabilities without a verified rule-specific policy.
- Replacing human code review.
- Formal verification, cryptographic signing, or a remote immutable ledger.
- Guaranteeing that a green test suite proves absence of all defects.
- Maximum issue count or broad language support in the first submission.
