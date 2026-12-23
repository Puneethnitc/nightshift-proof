# Demo and story

## 1. One-sentence pitch

**NightShift Proof turns selected SonarQube findings into evidence-backed draft PRs overnight, survives abrupt crashes without duplicating work, and shows exactly what still needs a human.**

Short tagline: **Autonomous fixes with receipts. No executed evidence, no eligible PR. No autonomous merge.**

## Current v9 live-capture demo cut (owner-recorded narration; awaiting YouTube/Loom upload)

The final primary demo cut is `docs/demo/nightshift-proof-demo-v9-final.mp4`
(**176.0 s**, 1920×1080, 30 fps, H.264 High/yuv420p + AAC stereo 48 kHz,
28,085,656 bytes, SHA-256
`38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`).
It shows the v9 run and real ledger handoffs, a labeled live headless Tirion
scratch repair capture (explicitly separate from the v9 production session),
real CLI verification, live public GitHub PR #6 proof, the labeled
crash-recovery test harness, and the live hosted v9 morning dashboard. Its
narration is the project owner's recorded human voice for 10 of 11 scenes (no
synthetic/cloned TTS), with the **1:44–2:04 Exact-head proof scene intentionally
left silent** at the owner's request while the live browser capture and
evidence cards remain on screen. Source clips are in `docs/demo/recordings/`,
timing/processing evidence in `docs/evidence/demo-voiceover-v9.json`, and the
silent source cut in `docs/demo/nightshift-proof-demo-v9-silent.mp4`
(176.0 s, 24,513,121 bytes, SHA-256
`fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`). A
YouTube/Loom upload is still pending. This is the submission demo cut; the
earlier narrated v6 file below is historical fallback only. Scene
timings/provenance are in `docs/demo/README.md`.

## Earlier narrated v6 demo (fallback / historical)

- **File:** [`docs/demo/nightshift-proof-demo.mp4`](demo/nightshift-proof-demo.mp4)
- **Duration / format:** **179.400 s** (2:59.4, ≤180 s), 1920×1080, 30 fps,
  H.264 video + AAC stereo 48 kHz audio, 8,253,233 bytes (~7.9 MiB),
  SHA-256 `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`.
- **Run shown in video:** `night-20261221-sixhour-v6` (earlier clean run), completed naturally
  after 6 h 0 m 0.635 s wall / 21,600,003 ms monotonic with 24 scans, 0
  failures, 1 verified draft PR (#4), 17 `NEEDS_HUMAN`, 1 skipped, and
  `verify ok: true`.
- **Segment map (effective durations in the final 30 fps cut):** s0 title
  (2.5 s); s1 PR #4 public screenshot + verified evidence banners (21.7 s);
  s2 real exported v6 Omega/Tirion trace (29.4 s); s3 real terminal evidence
  commands/patch/checks (24.1 s); s4 **clearly labeled crash-recovery test
  harness** with real detached child, real `SIGKILL`, resume/reconciliation,
  one PR before and the same PR after (41.6 s); s5 real exported morning report
  + `verify` terminal view (31.8 s); s7 real headless Tirion dashboard build
  session trace (`sess_8d461670cc79a8e4`, ordered `apply_patch` operations,
  pre-fix 71/73 check) and `nightshift dashboard` generation (5.2 s); s8 hosted
  morning dashboard composite from the v6-only generated HTML (7.2 s); s6
  close/contract (15.9 s).
- **Honest labeling:** s4 is a test harness using a deterministic file-backed
  fake GitHub (`scripts/demo-crash-recovery.mjs`), not production GitHub; it
  prints a persistent `TEST HARNESS` label. s2/s3/s5/s7 are real terminal
  captures from exported v6 evidence or the sanitized Tirion session evidence;
  s1 uses a public GitHub PR #4 screenshot; s8 is a headless-Chrome screenshot
  of `docs/demo/morning-dashboard.html` generated from the curated v6 export.
  The dashboard feature was drafted by a real headless Tirion session and then
  completed by OpenCode after two integration fixes; the demo does not claim a
  single uninterrupted Tirion turn. No private desktop windows, notifications,
  or secrets appear.
- **Audio/captions:** synthetic narration generated with gTTS; burned-in
  captions/subtitles for key claims. Mean audio level about -22.7 dB, max
  -5.1 dB; decode check clean.

## 2. Narrative arc

1. **Outcome:** a real SonarQube issue became a verified draft PR while the operator was away.
2. **Skepticism:** why trust it? Show immutable SHA, actual checks, policy denial, and SonarQube analysis.
3. **Stress:** kill the process at an external-side-effect boundary.
4. **Recovery:** restart and reconcile the same branch/PR without regenerating the patch or duplicating the PR.
5. **Handover:** six-hour morning report includes successes, failures, skipped work, and recovery.
6. **Boundary:** narrow allowlist and human merge; this is trustworthy autonomy, not magical correctness.

## 3. Three-minute script

The submitted demo is the final 176.0 s v9 live-capture cut (owner-recorded
human narration for 10 of 11 scenes; the 1:44–2:04 Exact-head proof scene is
intentionally silent at owner request; scene map and on-screen labeling in
`docs/demo/README.md`; transcript/production record in
`docs/demo/narration-script-v9.md`). It uses only v9 run facts:
`night-20261222-sixhour-v9` on final production source `704af8f`, completed
`2026-12-22T12:43:46.368Z`, with PR #6, 24 scans (19 completed, 5 transient
failures recovered), 446 ledger events, 18 `NEEDS_HUMAN`, and `verify ok: true`.
The earlier narrated v6 demo above is historical fallback only and is **not**
the submission video. The original planning script below is retained only for
narrative reference; where it says "final run" without qualification, the v9
cut and final evidence point to v9/PR #6, while the old v6 fallback reports v6
facts (PR #4, 24 scans, 0 failures, 17 `NEEDS_HUMAN`, 1 skipped, 447 events).

Target **2:40–2:45**. Leave 15–20 seconds of safety margin.

### 0:00–0:20 — The result and trust contract

Screen: completed draft PR + green orchestrator `main` quality gate.

> “This draft PR started as a real SonarQube issue. Tirion wrote the patch, Omega ran the night shift, and tests plus SonarQube verified this exact commit. It is still a draft: a human decides whether to merge. Every claim has a receipt.”

On-screen text: `issue -> Tirion -> immutable SHA -> checks + gate -> draft PR`.

### 0:20–0:45 — One real Omega/Tirion trace

Screen: split terminal with Omega event trace and headless Tirion result.

> “Omega’s Scout found the issue. A deterministic policy admitted only this low-risk rule and path. The Planner created a bounded work order, and Omega supervised this actual headless Tirion session in an isolated worktree.”

Highlight issue key, work-item ID, Tirion session ID, candidate SHA. Do not read architecture boxes aloud.

### 0:45–1:10 — Skeptical verification and refusal

Screen: fresh verification worktree, executed checks, SonarQube analysis, then one denial receipt.

> “The fixer cannot approve itself. Verification checks out this immutable commit in a fresh worktree, runs pinned commands, enforces the diff policy, and matches the SonarQube analysis to the same SHA. This other candidate touched a forbidden file, so it was quarantined—not published.”

Show actual exit code `0` and one negative-control reason. State `pending/unknown = not passed` if space allows.

### 1:10–1:35 — Pull the plug

Screen: active job, last durable event, PR/branch external state, process ID.

> “Now the difficult crash window: the external side effect happened, but the local checkpoint did not. I’m killing the supervisor abruptly.”

Run actual `kill -9 <pid>` or tested chaos command. Show the log stopping. Avoid killing the display/database process.

If the live integration cannot reliably reach this boundary during recording, use a real pre-recorded crash test clip and clearly label its run ID; never simulate a kill or edit the log.

### 1:35–2:05 — Reconciliation receipt

Screen: restart command + recovery receipt + GitHub PR list before/after.

> “On restart, Omega resumes durable progress, but recovery also reconciles the outside world. It found the existing candidate and PR, reused the same immutable commit, and did not call Tirion again. One PR before the crash; the same one after.”

Highlight same PR number/URL, same head SHA, `tirionInvocationsAfterRecovery: 0` for the existing candidate, and completed stages not repeated.

### 2:05–2:30 — Six-hour morning report

Screen: `report.md` and the generated hosted HTML morning dashboard (`https://dontuknow.me/nightshift-proof/`).

> “The final run lasted six hours with no human intervention. The report starts with what needs me, then verified changes, rejected work, failures, and this recovery. Counts come from structured evidence, not from an LLM reading its own claims.”

Show start/end, attempts, denials/failures, PR links, and successful `verify` output. Include idle periods honestly if visible.

### 2:30–2:45 — Close

Screen: architecture one-liner + repository link.

> “NightShift Proof is deliberately narrow: selected low-risk findings, one verified commit at a time, no direct pushes to main, and no autonomous merge. No executed evidence, no eligible PR. Autonomous fixes—with receipts.”

End. Do not add a long future-roadmap slide.

## 4. Production plan

- Record at 1920x1080 or better, 30 fps, large terminal/browser fonts, high contrast.
- Use real terminal, GitHub, SonarQube, and report views. A decorative dashboard is secondary.
- Prepare the completed PR and pre-positioned recovery job before recording.
- Never depend on fresh model generation + SonarQube analysis finishing live within 180 seconds.
- Use short real clips and edits; label historical versus live footage through run IDs/captions.
- No background music that competes with speech; clear microphone; captions for key commands/results.
- Keep cursor movement deliberate and remove notifications/personal bookmarks/tokens.
- Rehearse at least three times and measure with a stopwatch.
- Watch the exported file start-to-finish; confirm duration <=180 seconds and legibility on a laptop-sized view.

## 5. Morning report design

```markdown
# Good morning — NightShift Proof
Run: night-... | 22:00–04:12 UTC | 6h 12m | human interventions: 0

## Needs you first
- 2 draft PRs ready for human review
- 1 item quarantined: candidate touched forbidden path
- 1 issue skipped: rule not in allowlist

## Verified changes (evidence attached)
- [rule/issue] -> [draft PR] -> [candidate SHA]
  Tests: PASS (receipt) | SonarQube: OK (analysis) | Diff policy: PASS

## Attempts that did not ship
- issue ...: tests failed; second attempt exhausted; no PR eligible

## Recovery timeline
- 02:13:41 child killed by automated chaos controller
- Last durable stage: publication intent recorded
- Restart: existing PR #17 found for same head SHA
- Reused candidate; duplicate PRs: 0; completed stages repeated: 0

## Run coverage and limits
- 18 issues scanned; 4 eligible; 3 attempted; 2 verified; 1 quarantined
- 14 issues skipped by policy; no claim made about them
- Idle watch intervals: 3h 41m; model usage: <actual or unknown>

## Integrity and reproduction
- Ledger head: sha256:...
- `nightshift verify <run-id>`: PASS (integrity/binding checks only)
- Setup and reproduction: links
```

Numbers above are placeholders illustrating layout only. Generated reports must use real data.

### Morning dashboard (implemented)

The shared report model now renders both Markdown and one self-contained HTML
file with no backend, JavaScript, or external assets:

```bash
node dist/src/nightshift.js dashboard night-20261222-sixhour-v9 --out morning-dashboard.html
```

The hosted copy is https://dontuknow.me/nightshift-proof/ (generated from the
curated v9 export only; repository copy `docs/demo/morning-dashboard.html`).
Markdown output regenerates byte-identically for v9 (SHA-256 `e07d0bcd0858d1ccd8d0a5d4c00e902eb3ece931456e27d811bd97e20befa97d`; the older v6 report hash `abdaa223…` is historical only).
The feature was drafted in real headless Tirion session
`sess_8d461670cc79a8e4`, then completed by OpenCode after two integration
fixes; see `docs/evidence/dashboard-tirion-session.json`.

## 6. Social media posts

Posts must be published on **both X and LinkedIn before the deadline**, state
that the project is for Night Shift, and tag all required accounts.

Required tags:

- X: `@SonarSource`, `@FutureAGI_`, `@WeMakeDevs`
- LinkedIn: Sonar, Future AGI, WeMakeDevs

**Ready-to-post drafts are in [`docs/SOCIAL_POSTS.md`](SOCIAL_POSTS.md).** They
use only verified v9 facts: 6 h continuous run on final source `704af8f`, 24
scans (19 completed, 5 transient SonarQube failures that recovered), 446 ledger
events, one verified draft PR (#6) at candidate
`f26256a35526f863afc07ccb64b0ca216163b887`, 18 human-review items, `verify
ok: true`, the hosted v9 morning dashboard, and a labeled fake-GitHub
crash-recovery harness. The earlier v6 demo/PR #4 is historical fallback only
and must not be posted as the submission video. Posting requires the human
account holder.

Original draft template (superseded by the factual drafts above):

> We killed our AI repair agent at 2:13 AM. It restarted, found the PR it had already created, and refused to make a duplicate.
>
> For the Night Shift hackathon, we built NightShift Proof: Omega agents turn selected SonarQube findings into bounded tasks for headless Tirion, then verify the exact commit before creating a draft PR.
>
> [actual run/result sentence]
>
> The best part is the morning report: every success, refusal, failure, and recovery has a receipt. No autonomous merge.
>
> Repo + 3-min demo: [links]
>
> @SonarSource @FutureAGI_ @WeMakeDevs (use LinkedIn equivalents there)

Use a 20–35 second real recovery clip or a clear evidence-flow image. Do not
claim “first place,” “100% safe,” or results not present in the final report.
Add X and LinkedIn URLs to the submission.

## 7. Judge questions to rehearse

- Why is this more than a wrapper around two CLIs?
- What exactly does Omega persist, and what can still repeat after a crash?
- How do you prove Tirion made the patch?
- How is the verifier independent?
- What happens if SonarQube is pending or returns a result for another SHA?
- Why call it “proof” when tests do not prove correctness?
- How do you stop prompt injection from source comments or issue text?
- What did the agents actually do during six hours, including idle time?
- What classes of issues are intentionally unsupported?
- Why should a real team leave this running?

The best answers point to source, tests, and real artifacts—not adjectives.
