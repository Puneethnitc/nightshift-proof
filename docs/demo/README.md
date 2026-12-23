# NightShift Proof demo

## Submission demo cut: v9 live-capture narrated video (owner-recorded voice; awaiting YouTube/Loom upload)

- **File:** `docs/demo/nightshift-proof-demo-v9-final.mp4`
- **Duration:** **176.0 s (2:56)**, under the 3-minute limit
- **Video / audio:** 1920×1080, 30 fps, H.264 High, yuv420p, 5,280 frames; AAC stereo 48 kHz audio
- **Size / SHA-256:** 28,085,656 bytes (~26.8 MiB) · `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`
- **Qualifying run shown:** `night-20261222-sixhour-v9` on final production source `704af8f`; verified open draft PR #6 (`f26256a3…`, base `master`, unmerged).
- **Narration:** human voice **recorded by the project owner** on a phone; **10 of 11 scenes** narrated, with the **1:44–2:04 Exact-head proof scene intentionally left silent** at the owner's request. No synthetic/cloned TTS is used in this final cut.
- **Narration provenance:** source clips in [`recordings/`](recordings/) and detailed timing/processing in [`../evidence/demo-voiceover-v9.json`](../evidence/demo-voiceover-v9.json); timed transcript/notes in [`narration-script-v9.md`](narration-script-v9.md).
- **Status:** final narrated cut is rendered and decoded cleanly; **a human must still upload it to YouTube or Loom (public/unlisted) and add the URL to the submission**. This cut is not yet uploaded.

The silent source cut `nightshift-proof-demo-v9-silent.mp4` (24,513,121 bytes, SHA-256 `fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`) is retained for provenance. FFmpeg copied its video stream without re-encoding and muxed the owner-recorded narration without `-shortest`, so the full 176.0 s visual timeline is preserved.

This cut is centered on real working shown live, with evidence cards only as support:

| Window | Scene | What is shown | Provenance / labeling |
| --- | --- | --- | --- |
| 0:00–0:06 | Title | Product, v9 qualifying run, final production source `704af8f` | Drawn title from committed facts |
| 0:06–0:16 | Problem | Crash duplication, stale/mismatched proof, silent timeouts | Drawn explainer |
| 0:16–0:26 | Contract | Scout → Policy → Planner → Repair (Tirion) → Verify → Sonar gate → Publisher; allowlist; draft-only boundary | Drawn from `config/policy.json` and workflow code |
| 0:26–0:42 | Qualifying v9 run | 6 h 0 m 01 s unattended; 24 scans (19 completed, 5 transient SonarQube failures recovered); 359 heartbeats; 446 ledger events; 8 handoffs; 1 PUBLISHED PR #6; 19 outcomes (18 `NEEDS_HUMAN`); timeline | Drawn from `runs/night-20261222-sixhour-v9/summary.json` and `v9-run-verification.json` |
| 0:42–1:03 | Real role handoffs | Excerpts of real exported v9 ledger events: Scout → Policy → Planner → RepairSupervisor → Publisher, pending PR #6, three checks pass, exact-head Sonar gate OK, finalized without merge, later scan failure/recovery | Real `runs/night-20261222-sixhour-v9/events.jsonl` excerpt/drawing |
| 1:03–1:28 | Tirion at work | Real captured headless Tirion session on a **scratch repo** repairing S7773 (`parseFloat` → `Number.parseFloat`, Node `OK 12.5`), replayed at 1.5×; side card gives the separate v9 production Tirion receipt and the 28-file source re-authoring / OpenCode disclosure | Real PTY capture, on-screen `REAL PTY CAPTURE · 1.5×`; scratch session `sess_bb4e6113d15a62d9`, distinct from v9 production session `sess_23e0302f241a077d` |
| 1:28–1:44 | Live verification | Real CLI output: `git show 704af8f`, `npm test` **77/77** (replayed at 2.5×), `nightshift verify` → `ok: true`, 446 ledger events, 3/3 artifacts, ledger head `f3f0309…`; `report` SHA-256 `e07d0bcd…`; `dashboard` bytes 13,810 / SHA-256 `f1528916…` | Real PTY capture, on-screen `REAL PTY CAPTURE · 23 DEC 2026`; state dir `/mnt/storage/.nightshift-proof-state-v9` noted on screen |
| 1:44–2:04 | Exact-head proof on public PR #6 | Live browser capture of public GitHub PR #6: conversation/review body, Files changed one-line diff, Checks page; side cards bind candidate SHA, fresh-worktree install/tests/lint PASSED, exact-head Sonar analysis `59e077d5-…` gate OK / target issue patched, target CI `Analyze (javascript)`, `verify`, `CodeQL` SUCCESS, open draft/unmerged | Headless Chrome live capture of public GitHub on 23 Dec 2026 + `docs/evidence/pr6-verification.json` |
| 2:04–2:24 | Pull-the-plug test | Persistent amber **TEST HARNESS ONLY** banner; real PTY replay of `scripts/demo-crash-recovery.mjs`: pending draft PR → real `SIGKILL` (`code=null`, `signal=SIGKILL`) → Omega resume from expired lease → same PR reconciled, one create call, completed nodes not repeated, zero duplicates, PASS; before/after cards | Labeled local harness: deterministic file-backed fake GitHub + real detached child + real `SIGKILL` + real Omega resume; **not production GitHub evidence** |
| 2:24–2:44 | Morning report / dashboard | Live browser capture scrolling the hosted v9 report at `https://dontuknow.me/nightshift-proof/` (top stats, `Needs you`, verified draft PR table, handoffs, coverage/limitations, reproduction/integrity); highlight cards: 1 verified draft PR, 18 need a human, 5 scan failures recovered, `verify ok: true` | Headless Chrome live capture + deployed v9 `docs/index.html` (13,810 bytes, SHA-256 `f1528916…`) |
| 2:44–2:56 | Closing | Four contract points; links to repo, draft PR #6, v9 run export, live dashboard; disclosure pointer | Drawn from committed evidence |

### Honesty, privacy, and replay notes

- **Real captures, edited timing:** terminal scenes replay real PTY captures at
  the stated speeds (`npm test` 2.5×; scratch Tirion session 1.5×; other
  commands at captured timing). Command-typing animation was added while
  editing; output lines are captured, not invented. On-screen badges/labels
  state this.
- **Scratch demo vs v9 production repair:** the live Tirion terminal segment
  is a separate scratch-repo demo (`sess_bb4e6113d15a62d9`, model
  `nvidia/nemotron-3.5-super-vl-120b-a12b`, 27.507 s real, 3 requests, 2 tool
  calls) and is labeled on screen as separate from the v9 production session
  (`sess_23e0302f241a077d`, served model `qwen/qwen4-35b-a3b`, exit 0, 5 model
  steps, one-line candidate `f26256a3…`, `sandbox_degraded: true`). Tirion also
  re-authored all 28 production source files via real headless sessions;
  tests/docs and initial orchestration used OpenCode, disclosed in `README.md`
  and in the side card.
- **Crash harness:** `scripts/demo-crash-recovery.mjs` uses a deterministic
  file-backed fake GitHub, a real detached child process, a real `SIGKILL`, and
  real Omega resume/reconciliation. It never touches production GitHub or
  target branches and is not claimed as production evidence.
- **Public repo proof:** PR #6 is an **open draft, unmerged**, base branch
  `master`; target SonarQube `master` gate is `OK`. The orchestrator `main`
  branch carries the delivered project SonarQube gate evidence.
- **No autonomous merge:** tests, CI, and SonarQube analysis are evidence, not
  formal proof of correctness.
- No secrets, tokens, raw worker transcripts, private desktop windows, or
  notifications are shown.

### Narration notes

- **Human-recorded, not synthetic:** the final cut uses the project owner's own
  phone recordings (`recordings/Title.m4a`, `Problem.m4a`, `Contract.m4a`,
  `Qualifying run.m4a`, `Real role handoff.m4a`, `Tirion at work.m4a`,
  `Live verification.m4a`, `Pull the plug.m4a`, `Morning report.m4a`,
  `Closing.m4a`; mono AAC 48 kHz). No gTTS, neural TTS, or voice cloning was
  used in this final narration.
- **Intentional 20 s silence:** the `1:44–2:04` **Exact-head proof on public
  GitHub PR #6** scene has no narration at the owner's request. Its live
  browser capture and evidence cards are visual-only; no narration was
  synthesized or borrowed to fill it. All other 10 scene windows have
  recorded narration.
- **Timing/processing:** leading/trailing silence was trimmed per clip;
  overlong pauses in four scenes were capped at 0.30 s and two clips were
  slightly tempo-adjusted (`Contract` 1.139×, `Pull the plug` 1.0225×) so each
  clip fits its scene window. Clips start 0.06 s after each scene cut, use
  8 ms edge fades, and the combined track was raised +6 dB with a limiter.
  Final track integrated loudness is about -18.1 LUFS, true peak -1.4 dBTP;
  muxed audio is AAC stereo 48 kHz. Full per-clip details are in
  `../evidence/demo-voiceover-v9.json`.
- **QC:** full `ffmpeg -v error -i ... -f null -` decode passed; `ffprobe`
  confirms 176.000 s, 5,280 video frames, H.264 video, AAC stereo 48 kHz
  audio, and expected hashes above. A decoded-audio check found active speech
  above -40 dB in all 10 intended scene windows; the intentional 1:44–2:04
  Exact-head proof window measured digital silence (-120 dB peak).

## Earlier v6 narrated demo (fallback / historical)

`docs/demo/nightshift-proof-demo.mp4` is the earlier **179.400 s** narrated
demo (1920×1080, 30 fps, H.264/AAC, gTTS narration + burned-in captions,
8,253,233 bytes, SHA-256
`8b1b51a757b32f784f24bfeb530b48da940e85667b3d976277331c9aaf6dfd00`). It shows
the earlier v6 run (historical fallback) and PR #4, the real headless Tirion dashboard
draft session, and the labeled crash harness; it is **not** the v9 cut and
should not be presented as showing v9. Its segment map and provenance are in
`docs/06_DEMO_AND_STORY.md`. It remains in the repo only as a previously
narrated historical fallback; it is **not** the submission video.

## After human upload

1. Upload `docs/demo/nightshift-proof-demo-v9-final.mp4` to YouTube
   (public/unlisted) or Loom; copy the URL into the hackathon submission and
   the human-facing submission docs.
2. Watch the uploaded video end-to-end logged out; confirm duration ≤ 3:00,
   audio is clear in the 10 narrated scenes, the intentional 1:44–2:04 silence
   is acceptable/disclosed, labels are legible, and no private data appears.
3. Update this file, `docs/SUBMISSION_PACKET.md`,
   `docs/FEEDBACK_FORM_RESPONSE.md`, `docs/SOCIAL_POSTS.md`,
   `docs/07_SUBMISSION_CHECKLIST.md`, and `README.md` with the public URL.
