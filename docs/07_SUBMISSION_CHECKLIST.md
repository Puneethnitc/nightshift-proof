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
- [x] Real orchestrator source and meaningful tests—not a nearly empty repo (`npm run check` passes 77/77).
- [x] No secrets in files or Git history; curated run secret-pattern scan clean; `.env` ignored.
- [x] `.env.example` contains placeholders only.
- [x] Runtime worktrees, raw sessions, caches, and credentials ignored.
- [x] Commit history honestly reflects development; other coding assistance disclosed in README.
- [ ] Setup reproduced from a fresh clone by a human on a clean machine (agent ran `npm run check` in workspace).

## Tirion

- [x] Tirion was the primary implementation tool for the final production source. **Honest disclosure:** during the final preparation pass, all 28 production source files under `src/**/*.ts` were re-authored/refactored with real headless Tirion CLI sessions in isolated worktrees (primary rewrite model `nvidia/nemotron-3.5-super-vl-120b-a12b`, targeted syntax/lint continuations on `nvidia/nemotron-3.5-lightning-30b-a3b`; 6,501 insertions/deletions across 8,488 → 9,833 lines; evidence `docs/evidence/tirion-reauthoring.json`). Tirion also performed the real live target repairs (`sess_755bcdc071a34f09`, `sess_4b090e7962299d90`, `sess_0808df2b1acf5450`, `sess_23e0302f241a077d`) and drafted the morning-dashboard feature in real headless session `sess_8d461670cc79a8e4`. The initial prototype, the test suite (now 77/77), docs/demo, and orchestration of the rewrite sessions used OpenCode coding-agent sessions; the dashboard draft required two OpenCode integration fixes, and test fixtures / four closed-PR publisher regression tests were updated by OpenCode. Do not claim every line was independently written from scratch or that tests were authored by Tirion.
- [x] Actual headless Tirion performs target repairs in the project (v9 session `sess_23e0302f241a077d` and earlier v6 session `sess_0808df2b1acf5450`, exit 0, one-line patch, served model `qwen/qwen4-35b-a3b`).
- [x] Actual headless Tirion also drafted the dashboard feature (session `sess_8d461670cc79a8e4`, model `qwen/qwen4-35b-a3b`, low reasoning effort; sanitized ordered patch timeline in `docs/evidence/dashboard-tirion-session.json`).
- [x] Demo visibly identifies real Tirion sessions/results: target repair session/result and dashboard build timeline (`sess_8d461670cc79a8e4`) plus dashboard generation command.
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
- [x] Event-assigned quality gate passes on orchestrator `main` (source commit `704af8f`: CI run `50992815611` success, SonarQube `main` gate `OK`, analysis `de6ffe38-c72d-4b92-9354-f723ab262c1a`; final docs/evidence HEAD re-verified after push and recorded in progress log).
- [x] Target branch naming verified: target default branch is `master` (not `main`); target SonarQube `master` gate `OK`. Do not claim target `main` gate evidence.
- [x] Quality gate was not changed or weakened.
- [x] Real issues are found and visibly fixed where applicable (PR #6 replaces `parseFloat` with `Number.parseFloat` at `test/morgan.js:1122`; earlier PR #4 did the same at line 1053; base issues remain open until human merge).
- [x] Candidate verification is tied to exact immutable head SHA and analysis ID (`f26256a35526f863afc07ccb64b0ca216163b887`, analysis `59e077d5-455b-451e-bee9-231db5e642ce`; earlier PR #4 `fe2f32608f8868d57d6071f311f2a92f865cfcf6`, analysis `7347dad7-7af6-41d6-9685-a6efeb23f47c`).
- [x] SonarQube pending/unknown/stale results fail closed.
- [x] CI configuration uses full Git history and correct owned-repo/PR analysis setup.

## Six-hour run

- [x] One continuous, uninterrupted run of at least six hours during the hackathon (`night-20261222-sixhour-v9` on final production source `704af8f`, 6 h 0 m 1.143 s wall / 21,600,005 ms monotonic; earlier `night-20261221-sixhour-v6` retained only as historical fallback).
- [x] Timestamped log saved and curated under `runs/night-20261222-sixhour-v9/` in the repo (plus earlier `runs/night-20261221-sixhour-v6/` for historical fallback only).
- [x] Start/end, monotonic duration, versions, config/policy digests, and process identity recorded.
- [x] Zero run interventions (no prompts, manual edits, policy changes, recoveries, or restarts during v9).
- [x] Real scans, decisions, work, idle periods, failures, and recovery events visible (v9: 24 scans attempted, 19 completed, 5 transient SonarQube failures that recovered, 18 `NEEDS_HUMAN`, 359 heartbeats).
- [x] Heartbeats are not misrepresented as productive work.
- [x] Summary counts match ledger and external records (v9: 1 published = PR #6; 19 work items; 446 ledger events; `verify ok: true`).
- [x] Any automated chaos injection was configured before the run and recovered automatically (crash harness is separate and labeled; v6 had no recoveries).
- [x] No spliced runs, staged log entries, or repeatedly reopened issues used to fake activity; v4/v5/v7/v8 disclosed as non-qualifying.

## Demo video

- [x] Silent source v9 live-capture cut rendered and verified: `docs/demo/nightshift-proof-demo-v9-silent.mp4` — **176.0 s (2:56)**, 1920×1080, 30 fps, H.264 High/yuv420p, 5,280 frames, **no audio stream**, 24,513,121 bytes, SHA-256 `fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`; `ffprobe` metadata and full `ffmpeg -f null -` decode clean; sampled full-res frames reviewed.
- [x] **Final narrated v9 cut rendered and verified:** `docs/demo/nightshift-proof-demo-v9-final.mp4` — **176.0 s (2:56)**, 1920×1080, 30 fps, H.264 High/yuv420p, 5,280 frames, AAC stereo 48 kHz, 28,085,656 bytes, SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`; full decode clean; `ffprobe` confirms 176.0 s, H.264 video + AAC stereo 48 kHz. Human narration is the project owner's recorded voice for **10 of 11 scenes** (no synthetic/cloned TTS), with the **1:44–2:04 Exact-head proof scene intentionally silent** at owner request. Source clips are in `docs/demo/recordings/`; timing/processing evidence in `docs/evidence/demo-voiceover-v9.json`.
- [x] Silent cut shows real working (not only cards): real PTY capture of headless Tirion repairing S7773 in a **labeled scratch repo** (1.5× replay, session `sess_bb4e6113d15a62d9`, 27.5 s real, 3 requests, 2 tool calls; clearly separated from v9 production repair `sess_23e0302f241a077d`/`qwen/qwen4-35b-a3b` in the side card); real CLI `git show 704af8f`, `npm test` 77/77 (2.5× replay), `verify ok: true` 3/3 artifacts, report SHA `e07d0bcd…`, dashboard 13,810 bytes / SHA `f1528916…`; live headless-browser capture of public GitHub PR #6 (conversation, files diff, checks) and of the hosted v9 dashboard.
- [x] Shows Omega workflow and structured handoffs (real exported v9 ledger excerpt, 0:42–1:03).
- [x] Shows a real pull-the-plug test with abrupt process termination: persistent amber **TEST HARNESS ONLY** banner; deterministic file-backed fake GitHub, real detached child, real `SIGKILL` (`code=null`, `signal=SIGKILL`), real Omega resume/reconciliation; one create call, completed nodes not repeated, zero duplicates; never touches production GitHub and not offered as production run evidence.
- [x] Exact-head proof shown on screen: candidate `f26256a35526f863afc07ccb64b0ca216163b887`, fresh-worktree install/tests/lint PASSED, Sonar analysis `59e077d5-455b-451e-bee9-231db5e642ce` gate `OK` and target issue patched, target CI `Analyze (javascript)`/`verify`/`CodeQL` SUCCESS, PR #6 open draft/unmerged, base branch `master` (target default branch; target `master` gate `OK`).
- [x] Shows morning report / hosted dashboard live capture generated only from the curated v9 export: verified draft PR #6, 18 need a human (15 rule-not-allowed, 3 already covered by open drafts), 5 scan failures recovered, `verify ok: true`, coverage/limitations; hosted copy matches `docs/index.html` byte-for-byte (13,810 bytes, SHA-256 `f1528916…`; report regenerates identically, SHA-256 `e07d0bcd…`).
- [x] Timing/replay labels are explicit on screen: `npm test` 2.5×, Tirion scratch session 1.5×, crash harness 1×; command typing animation noted; output lines are real captures.
- [x] Timed narration script/production record and mux/QC instructions ready: `docs/demo/narration-script-v9.md` (11 scene windows, 437 words, ~149 wpm; records the 10 owner-recorded scenes and the intentionally silent Exact-head proof scene).
- [x] Owner-recorded human narration assembled over the silent cut, video stream copied without re-encoding, final file verified ≤180 s with clean full decode; non-silent speech is present in all 10 narrated scene windows (final track -18.1 LUFS, -1.4 dBTP before AAC mux) and the exact-head 1:44–2:04 scene is intentionally silent and disclosed.
- [ ] Final narrated v9 file uploaded to **YouTube or Loom** (public/unlisted); URL added to the submission; logged-out playback watched end-to-end by a human before submission.
- [x] Earlier narrated fallback retained in repo and disclosed: `docs/demo/nightshift-proof-demo.mp4` — 179.400 s, SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`; shows earlier v6 run/PR #4, is not presented as v9, and is **not** the submission video.
- [ ] Omega repository starred before submissions close for HomeView draw (human optional).

## Morning report and bonus eligibility

- [x] “Needs you” section appears first.
- [x] Verified PRs link to issues, SHAs, checks, analyses, and evidence.
- [x] Failed/refused/quarantined items and limitations included.
- [x] Report generated from structured evidence, not unsupported LLM prose; v9 report regenerates identically (Markdown SHA-256 `e07d0bcd0858d1ccd8d0a5d4c00e902eb3ece931456e27d811bd97e20befa97d`; earlier v6 report SHA-256 `abdaa22384d483bbe381e51012bfa6a8c53da47a48b129889f0d59f5b82bf371`).
- [x] Self-contained HTML morning dashboard generated from the same shared report model (`dashboard` CLI; v9: 13,810 bytes, SHA-256 `f152891641abfd54b61374692e0d5ec828aab2d6a024e09c480a128d9366ae1a`), hosted at https://dontuknow.me/nightshift-proof/.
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
- [x] Every report success independently spot-checked against GitHub/SonarQube (PR #6 draft/unmerged; exact-head gate `OK`; CI `SUCCESS`).
- [x] No “100% safe,” “formally proven,” “exactly once,” or guaranteed-winning claims (use "effectively-once external effects via reconciliation").
- [x] Tests and quality gate rerun after the final code commit (`npm run check` 77/77; CI `50992815611` success on `704af8f`; SonarQube `main` gate OK, analysis `de6ffe38-c72d-4b92-9354-f723ab262c1a`, revision `704af8f`).
- [x] Final `main` quality gate remains green after final docs/demo push (final HEAD verification recorded in progress log).
- [x] Final narrated v9 live-capture cut is 176.0 s (≤180 s) and shows real Tirion repair work, real CLI/public-PR/dashboard working, v9 ledger handoffs, and the labeled pull-the-plug harness; owner-recorded narration covers 10 of 11 scenes with the 1:44–2:04 Exact-head proof scene intentionally silent at owner request; YouTube/Loom upload/URL remains unchecked above.
- [x] Submission-facing docs point primary run, demo, PR, candidate, checks, and dashboard links to v9/PR #6; v6 references are explicitly labeled historical fallback only.
- [ ] Submission includes repo, SonarQube project, run log, ≤3-minute video hosted on YouTube/Loom, feedback form, optional hosted morning dashboard link, and social URLs.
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
