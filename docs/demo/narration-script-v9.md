# NightShift Proof — v9 live-capture demo narration script and production record

**Final narrated video:** `docs/demo/nightshift-proof-demo-v9-final.mp4`
**Format:** 1920×1080, 30 fps, H.264 High, yuv420p, **176.0 s (2:56)**, 5,280 frames, AAC stereo 48 kHz
**Size / SHA-256 (final):** 28,085,656 bytes · `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`
**Silent source cut retained:** `docs/demo/nightshift-proof-demo-v9-silent.mp4` — 24,513,121 bytes, SHA-256 `fb9d1d608cbe36b7153606f300f88f101a7d9098c1c142bdcfa9d55e16438192`
**Qualifying run shown:** `night-20261222-sixhour-v9` on final production source `704af8f`; verified draft PR #6.
**Narration status:** the project owner recorded their own voice on a phone for **10 of 11 scenes**; source clips are in `docs/demo/recordings/` and processing/timing evidence is in `docs/evidence/demo-voiceover-v9.json`. **No synthetic or cloned TTS is used in the final cut.** The **1:44–2:04 Exact-head proof scene was intentionally left without narration** at the owner's request. The final file is rendered/decode-checked but **not yet uploaded** to YouTube/Loom.

> This cut mixes real live terminal/browser captures with concise evidence cards.
> No logs are fabricated, no production GitHub crash is claimed, and every
> accelerated replay or local test harness is labeled on screen. The live
> Tirion repair segment is a **separate scratch-repo demo**, clearly labeled as
> distinct from the v9 production run.

## Production record and how the narration was prepared

The owner read the timed script below as 10 separate phone recordings (mono
M4A, AAC 48 kHz), leaving the Exact-head proof paragraph unrecorded by choice.
Each clip was trimmed to speech, fit inside its scene window, and muxed over
the silent cut with the video stream copied. The final file keeps all 176.0 s
of visuals, including the 20 s silent visual segment at 1:44–2:04. Do not add
narrative claims for that silent segment that are not visible in its live
browser capture and evidence cards.

The owner-recorded source clips are:

| Scene window | Source clip |
| --- | --- |
| 0:00–0:06 | `docs/demo/recordings/Title.m4a` |
| 0:06–0:16 | `docs/demo/recordings/Problem.m4a` |
| 0:16–0:26 | `docs/demo/recordings/Contract.m4a` |
| 0:26–0:42 | `docs/demo/recordings/Qualifying run.m4a` |
| 0:42–1:03 | `docs/demo/recordings/Real role handoff.m4a` |
| 1:03–1:28 | `docs/demo/recordings/Tirion at work.m4a` |
| 1:28–1:44 | `docs/demo/recordings/Live verification.m4a` |
| 1:44–2:04 | *(intentionally no recording — Exact-head proof left silent)* |
| 2:04–2:24 | `docs/demo/recordings/Pull the plug.m4a` |
| 2:24–2:44 | `docs/demo/recordings/Morning report.m4a` |
| 2:44–2:56 | `docs/demo/recordings/Closing.m4a` |

Processing summary: leading/trailing silence trimmed; overlong pauses capped at
0.30 s in `Contract`, `Qualifying run`, `Real role handoff`, and `Pull the
plug`; `Contract` sped to 1.139× and `Pull the plug` to 1.0225× to fit; clips
placed 0.06 s after scene cuts with 8 ms edge fades; combined track raised
+6 dB with a limiter; 16-bit 48 kHz WAV muxed as AAC. Per-clip source hashes,
durations, and placement are recorded in `docs/evidence/demo-voiceover-v9.json`.

### Reproduce the mux/QC (for provenance)

```bash
ffmpeg -i docs/demo/nightshift-proof-demo-v9-silent.mp4 -i voice-track.wav \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -t 176.000 -movflags +faststart \
  docs/demo/nightshift-proof-demo-v9-final.mp4
```

Do **not** add `-shortest`: a shorter audio track must not truncate the closing
cards. Verify the final file is **≤ 3:00 (180 s)** and decodes cleanly:

```bash
ffprobe -v error -show_entries format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate \
  -of json docs/demo/nightshift-proof-demo-v9-final.mp4
ffmpeg -v error -i docs/demo/nightshift-proof-demo-v9-final.mp4 -f null -
sha256sum docs/demo/nightshift-proof-demo-v9-final.mp4
```

The final file has not been uploaded to YouTube or Loom. A human must upload
it, confirm the upload and audio playback end-to-end, and add the URL to the
submission form/materials.

## Timed script

### 0:00–0:06 — Title (6 s)
*Visual: NightShift Proof title; qualifying v9 run; final production source `704af8f`.*

NightShift Proof turns low-risk SonarQube findings into verified draft pull requests — with receipts.

### 0:06–0:16 — The problem (10 s)
*Visual: three failure modes — crash mid-publish, stale/mismatched proof, silent failures.*

Agents open pull requests while you sleep, but crashes duplicate work, stale checks point at the wrong commit, and timeouts hide failures. Autonomy needs a paper trail.

### 0:16–0:26 — The contract (10 s)
*Visual: Scout → Policy → Planner → Repair (Tirion) → Verify → Sonar gate → Publisher; policy allowlist; human boundary.*

One bounded loop: Scout, Policy, Planner, real Tirion worker, fresh-worktree verification, exact-head Sonar gate, draft-PR publisher. Everything else goes to a human. Nothing auto-merges.

### 0:26–0:42 — The qualifying v9 run (16 s)
*Visual: stats — 6 h 0 m 01 s unattended, 24 scans attempted / 19 completed / 5 transient SonarQube failures recovered, 359 heartbeats, 446 ledger events, 8 handoffs, 1 published draft PR #6, 18 `NEEDS_HUMAN`; timeline.*

This is the qualifying v9 run on final production source: six hours unattended, twenty-four scans, nineteen completed, five SonarQube timeouts later recovered. Three hundred fifty-nine heartbeats, four hundred forty-six ledger events, one verified draft PR, and eighteen items for a human.

### 0:42–1:03 — Real role handoffs from the v9 ledger (21 s)
*Visual: excerpted real `events.jsonl` lines — Scout → Policy → Planner → RepairSupervisor → Publisher; pending draft PR #6; publisher → verifier; three checks pass; SonarVerifier → Publisher gate OK at exact candidate SHA; finalization without merge; later `scan.failed` and `scan.completed` recovery lines.*

Real handoffs from the exported v9 ledger. Scout finds the allowed S7773 issue; Policy approves; Planner bounds the plan; Tirion produces an immutable candidate. Publisher opens pending draft PR six; three checks pass; the exact-head Sonar gate returns OK; the draft is finalized without merging. Later timeouts are logged and recovered — no restart.

### 1:03–1:28 — Tirion at work: live scratch repair + v9 production receipt (25 s)
*Visual: real PTY capture replayed at 1.5× — headless Tirion launches on the scratch repo, greps the S7773 call, edits `parseFloat` → `Number.parseFloat`, runs `node`, prints `OK 12.5`; right card shows the separate v9 production session (`sess_23e0302f241a077d`, `qwen/qwen4-35b-a3b`, 5 model steps, `sandbox_degraded: true`) and tool disclosure.*

A real headless Tirion session repairs S7773 in a scratch repo, replayed at one and a half times: it edits parseFloat to Number.parseFloat, runs Node, and prints OK 12.5. That scratch demo is separate from v9's production run, where Tirion finished in five steps on Qwen. Tirion also re-authored twenty-eight source files; tests and docs began in OpenCode — full disclosure in the README.

### 1:28–1:44 — Live verification (16 s)
*Visual: real PTY capture — `git show` final fix `704af8f`; `npm test` (77/77, replayed at 2.5×); `nightshift verify` returns `ok: true`, 446 ledger events, 3/3 artifacts, ledger head `f3f0309…`; `report` SHA-256 `e07d0bcd…`; `dashboard` output 13,810 bytes, SHA-256 `f1528916…`.*

Run the proof yourself. Real captured CLI output: seventy-seven tests pass, shown at two-and-a-half times speed; verify returns ok true with all three artifacts; the report regenerates byte-identically; and the dashboard hash matches the deployed page.

### 1:44–2:04 — Exact-head proof on public GitHub PR #6 (20 s) — **no narration by owner request**
*Visual: live headless-browser capture of public PR #6 (open draft, base `master`, unmerged): conversation shows the human-review body, executed checks, exact-head SonarQube evidence and trust boundary; Files changed shows the one-line `test/morgan.js` diff; Checks shows the green verify/check results. Right cards bind candidate SHA `f26256a3…`, fresh-worktree install/tests/lint PASSED, Sonar analysis `59e077d5-…` gate OK and target issue patched, target CI `Analyze (javascript)`, `verify`, `CodeQL` SUCCESS.*

*[Intentionally left without narration at the owner's request; the final cut is silent for this 20 s visual segment. The text below records the prepared script but was not recorded.]*

Evidence is pinned to one candidate commit. Three fresh-worktree checks pass: install, tests, and lint. SonarQube analysis matches the exact candidate SHA, gate OK, and the target issue is verified patched. Public GitHub PR number six is an open draft on base master, target CI green — unmerged, waiting for a human.

### 2:04–2:24 — Pull-the-plug test harness (20 s)
*Visual: persistent amber banner: **TEST HARNESS ONLY — file-backed fake GitHub, real child process, real SIGKILL, not production GitHub evidence**. Real PTY replay of `node scripts/demo-crash-recovery.mjs`: pending draft PR #1; real SIGKILL (`code=null`, `signal=SIGKILL`); Omega resumes from expired lease; same PR #1 reconciled; one create call; completed nodes not repeated; PASS. Callout cards before / SIGKILL / after.*

Now the pull-the-plug test — a labeled local harness with fake GitHub, not production evidence. A real child process opens one draft PR, then gets a real kill minus nine before its checkpoint is saved. Omega resumes from the expired lease and reconciles the same PR: one create call, no repeated nodes, zero duplicates.

### 2:24–2:44 — Morning report and hosted dashboard (20 s)
*Visual: live browser capture of `https://dontuknow.me/nightshift-proof/` scrolling the v9 evidence-only report; highlight cards — 1 verified draft PR, 18 need a human (15 rule-not-allowed, 3 already covered by open drafts #2/#3/#4), 5 scan failures recovered, `verify ok: true`; ends on coverage/limitations and reproduction/artifact-integrity notes.*

The morning report and dashboard come only from the curated v9 export. One verified draft PR; eighteen items that need a human; five scan failures logged and recovered. Verification passes all three artifacts, and the report regenerates byte-identically. This is a live capture of the hosted dashboard.

### 2:44–2:56 — Closing: the contract, kept (12 s)
*Visual: four contract cards; submission links to repository, draft PR #6, v9 run export, live dashboard; full disclosure pointer; no-autonomous-merge footer.*

Every claim ships with its receipts, or it does not ship. Draft pull requests only; humans merge. Evidence, links, disclosures, and limitations are in the repository and submission packet.

## On-screen accuracy notes for the narrator

- **Production vs scratch:** the live Tirion terminal segment is scratch session
  `sess_bb4e6113d15a62d9` on model
  `nvidia/nemotron-3.5-super-vl-120b-a12b` (27.5 s real, 3 requests, 2 tool
  calls, replayed at 1.5×). The v9 production repair was session
  `sess_23e0302f241a077d` on `qwen/qwen4-35b-a3b` (exit 0, 5 model steps,
  `sandbox_degraded: true`). Do not merge the two in the narration.
- **Replay timing:** `npm test` was captured live over 9.3 s and is replayed at
  2.5× in the 16 s verification scene; the other CLI commands are shown at
  captured timing. The Tirion scratch session is replayed at 1.5×. Command
  typing animation was added in the edit; output lines are real captured text.
- **Public GitHub proof:** PR #6 is an **open draft, unmerged**. Its base branch
  is `master` (the target repo has no claim to a `main` gate). Orchestrator
  `main` carries the delivered SonarQube gate evidence.
- **Crash segment:** `scripts/demo-crash-recovery.mjs` is a deterministic local
  harness with a file-backed fake GitHub. It uses a real child process and a
  real `SIGKILL`, then real Omega resume/reconciliation. It never touches
  production GitHub and is not offered as production run evidence.
- **No autonomous merge:** SonarQube quality gate, tests, and CI are evidence,
  not formal proof of correctness. AI usage and limitations are disclosed in
  `README.md`, `docs/SUBMISSION_PACKET.md`, and
  `docs/FEEDBACK_FORM_RESPONSE.md`.

## After the human upload

1. Add the public/unlisted YouTube or Loom URL to the submission form and
   `docs/SUBMISSION_PACKET.md` / checklist.
2. Watch the uploaded video end-to-end logged out; confirm duration ≤ 3:00,
   audio clear in the 10 narrated scenes, the intentional 1:44–2:04 silence
   acceptable/disclosed, labels legible, and no private data visible.
3. Update `docs/demo/README.md`, `docs/SUBMISSION_PACKET.md`,
   `docs/FEEDBACK_FORM_RESPONSE.md`, `docs/SOCIAL_POSTS.md`,
   `docs/07_SUBMISSION_CHECKLIST.md`, and `README.md` to point at the uploaded
   v9 final URL.
