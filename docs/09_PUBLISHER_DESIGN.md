# Phase 4 design — idempotent GitHub draft-PR publisher

Status: design before implementation. Other agents: implement to this contract.

## Goal

Implement `GitHubPublisher` as the production `PublishAdapter` (`receiptKind = "REAL"`).
It publishes an already-verified, policy-allowed work item as **one draft pull
request**, and reconciles remote state so a crash at any boundary cannot create a
duplicate branch or PR. It never merges and never pushes to the base branch.

## Safety invariants

1. **Recompute the gate.** Call `publicationRefusals(item, "REAL")` inside
   `publish()`. Never trust an agent-supplied approval.
2. **Deterministic identity.**
   - `branch = branchName(source.issueKey, source.baseSha, item.workItemId)`
     (from `src/domain/identity.ts`).
   - `marker = "<!-- nightshift-proof:publication:" + workOrder.idempotencyKey + " -->"`.
   - Refuse if `branch === baseBranch`, if `branch` does not start with
     `nightshift/`, or if any identity field is missing.
3. **Intent before effect.** Before any GitHub call, atomically persist
   `${stateDir}/publisher/intents/${idempotencyKey}.json` (mode 0600) with:
   schema, idempotencyKey, workItemId, candidateSha, baseSha, branch,
   baseBranch, owner, repo, marker, createdAt.
   If an intent already exists: it must match exactly on identity fields,
   otherwise fail closed with `INTENT_MISMATCH`. Never overwrite createdAt.
4. **Remote reconciliation before create.**
   - Find PRs for `head = branch`, `base = baseBranch`, `state = all`.
   - If any exist:
     - exactly one must carry the marker;
     - if zero carry it → `UNMARKED_PR_EXISTS` (never hijack a human PR);
     - if more than one carry it → `AMBIGUOUS_PR`;
     - require `draft === true`, `state === "open"`, `headSha === candidateSha`,
       `baseRef === baseBranch`, `headRef === branch`; else fail closed.
     - reuse it (no push, no create).
   - Else read remote branch SHA:
     - exists with different SHA → `BRANCH_MISMATCH` (never force-push);
     - absent → push candidate commit to `refs/heads/<branch>` without force;
     - present at `candidateSha` → skip push.
   - Create **draft** PR with deterministic title and marker-bearing body.
   - If create throws (ambiguous network outcome), reconcile once by listing PRs
     again; reuse a valid matching PR, otherwise fail closed. Never blind-retry
     create.
   - Validate the created PR receipt (`draft`, head SHA, base ref) before return.
5. **No merge, no base-branch push.** Never call merge endpoints. `GitPusher`
   also refuses to push anything except `nightshift/*` branches other than base.
6. **Redaction.** Never log or throw raw tokens. Sanitize error messages by
   replacing the resolved token and its basic-auth encoding with `[REDACTED]`.
   Do not include response bodies that may echo headers.

## Interfaces

```ts
export interface RemotePullRequest {
  number: number;
  htmlUrl: string;
  draft: boolean;
  state: string;
  headRef: string;
  headSha: string;
  baseRef: string;
  body: string;
}
export interface GitHubRemote {
  getBranchSha(branch: string): Promise<string | null>; // null when absent
  findPullRequests(headBranch: string, baseBranch: string): Promise<RemotePullRequest[]>;
  createDraftPullRequest(input: {
    head: string; base: string; title: string; body: string;
  }): Promise<RemotePullRequest>;
}
export interface GitPusher {
  pushCandidate(candidateSha: string, branch: string): Promise<void>;
}
```

`GitHubPublisher` constructor options: `{ owner, repo, baseBranch,
stateDir, remote, pusher, now?: () => Date }`. It exposes `receiptKind = "REAL"`
and `publish(item): Promise<Publication>`.

## Production adapters

- `GitHubRestRemote`: fetch-based GitHub REST client. Base
  `https://api.github.com`, `Authorization: Bearer <token>`, `Accept:
  application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`.
  - `getBranchSha`: `GET /repos/{owner}/{repo}/git/ref/heads/{branch}`
    (encode each path segment). 404 → null. Validate `object.sha` is 40-hex.
  - `findPullRequests`: `GET /repos/{owner}/{repo}/pulls` with
    `state=all`, `head=${owner}:${branch}`, `base=${baseBranch}`.
  - `createDraftPullRequest`: `POST /repos/{owner}/{repo}/pulls` with
    `{ title, head, base, body, draft: true }`. Strictly parse response.
  - Bounded request timeout; fail closed on non-2xx/malformed; redact token.
- Token resolution for CLI/live use: `GITHUB_TOKEN`/`GH_TOKEN` from env only
  if it looks like a real GitHub token (`ghp_`, `gho_`, `ghu_`, `ghs_`,
  `ghr_`, `github_pat_`). Otherwise fall back to `gh auth token` executed with
  `execFile` (no shell), captured in memory, never written or logged. If none,
  throw `MISSING_TOKEN`.
- `GitCliPusher`: `git -C <repositoryRoot> push --no-verify <remoteUrl>
  <candidateSha>:refs/heads/<branch>` with `GIT_TERMINAL_PROMPT=0` and auth via
  `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0`
  (`http.https://github.com/.extraheader` = `AUTHORIZATION: basic <base64>`),
  so the token never appears in argv. Bounded timeout. Sanitize stderr.
  Refuse base branch and non-`nightshift/` branches.

## PR content

- Title: deterministic, e.g. `nightshift: repair <rule> in <component>`.
- Body: marker line, source issue link, base/candidate SHAs, policy decision,
  work-order idempotency key, each check (id, display, status, exit code,
  output SHA-256 when present), reproduction commands (from check argv or
  order), and a limitations note stating draft-only / not merged / no auto-merge.
  No secrets, no raw model transcripts.

## Required tests (`tests/integration/github-publisher.test.ts`)

Use a stateful fake remote/pusher and a temp `stateDir`:

1. fresh publish: intent written before push, pushes candidate, creates one
   draft PR, returns `REAL` publication.
2. idempotent repeat: second publish reuses same PR; push/create counts do not
   increase.
3. crash after PR creation before local checkpoint (fake remote stores PR then
   throws on create): publisher reconciles and returns the same PR; exactly one
   PR exists; later publish also reuses it.
4. existing branch at candidate with no PR: does not push again; creates PR.
5. existing PR with marker: reconciles without push/create.
6. unmarked existing PR → fail closed.
7. branch exists at different SHA → `BRANCH_MISMATCH`, no push/create.
8. non-draft existing PR → fail closed.
9. failing/refused work item → no intent, no remote call.
10. push failure prevents PR creation.
11. intent mismatch (existing intent with different candidate) → fail closed.
12. token redaction and HTTP remote contract (draft=true, no merge call) with
    mocked fetch.
