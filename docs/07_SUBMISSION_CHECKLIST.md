# Submission checklist

Deadline: **Wednesday, December 23, 2026 at 11:59 PM IST**. Aim to submit
several hours early.

**Status split:** `[x]` = verified by the agent or present in the repo;
`[ ]` = requires human account/action, external confirmation, or final
post-commit verification. See `docs/SUBMISSION_PACKET.md` for copy/paste
fields and exact human steps.

## Registration and eligibility (human)

- [ ] Every team member registered on the hackathon page.
- [ ] Solo or one team of at most four; nobody joined another team.
- [ ] All implementation, agents, and SonarQube projects created during Dec 17–23.
- [ ] No employer code, data, credentials, or private production system used.
- [ ] Code of Conduct reviewed.

## Required repository

- [x] Public GitHub repository with Apache-2.0 or another valid open-source license.
- [x] README explains the chore, architecture, Tirion/Omega roles, setup, run, resume, verification, limitations, results, and evidence.
- [x] Real orchestrator source and meaningful tests—not a nearly empty repo (`npm run check` passes 69/69).
- [x] No secrets in files or Git history; curated run secret-pattern scan clean; `.env` ignored.
- [x] `.env.example` contains placeholders only.
- [x] Runtime worktrees, raw sessions, caches, and credentials ignored.
- [x] Commit history honestly reflects development; other coding assistance disclosed in README.
- [ ] Setup reproduced from a fresh clone by a human on a clean machine (agent ran `npm run check` in workspace).

## Tirion

- [ ] Tirion was the primary implementation tool. **Honest disclosure:** Tirion performed the real live target repairs (`sess_755bcdc071a34f09`, `sess_4b090e7962299d90`, `sess_0808df2b1acf5450`); orchestrator code was primarily built with OpenCode coding-agent sessions. Do not claim Tirion authored all code.
- [x] Actual headless Tirion performs target repairs in the project (v6 session `sess_0808df2b1acf5450`, exit 0, one-line patch, served model `qwen/qwen4-35b-a3b`).
- [x] Demo visibly identifies a real Tirion session/result and the patch it produced.
- [x] Worker permissions, timeout, model limits, and environment are documented (including `sandbox_degraded: true`, `fail-on-ask`, `--no-subagents`, request/time limits).
- [x] Any other AI coding tools are listed accurately in the README and feedback response (OpenCode; final session model label DeepSeek V4.1 Flash 1214 Free; earlier labels not claimed where unrecorded).

## Omega

- [x] Agents run on Omega with clear roles and typed handoffs (`Scout → Policy → Planner → RepairSupervisor → Publisher → Verifier → SonarVerifier → Publisher → Reporter`).
- [x] Workflow/checkpoint/trace artifacts are inspectable (exported `events.jsonl`, `summary.json`, handoffs, checkpoints).
- [x] Six-hour run uses the Omega-based crew, not a separate demo-only script.
- [x] Real abrupt crash recovery works (real detached child + real `SIGKILL`; integration tests and labeled demo harness).
- [x] Completed workflow stages do not repeat.
- [x] Existing candidate/branch/PR is reconciled; no duplicate external side effect (one PR before/after; `createCalls 1`, `pushCalls 1` in harness).
- [x] README accurately describes at-least-once execution + effectively-once side effects via reconciliation, not magical exactly-once.
- [x] Production Omega role nodes are honestly described as deterministic tool boundaries; live model reasoning occurs inside Tirion.

## SonarQube Cloud

- [x] New SonarQube Cloud project linked in submission (`Puneethnitc_nightshift-proof`; target project `Puneethnitc_nightshift-target-morgan`).
- [ ] Event-assigned quality gate passes on orchestrator `main` **after final evidence commit** (pre-final gate was green; final post-commit check recorded in progress log).
- [x] Quality gate was not changed or weakened.
- [x] Real issues are found and visibly fixed where applicable (PR #4 replaces `parseFloat` with `Number.parseFloat` at `test/morgan.js:1053`; base issue remains open until human merge).
- [x] Candidate verification is tied to exact immutable head SHA and analysis ID (`fe2f32608f8868d57d6071f311f2a92f865cfcf6`, analysis `7347dad7-7af6-41d6-9685-a6efeb23f47c`).
- [x] SonarQube pending/unknown/stale results fail closed.
- [x] CI configuration uses full Git history and correct owned-repo/PR analysis setup.

## Six-hour run

- [x] One continuous, uninterrupted run of at least six hours during the hackathon (`night-20261221-sixhour-v6`, 6 h 0 m 0.635 s wall / 21,600,003 ms monotonic).
- [x] Timestamped log saved and curated under `runs/night-20261221-sixhour-v6/` in the repo.
- [x] Start/end, monotonic duration, versions, config/policy digests, and process identity recorded.
- [x] Zero run interventions (no prompts, manual edits, policy changes, or restarts; brief host charger reconnection disclosed, no run state touched).
- [x] Real scans, decisions, work, idle periods, failures, and recovery events visible (24 scans, 0 failures, 17 `NEEDS_HUMAN`, 1 skipped, 359 heartbeats).
- [x] Heartbeats are not misrepresented as productive work.
- [x] Summary counts match ledger and external records (1 published = PR #4; 19 work items; 447 ledger events; `verify ok: true`).
- [x] Any automated chaos injection was configured before the run and recovered automatically (crash harness is separate and labeled; v6 had no recoveries).
- [x] No spliced runs, staged log entries, or repeatedly reopened issues used to fake activity; v4/v5 disclosed as non-qualifying.

## Demo video

- [x] Duration **180 seconds or less** — 173.621 s (2:53.6).
- [x] Shows Tirion repairing and an actual session/result (`sess_0808df2b1acf5450`, patch, served model, steps).
- [x] Shows Omega workflow and structured handoffs (real exported v6 ledger trace).
- [x] Shows a real pull-the-plug test with abrupt process termination (clearly labeled test harness, real SIGKILL).
- [x] Shows resume/reconciliation and no duplicate PR (one PR before, same PR after).
- [x] Shows real tests/policy/SonarQube evidence bound to candidate SHA.
- [x] Shows six-hour morning report, including failures/human follow-ups and `verify` output.
- [x] Audio clear, text readable, captions helpful, no secrets/notifications/private windows visible (QC frames and decode check done).
- [ ] Exported video watched end-to-end by a human after any upload.

## Morning report and bonus eligibility

- [x] “Needs you” section appears first.
- [x] Verified PRs link to issues, SHAs, checks, analyses, and evidence.
- [x] Failed/refused/quarantined items and limitations included.
- [x] Report generated from structured evidence, not unsupported LLM prose; regenerates identically.
- [x] Ledger/artifact verification result included with accurate scope (`verify ok`, 3/3 artifacts; tamper-evident not signed).
- [ ] Omega repository starred before submissions close for HomeView draw (human optional).

## Social media prize (human)

- [ ] Post published on X before the deadline (draft in `docs/SOCIAL_POSTS.md`).
- [ ] Post published on LinkedIn before the deadline (draft in `docs/SOCIAL_POSTS.md`).
- [ ] Both explicitly say Night Shift hackathon.
- [ ] X tags `@SonarSource`, `@FutureAGI_`, and `@WeMakeDevs`.
- [ ] LinkedIn tags Sonar, Future AGI, and WeMakeDevs.
- [ ] Posts contain repo/demo links and only truthful results.
- [ ] Both public post URLs added to the project submission.

## Feedback form (human submit)

- [x] Tirion feedback includes what worked, exact failures/friction, and missing capabilities (`docs/FEEDBACK_FORM_RESPONSE.md`, `docs/TOOL_FEEDBACK.md`).
- [x] Omega feedback includes what worked, exact failures/friction, and missing capabilities.
- [x] Version numbers, reproduction steps, and sanitized examples included where useful.
- [x] Feedback is constructive and technically specific, not generic praise.
- [ ] Form completed and submitted by human before submission.

## Final integrity review

- [ ] All external links work in a logged-out/private browser (human spot-check recommended; agent checked public GitHub/SonarQube endpoints).
- [x] Public artifacts redacted and bounded (curated run only; secret-pattern scan clean; no raw sessions).
- [x] Every report success independently spot-checked against GitHub/SonarQube (PR #4 draft/unmerged; exact-head gate `OK`; CI `SUCCESS`).
- [x] No “100% safe,” “formally proven,” “exactly once,” or guaranteed-winning claims (use "effectively-once external effects via reconciliation").
- [x] Tests and quality gate rerun after the final evidence commit (`npm run check` 69/69; CI `50831840345` success; SonarQube `main` gate OK, analysis `4adf862a-6f82-4cae-a651-b394ed3be46e`, revision `f0f43b0`).
- [x] Final `main` quality gate remains green after final push (verified for evidence commit `f0f43b0`; final docs-only HEAD rechecked in session).
- [ ] Submission includes repo, SonarQube project, run log, ≤3-minute video, feedback form, and social URLs.
- [ ] Submission confirmation saved (human).

## Final 30-second self-test

Can a skeptical judge follow this chain without taking our word for anything?

```text
real SonarQube issue
  -> policy/work order
  -> real Omega handoff
  -> real headless Tirion session
  -> exact patch and immutable candidate SHA
  -> fresh-worktree executed checks
  -> matching SonarQube analysis/gate
  -> one reconciled draft PR
  -> crash/recovery receipt
  -> honest six-hour morning report
```

If any arrow is missing, fix the evidence or remove the claim.
