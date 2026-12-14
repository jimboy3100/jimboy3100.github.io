# Legend Mod benchmarks

`developers/bench/` holds the plain-Node timing benches of the multibox / Full Map paths and a PixiJS
prototype. The dense-scene jelly benchmark `bench-dense.js` is a release-only test of `developers/tests/`,
described in the [tests README](../tests/README.md). No benchmark runs for each
change ([AGENTS.md](../../AGENTS.md#verification)): run one when a change is meant to alter its numbers, and
before a release. Each `.js` here is generated from the `.ts` next to it (`node developers/tools/build-node-typescript.js --write`).

| Script | Measures | Needs | Usage |
| --- | --- | --- | --- |
| `mbframe.js` | the start of a frame with several connections (moveCell, sortCells, the hide step) | Node | [tests README](../tests/README.md#frame-start-with-several-connections-multibox--full-map) |
| `netbench.js` | the main-thread cost of each connection role's world updates | Node | [tests README](../tests/README.md#connection-role-baseline) |
| `calibbench.js` | how the Full Map tiles' food calibration checks fall into frames | Node | its header: `node developers/bench/calibbench.js [--spect FILE] [--secs N] [--runs N]` |
| `perf-budget.js`, `perf-budgets.json` | the budgets of `mbframe.js --check` and `netbench.js --check` | Node | [tests README](../tests/README.md#frame-start-with-several-connections-multibox--full-map) |
| `pixi-mesh.js`, `pixi-mesh-page.js` | the game's jelly pack against a PixiJS custom mesh (prototype, not part of the game) | headless Chrome | [tests README](../tests/README.md#pixijs-custom-mesh-comparison-benchmark-prototype-not-part-of-the-game) |
| `musicfx.js`, `musicfx-results.json` | Music FX (#243) end to end: Full Map and 6-player Multibox off / on / on / off, teardown, Director receive, phone layout; the station is a local stand-in (a synthesised WAV) | headless Chrome | its header: `node developers/bench/musicfx.js [--label NAME] [--out FILE] [--quick]`; [below](#music-fx-end-to-end-243-mfx-r05) |

## Comparing with an older version (the virtual monolith paths)

Tests and benches name the engine by its old one-file paths, for example `ogario/ogario.v4.js` and
`ogario/spect.js`. Those files no longer exist: `developers/tests/lib/source-paths.ts` (`readSource`,
`resolvePath`) maps the names to the current tree.

- `ogario/ogario.v4.js` (and `LMexpress/engine/ogario.v4.js`, which is now only the loader) reads as the
  engine core rebuilt into one text from the core modules that loader lists (`LMexpress/engine/core/`),
  so a test can cut a function out of it or run the whole core in one scope.
- `ogario/spect.js` (and `LMexpress/engine/spect.js`) reads as the Spect unit: `spect.js` with the
  `LMexpress/engine/spect/*.js` scripts that `play.html` loads around it.
- `ogario/ogario.v4.master.js` reads as the modules its loader lists, and `LMexpress/LMexpress.js` (also
  `lm_extended_ui.js`, `skinsAndDeals.js`) as the feature modules (`LMexpress/modules/`) its loaders list.
- The other old paths (`ogario/*.js`, `ogario/modules/*`, `extras/*`, `css/*`, ...) resolve to their file
  under `LMexpress/` (`LEGACY_MAP` and `resolvePath`).

The options that take another version of the engine read through `readSource` too: `--src` and `--spect`
of `mbframe.js` and `bench-dense.js` (with `--qt` for `wasm_quadtree.js`), `--spect` of
`calibbench.js`, the first argument of `malformed.js` and its `--old`.
A virtual path gives the current tree; any other file is read as it is, so it must hold the whole engine
(or the whole Spect unit) in one file. The engine was split into core modules at d5dc7a474, so
`git show <commit>:LMexpress/engine/ogario.v4.js` (`ogario/ogario.v4.js` before the move into `LMexpress/`
at 0d53d0c86) gives a whole engine only for older commits. For a later commit, write the virtual files with
that commit's own `source-paths.js` (present from a5da14d8f on):

```
git worktree add --detach ../lm-old <commit>
node -e "const s = require('../lm-old/developers/tests/lib/source-paths.js'), fs = require('fs'); fs.writeFileSync('old.js', s.readSource('ogario/ogario.v4.js')); fs.writeFileSync('old-spect.js', s.readSource('ogario/spect.js'))"
node developers/bench/mbframe.js --src old.js --spect old-spect.js
git worktree remove ../lm-old
```

The whole-client driver `developers/tests/lib/bench-client.js` (headless Chrome) takes `--repo DIR` instead:
it serves another checkout, such as that worktree.

## Measurement protocol (issue 115)

### When to measure (owner decision 2026-12-07)

- **Only speed changes on a hot path need an A/B.** A hot path runs per frame or per packet: renderer,
  world update, multibox hide step, protocol decode. Only a change made there to gain speed needs one.
- **Everything else ships on the AGENTS.md Verification steps.** That covers bug fixes, features,
  cleanups, types, docs, boot order and diagnostics: build, type check and 1-3 node tests, no A/B.
- **Measure once per batch.** One A,B,B,A of the base against the integrated branch decides a lane's
  speed changes together. Single commits are measured only to find the one behind a regression the batch
  run showed.
- **Two pairs per decision.** Run again only when a run is spoiled (see below). A spoiled run is repeated,
  never judged.
- **The owner may postpone measuring.** Speed-only changes then wait in their branch, and everything
  else ships.

### How

How a performance change is measured before it is kept. One candidate change at a time, against the
base it starts from, on an idle machine; numbers taken while other headless Chrome tests or builds run
are recorded, but a verdict waits for an idle rerun.

The automated core, each with a fixed list of scenes:

```
node developers/bench/netbench.js --check
node developers/bench/mbframe.js --check
```

The whole client: `node developers/tests/lib/bench-client.js --repo <checkout> --preset protocol --repeat 3`
with `--query renderer=pixi` or `--query renderer=canvas` (`--compare LABEL`: against an earlier run).
`<base>` and `<candidate>` are two checkouts (`git worktree add --detach`), both served by the same
driver, so both sides are measured by the same code. The second run of two is often faster (up to 2x on a
shared machine, see the B6a measurement below), so alternate which side runs first. PixiJS
WebGL2 (`pixi`) and the PixiJS canvas backend (`pixi-canvas`, `?renderer=canvas`) are separate runs and
never compared with each other.

A/B of two settings in one checkout (#225 3G): `--ab '{"cellPhysicsMode":"classic"}|{"cellPhysicsMode":"jelly"}'
--rounds 3` runs the scenes as separate runs in the order A B, B A, A B (each a new Chrome with the same
options) and writes `bench-<label>-ab.json` / `.md`: per scene and variant the median and spread (min..max)
of FPS, frame p50 / p95 / p99 and render p50 of the valid runs, and the median delta B - A. Runs whose
backend, GPU, canvas, DPR, vsync, Chrome or PixiJS renderer differ are INCOMPARABLE (no verdict, exit 4); a
backend asked for and not drawn here (no WebGPU adapter, no WebGL) is NOT RUN (nothing compared). The
optional graphics (Jelly / Liquid: `cellPhysicsMode`, accessories: `accessoryPhysics`, Legend 3D:
`graphics3d`, Dying Light: `dyingLight`) are measured this way on the same scenes. A scene whose `--eval`
returns an lm-profile capture (`clientProfiler.capture.snapshot()`) with `comparable: false` is not valid.
`--profile` (a CDP CPU profile around the measured repeats) makes a diagnostic run: `meta.instrumented`
lists `cdp-cpu-profile`, the report says so, and `--ab` refuses it (`--alloc-profile` samples a separate
frozen window after the measured repeats and is not listed).

The `protocol` preset (`lib/bench-scene.js` `matrix('protocol')`): one, two and three connections
(`b100-f2000-s1`, `b1000-f10000-s1`, `b1000-f10000-s2`, `b1000-f10000-s3`), the crowd, Full Map with 16
tiles and alone (`b400-f10000-s16-fullmap-ids`, `b400-f10000-s1-fullmap-ids`), a 6-unit multibox
(`b1000-f10000-s6`) and skin churn (`b150-f2000-s1-bots0.004`). The `teams` preset (#142): the 1p scenes
in Teams with a 3-team pie redrawn every 2 s, as opcode 50 does (`b100-f2000-s1-teams`,
`b1000-f10000-s1-teams`); the other presets never set Teams. The `shadowzoom` preset (#142): the 1p
scenes with classic cells and cell shadows on while the zoom eases 5 % around the fixed one every 6 s
(`b100-f2000-s1-nojelly-shadowzoom`, `b1000-f10000-s1-nojelly-shadowzoom`), for the virus shadow pictures. Settings variants are runs, not
scenes: Dying Light `--settings '{"dyingLight":true}'`, quality keys through `--settings`. Rotate Map,
Practice, Replay, split-heavy play and multibox with Full Map need mode hooks the seeded bench does not
have: record them NOT RUN with that reason.

What the numbers are:
- frame ms are RAF callback intervals (frame-begin times), not presentation intervals; when a frame
  reached the display is UNKNOWN. `--raw-intervals` keeps every interval (`rafIntervalsMs`).
- unthrottled headless runs have no display rate; headless `--vsync` is Chrome's virtual frame clock,
  not a display, and is labelled so, never as 60 Hz display data.
- unthrottled frames also lose Chrome's GPU backpressure, so a scene paces them itself
  (`lib/bench-scene.js` `gpuPacer`): a frame is drawn only while fewer than `meta.gpuInFlight` (6) earlier
  frames are unfinished on the GPU; a tick it skips is no frame (`present.gpuPaced` counts them). Without
  it a GPU-bound scene (the b500 crowds on an integrated GPU: ~4 ms CPU, ~20 ms GPU per frame) queued
  seconds of GPU work, was reported at the rate the CPU queued frames (62-232 FPS for ~55 drawn), and on
  Windows ended in GPU timeouts (TDR): Chrome's GPU process exits and every WebGL context is lost, which
  failed the dense capture with "PixiJS present but inactive". CPU-bound scenes draw every tick as
  before; GPU-bound scenes of runs without `meta.gpuInFlight` are not comparable with later ones. The dense
  capture and the page shot hold the frames until the GPU has finished (`frameHold`, `gpuCaughtUp`).
- byte counters (uploads, slot and texture bytes) are payload estimates, not VRAM.
- `meta` records the declared display rate (`--refresh-hz N`, else unknown), PixiJS version and
  renderer, CPU threads and memory: information, not part of the same-machine check.

A row is INVALID (kept in the report and the JSON, left out of the means) when: the live profiler was
on (`clientProfiler` HUD, network capture or a GPU capture, capturing or draining: the bench's own stage
timing and the profiler histograms never measure together, and timer queries change the workload), a
capture was made between the reads before and after the scene (the role timing or GPU epoch moved:
`between`), the profiler state could not be read (`unavailable`, never taken as off; #229 PROF-A04), a present failed, the backend is not the one asked for (a fallback), fewer
sockets were made than asked for or the world size differs (workload mismatch), or the page or packets
had errors. INCOMPARABLE: GPU, WebGPU adapter, anti-aliasing, browser major, canvas, DPR, vsync or schema
differ between the runs. Invalidating a window when the tab was hidden and resumed, a replay seek or a
mode or settings change belongs to the profiler's capture epoch, which does not exist yet: until then
such windows are UNKNOWN, not VALID.

Real displays: 60, 120, 144 and 240 Hz are required where the hardware exists, 165 Hz is optional. A
capture is a 30-60 s play session in a visible window (`node developers/tests/lib/bench-client.js
--visible`, which writes no bench record) with `clientProfiler.net.start()`, `report()` and `stop()` in
the console (or `clientProfiler.capture.start({ ms: 60000 })` and `capture.snapshot()`: the versioned
report, which lists what made the capture incomparable: a hidden page, a Replay hold, a focus switch, a
renderer, size or workload change), labelled with the display's rate. A rate without hardware is recorded NOT RUN, never
simulated. The frame budgets 16.67 / 8.33 / 6.94 / 6.06 / 4.17 ms (60 / 120 / 144 / 165 / 240 Hz) are
budgets, not FPS claims.

## Measurements

Dated results kept for reference. They were taken on one machine and are not baselines: the gates read
`perf-budgets.json`.

### Music FX end to end (#243 MFX-R05)

`musicfx-results.json`: one run of `node developers/bench/musicfx.js` on 2026-12-14 at bf8916cd1 (Chrome 158
headless, PixiJS WebGL2, unthrottled frames, 1600x900 at DPR 1; i7-11800H, Windows 11; not an idle machine:
other Chrome windows were open). Warm 2 s, measured 6 s per run, runs off, on, on, off; medians of the two
runs of each side, frame ms (RAF intervals) and the heap after a forced collection:

| scene | frames per run | off p50 / p95 / p99 / max | on p50 / p95 / p99 / max | settled heap MB off / on | Music FX draw p50 / p95 / max |
|---|---|---|---|---|---|
| b400-f10000-s16-fullmap-ids | 641-663 | 9.15 / 11.54 / 13.58 / 20.55 | 9.33 / 11.25 / 12.43 / 19.40 | 44.93 / 45.43 | 0.1 / 0.2 / 0.5 ms, 26 points |
| b1000-f10000-s6 | 105-112 | 55.40 / 69.65 / 70.92 / 71.60 | 54.60 / 69.71 / 70.54 / 70.80 | 99.04 / 99.18 | 0.1-0.2 / 0.3 / 0.6 ms, 66-138 points |

The differences are inside the spread of the runs of one side (the settled heap of the four Full Map runs in order: 43.96,
45.18, 45.68, 45.90 MB; of the Multibox runs: 98.86, 99.13, 99.23, 99.22 MB). The phase-1 proof of concept (a separate PixiJS page with the live station) is superseded by
this driver, which runs the real client and never reaches the station.

### PixiJS canvas backend against direct Canvas2D (#74 B6a)

Measured before #74 R, when `?renderer=canvas` was still the direct Canvas2D page (now it is the PixiJS
canvas backend, so this comparison can no longer be run from the working tree).

Measured 2026-12-05 on 4d46ca903 plus the B6a change (Chrome 158, headless, `--disable-webgl`, 1600x900 at
DPR 1, a shared Windows machine under other load). Four compare runs, two in each order: whichever backend ran second was faster by up to 2x, so the ratio is the geometric mean of the four
per-run ratios of frame p95 (pixi-canvas / canvas). Pass condition (D3): p95 at most 1.10x and the world
frame at most 2 apart. Every run: backend `pixi-canvas` / `canvas2d`, every frame `off`, 0 failed presents.
The compare table marks the rows INVALID only because Chrome without WebGL logs `WebGL2 unavailable`
(a page error) for both backends.

| scene | frame p95 ms pixi-canvas / canvas | p95 ratio | p99 ratio | per-run p95 ratios | frame diff max |
|---|---|---|---|---|---|
| b100-f2000-s1 | 49.9 / 50.2 | 0.99 | 1.02 | 1.24 0.93 1.14 0.74 | 0 |
| b1000-f10000-s2 | 209.4 / 215.8 | 0.97 | 0.97 | 1.14 1.01 1.10 0.70 | 0 |
| b400-f10000-s16-fullmap-ids | 46.7 / 44.2 | 1.06 | 1.01 | 1.04 0.99 1.22 0.98 | 0 |
| b150-f2000-s1-bots0.004 (skins, labels) | 88.9 / 118.2 | 0.75 | 0.77 | 0.75 0.88 0.99 0.49 | 0 |
| phone 915x412 DPR 2, b100-f2000-s1 (one run, canvas first) | 37.9 / 37.2 | 1.02 | 1.11 | 1.02 | |
| phone 915x412 DPR 2, b1000-f10000-s2 (one run, canvas first) | 172.0 / 165.9 | 1.04 | 1.00 | 1.04 | |

The spike passes: the canvas backend is PixiJS's CanvasRenderer showing the Canvas2D frame as the bridge
sprite ([render README](../../LMexpress/engine/core/render/README.md), PixiJS). Its render p50 (renderFrame
plus present) is higher, 19-246 ms against 4-39 ms, because the bridge `drawImage` flushes the commands
recorded on `#canvas` inside the present; with direct Canvas2D the browser rasterises them after the task,
so frame time does not grow. Anti-aliasing does not apply to Canvas2D and was not varied. Single runs on
this machine spread from 0.49x to 1.24x: measure again on an idle machine before using these numbers for
anything finer than the 10% gate.

Re-checked 2026-12-05 on 2cb5e8c8d (same machine and flags, `--repeat 3`, one run in each order) with
b100-f2000-s1 and b150-f2000-s1-bots0.004: frame p95 pixi-canvas / canvas 52.98 / 54.02 and 72.64 / 71.16 ms
(ratio 1.00), 118.9 / 111.57 and 144.7 / 138.42 ms (ratio 1.06, not the 0.75 above: that one was noise);
the captured world frames (`legendmod-pixi` against `#canvas`, each over the background canvas) are
identical (max difference 0). The gate still passes, with less margin in the skins-and-labels scene.
