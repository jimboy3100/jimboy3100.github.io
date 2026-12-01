# Expanding Land Multibox / native Full Map integration
Date: 2026-12-02. Candidate only, no production deployment.

## Two packages (use these instead of the incremental sequence)
| Repository | File | Tested baseline |
|---|---|---|
| Legend Mod (jimboy3100.github.io) | expanding-land-integration-client-2026-12-02.patch | 9331ae5028972c4190344ebdc65382a70cad7f22; also 3033719ac86a3af2a9b075d9ae6713f171ddb853 |
| LegendWorld | expanding-land-integration-server-2026-12-02.patch | 701f680b407e1c204f6299cab97cd5f299f15f6b |

The consolidated client patch combines seven incremental client patches (16 files, +1150/-146); server combines four incremental server patches (11 files, +268/-13 including five new files). Do not apply a consolidated package after its incremental patches have already been applied. For partial application or other baselines, inspect the existing diff and reconcile manually; never force apply or overwrite unrelated work.

## Verified exported patch hashes (SHA-256, LF bytes)
- Client (133474 bytes): E0420F79F9E69087E747A670E2B23CEBD5FE0F0E7F2798FDC4E2C5614A3F86B1
- Server (18737 bytes): 475560F1182358135704628428FC6D00FDE404EA593E52CF637EF16F4F7ABDA5

Use GitHub Raw download or git blob bytes; line ending conversions can change file hashes. The original consolidated diffs were reverse-checked and replayed with identical SHA-256. Updated server consolidation includes the two runtime fixes and passes reverse-check. Client also applied and re-exported identically on newer master 3033719ac. The original ten incremental patches applied in new isolated worktrees from pinned baselines; the fourth server runtime delta was subsequently applied and tested in the isolated server worktree. Server new file intent-to-add index entries were included in consolidated diff (after reverse, they appear as deletions until reapplied); they were not missing from the package.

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

Release gates: Linux full build; browser Legend Mod integration (actual spawn, switching/focus, 2/6 playing plus one passive, Full Map toggles); forced backpressure/refusal cases, dynamic border client correctness, EAT and death/respawn, legacy browser regression; actual browser frame CPU/GPU/GC and WebSocket metrics. Raw loopback protocol smoke tests now pass, not equivalent to browser gameplay. Compare feature off/on; preserve default 2 players and optional 3–6. Do not claim production readiness. See full handoff for design decisions, tests, historical caveats and benchmark methodology.

## Runtime update: 2026-12-02
Use the UPDATED server consolidated patch above. If you already applied the earlier three server patches or the first consolidated server version, apply only expanding-land-runtime-server-2026-12-02.patch (1003 bytes). No client changes.

- Windows startup failed with 0xC00000FD; GDB located the stack probe in net_run. Two fd_set arrays at capacity 163840 exceed the default 2 MiB stack. Move them to static scratch storage (simulation thread exclusively calls net_run); existing FD_ZERO and select logic unchanged; Linux epoll branch unaffected. Diagnostic relink with 8 MiB stack confirmed the issue, then normal stack build passed after source fix. Original baseline was not separately launched.
- Playing opcode 206 resync timed out: previous send_writer contents were retained when appending ClearAll. Reuse pkt_clear_all, which resets writer. Existing subsequent border/update and ownership behaviour unchanged. Real resync now receives ClearAll and same owned entity in fresh world; no forced backpressure test, border queue failure remains an audit item.
- Reproducible raw WebSocket smoke: node expanding-land-wire-smoke-2026-12-02.js ABSOLUTE_PATH_TO_SERVER_EXE (Node 22+). Repeat with LW_WIRE_TIER=3 (PowerShell: $env:LW_WIRE_TIER='3'). Runs localhost only, random free port, fresh temporary working/data directory, bots=0, ephemeral, one OpenMP thread, no admin/account secrets. Launches and terminates its own child, no production data. Windows child termination is not evidence of graceful server shutdown.
- Both default and fixed tier-3 smoke runs passed twice after the fixes, including final script with explicit tier-3 assertions. Legacy plain capability reply receives no identity/status messages; P1/P2 and six independent guest spawns with distinct raw IDs, same namespace, native admission before first world frame, status 1/2/5 or 1/2/4/5, active-player refusal, six continuing players after passive close, new passive baseline, playing 206 resync retains owned raw ID. Tier-3 first run 2048+1580 additions, 3628 tracked, 3594 food; repeat 2048+1519, 3567 tracked, 3533 food. Latest default baseline 423 tracked incl 413 food. No frame exceeded 2048 new IDs. Actual compressed/raw world records decoded; observed DELETE, zero EAT events. Raw clients are not the real LM browser parser/render loop; no live performance claims.
