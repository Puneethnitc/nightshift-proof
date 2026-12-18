# Submission checklist

Deadline: **Wednesday, December 23, 2026 at 11:59 PM IST**. Aim to submit several hours early.

## Registration and eligibility

- [ ] Every team member registered on the hackathon page.
- [ ] Solo or one team of at most four; nobody joined another team.
- [ ] All implementation, agents, and SonarQube projects created during Dec 17–23.
- [ ] No employer code, data, credentials, or private production system used.
- [ ] Code of Conduct reviewed.

## Required repository

- [ ] Public GitHub repository with Apache-2.0 or another valid open-source license.
- [ ] README explains the chore, architecture, Tirion/Omega roles, setup, run, resume, verification, limitations, and evidence.
- [ ] Real orchestrator source and meaningful tests—not a nearly empty repo.
- [ ] No secrets in files or Git history; secret scan completed.
- [ ] `.env.example` contains placeholders only.
- [ ] Runtime worktrees, raw sessions, caches, and credentials ignored.
- [ ] Commit history honestly reflects development; other coding assistance disclosed.
- [ ] Setup reproduced from a fresh clone.

## Tirion

- [ ] Tirion was the primary implementation tool.
- [ ] Actual headless Tirion performs target repairs in the project.
- [ ] Demo visibly identifies a real Tirion session/result and the patch it produced.
- [ ] Worker permissions, timeout, model limits, and environment are documented.
- [ ] Any other AI coding tools are listed accurately in the README.

## Omega

- [ ] Agents run on Omega with clear roles and typed handoffs.
- [ ] Workflow/checkpoint/trace artifacts are inspectable.
- [ ] Six-hour run uses the Omega-based crew, not a separate demo-only script.
- [ ] Real abrupt crash recovery works.
- [ ] Completed workflow stages do not repeat.
- [ ] Existing candidate/branch/PR is reconciled; no duplicate external side effect.
- [ ] README accurately describes at-least-once execution + effectively-once side effects, not magical exactly-once.

## SonarQube Cloud

- [ ] New SonarQube Cloud project linked in submission.
- [ ] Event-assigned quality gate passes on orchestrator `main`.
- [ ] Quality gate was not changed or weakened.
- [ ] Real issues are found and visibly fixed where applicable.
- [ ] Candidate verification is tied to exact immutable head SHA and analysis ID.
- [ ] SonarQube pending/unknown/stale results fail closed.
- [ ] CI configuration uses full Git history and correct owned-repo/PR analysis setup.

## Six-hour run

- [ ] One continuous, uninterrupted run of at least six hours during the hackathon.
- [ ] Timestamped log saved and curated under `runs/<run-id>/` in the repo.
- [ ] Start/end, monotonic duration, versions, config/policy digests, and process identity recorded.
- [ ] Zero human interventions.
- [ ] Real scans, decisions, work, idle periods, failures, and recovery events visible.
- [ ] Heartbeats are not misrepresented as productive work.
- [ ] Summary counts match ledger and external records.
- [ ] Any automated chaos injection was configured before the run and recovered automatically.
- [ ] No spliced runs, staged log entries, or repeatedly reopened issues used to fake activity.

## Demo video

- [ ] Duration **180 seconds or less** (target 2:40–2:45).
- [ ] Shows Tirion building/repairing and an actual session/result.
- [ ] Shows Omega agents/workflow and structured handoffs.
- [ ] Shows a real pull-the-plug test with abrupt process termination.
- [ ] Shows resume/reconciliation and no duplicate PR.
- [ ] Shows real tests/policy/SonarQube evidence bound to candidate SHA.
- [ ] Shows six-hour morning report, including failures and human follow-ups.
- [ ] Audio clear, text readable, captions helpful, no secrets/notifications visible.
- [ ] Exported video watched end-to-end after upload.

## Morning report and bonus eligibility

- [ ] “Needs you” section appears first.
- [ ] Verified PRs link to issues, SHAs, checks, analyses, and evidence.
- [ ] Failed/refused/quarantined items and limitations included.
- [ ] Report generated from structured evidence, not unsupported LLM prose.
- [ ] Ledger/artifact verification result included with accurate scope.
- [ ] Omega repository starred before submissions close for HomeView draw.

## Social media prize

- [ ] Post published on X before the deadline.
- [ ] Post published on LinkedIn before the deadline.
- [ ] Both explicitly say Night Shift hackathon.
- [ ] X tags `@SonarSource`, `@FutureAGI_`, and `@WeMakeDevs`.
- [ ] LinkedIn tags Sonar, Future AGI, and WeMakeDevs.
- [ ] Posts contain repo/demo links and only truthful results.
- [ ] Both public post URLs added to the project submission.

## Feedback form

- [ ] Tirion feedback includes what worked, exact failures/friction, and missing capabilities.
- [ ] Omega feedback includes what worked, exact failures/friction, and missing capabilities.
- [ ] Version numbers, reproduction steps, and sanitized examples included where useful.
- [ ] Feedback is constructive and technically specific, not generic praise.
- [ ] Form completed before submission.

## Final integrity review

- [ ] All external links work in a logged-out/private browser.
- [ ] Public artifacts redacted and bounded.
- [ ] Every report success independently spot-checked against GitHub/SonarQube.
- [ ] No “100% safe,” “formally proven,” “exactly once,” or guaranteed-winning claims.
- [ ] Tests and quality gate rerun after the final evidence commit.
- [ ] Final `main` quality gate remains green.
- [ ] Submission includes repo, SonarQube project, run log, <=3-minute video, feedback form, and social URLs.
- [ ] Submission confirmation saved.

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
