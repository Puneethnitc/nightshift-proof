# NightShift Proof demo

- **File:** `nightshift-proof-demo.mp4`
- **Duration:** 179.400 s (2:59.4; under 180 s)
- **SHA-256:** `8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`
- **Video:** 1920×1080, 30 fps, H.264, yuv420p
- **Audio:** AAC stereo, 48 kHz; synthetic gTTS narration, mean ≈ -22.7 dB, max ≈ -5.1 dB
- **Size:** 8,253,233 bytes (~7.9 MiB)
- **Run shown:** `night-20261221-sixhour-v6` (earlier clean qualifying run; the fresh v9 run on final production source `704af8f` completed `2026-12-22T12:43:46.368Z` with 24 scans attempted / 19 completed / 5 transient SonarQube failures recovered, 359 heartbeats, 446 ledger events, 1 verified draft PR #6)
  (`2026-12-21T07:58:26.885Z` → `2026-12-21T13:58:27.520Z`; 24 scans,
  0 failures, 359 heartbeats, 447 ledger events, 1 verified draft PR #4,
  17 `NEEDS_HUMAN`, 1 skipped, `verify ok: true`).
- **Hosted morning dashboard:** https://dontuknow.me/nightshift-proof/
  (self-contained HTML generated from the curated v9 export; repo copies at
  `docs/demo/morning-dashboard.html` and `docs/index.html`). The video's
dashboard segment shows the earlier v6 generated HTML.

## Segment map

Segment durations below are effective durations in the final 30 fps cut
(segments were assembled at ~1.028× speed to fit the full evidence within
180 seconds).

| Segment | Window | Content | Provenance |
| --- | --- | --- | --- |
| s0 | 0.00–2.53 s | Title: Autonomous fixes, with receipts | Generated title card |
| s1 | 2.53–24.19 s | Public GitHub PR #4 view and evidence banners | Headless public screenshot + generated banners |
| s2 | 24.19–53.62 s | Real v6 ledger trace: patch, Tirion result, handoffs, PR #4 | Real exported `runs/night-20261221-sixhour-v6/events.jsonl` and `docs/evidence/pr4-*` shown in terminal |
| s3 | 53.62–77.71 s | Terminal evidence commands: patch, checks, SonarQube gate | Real terminal capture |
| s4 | 77.71–119.31 s | Crash-recovery **TEST HARNESS**: real detached child, real SIGKILL, resume/reconciliation, one PR before and same PR after | `scripts/demo-crash-recovery.mjs` with deterministic file-backed fake GitHub; persistent on-screen `TEST HARNESS` label; never production GitHub |
| s5 | 119.31–151.11 s | Morning report + `nightshift verify` output | Real terminal capture from exported v6 run |
| s7 | 151.11–156.27 s | Real Tirion dashboard build session trace (session `sess_8d461670cc79a8e4`, ordered `apply_patch` creates/edits, pre-fix 71/73 check) and `nightshift dashboard` generation | Sanitized `docs/evidence/dashboard-tirion-session.json` derived from the real headless Tirion stream + real terminal command capture |
| s8 | 156.27–163.46 s | Hosted morning dashboard composite showing overview stats, verified draft PR evidence, and coverage/limits | Headless Chrome screenshot of the generated HTML rendered from the curated v6 export |
| s6 | 163.46–179.40 s | Closing contract: no evidence/no PR, draft only, no duplicate PR | Generated closing card |

## Honesty and privacy notes

- The crash segment is explicitly labeled as a test harness using a
  file-backed fake GitHub; it is not a production PR or a simulated log.
- The dashboard feature was drafted in a real headless Tirion session, then
  completed and validated by OpenCode after two integration defects were found.
  The demo says "Tirion built this browser dashboard in a real headless
  session" and "Two fixes, all tests pass"; the second line refers to those
  OpenCode integration fixes. It is not presented as a single uninterrupted
  Tirion turn. The main orchestrator codebase was primarily built with
  OpenCode sessions.
- No secrets, tokens, raw worker transcripts, private desktop windows, or
  notifications are shown.
- Earlier runs v4/v5 are non-qualifying and are not presented as the
  six-hour qualifying run.
- No autonomous merge; PRs #1–#4 and #6 remain open drafts and unmerged; PR #5 was the stopped v7 attempt and is closed.
