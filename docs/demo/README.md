# NightShift Proof demo

- **File:** `nightshift-proof-demo.mp4`
- **Duration:** 173.621 s (2:53.6; under 180 s)
- **Video:** 1920×1080, 30 fps, H.264, yuv420p
- **Audio:** AAC stereo, 48 kHz; synthetic gTTS narration, mean ≈ -22.8 dB
- **Size:** ~7.2 MB
- **Qualifying run shown:** `night-20261221-sixhour-v6`
  (`2026-12-21T07:58:26.885Z` → `2026-12-21T13:58:27.520Z`; 24 scans,
  0 failures, 359 heartbeats, 447 ledger events, 1 verified draft PR #4,
  17 `NEEDS_HUMAN`, 1 skipped, `verify ok: true`).

## Segment map

| Segment | Duration | Content | Provenance |
| --- | --- | --- | --- |
| s0 | 3.3 s | Title: Autonomous fixes, with receipts | Generated title card |
| s1 | 22.4 s | Public GitHub PR #4 view and evidence banners | Headless public screenshot + generated banners |
| s2 | 30.4 s | Real v6 ledger trace: patch, Tirion result, handoffs, PR #4 | Real exported `runs/night-20261221-sixhour-v6/events.jsonl` and `docs/evidence/pr4-*` shown in terminal |
| s3 | 24.9 s | Terminal evidence commands: patch, checks, SonarQube gate | Real terminal capture |
| s4 | 42.9 s | Crash-recovery **TEST HARNESS**: real detached child, real SIGKILL, resume/reconciliation, one PR before and same PR after | `scripts/demo-crash-recovery.mjs` with deterministic file-backed fake GitHub; persistent on-screen `TEST HARNESS` label; never production GitHub |
| s5 | 33.1 s | Morning report + `nightshift verify` output | Real terminal capture from exported v6 run |
| s6 | 16.6 s | Closing contract: no evidence/no PR, draft only, no duplicate PR | Generated closing card |

## Honesty and privacy notes

- The crash segment is explicitly labeled as a test harness using a
  file-backed fake GitHub; it is not a production PR or a simulated log.
- No secrets, tokens, raw worker transcripts, private desktop windows, or
  notifications are shown.
- Earlier runs v4/v5 are non-qualifying and are not presented as the
  six-hour qualifying run.
- No autonomous merge; PRs #1–#4 remain open drafts and unmerged.
