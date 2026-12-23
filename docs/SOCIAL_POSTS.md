# Social post drafts (human posting required)

These drafts use only verified facts from qualifying run
`night-20261222-sixhour-v9` (v6 is retained only as historical fallback, not
as the submitted run).
Posting requires the human account holder on X and LinkedIn before the
hackathon deadline. The final v9 demo cut is
`docs/demo/nightshift-proof-demo-v9-final.mp4` (176.0 s; 28,085,656 bytes;
SHA-256 `38fb38da04fd3353cab9b60d3d30c26b1e6837f86fc7e462cf4151139760e6fc`);
it uses the project owner's recorded human narration for 10 of 11 scenes (no
synthetic/cloned TTS), with the 1:44–2:04 Exact-head proof scene intentionally
silent at owner request, and awaits a human YouTube/Loom upload. The earlier
narrated `docs/demo/nightshift-proof-demo.mp4` (179.4 s; shows the earlier v6
run and PR #4, disclosed as such) is historical fallback only and must not be
posted as the submission video. The
hosted morning dashboard is https://dontuknow.me/nightshift-proof/ (generated
from the curated v9 export). Add the uploaded v9 video URL to both posts before
publishing. Do not claim first place, guaranteed safety, formal correctness, or
exactly-once execution.

## X draft

> Night Shift: NightShift Proof turns @SonarSource findings into verified draft PRs via @FutureAGI_ Omega + headless Tirion.
>
> 6h: 24 scans, 1 verified draft PR (#6), 18 human-review. No auto-merge.
> Demo: [uploaded v9 demo URL]
> https://github.com/Puneethnitc/nightshift-proof @WeMakeDevs

Character check before posting: X counts each URL as 23 characters regardless of
actual length; with the demo URL placeholder replaced by a real URL (23-count)
and the repo URL counted as 23, this draft is **261 characters** (≤280). If X's
composer reports it over the limit after adding the real URL, trim wording
while keeping `@SonarSource`, `@FutureAGI_`, `@WeMakeDevs`, "Night Shift",
"24 scans", "1 verified draft PR (#6)", and "No auto-merge".

## LinkedIn draft

> For the WeMakeDevs Night Shift hackathon, we built **NightShift Proof**:
> autonomous repository maintenance with receipts.
>
> Real SonarQube Cloud findings are filtered by a narrow policy, repaired by a
> supervised headless **Tirion** worker, independently checked in a fresh
> worktree, gated on exact-head SonarQube analysis, and opened only as a draft
> PR. **Omega** provides the workflow runtime, role boundaries, durable
> checkpoints, and reconciliation. No autonomous merge or direct base push.
>
> Our qualifying six-hour run (`night-20261222-sixhour-v9`, on final
> production source `704af8f`) completed naturally from 06:43:45Z to 12:43:46Z
> on Dec 22: 24 scans (19 completed, 5 transient SonarQube timeouts/fetch
> failures that recovered), 359 heartbeats, 446 ledger events, 1 verified
> draft PR (#6), and 18 items needing a human. Ledger verification passed 3/3
> artifacts. Earlier v4/v5/v7/v8 attempts are disclosed as non-qualifying; v6
> is retained only as historical fallback.
>
> The 176-second v9 live-capture demo cut (owner-recorded human narration for
> 10 of 11 scenes, with the 1:44–2:04 Exact-head proof scene intentionally
> silent; awaiting upload) shows the run, a real headless Tirion repair, live
> verification and public PR #6 proof, the hosted morning dashboard, and a
> clearly labeled crash-recovery test harness (fake GitHub, real SIGKILL/resume)
> with one PR before and the same PR after, no duplicate. Demo: [uploaded v9 demo URL]
> Morning dashboard: https://dontuknow.me/nightshift-proof/
>
> Repo: https://github.com/Puneethnitc/nightshift-proof
> Draft PR: https://github.com/Puneethnitc/nightshift-target-morgan/pull/6
> Run export: https://github.com/Puneethnitc/nightshift-proof/tree/main/runs/night-20261222-sixhour-v9
>
> Thanks to Sonar, Future AGI, and WeMakeDevs for the hackathon.
>
> #NightShift #SonarQube #Omega #Tirion

## After posting

Copy both public post URLs into the submission form and save the confirmation.
