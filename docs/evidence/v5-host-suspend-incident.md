# v5 host-suspend incident (non-qualifying run)

Run `night-20261220-sixhour-v5` **completed**, but it is **not** claimed as the
uninterrupted, zero-intervention qualifying six-hour run. It is retained as
real supplementary evidence: a real headless Tirion repair that produced draft
PR #3, plus an honest record of a host suspend and safe resume.

## Run facts

| Field | Value |
| --- | --- |
| Started | `2026-12-20T18:00:26.714Z` |
| Natural completion | `2026-12-21T07:45:42.555Z` |
| Monotonic elapsed | `21600003 ms` (6h) |
| Wall elapsed | 13h 45m 15.841s |
| Status | `COMPLETED` |
| Scans | 25 attempted; 24 completed; 1 failed |
| Verified draft PRs | 1 ([PR #3](https://github.com/Puneethnitc/nightshift-target-morgan/pull/3)) |
| Work items | 1 PUBLISHED, 15 NEEDS_HUMAN (`RULE_NOT_ALLOWED`), 1 NEEDS_HUMAN (`EXCLUDED_ALREADY_PUBLISHED`, PR #2), 2 SKIPPED (`NEW_PR_BUDGET_REACHED (1)`) |
| Heartbeats | 359 |
| `verify` | ok: 450 ledger events, 3/3 PROCESS artifacts, ledger head `7a736e1e6f6e296da6cd5be0827c0b4f4b9479e83c70da8b06e72b92b6f3f960` |

## What interrupted the wall-clock window

- **Suspend:** `2026-12-20T22:11:00Z` (03:41 IST). `systemd-logind` logged
  `The system will suspend now!`; the kernel logged `PM: suspend entry (s2idle)`.
- **Resume:** `2026-12-21T05:56:26Z` (11:26 IST). The kernel logged
  `PM: suspend exit`; `systemd-logind` logged `Operation 'suspend' finished.`
- **Cause:** GNOME automatic suspend after 2 hours idle on battery:
  `org.gnome.settings-daemon.plugins.power sleep-inactive-battery-timeout=7200`
  and `sleep-inactive-battery-type='suspend'`. This was **not** a lid-close
  event; the boot journal contained no lid-close/lid-open messages.
- The Node process (PID `35261`) survived the suspend and was never restarted.
  The watch uses a monotonic deadline, so the suspend paused the clock: the run
  still received 6 hours of active runtime (`monotonicElapsedMs: 21600003`),
  while wall time stretched to 13h 45m.
- Heartbeats show the gap honestly: last pre-suspend heartbeat at
  `2026-12-20T22:10:27.997Z`, first post-resume heartbeat at
  `2026-12-21T05:56:43.766Z`.
- Scan 18 failed immediately after resume at `2026-12-21T05:56:26.129Z` with
  `SonarQube request failed: fetch failed` because networking had not yet
  returned. Scan 19 at `06:11:27.070Z` and scans 20–25 then succeeded.

## Evidence locations

- Exported run (public-safe): `runs/night-20261220-sixhour-v5/`
  (`report.md`, `summary.json`, `watch.json`, `events.jsonl`, `run.json`,
  `export-manifest.json`).
- PR #3 curated evidence: `docs/evidence/pr3-verification.json`,
  `docs/evidence/pr3-tirion-result.json`, `docs/evidence/pr3-candidate.patch`.
- Sanitized journal excerpts used above:
  - `systemd-logind`: `The system will suspend now!` at `03:40:59+05:30`;
    `Operation 'suspend' finished.` at `11:26:28+05:30`.
  - kernel: `PM: suspend entry (s2idle)` at `03:41:01+05:30`;
    `PM: suspend exit` at `11:26:26+05:30`.

## Qualification decision

Because the host was suspended for 7h 45m, v5 was **not continuous or
uninterrupted**. It is not presented as the qualifying six-hour run. A fresh
uninterrupted run is required for that claim. To avoid duplicating PR #3, the
v6 policy excludes issue `AaKJ47iBvqd8CN3Eg_tF` as already covered by open draft
PR #3 (in addition to `_tE` covered by PR #2). For the v6 attempt GNOME
automatic suspend was disabled (`sleep-inactive-ac-type` and
`sleep-inactive-battery-type` set to `nothing`), the charger was connected,
and the lid was kept open.
