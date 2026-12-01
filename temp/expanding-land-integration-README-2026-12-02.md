# Expanding Land Multibox / native Full Map integration
Date: 2026-12-02. Candidate only, no production deployment.

## Two packages (use these instead of the incremental sequence)
| Repository | File | Tested baseline |
|---|---|---|
| Legend Mod (jimboy3100.github.io) | expanding-land-integration-client-2026-12-02.patch | 9331ae5028972c4190344ebdc65382a70cad7f22; also 3033719ac86a3af2a9b075d9ae6713f171ddb853 |
| LegendWorld | expanding-land-integration-server-2026-12-02.patch | 701f680b407e1c204f6299cab97cd5f299f15f6b |

The consolidated client patch combines seven incremental client patches (16 files, +1150/-146); server combines three incremental server patches (10 files, +262/-5 including five new files). Do not apply a consolidated package after its incremental patches have already been applied. For partial application or other baselines, inspect the existing diff and reconcile manually; never force apply or overwrite unrelated work.

## Verified exported patch hashes (SHA-256, LF bytes)
- Client (133474 bytes): E0420F79F9E69087E747A670E2B23CEBD5FE0F0E7F2798FDC4E2C5614A3F86B1
- Server (17843 bytes): DCEBC2AA2B2FFC573ADD48F50CDB04699BE5400F200DDBA4F795655D5B148021

Use GitHub Raw download or git blob bytes; line ending conversions can change file hashes. Each consolidated diff was reverse-checked and replayed, then exported again with identical SHA-256. Client also applied and re-exported identically on newer master 3033719ac. All ten incremental patches applied in new isolated worktrees from pinned baselines. Server new file intent-to-add index entries were included in consolidated diff (after reverse, they appear as deletions until reapplied); they were not missing from the package.

## Apply (separate clean candidate branches or detached worktrees)
Obtain these two patch files from the handoff branch temp/ folder, keeping them outside the target working trees. Verify baseline and clean status first. For example, in each corresponding repo:

```sh
git status --short
git rev-parse HEAD
git apply --check /path/to/expanding-land-integration-client-2026-12-02.patch
git apply /path/to/expanding-land-integration-client-2026-12-02.patch
git diff --check
git status --short
```

In LegendWorld substitute the server patch filename. New C headers and tests are untracked after a normal git apply; include them in the candidate commit. For already applied patch use git apply --reverse --check as a diagnostic only, never reverse production blindly. Keep master and live deployment untouched.

## Verification actually performed from clean integration candidates
Client on 3033719ac, Node v22.16.0:
```sh
node developers/tests/malformed.js
node developers/tests/timealive.js
node developers/tests/profiles.js
node developers/tests/mbtwin.js
node developers/tests/fullmapfood.js
node developers/tests/ingamespect.js
node developers/tests/mbdeath.js
node developers/tests/spectcoords.js
node developers/tools/typecheck.js
```
Eight suites passed on first integrated run; strict 203 files zero errors, TS 5.4.5; earlier isolated coordinate timing failure is not proof of deterministic stability. 127 cumulative focused checks from stages (not a count of all assertions in the suites). Optional benchmarks LM_BENCH_INDEXED, LM_BENCH_GENERAL, LM_BENCH_GRID remain off by default. Existing synthetic benchmark results in full handoff are not integrated live FPS data.

Server from 701f680: clean CMake Windows Release / MinGW GCC 15.2.0, OpenMP 4.5 full build and link PASS. Four focused C tests passed: world identity, World Spectate status, exact spectator tracking, cell ID exhaustion (linked actual Release objects except main.c with assertions enabled in test TU). Linux build not performed; WSL Ubuntu on this device lacks compiler/build tooling. Do not install system tools or deploy without separate authorization. 

## Activation and acceptance
Native World Spectate remains disabled by default. For authorized isolated runtime testing, window._lmNativeWorldEnabled = true must be configured before opening main and secondary sockets; optional window._lmElExactIdentityEnabled = true permits identity proof without native Full Map. Ensure matching server candidate is running first. These are experimental flags, not new production settings. Do not activate production or bypass licence/room/capacity policies. Native status 5 is selected interest-set completion, never universal absence authority. Main and all playing peers require matching current proof. Server will terminate orderly at ID exhaustion rather than reuse IDs; real supervisor restart is untested.

Release gates: Linux full build; isolated wire integration (ordered READY/ADMITTED/world/BASELINE and identity, refusal/backpressure); first actual spawn, switching/focus and 2/6 playing plus one passive; dynamic borders, food and EAT/DELETE, death/respawn, reconnect, Full Map toggles, legacy client regression; actual browser frame CPU/GPU/GC and WebSocket metrics. Compare feature off/on; preserve default 2 players and optional 3–6. Do not claim production readiness. See full handoff for design decisions, tests, historical caveats and benchmark methodology.
