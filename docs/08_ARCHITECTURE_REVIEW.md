# Architecture red-team review

This document records skeptical review and the design response. It is intended to prevent marketing language from outrunning implementation.

## Verdict

Build a narrow, crash-safe evidence-producing workflow—not a general autonomous software engineer. The central risk is unsubstantiated claims about safety, independence, exactly-once behavior, or unattended operation.

## Claims that must remain precise

| Dangerous claim | Accepted precise statement |
| --- | --- |
| “Proof of correctness” | Proof-carrying means claims are bound to an immutable commit and machine-checkable evidence; it is not formal correctness or guaranteed safety |
| “Exactly once” | At-least-once execution with effectively-once external side effects through deterministic identities and reconciliation |
| “Independent verifier” | Deterministic checks run in a fresh worktree from the exact candidate commit; model summaries cannot override failures |
| “Safe autonomous fixes” | Only fail-closed allowlisted rules/paths/budgets are eligible; all output remains a draft PR for human review |
| “Tamper-proof ledger” | Local hash linking provides limited tamper evidence; external GitHub/SonarQube records strengthen authenticity |
| “Six hours of productivity” | Six continuous unattended hours with real work and honestly labeled idle/heartbeat periods |

## Resolved architecture attacks

### 1. Cosmetic platform usage

**Attack:** Tirion/Omega logos hide an ordinary script.

**Response:** preserve native Omega traces/checkpoints/session IDs and Tirion result/session IDs. One trace must connect a real SonarQube issue, Omega handoff, actual headless Tirion patch, fresh verification, and external PR.

### 2. Circular SonarQube/PR ordering

**Attack:** PR analysis may require the PR to exist before the claimed pre-publication gate can pass.

**Response:** make this the day-one integration spike. Prefer an applicable owned-repo candidate branch analysis before PR creation. If the chosen flow requires a PR, create a **draft pending-verification PR** and do not mark it eligible/verified until the exact-head PR analysis and all other gates pass. Document the actual ordering; never silently treat an old gate as candidate evidence. Keep orchestrator `main` green independently.

### 3. Duplicate PR after external success and local crash

**Attack:** PR creation succeeds, then the process dies before saving its number.

**Response:** persist side-effect intent first, use deterministic work-item/branch/marker identities, reconcile Git/GitHub state on startup, search head/base before creation, and enforce a single-writer lease. Test this exact fault boundary and show the same PR number before/after.

### 4. Dirty verifier state

**Attack:** the verifier trusts the fixer's worktree and untracked state.

**Response:** commit/capture a candidate, check out that immutable commit in a fresh verification worktree, run orchestrator-pinned commands, and invalidate all verdicts if the branch head changes.

### 5. Regenerating instead of resuming

**Attack:** restart invokes Tirion again even though a valid candidate exists, producing a different patch.

**Response:** recovery inspects durable artifacts and actual Git state first. A valid candidate is verified/reconciled; Tirion is invoked again only when policy explicitly determines no usable candidate exists.

### 6. LLM self-attestation

**Attack:** fixer or reviewer says “safe” and release accepts it.

**Response:** policy, process exit statuses, artifact hashes, SHA matching, and release predicates are trusted deterministic code. An Omega verifier can explain results but cannot flip a failure to success.

### 7. Hand-wavy issue safety

**Attack:** all “minor” SonarQube issues are assumed safe.

**Response:** separate deterministic eligibility from ranking. Unknown rules default to `NEEDS_HUMAN`; path and diff restrictions are mechanical; security-sensitive/config/test-policy changes are prohibited.

### 8. Prompt injection and credentials

**Attack:** issue/source text tells the model to print secrets or run arbitrary commands.

**Response:** controlled target, least privilege, no publisher token in worker, argument-array process execution, no arbitrary verification commands from the model, restricted network/package installation, whole-process-group timeout, sanitized public artifacts. Worktrees are Git isolation, not a security boundary.

### 9. Decorative evidence ledger

**Attack:** events merely say `stage passed`.

**Response:** events bind run/job/attempt, repo/base/candidate SHA, policy digest, platform run IDs, command/exit code, artifact digests, analysis/PR IDs, and ledger hashes. Add a CLI that verifies integrity and binding without claiming original truth.

### 10. Evidence modifies protected source recursively

**Attack:** runtime logs are continuously committed to `main`, causing new analyses and agent-generated source changes.

**Response:** runtime state is external to the source checkout. After the run, stop agents and perform a human-reviewed sanitized export into `runs/<run-id>/`, optionally attach large artifacts to a GitHub Release, commit once, and rerun the unchanged gate.

### 11. Heartbeat-only six-hour run

**Attack:** polling log proves uptime but no useful operation.

**Response:** report real issues considered, accepted/rejected jobs, actual sessions/patches/checks, external links, idle intervals, and recovery. No issue churn to fake activity.

### 12. Parallelism used as a proxy for sophistication

**Attack:** multiple workers introduce lease/fencing/duplicate bugs.

**Response:** sequential execution is a deliberate reliability choice. Add a lease even with one expected supervisor to prevent accidental concurrent resume.

## Day-one spikes that can change the plan

1. Exact public Omega 1.5.x imports and workflow/supervisor behavior from `@future-agi/*` packages.
2. Tirion headless stdin/result JSON, effective permissions, process-tree cancellation, and session recovery.
3. SonarQube owned-repo candidate branch versus PR analysis and exact-head gate lookup.
4. GitHub deterministic branch/PR reconciliation under a lost create response.

No downstream architecture claim is final until these spikes pass on the real accounts/tools.

## Scope red line

Cut HTML, Slack, extra rules, multiple repos, and visual effects before cutting recovery, immutable-head verification, real platform integration, the six-hour run, or negative controls.
