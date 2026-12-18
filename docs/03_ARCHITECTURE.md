# Architecture

## 1. Design principles

1. **Omega orchestrates; Tirion changes code; SonarQube supplies and verifies findings.**
2. **Deterministic gates surround probabilistic agents.** Models plan and summarize; executed code decides release.
3. **Checkpoint data and evidence are separate.** Omega checkpoints drive recovery; content-hashed artifacts support review.
4. **Side effects are concentrated in one publisher.** Workers cannot push, merge, or modify evidence.
5. **Recovery assumes an in-flight operation may repeat.** Idempotency is designed at every external boundary.
6. **The smallest useful vertical slice wins.** One safe chore, one repository, sequential jobs.

## 2. System context

```mermaid
flowchart LR
  subgraph NightShift[NightShift Proof - Node.js 22 / TypeScript]
    Scheduler[Scheduled watch]
    Crew[Omega workflow and agent crew]
    Policy[Deterministic policy engine]
    Worker[Supervised headless Tirion worker]
    Gates[Executed verification and release gates]
    Publisher[Idempotent draft-PR publisher]
    Ledger[Checkpoint store + evidence ledger]
    Report[Evidence-only report generator]
  end

  SQ[SonarQube Cloud]
  GH[GitHub target repository]
  Model[Configured model provider]
  Human[Maintainer]

  Scheduler --> Crew
  Crew --> Policy
  Crew <--> SQ
  Crew --> Worker
  Worker --> Model
  Worker --> GH
  Worker --> Gates
  Gates <--> SQ
  Gates --> Publisher
  Publisher --> GH
  Crew --> Ledger
  Worker --> Ledger
  Gates --> Ledger
  Publisher --> Ledger
  Ledger --> Report
  Report --> Human
  GH --> Human
```

The model provider is required for live agent behavior. Tests use deterministic fakes/scripted providers and never mimic a successful live run in submission evidence.

## 3. Agent and component responsibilities

| Component | Type | May do | May not do |
| --- | --- | --- | --- |
| Scheduler | Omega durable scheduling / watch controller | Start scans, maintain run window, idle without model calls | Repair code |
| Scout | Omega agent + SonarQube read tools | Normalize and rank issue candidates | Mark work safe alone |
| Policy Engine | Pure deterministic code | Allow/deny by rule/path/budget | Override because an LLM is confident |
| Planner | Omega agent | Produce a typed work order and acceptance plan | Edit target files |
| Repair Supervisor | Omega workflow + supervised CLI profile | Delegate work order to Tirion, capture session and patch | Publish or verify its own success |
| Tirion Worker | External coding CLI under Omega supervision | Inspect/edit/test within isolated worktree | Receive publisher token, push/merge, alter orchestrator evidence |
| Verifier | Omega agent coordinating deterministic tools | Execute checks, inspect diff, query exact SonarQube analysis | Approve failed/missing evidence |
| Publisher | Deterministic tool with narrow GitHub credentials | Reconcile and create/reuse one draft PR | Run if any gate is missing/failing |
| Reporter | Omega agent + deterministic report builder | Phrase only facts computed from ledger | Change counts/statuses or suppress failures |

For P0, agent behavior may be implemented as explicit workflow nodes rather than unconstrained agent-to-agent conversation. Structured handoffs are more reliable and easier to inspect.

## 4. Workflow graph

```mermaid
stateDiagram-v2
  [*] --> Discovered
  Discovered --> Skipped: policy deny / duplicate
  Discovered --> Planned: policy allow
  Planned --> Repairing: work order persisted
  Repairing --> Verifying: Tirion exits + patch captured
  Repairing --> Retry: transient failure and attempts remain
  Repairing --> Quarantined: timeout / permission / ambiguous work
  Retry --> Repairing
  Verifying --> Retry: repairable failed check and attempts remain
  Verifying --> Quarantined: policy or evidence failure
  Verifying --> ReadyToPublish: all gates pass for exact SHA
  ReadyToPublish --> Publishing: release gate recomputed
  Publishing --> Published: draft PR reconciled/created
  Publishing --> Reconcile: process died or remote state uncertain
  Reconcile --> Publishing
  Published --> Reported
  Skipped --> Reported
  Quarantined --> Reported
  Reported --> [*]
```

Omega checkpoints occur between workflow supersteps. Domain events are appended as nodes begin/finish so a killed node leaves an explicit `started` without a matching `finished`; recovery classifies that operation as uncertain and reconciles it. A persistent single-writer lease with ownership, expiry, and fencing information prevents two supervisors from resuming/publishing the same job concurrently, even though normal execution is sequential.

## 5. Durable state model

### Run identity

- `runId`: unique UTC run identifier, e.g. `night-20261220T220000Z-<random suffix>`.
- `workItemId`: `sha256(projectKey | issueKey | baseSHA)` with a readable prefix.
- `attemptId`: `<workItemId>/attempt-<n>`.
- `branchName`: sanitized deterministic `nightshift/<issue-key>-<base-sha-prefix>`.
- `workflowVersion`: persisted in checkpoints; incompatible changes refuse automatic resume.

### Storage layout

Runtime files live under `NIGHTSHIFT_STATE_DIR`, **outside the source checkout**, so the agent cannot alter its own protected source with runtime output. The tree below is the runtime layout:

```text
<NIGHTSHIFT_STATE_DIR>/runs/<run-id>/
  run.json                    # configuration snapshot, versions, start/end, status
  events.jsonl                # public-safe, hash-linked domain event ledger
  checkpoints/latest.json     # atomically replaced Omega checkpoint envelope
  checkpoints/history.jsonl   # bounded checkpoint metadata/history as appropriate
  omega-trace.json            # redacted/exported trace or references
  work-items/<work-item-id>/
    work-order.json
    tirion-result.json        # redacted machine result, not hidden credentials
    patch.diff                # reviewed for secrets before publication
    checks.json
    sonarqube.json
    evidence.json
    publication.json
  report.md
  report.html                 # P1
  summary.json
.worktrees/                   # transient, gitignored
.omega/                       # transient raw sessions/state, gitignored by default
.env                          # never committed
```

After the run stops, a separate human-reviewed export copies sanitized submission evidence into `runs/<run-id>/` in the repository, then CI and the unchanged quality gate run again on that final evidence commit. Raw sessions can contain sensitive output and remain local unless reviewed and redacted. Large artifacts can be linked from a GitHub Release/artifact store with immutable URLs and digests rather than bloating the repository.

### Evidence manifest

Versioned JSON, conceptually:

```json
{
  "schema": "nightshift-proof/evidence-v1",
  "runId": "night-...",
  "workItemId": "issue-...",
  "workflowVersion": "1",
  "source": {
    "projectKey": "...",
    "issueKey": "...",
    "rule": "...",
    "issueUrl": "...",
    "baseSha": "..."
  },
  "change": {
    "candidateSha": "...",
    "diffSha256": "...",
    "files": ["..."],
    "additions": 0,
    "deletions": 0
  },
  "tirion": {
    "sessionId": "...",
    "exitCode": 0,
    "outcome": "completed",
    "resultArtifact": "..."
  },
  "checks": [
    {
      "id": "...",
      "commandDisplay": "npm test -- --runInBand",
      "exitCode": 0,
      "startedAt": "...",
      "finishedAt": "...",
      "outputArtifact": "..."
    }
  ],
  "sonarqube": {
    "analysisId": "...",
    "analyzedSha": "...",
    "qualityGate": "OK",
    "targetIssueResolved": true,
    "projectUrl": "..."
  },
  "recovery": [],
  "publication": {
    "kind": "draft_pull_request",
    "idempotencyKey": "...",
    "url": "..."
  },
  "limitations": []
}
```

The actual schema must validate required fields and reject unknown/mismatched SHAs before publication. Command display strings are sanitized and are not a substitute for structured process execution records.

### Ledger integrity

For each public-safe event:

`eventHash = SHA256(canonicalJSON(eventWithoutHash) + previousEventHash)`

Store schema version, sequence, UTC timestamp, run/work-item IDs, event type, payload digest, previous hash, and event hash. Verification detects edited/reordered/deleted trailing events within the local chain's limits. Do not call this remotely immutable or signed.

## 6. Tirion integration

Use Omega's `CommandSubagentRunner`/`SubagentSupervisor` or the current public equivalent from `@future-agi/omega-core`, rooted in a target worktree with `inheritEnv: false` and explicit required secrets only.

Conceptual invocation:

```sh
tirion --prompt - \
  --cd <isolated-worktree> \
  --format result-json \
  --prompt-permission-mode fail-on-ask \
  --timeout <bounded-seconds> \
  --max-model-requests <bounded-count>
```

The supervisor writes the task to stdin. Add the narrowest tested access, tool, credential, and network restrictions. Record `session_id`, `outcome`, `usage`, `exit_classification`, and exit code where available. Connection loss (exit 75) and cancellation require state inspection before retry; they are not assumed to mean “no edit happened.”

The prompt must require a minimal diff, allowed paths only, no push/commit to `main`, no policy/evidence changes, tests, and an honest final summary. The actual diff, not the final summary, determines subsequent behavior.

## 7. Omega durability

Use `defineWorkflow`, `AgentWorkflowRunner`, and an awaited `onEvent` checkpoint saver based on cookbook 39. Write `latest.json.tmp` then rename atomically before the next superstep. Rebuild the same workflow, tools, agents, and providers on resume and call `runner.resume(...)`.

Use supervised CLI patterns from cookbook 52 for Tirion sessions and cookbook 41's scheduling concepts for repeated nightly/watch runs. Cookbook 53 can inform worker admission/release receipts, but do not adopt its entire protocol if it delays the vertical slice.

Important Omega limit: the in-flight step at process death may run again. Therefore:

- SonarQube reads are harmless retries.
- Tirion retries occur in a state-inspected worktree; never assume it is clean.
- Test commands are repeatable but bounded.
- Git push/PR creation uses deterministic identity and remote reconciliation.
- Report generation is idempotent and overwrite-by-run, not append-duplicate.

## 8. SonarQube integration

Implement a narrow API client with explicit region/base URL and token:

- Discover unresolved issues and rule metadata.
- Read project quality-gate status.
- Locate analysis for exact candidate SHA/PR and poll with timeout/backoff.
- Compare targeted issue status/presence and relevant new-issue measures.
- Store analysis ID, request timestamps, project URL, and raw bounded response artifacts after redaction.

For orchestrator CI, use GitHub Actions with full Git history (`fetch-depth: 0`), tests, SonarQube scan, and `sonar.qualitygate.wait=true`. Never alter or weaken the event quality gate. PR analysis must be configured correctly for the owned target repository; fork security guidance applies if third-party forks are involved.

Do not treat an old project-level `OK` as proof for the candidate. The evidence must tie the gate to the candidate analysis/SHA.

Resolve publication ordering with a day-one spike. Prefer an applicable owned-repository candidate branch analysis before PR creation. Some PR analyses/decorations exist only after a PR exists; in that flow, create a **draft pending-verification PR** and do not mark it eligible until exact-head analysis and all other release gates pass. Document the implemented ordering honestly rather than claiming a gate ran before an action that actually created its prerequisite.

## 9. Release gate

Publication requires all predicates to be true:

```text
workOrder.valid
AND policyDecision == ALLOW
AND worker.outcome == COMPLETED
AND diff.matches(workItem, baseSHA, candidateSHA)
AND diff.withinAllowedPathsAndBudget
AND verification.usedFreshWorktreeAt(candidateSHA)
AND allRequiredChecks.executedAndPassed
AND sonarAnalysis.matches(candidateSHA)
AND sonarQualityGate == OK
AND targetIssueResolutionVerified
AND evidenceSchema.valid
AND artifacts.presentAndHashMatched
AND noUnresolvedSecurityFinding
```

The Publisher accepts only a signed-by-process internal gate result conceptually; in practice it recomputes/validates the manifest itself. A separate agent cannot pass it a hand-written `approved: true`.

## 10. Repository layout for implementation

```text
src/
  cli.ts
  config/
  domain/                 # schemas, work orders, events, evidence
  agents/                 # Scout, Planner, Verifier, Reporter specs
  workflow/               # graph, runner factory, checkpoint saver, resume
  adapters/
    sonarqube/
    github/
    tirion/
    omega/
  policy/                 # deterministic rule and diff policies
  verification/           # process runner and release gate
  evidence/               # ledger, artifact store, redaction, verification
  reporting/              # deterministic Markdown and P1 HTML
  util/
tests/
  unit/
  integration/
  crash/
  fixtures/
config/
  policy.example.json
  target.example.json
scripts/
  doctor / dev-only deterministic helpers
docs/
prompts/
.github/workflows/
sonar-project.properties
.env.example
```

Exact modules may change during the Tirion-led walking skeleton, but domain logic must remain independent of external adapters for fast deterministic tests.

## 11. Security boundaries

- Treat issue messages, source code, and model output as untrusted data.
- Spawn processes with argument arrays, no shell string interpolation.
- Keep GitHub publish token outside worker environment.
- Use least-privilege GitHub/SonarQube credentials and explicit API hosts.
- Reject path traversal and unexpected submodules/symlinks.
- Bound artifact sizes and redact tokens, authorization headers, environment values, and known secret patterns.
- Run secret scanning on both current files and history before making the repo public.
- Local Omega sandboxes are not automatically full OS/network isolation; document and test actual guarantees. Use stronger isolation if untrusted code is executed.

## 12. Observability

Structured event categories:

`run`, `schedule`, `scan`, `policy`, `handoff`, `worker`, `check`, `sonarqube`, `checkpoint`, `recovery`, `publication`, `report`, `error`, `heartbeat`.

Every event has UTC time, severity, run/work-item ID, and a safe human message. Heartbeats prove liveness but are never counted as maintenance work. The final summary computes actual scans, attempts, verified PRs, skipped/failed jobs, recoveries, model usage (or unknown), and human interventions.
