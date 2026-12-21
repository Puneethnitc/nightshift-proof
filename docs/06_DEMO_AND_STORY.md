# Demo and story

## 1. One-sentence pitch

**NightShift Proof turns selected SonarQube findings into evidence-backed draft PRs overnight, survives abrupt crashes without duplicating work, and shows exactly what still needs a human.**

Short tagline: **Autonomous fixes with receipts. No executed evidence, no eligible PR. No autonomous merge.**

## Produced demo (final)

- **File:** [`docs/demo/nightshift-proof-demo.mp4`](demo/nightshift-proof-demo.mp4)
- **Duration / format:** **173.621 s** (2:53.6, ≤180 s), 1920×1080, 30 fps,
  H.264 video + AAC stereo 48 kHz audio, ~7.2 MB.
- **Qualifying run shown:** `night-20261221-sixhour-v6`, completed naturally
  after 6 h 0 m 0.635 s wall / 21,600,003 ms monotonic with 24 scans, 0
  failures, 1 verified draft PR (#4), 17 `NEEDS_HUMAN`, 1 skipped, and
  `verify ok: true`.
- **Segment map:** s0 title (3.3 s); s1 PR #4 public screenshot + verified
  evidence banners (22.4 s); s2 real exported v6 Omega/Tirion trace (30.4 s);
  s3 real terminal evidence commands/patch/checks (24.9 s); s4 **clearly
  labeled crash-recovery test harness** with real detached child, real
  `SIGKILL`, resume/reconciliation, one PR before and the same PR after
  (42.9 s); s5 real exported morning report + `verify` terminal view (33.1 s);
  s6 close/contract (16.6 s).
- **Honest labeling:** s4 is a test harness using a deterministic file-backed
  fake GitHub (`scripts/demo-crash-recovery.mjs`), not production GitHub; it
  prints a persistent `TEST HARNESS` label. s2/s3/s5 are real terminal
  captures from the exported v6 evidence; s1 uses a public GitHub PR #4
  screenshot. No private desktop windows, notifications, or secrets appear.
- **Audio/captions:** synthetic narration generated with gTTS; burned-in
  captions/subtitles for key claims. Mean audio level about -22.8 dB, max
  -5.0 dB; decode check clean.

## 2. Narrative arc

1. **Outcome:** a real SonarQube issue became a verified draft PR while the operator was away.
2. **Skepticism:** why trust it? Show immutable SHA, actual checks, policy denial, and SonarQube analysis.
3. **Stress:** kill the process at an external-side-effect boundary.
4. **Recovery:** restart and reconcile the same branch/PR without regenerating the patch or duplicating the PR.
5. **Handover:** six-hour morning report includes successes, failures, skipped work, and recovery.
6. **Boundary:** narrow allowlist and human merge; this is trustworthy autonomy, not magical correctness.

## 3. Three-minute script

The produced demo above follows the same arc with a tighter 173.6-second cut
and real v6 evidence. The original planning script below is retained for
narrative reference; where it says "final run" or "recovery" without
qualification, the produced video explicitly labels the recovery segment as a
test harness and reports the actual v6 facts (PR #4, 24 scans, 0 failures,
17 `NEEDS_HUMAN`, 1 skipped, 447 ledger events).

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

Screen: `report.md` or fast local HTML timeline.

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

### Optional report enhancement

A single static HTML file can provide a collapsible timeline, red/green/amber status, and artifact links. It must consume the same structured summary as Markdown. No backend or chart library is needed.

## 6. Social media posts

Posts must be published on **both X and LinkedIn before the deadline**, state
that the project is for Night Shift, and tag all required accounts.

Required tags:

- X: `@SonarSource`, `@FutureAGI_`, `@WeMakeDevs`
- LinkedIn: Sonar, Future AGI, WeMakeDevs

**Ready-to-post drafts are in [`docs/SOCIAL_POSTS.md`](SOCIAL_POSTS.md).** They
use only verified v6 facts: 6 h continuous run, 24 scans, 0 scan failures,
one verified draft PR (#4) at candidate
`fe2f32608f8868d57d6071f311f2a92f865cfcf6`, 17 human-review items, 1 skipped,
and a labeled fake-GitHub crash-recovery harness. Posting requires the human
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
