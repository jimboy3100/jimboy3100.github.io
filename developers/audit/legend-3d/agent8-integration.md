# #252 integration and independent verification matrix

Snapshot: 2026-12-14. Baseline master: b3ff748ecda62ce932717ed43cac53f1ead4eb7d. Shared development branch: legend-3d. Coordination: issue comments 7697096070 and 7697231141. Reviewed discussion through 7697432019. This report is an intermediate audit, not a release approval.

## Baseline measurements and actual PixiJS captures

Clean detached worktree on the authorized Windows PC at `C:\Github_repos\lm-folders-to-be-merged\legend-3d-agent8-baseline-b3ff748`. Existing `node developers/tests/glbatch.js --self-test` completed exit 0. No production source changed.

Actual whole-client offline fixtures: `developers/tests/lib/bench-client.js`, protocol preset, scenes b100-f2000-s1,b1000-f10000-s1; renderer=pixi, 1000 ms warmup, 2000 ms measure, repeat 1, no GC timing, graphics3d false then true. Mode diagnostics read at end of scene. PixiJS 8.23.0, Chrome 158.0.8127.108, ANGLE Intel UHD Graphics 0x00009A60 D3D11, 1600x900, DPR 1, zoom .4, AA on, unthrottled, GPU in-flight cap 6, 16 logical cores and 32 GB RAM. Both runs completed; offline guard recorded no non-local socket connections. Native Pixi draw share 1 in both runs. Two short sequential runs on shared hardware, not repeated interleaved measurements.

| Scene | Mode | FPS | Frame p50 / p95 / p99 ms | Render CPU p50 / p95 ms | Heap after GC MB |
|---|---|---:|---|---|---:|
| 100 bodies, 2000 pellets | Classic | 116.22 | 6.50 / 23.94 / 30.87 | 3.70 / 5.54 | 21.88 |
| same | existing 3D | 108.97 | 7.20 / 24.73 / 29.28 | 4.40 / 6.60 | 21.84 |
| 1000 bodies, 10000 pellets | Classic | 30.32 | 30.40 / 51.40 / 58.32 | 26.80 / 36.90 | 40.37 |
| same | existing 3D | 25.21 | 40.70 / 52.30 / 74.85 | 33.70 / 37.95 | 40.69 |

Existing 3D vs Classic median frame-time delta: +10.77% small, +33.88% dense. This is NOT the issue's enhanced-vs-existing-3D acceptance gate. GPU per-frame timings, GPU memory, alloc/stall/decoder/context-recovery and mobile measurements are pending; GPU catch-up times are not GPU frame times. Heap figures are snapshots, not leak tests. Full raw JSON/markdown and dense/page screenshots remain in the worktree under developers/tests/out/bench-252-agent8-baseline-classic and -3d (JSON and MD beside directories). Actual small-scene world PNGs below are from those same runs, unmodified and inspected. Offline fixtures use colored cells, not every skin/material.

- [Classic world capture](baseline/classic-b100-f2000.png)
- [Existing 3D world capture](baseline/existing-3d-b100-f2000.png)

## Shared acceptance gates

| Gate | Owner | Current status | Remaining proof |
|---|---|---|---|
| A1 Single global preference, no Classic or gameplay regression | 8 | Existing mode verified on baseline; enhancement not integrated | same-scene Classic byte/pixel parity, gameplay/control/state invariants, fallback tests on integrated head |
| A2 Stable varied player skin orientation and lifecycle | 1 + 8 | Existing identity init and forced-upright animation observed; enhanced source not yet reviewed | stable life seeds, split/merge/pool/reconnect/replay/Rotate Map/duplicates, native/GIF/video, alpha and labels |
| A3 Volumetric viruses, regular/jelly/custom | 2 + 7 + 8 | Isolated cone reference independently checked, not production | real Pixi AA/stroke/size/count/glow/texture, jelly material tag, occlusion and GPU budget |
| A4 Every world entity/pass treated or justified | 3/4/5/7 + 8 | Source candidates partial | entity table below, no omitted path or invented observation |
| A5 Coherent light/contact/border/terrain/overlap/aim | 4/5/6/7 + 8 | Mathematical projection verified; shadow/lighting staged | actual integrated world images and ordering, cursor accuracy, documented overhead limit |
| A6 Mode/device/skin compatibility | All + 8 | baseline desktop fixture only | complete matrix below, screenshots multiple zooms with actual skins, viruses, terrain, ejected mass and FX |
| A7 Measured cost, coherent degradation and resource ownership | 8 | preliminary Classic/existing-3D data only | interleaved enhanced/existing/Classic, GPU/CPU quantiles, resource/decoder/cleanup and fallback |
| A8 Integrated build and independent review | 8 | baseline self-test passed | review all remaining patches, build generated outputs and knowledge, strict checks and integrated tests |

## Source handoffs reviewed

- Agent 6: 545f51a285fc0a0ba771caf3230ad6b711b3d8a8. Independently executed the exact projection reference with type annotations mechanically removed (not repository compiler): 36,872 checks, 16,200 cases; max world error 1.4552e-11, max screen error 7.276e-12 CSS px. Ground aim on the projected centre of a raised radius-500 sphere misses its ground centre by 181.985 units at 20 degrees, 500 at 45, 714.074 at 55. Retain overhead for gameplay. No angled camera implementation approved; do not silently snap to visible bodies or modify rules to conceal error.
- Agent 2: 77b3d2d3be553de50633a65bb56e15541901d4f8 and 02d0c5fc20b825591ee57e497b0237f054e82079. Independently executed CPU cone reference with types mechanically removed: 72,000 rays, 40 models, 0 mismatches, 9,066 visible spike wins. Agent 2 reports standalone GLES3 visual/compile evidence and software timing (50 radius-40 viruses 21.02 -> 47.97 ms; 100 radius-70 viruses 98.08 -> 258.13 ms). Not hardware PixiJS results. Do not admit expensive detailed path without measured hardware A/B; evaluate pooled instanced mesh or lower-cost impostor. Preserve the reference as correctness oracle. Fix detached stroke and coverage AA, confirm material tag and spike controls before integration.
- Agent 3: 8f43d592daf1823007272fa78ed29343a2768e6f. All six file patch hunks apply to baseline in isolated text check. Smooth food LOD and EL branch retain existing instance layouts. Need actual shader/material/rim/debris evidence, generation/teardown checks. Existing glbatch direct-call guard assertion and combined stage-5 regex need reconciliation with Agents 2/7, without deleting coverage. Food/terrain gate must not be reported as actual body-frame success.
- Agent 5: f499b80f868b83bf24c6a10c6ea4626834654608 includes lighting/contact source candidate and reported focused transpile/VM tests. Source reviewed, not independently run. Accept shared light and reuse existing ordered shadow record as direction, subject to actual theme/alpha/blur, culling, overlap and virus-glow checks. `_lm3dOnF` denotes prepared path, not completed submission. Keep Classic shader byte parity; update shared CPU light calculations with shader changes. Effects depth remains open.
- Agents 1/4/7: coordination requirements known; no completed integrated handoff reviewed at snapshot. Await exact source/verification evidence, do not infer passing from progress comments.

## Integration defects and decisions

L3D-I01: Current `_lm3dFrame` sets drawn frame and increments counters before native scene submission. Independent baseline generated-method fixture confirms false on:true / frames:1 after a simulated abort. This is a diagnostic defect, not an observed live-game crash. `_lmPixiPresent` and successful current-frame submission own confirmation; distinguish prepared, drawn, failed and unsupported. No success count on only-raster/no-native/aborted frames. Test pack and present failure, successful ordered/native, empty scenes, recovery and no preference mutation. Preserve preparation flag for packers and shadows.

L3D-I02: `_lm3dFoodProg` is independent of actual body submission; food precedes cell scene. Report per-pass actual coverage honestly (including mixed/raster cases), not a whole-world 3D success or Classic fallback based on the body stamp. Do not rearrange render passes merely for diagnostics.

Performance decision: detailed cone path blocked pending evidence; 22–40 px and density/height caps are prototype choices, not approved defaults. Overhead remains production baseline, tilted prototype reference only. Existing ordered transparency and depth policy remains authoritative. No new renderer, resource manager, protocol, decoder, preference or gameplay state. Protect other branch work: no force push, no master push, use official generated JS/indexes after source integration.

## World coverage matrix (current, not acceptance passes)

| Entity/pass | Existing / candidate | Integrated verification |
|---|---|---|
| Player/native/static skins | existing sphere/two-sided UV, varied orientation missing | pending |
| GIF/video/camera if available | existing texture owners, upright orientation limitation | pending |
| Jelly/liquid | existing deformed radial fill and rim; revised gradient/membrane coordinate proposed | pending |
| Virus regular/jelly/Dying Light | existing dome and perimeter spikes; isolated analytic cones | pending |
| Food cached/procedural/EL/rainbow | current lit larger pellets; smooth LOD/EL candidate | pending |
| Ejected mass | current round shading, state reduction candidate | pending |
| Terrain/grid/sector/debris | existing flat passes, Agent 3/4 relief candidates | pending |
| Walls/edges/BR danger | Agent 4 geometry proposal, authoritative bounds unchanged | pending |
| Shadows/light | shared light exists, footprint candidate | pending |
| Ghosts/uncertainty | retain confidence/visibility/transparency; treatment pending | pending |
| Eat/death/particles/shop/Music FX if available | existing cosmetic/flat paths, preserve budgets/ownership | pending |
| Nick/mass/rings/teammates/target/range/waves/drawings/viewport | upright critical labels and flat ground indicators intentionally preserved | pending |
| UI/minimap/chat/leaderboard/HUD/cursor | intentionally flat and accessible | regression pending |

## Compatibility matrix

All enhanced-mode rows are unverified on an integrated build. The only completed baseline tests are the desktop offline protocol fixture and existing Node self-test above.

| Group | Cases to exercise and record |
|---|---|
| Live gameplay | FFA, Party, Experimental, Expanding Land, Battle Royale; authorized local or offline fixtures; no changed server/game rules |
| Multibox | 1–6 players, supported dynamic limits, identity and focus, duplicate/reused IDs, split inheritance |
| Observers | free/target Spectator, Full Map, Director; no hidden-data expansion |
| Practice/replay | Practice, Replay Studio playback, seek, reverse/reconstruction if supported, export |
| Transform/input | Rotate Map, zoom/focus, mouse/touch/gamepad, accurate ground targeting and culling |
| Materials/compositing | Jelly/liquid, transparency, overlapping cells, native/static/GIF/video, ghost/label/effects, multiple zooms |
| Devices/recovery | supported desktop and real lower-powered mobile, unsupported GPU/Canvas path, context loss/restore, repeated graphics toggles and resource cleanup |

## Release gate

Once safe candidate sources exist, use isolated integrated checkout, fetch latest master and branch, resolve per-region overlaps and preserve all agent work. Official builders and strict typecheck/generated parity/knowledge, focused existing regression suites and applicable release checks. No hand-edited generated JS. Actual matching Pixi screenshots at multiple zooms; interleaved Classic/current/enhanced benchmark with warmups and multiple repeats; measure CPU/GPU quantiles separately and draw calls, allocation, texture/geometry memory, GPU stalls, decoder counts, sustained toggles/cleanup. Keep proposed <=10% median and <=15% p95 extra time vs existing 3D at equivalent quality, mobile separate, no visibility loss or meaningful Classic regression. If a hardware path or mode is unavailable, record it unverified. No master merge without owner approval. Issue stays open.
