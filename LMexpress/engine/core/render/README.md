# Render: PixiJS and the Canvas2D painters

The `window.drawRender` object (also `window.legendmod2`), spread over these files. PixiJS is the only
game renderer (#74 R): PixiJS WebGL2 by default, PixiJS WebGPU opt-in, and the PixiJS canvas backend
(its `CanvasRenderer`) for devices without WebGL2 and at the end of every failure chain (below). The
Canvas2D painters (`Cell.draw`, the overlay and map painters) are its inputs: what a PixiJS frame
cannot draw natively they paint on `#canvas`, which the stage shows as the bridge; they draw the frame
alone only before PixiJS is adopted or when no PixiJS backend can run. There is no other WebGL or
Canvas2D game renderer. Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `render-2d-overlays.js`: `drawRender.init`, the frame loop `drawRender.render`, ghost cells, the
  pre-drawn pellet, cell and indicator sprites and `countFps`. The rest of the old file is split, unchanged
  and in the same merge order, into the files loaded just before it (ARCH-OVERLAYS-SPLIT; each merges its
  members into `drawRender` and sets its own `_lmCore_render_2d_*` flag; `lib/source-paths.js` readSource of
  `render-2d-overlays.js` joins them back for the tests):
  `render-2d-pixi-ctx.js` (the stand-in 2D context of the PixiJS canvas backend: `_lmPixiRgba`, pictures,
  `_lmPixiInstallAdapters`, `_lmPixiCtxClass`, the fx frame `_lmPixiFxBuild` .. `_lmPixiScreen`),
  `render-2d-pixi-draw.js` (`_lmPixiInstallDraw`), `render-2d-pixi-path.js` (`_lmPixiInstallPath`, the
  identity, wave, battle and border contexts, border strips, ghost mask bounds),
  `render-2d-pixi-removed.js` (the removed-cell planner `_lmPixiRemovedCtx`, its paint helpers,
  `_lmReplayFilterCss`), `render-2d-guides.js` (`drawHelpers`, split and merge guides, rings, RMB, grids),
  `render-2d-map.js` (backgrounds, Dying Light fog, middle picture, viewports, waves, pings),
  `render-2d-borders-food.js` (sectors, commander, map borders, virus range, `calMinMax`, Canvas2D food),
  `render-2d-rings.js` (circles, split ranges, opponent rings, bubbles, teammates indicator) and
  `render-2d-areas.js` (teams pie chart, battle royale, danger and safe areas, arc text).
- `render-frame.js`: `setView` (camera) and `renderFrame` (one frame). `renderFrame` only orders the frame;
  its drawing is in phase methods of `drawRender`, called in this order (POSTR-FRAME-C): the screen shake
  `_lmFrameShake`, the join entrance `_lmFrameEntrance`, the layer CSS `_lmFrameLayerCss` (and
  `_lmFrameOverlayCss`), `_lmFrameGrid`, the background canvas `_lmFrameBackground`, the sectors and
  border `_lmFrameMapLines`, `_lmFrameUnderCells` (virus ranges, waves, helpers, food, debris, ghosts),
  `_lmFrameRemoved`, `_lmFrameCompact`, `_lmFrameJelly` (the cell physics of `lmCellPhysicsLive`: Classic,
  Jelly, or Liquid (#126), whose contours `LM.prepareLiquidCells` in `world/world-state.js` writes into the
  same packed perimeter, so every reader of a jelly perimeter draws them; entering or leaving Liquid clears
  the perimeters, `LM.clearLiquid`; the jelly fill adds Liquid's interior offset and shading,
  `_lmJellyWriteFill`; the canvas backend draws its contour only), the cell scene `_lmFrameCellScene`, the overlay
  canvas before the cell pass `_lmFrameFgPrep`, the Canvas2D cell pass `_lmFrameCells`,
  `_lmFrameOverCells` (overlays, HUD helpers, spawn burst, death particles, rings, pings), `_lmFrameDebug`,
  then after the scene the pie `_lmFramePie`, the top overlay pass `_lmFrameTopOverlay` and, in a frame
  without PixiJS, the overlay on `#canvas` `_lmFrameOverlayOut` (with PixiJS it is left pending, `_lmOvPend`,
  for a present that fails). The page layer phases (shake, entrance,
  layer CSS and the overlay's place, background canvas, overlay preparation, pie, top overlay pass,
  overlay out) are in `render-frame-layers.js`, loaded right after `render-frame.js`; the others in
  `render-frame.js`. A phase takes what an earlier one decided as arguments and returns what a later one
  needs (no per-frame object or closure).
- `render-pixi-gl.js`: every raw WebGL2 call of the renderer, on the PixiJS renderer's own context only
  (`renderer.gl` through `_lmSkinGl` / `_lmTextGl`, or a draw callback's `r.gl`): the `_lmRawGl*`
  primitives (loss, limits, texture array layers, the skin put draw, label atlas copies, fences, depth
  function, instance pointers), the skin put program `initWebGLSkinPut`, the program link
  `_lmGlLinkProgram` and the program cache of the raw context (`_lmGlProgram`, `_lmGlSt`).
- `render-scene-gate.js`: the canvases (`setCanvas`, `initOverlayCanvas`, `resizeCanvas`),
  `canUseWebGLScene` and its reasons (`GLW`, `GLW_IDS`), the per-cell mark checks it runs, the label
  extents (`_lmLabelExt`, `_lmLabelExt2D`) and the grid GLSL `_lmGlslGrid`.
- `render-pixi-glsl.js` (the shared GLSL of the PixiJS meshes and filters: `_lmGlslCell`,
  `_lmGlslSoftDisc`, `_lmGlslLine`, `_lmGlslBubble`, the wave, danger, border, alpha and ghost blur
  programs; a program only one packer's mesh uses stays with that packer: `_lmGlslJelly`,
  `_lmGlslFood`, `_lmGlslElMap`, `_lmGlslHelperRings`, `_lmGlslMbRing`, `_lmGlslTextAtlas`),
  `render-pixi-skin-gpu.js` (the skin pipeline: `uploadSkinTexture`, `_lmScheduleSkinUploads`, skin
  and video uploads into the skin texture arrays (`_lmGlSkinArrayMake`, `_lmSkinBankAdd`,
  `_lmPixiVideoLayer`), their layers, banks and jobs, `_lmSkinGpuPut`; the grid uniforms are in
  `render-pixi-world.js`, the FX picture sprites in `render-2d-pixi-ctx.js`, the removed-cell FX
  budgets, hue, matrix and glow filters in `render-2d-pixi-removed.js`, the polygon shadows in
  `render-2d-pixi-draw.js`), `render-pixi-cell-pack.js` (the body and jelly packers `_lmCellPack`,
  `_lmJellyPack`), `render-pixi-label-atlas.js` (label rasters and atlas `_lmTextAtlasGet`, its stage
  `_lmTextStageFlush`, the text pass's cell walk `_lmTextPassCells`, `_lmLabelBase`,
  `drawPixiTextQuad`), `render-pixi-shape-pack.js` (ring, line and bubble packers: `_lmRingsPack`,
  `buildWebGLMultiboxRingData`), `render-pixi-land-pack.js` (Expanding Land terrain, food and debris
  writers: `drawPixiLegendWorldMapMaterial`, `drawPixiLegendWorldMapDebris`, `_lmFoodPrep` /
  `_lmFoodFill`), `render-el-map.js` (Expanding Land map deformation and effects). Since #74 R they
  hold no renderer of their own, only what the PixiJS meshes take (the custom WebGL contexts `gl` and
  `gridGl` are gone); the files were renamed from the retired custom WebGL renderer's names, each old
  address with its new path in developers/audit/manifest.json.
- `render-pixi-*.js`: PixiJS, its backends, stage and meshes ([below](#pixijs-the-game-renderer));
  `render-pixi-skin-upload.js` the skin upload queue (`_lmQueueSkinUpload`, `_lmDropSkinJob`: the
  off-main-thread decode and the pending job of each skin, emptied by `_lmScheduleSkinUploads`);
  `render-pixi-deathfx.js` (loaded after `render-2d-overlays.js`) the death FX taken out of
  `../settings/theme-presets.js`: the death particle burst (`_spawnDeathBurst`, `_deathParticles`,
  `_getParticleBlob`), the eat pulse and screen shake settings, and the Expanding Land death cinematic
  (`_rememberExpandingLandPlayerVisual`, `_startExpandingLandDeathVisual`, `_elDeathVisual`,
  `_drawExpandingLandDeathSnapshotCell`), started by the world files and drawn by `render-frame.js` (the particles) and
  `render-frame-layers.js` (the cinematic).
- Canvas2D cells: `Cell.draw` in `../world/cell-model.js`.

## Responsibilities

- One `requestAnimationFrame` loop, asked for only by `drawRender._lmScheduleFrame` (one pending frame, a
  flag): Replay Studio hold, FPS limit, then `renderFrame`, the Practice and Replay Studio overlays (painters
  the modules register on `drawRender`, `_lmPaintFrameOverlays`) and the PixiJS present.
- Per frame: the world frame step first (`core/world/frame-step.js` `lmWorldFrameStep`: cell moves, camera
  `setView` and the view box, cursor, sort, multibox hide step, Dying Light, `compareCells`, chat lookup),
  then the cell scene in PixiJS (or by the Canvas2D painters through the bridge), the overlay marks above it.
- Frame time (`_lmFrameClock`): the cells (`moveCell`, `LM._lmMoveT`) and the camera (`setView`) move to the
  `requestAnimationFrame` timestamp (on the `Date.now()` clock for the cells, never backwards, never past
  `Date.now()`), so work before the callback does not make the steps uneven; `LM.time` stays the frame's
  `Date.now()` (packet ages, multibox matching, chat). Without a usable timestamp the frame's start, as before.
  The frame's cost, the budgets and the profiler keep `performance.now()`.
- GPU resources: the PixiJS context only (cells, skins, labels, rings, grid, Expanding Land map, food,
  helper rings); skin texture arrays (`glSkinArray`, a second bank `glSkinArray2`) are PixiJS texture
  array sources. `drawRender.gl` stays `null` for addons that read it (#74 R).

## Invariants

- `drawRender.render` always schedules the next frame, also when `renderFrame` throws; a direct or reentrant
  `render()` while a frame is pending or running is dropped (no second loop).
- No file of `LMexpress/engine` but `render-pixi-gl.js` calls `gl.*` (the GPU name probes of `world/profiler.js` and `rooms/private-rooms.js` excepted, and the
  WebGL2 capability probe `_lmGl2Ok` of `render-pixi-init.js`, which lets go of a scratch context of its
  own before PixiJS exists and draws nothing). Each
  upload outside a PixiJS pass takes the context from `_lmSkinGl` / `_lmTextGl`, which set `P.rawGl`
  (PixiJS resets its state cache before it draws again); a draw callback uses its own `r.gl`.
- The GPU scopes of the present (grid render texture, ghost mask, main stage; 115 P22) cost one read
  while `clientProfiler.gpu` does not capture (`gpuOn` 0 and no `P.timerQ`: no GL call, no
  `getExtension`). Capturing, `_lmTimerBegin` / `_lmTimerEnd` (render-pixi-gl.js) wrap the renders in
  `TIME_ELAPSED` queries: never nested, never on another's active query, never a wait, and a failure
  is counted, never thrown into `_lmPixiPresent` (no renderer fallback); what is drawn does not change.
- The renderer and the rest of the engine use each other's private members (`._name`) only for
  the declared Pixi-renderer contract of
  the cell painter (`_lmPixiSuffix*`, `_lmRemoved*`, the shared paint rules on `DrawRender`) and typed
  state reads (`LmCell`, `LmConnection`, the skin cache, `Spect` getters). A new name across this line
  is declared first, with its reason.
- The skin and label uploads on the PixiJS raw context set the program only through `_lmGlProgram`
  (cache `_lmGlSt`); the cache is forgotten (`_lmGlStReset`) after an upload that saves and puts back
  the state itself (`_lmSkinGpuPut`, the label atlas) and when PixiJS is adopted.
- `_lmGlGen` goes up when the PixiJS context is lost or restored and when PixiJS is adopted or its
  caches reset (`_lmPixiMarkLost`, `_lmPixiLossWatch`, `_lmPixiCachesReset`, render-pixi-init.js): a
  skin upload job carries the generation it was queued in and is dropped when it differs (a restored
  context is the same object, so the context alone cannot tell).
- Scene gate: `canUseWebGLScene` is a capability and safety gate, not a second renderer choice. A
  frame it refuses is drawn whole by the Canvas2D painters on `#canvas` (through the bridge once PixiJS is adopted);
  the reason is left in `_lmGlWhy` (`GLW`, names in `GLW_IDS`, e.g. `off` while the PixiJS canvas
  backend draws (`_lmPixiCanvasActive`), `contextLost`) and counted by `renderFrame` in `_lmGlWhyN`.
  The GLW numbers never change (`bench-scene` reads them); the ids only the retired custom WebGL
  renderer gave stay, documented as retired where `GLW` is defined.
- Parity: a frame drawn by PixiJS plus the overlay must equal the same scene drawn in Canvas2D order
  (`glbatch.js` checks it on the GPU). A visual change goes into the
  PixiJS path and the Canvas2D painters.
- A skin layer drawn in this or the previous frame is never reused.
- Labels made in the text pass are drawn on the atlas's staging canvas and reach their slots together
  (`_lmTextStageFlush`: one canvas upload, one GPU copy each); every path that draws from the atlas or
  puts a label there directly flushes the stage first.

## Entry points

`drawRender.init()`, `drawRender.render(ts)`, `renderFrame()`, `setView()`, `canUseWebGLScene(cells)`,
`drawPixiCellScene`, `drawPixiTextPass`, `_lmScheduleSkinUploads()`, `_lmSkinGpuPut(src, layer, copy)`;
the backend: `_lmPixiBoot()`, `_lmPixiChain()`, `lmRenderBackendPref()` (settings/render-backend-pref.js).

## Verification

The headless Chrome check `node developers/tests/glbatch.js` (PixiJS against Canvas2D and the PNG
goldens; also `--pixi`) is the render feature's test (`node developers/tools/verify.js render --chrome`);
it does not need the retired custom WebGL renderer (#74 R). Its Node part without Chrome,
`node developers/tests/glbatch.js --self-test` (seconds), also checks the skin arrays' size per device
class, their layer reuse under a small budget and their remaking after a context restore, and the frame
time (`_lmFrameClock`: even cell and camera steps under uneven callback starts, its clamps and fallbacks).
The quick node tests that run the frame loop's own code (`render-2d-overlays.js` scheduler and tab return,
`render-frame.js`, `render-el-map.js` spawn and death effects, `render-2d-borders-food.js`) are the
`render-loop` feature: `mbswap.js` and `settings.js` (`node developers/tools/verify.js render-loop`).

## PixiJS (the game renderer)

PixiJS 8.23.0 (`LMexpress/vendor/pixi-8.23.0.min.js`) is the only game renderer (#74 R). The setting
`renderBackend` (Settings > Animation "Renderer": Automatic, WebGL, Canvas 2D) chooses its backend, and
the renderer files ask it only through `lmRenderBackendPref()` (`settings/render-backend-pref.js`, read in
`_lmPixiChain`): `auto` (the default) and `webgl` are PixiJS WebGL2, `canvas` the PixiJS canvas backend
(below), `webgpu` PixiJS WebGPU first. `?renderer=pixi` (auto), `=webgl`, `=canvas` or `=pixi-canvas`
(canvas), `=webgpu` or `=pixi-webgpu` (webgpu) chooses over the setting for that page only (not stored;
the setting changed on the page decides again; an unknown value is ignored). `webgpu` is the opt-in
WebGPU backend (WebGPU stays opt-in until it measurably wins, #74, so the menu does not offer it). A
choice an older version stored in `localStorage.lmRenderer` (same values) counts once, for the next page
without a query, and is removed. The old switches `pixiRenderer` and `webgl2Acceleration` are read-only
copies of `renderBackend` (aliases): an older save or export folds into it once
(`lmFoldLegacySettings` with `lmFoldRenderBackend`: acceleration off is `canvas`, PixiJS off is `auto` with a one-time notice).
The custom WebGL renderer (`initWebGL`, `gridGl`, the legacy cell, text and ring passes) is deleted
(#74 R); `?renderer=webgl` and `webgl` name PixiJS WebGL2.

- Start and fallback (`render-pixi-init.js`, `_lmPixiTick` at every frame start): PixiJS is loaded
  through the feature loader (`L.load('pixi')`) on a hidden canvas of its own, for the backends of
  `_lmPixiChain` in order: `auto` / `webgl` PixiJS WebGL2 then the canvas backend; `webgpu` WebGPU, then
  WebGL2, then the canvas backend; `canvas` the canvas backend alone. A device without WebGL2
  (`_lmGl2Ok`) has the canvas backend in the place of PixiJS WebGL2. Its load starts in `setCanvas`
  (`_lmPixiBoot`, #74 B3) for every choice, and no custom WebGL renderer is set up: the Canvas2D
  painters draw the frames on `#canvas` until PixiJS is adopted, at once when its init is done (the
  frames meanwhile count as `pixiLoading`). The adoption (`_lmPixiAdopt`) checks the PixiJS context and
  canvas first, resets the caches of a GPU context (skin layers, label atlas, text textures; an error
  there refuses the adoption), sets the layers' z order and sizes as `setCanvas` does (only on a page
  `setCanvas` set up, `_lmPixiLayers`), and shows the PixiJS canvas ready
  only after its stage and size: that frame is drawn by PixiJS, no blank frame. If a backend cannot
  run (its init throws or does not finish within 15 s, the GPU gives no WebGL2, a shader does not link,
  `_lmPixiLinkWatch`, a frame throws, `_lmPixiPresent`, or its context is lost and not restored within
  5 s of frames: time with a phone app or tab in the background is not counted), it is let go and the
  Canvas2D painters draw (`_lmPixiFail`, one console note). Then the failure chain (`_lmPixiFailStep`,
  2 s of frames later, `_lmPixiRetryMs`): the failed backend is made once more on a fresh canvas (skins
  and label atlas uploaded again), then the next backend of `_lmPixiChain`. The chain always ends with
  the canvas backend; after it, or when the library itself does not load (also within 15 s), the
  Canvas2D painters draw for the rest of the page. A load or init not done within 15 s (`P.timedOut`)
  is not made again, and the canvas backend's init is not held back by a stalled GPU one
  (`_lmPixiFlightBlocks`). A change of backend is told once per page in a toast naming what draws now
  (`_lmPixiNotice`, `_lmPixiBackendLabel`). Each candidate has its own hidden canvas and backend
  (`P.kind`; `P.backend` is the made renderer's name, checked per backend by `_lmPixiBackendBad`). On
  WebGPU (`isWebGPUSupported` asked first; no adapter: the next backend at once) a lost device is never
  restored (it fails into the chain) and an uncaptured error fails the next present; the LM programs
  are GLSL on raw WebGL2, so none is built there and `_lmPixiCan` declines every cell scene (Canvas2D
  through the bridge) until WebGPU programs exist. Overlay canvases whose computed visibility is hidden
  (HUD hide) are left out of the stage (`_lmPixiExtras`). The setting changed on the page applies at
  the next frame without a reload (`_lmPixiSettingChanged`, `_lmPixiRechain`): a PixiJS of another
  backend than the new chain's first is let go (`_lmPixiDrop`) and that backend loads. Frames PixiJS
  cannot draw yet are Canvas2D.
- Program warm-up (#225, WebGL2 only): PixiJS links a program the first time it draws it and waits for
  the link, which put about 10 links (310-409 ms on a new browser profile) into the first world frames.
  `_lmPixiBuild` starts the links of every program the build made (`_lmPixiWarmProgs`: PixiJS's batch
  program, the meshes of `P.parts`, the food, ring, label, `P.fxProg` and Expanding Land programs) without
  waiting (`_lmRawGlLinkStart`), and each frame start hands the linked ones to PixiJS
  (`_lmPixiWarmStep`, `_lmRawGlAdoptProgram`, at most 4 a frame). With KHR_parallel_shader_compile all
  links run at once off the main thread; without it one at a time, asked only 8 frames after its start.
  A program whose vertex source is not GLSL ES 3.00 (the batch program) gets its attributes bound in name
  order and is linked a second time before the handover (`_lmRawGlLinkPoll`), as PixiJS's own build does
  (the handover makes PixiJS's second link do nothing, so its attribute locations must already hold).
  Nothing waits for it: a program drawn first is built by PixiJS as before (its job let go), a failed link
  is let go and PixiJS's own link reports it (`_lmPixiLinkWatch`); a lost context ends it, a restore starts
  it again, the teardown lets it go. With 3D Graphics on, the variants start linking there too
  (`_lm3dMake`). `P.warmDone` keeps the counts. The optional programs (the cell shadow pass, the 3D
  variants) have their own link owner and are never collected by the warm-up, also when a restored context
  finds their meshes in `P.parts`; a retired shadow pass's programs leave a warm-up that holds them
  (`_lmPixiWarmOptional`, `_lmPixiWarmDrop`, #233 DLM-R11). A raw link that throws part way, or whose status
  question throws, is a failed link whose shader and program handles are deleted once (#233 DLM-R12).
  `glbatch.js --self-test` checks it.
- The canvas backend (#74 B6; `renderBackend` `canvas`, `?renderer=canvas` or `=pixi-canvas`, the end
  of every chain, and every device without WebGL2: WebGL1 only or none): PixiJS's `CanvasRenderer` on a 2D context of its own canvas at glCanvas's place (`P.kind` and
  `P.backend` `canvas`). The Canvas2D painters draw the whole frame on `#canvas` in the Canvas2D order
  (`_lmPixiCan` declines every cell scene as `off`), and the stage shows it as the bridge sprite every
  frame (no draw call counted or wrapped, `P.ink`), the overlays modules put at `#canvas`'s place above
  it (`_lmPixiExtras`). No GLSL part, mesh or raw-GL builder is made (`_lmPixiBuild` stops after the
  bridge), and the stage has no filter and no mask: the painters keep their own `ctx.filter` and clips,
  so no PixiJS `Filter` subclass is needed. A 2D context is never lost (`_lmPixiCtxGone`). The GPU parts
  outside the stage (food, lines, bubbles) ask `_lmPixiCanvasActive` and stay on the painters. A failure
  is made again once as on the other backends; after it the Canvas2D painters draw without PixiJS.
  The WebGL2 context of PixiJS WebGL2 keeps `failIfMajorPerformanceCaveat` unset (false): a software GL
  still runs PixiJS WebGL2. Measured against direct Canvas2D (B6a, before #74 R, when `canvas` was
  still the Canvas2D page): frame p95 0.97x to 1.06x (the
  skins-and-labels scene's 0.75x was noise: re-measured 1.06x), pixel difference 0
  ([developers/bench/README.md](../../../../developers/bench/README.md#pixijs-canvas-backend-against-direct-canvas2d-74-b6a)).
  The present costs the main thread what the browser otherwise rasterises later (the bridge
  `drawImage` flushes `#canvas`'s recorded commands: render p50 rises, frame time does not).
- A `window.PIXI` already on the page (a userscript's): used as it is only when its `VERSION` is ours
  (`_lmPixiVer`, 8.23.0). Any other version is left alone and the Canvas2D painters draw (one console
  note): loading ours would replace `window.PIXI` under that script, and keeping ours privately while
  giving `window.PIXI` back would mean every `render-pixi-*.js` file reading PIXI from `drawRender`
  instead of `window.PIXI`. A script that sets another `window.PIXI` after ours loaded is not guarded.
- `render-pixi-init.js`: the backend chain, the load, the one PixiJS canvas in the place of `glCanvas`
  (the only GPU canvas of the page), resize, context loss, the bridge of `#canvas` (a sprite of it; `#canvas` itself gets
  `filter: opacity(0)`, its taps stay), frame start and present (`render()` after `renderFrame`).
- `render-pixi-cells.js` (`drawPixiCellScene`): bodies, viruses, ejected mass: the cell GLSL
  (`_lmGlslCell`, render-pixi-glsl.js) and the instance writer (`_lmCellPack`, render-pixi-cell-pack.js)
  in one instanced Mesh.
  Skins: the layers the upload queue fills (`uploadSkinTexture`, `_lmSkinGpuPut`, render-pixi-skin-gpu.js)
  on PixiJS's context (`_lmSkinGl`, render-pixi-gl.js), the two skin arrays PixiJS texture array sources
  (`_lmGlSkinArrayMake`, `_lmSkinBankAdd`). The first array is sized for the device
  (`_lmSkinArrayPlan`, `lmSkinArrayBudget` in app-helpers.js: `navigator.deviceMemory`, a phone,
  the Graphics quality's skin canvas size and the GPU's limits): 512 px x 128 layers (~171 MB) from
  8 GB and on a desktop that does not tell its memory, at every Graphics quality (as before: no
  change of skins, video cells or speed there), 512 x 64 (~85 MB) at 4 GB and on a phone that
  does not tell, 256 x 128 (~43 MB) at 2 GB, 256 x 64 (~21 MB) below; below 8 GB Graphics medium
  256 px, low 128 px (more layers for the same bytes, at most 128). The second array is made only
  after a first one of 128 layers; with fewer the layers are reused least recently drawn first, never
  one drawn in this or the previous frame. A context restore makes the array at the same size; below
  8 GB a changed Graphics quality lets it go at the next frame start (`_lmSkinPlanStale`) and makes
  it again at its new size, the skins uploaded again (from 8 GB the size does not change, nothing is
  let go). Checked in Node by `glbatch.js --self-test`.
  Each layer has its mip levels (layer size down to 1, #141
  item 5; 4/3 of the base level), made again on the GPU after every write of the
  layer (`_lmSkinMips`, `_lmRawGlLayerMips`: a skin, a GIF frame's layer, a video frame) and
  sampled trilinear with `textureGrad` (gradients taken before any discard); an array whose levels
  cannot be made, or that the read-back of its first 8 skins could not prove, is sampled from its base
  level, as before. A phone or tablet (`_lmSkinPlanMobile`) makes no mip levels (#268: a phone GPU left
  them empty and no skin showed with WebGL), and one whose layers can never be read back draws its
  skins with Canvas2D (`_lmSkinGpuNo`).
  Jelly: the vertex / index writer of the jelly batch (`_lmJellyPack`) and its GLSL (`_lmGlslJelly`, both
  render-pixi-cell-pack.js) in an indexed fill mesh and a band mesh, depth LEQUAL.
- `render-pixi-text.js`: nicks, mass, merge timer and the per-cell marks: the text pass
  (`drawPixiTextPass`; its cell walk `_lmTextPassCells`, rasterizer and label atlas are in
  render-pixi-label-atlas.js: pages as PixiJS texture array sources (`_lmPixiTexArray`, defined in this
  file), uploads through `_lmTextGl` (render-pixi-gl.js)), each batch one Mesh with the atlas GLSL
  (`_lmGlslTextAtlas`, render-pixi-label-atlas.js), depth LEQUAL.
  Mass text (#141 item 3) is laid out every frame from a glyph atlas (`_lmMassGlyphDraw`,
  `_lmMassGlyph`): each character of `0123456789.kMx=` in the mass font, colours and stroke is
  rastered once into the label atlas (text cache entries), one quad per character by its advance
  width, the stroke rasters of a text before its fills; ordinary mass labels keep a 150 ms default cadence
  (`massUpdateInterval` overrides it when positive); virus counters keep their existing timing. A text with other characters, or a
  stroked one under a text alpha below 1, keeps its own raster per cell (`_lmMassTexture`, budget
  `lmMassTexDue`).
  Fonts that finish loading (`window._lmFontRev`, one `loadingdone` listener in `runtime-globals.js`)
  give the nick and FX text keys, the mass style, the measured label widths (`_lmEmCheck`) and the FX
  text offsets (`_lmPixiTextOff`) a new revision: labels rastered with a fallback font are made again,
  the old entries leave by the caches' own trimming.
- `render-pixi-world.js`: grid (`drawPixiGrid`, `_lmGridUniforms`; its GLSL `_lmGlslGrid` in
  render-scene-gate.js), helper rings (`drawPixiRings`; `_lmGlslHelperRings`, `_lmRingsPack` of
  render-pixi-shape-pack.js) and food (`drawPixiFood`; `_lmGlslFood`, `_lmFoodPrep` / `_lmFoodFill` of
  render-pixi-land-pack.js) under the bridge. The food layer
  lies in the Canvas2D order, over the map and help layers (sectors, borders and their glow, virus
  ranges, waves, Battle Royale, helpers): `_lmFoodGpuOk` sends the food to Canvas2D on `#canvas` only
  when `#canvas` already holds ink this frame (its instrumented context, `P.ink`). Pellet colours are
  any CSS colour Canvas2D takes (`_lmFoodRGB`). Canvas2D fills a colour's pellets as one path, so a
  translucent colour is laid once where its pellets overlap: PixiJS draws each translucent colour's
  pellets into an `AlphaFilter` of its alpha, in the colours' order (`_lmPixiFoodRuns`). The other grid
  layers (grid, rings, debris) are drawn premultiplied (PixiJS's
  `normal-npm`) straight on the canvas under the map layer (`_lmPixiGridGroup`); on a
  multisampled canvas the helper rings' quads are a pixel wider with the pixels outside their own quad
  discarded (`_lmPixiRingPad`), so their pixels stay those of the retired `gridGl` (glbatch `--pixi`
  compares them). A frame that draws Expanding Land
  triangles on a multisampled canvas draws the layers into one render texture without multisampling
  instead, shown with the premultiplied blend (one full-screen pass more). Pixel-equal in glbatch.
  Expanding Land: the triangles
  `drawPixiLegendWorldMapMaterial` / `drawPixiLegendWorldMapDebris` write, one mesh per
  `_flushLegendWorldMapTriangleBatch` with the material GLSL (`_lmGlslElMap`); the deformed food.
  A Canvas2D fallback of the grid, the map border glow or the Expanding Land debris is painted on a
  canvas of `#canvas`'s size and shown in the stand-in layer of its Canvas2D place (bg, map, under:
  `_lmPxRasterIn`, render-frame.js), not on the bridge above those layers.
- `render-pixi-fx.js`: what Canvas2D draws around the cells. The routed callers of renderFrame
  (sectors, borders, virus ranges, the Canvas2D parts of `drawHelpers`, ghosts, and over
  the cells the split guide, merge rings, HUD arrow, particles, selected ring,
  pings, FB arrow, then the debug viewports) draw as before on a stand-in 2D context (`_lmPixiCtxFor(k)`, layers bg, map, help,
  under, over in the Canvas2D order) that turns paths, texts and images into instances of the shared
  GLSL (`_lmGlslLine`, `_lmGlslMbRing`, `_lmGlslFood`, `_lmGlslElMap`, the label atlas; its text
  rasters premultiplied, and while the zoom stands still at the whole pixel size of the text on screen
  with the baseline on the pixel row Canvas2D rounds it to, `P.zoomStill`); a soft disc GLSL of its own
  draws Canvas2D shadows (the disc blurred by a Gaussian of half the blur: erf along the chords, six
  samples across them) and two-stop linear or centred radial gradients of discs
  (the spawn burst's flash); a picture drawn inside a clip to the circle it fills is cut to it
  (`_lmPixiDiscImg`, the death cinematic's skins), inside a clip to one polygon cut to it on a canvas
  of its box's physical pixels (`_lmPixiPolyImg`, the Dying Light picture of a jelly virus). The spawn burst is in the layer over the cells. The
  team pie and the Expanding Land death cinematic stay on `overlayCanvas`, an auxiliary 2D canvas off the
  page, above the overlay marks: master's order (a move of them alone into the PixiJS layer over the cells
  fixed nothing; it put them under those marks). PixiJS shows the whole overlay in the top layer of its
  stage, above all the others (`_lmPixiOverlay`, uploaded only in a frame it is shown: its
  `style.display` 'block'). The team pie of a GPU frame is not put on the overlay: PixiJS shows its
  own small canvas as a sprite over the overlay in that layer, at the same place, its texture uploaded
  again only when `drawPieChart` drew it again (`_lmPixiPie`, `_lmPiePx`; #142: before, the whole
  overlay, the size of the screen, was uploaded every Teams frame for it). While the death cinematic
  plays the pie stays on the overlay, under it. A frame PixiJS does not draw (not adopted yet, lost, failed) draws it on
  `#canvas` last (`_lmFrameOverlayOut`). So does the frame whose present throws or first finds the context
  lost: renderFrame left the overlay (and the pie with it) to PixiJS (`_lmOvPend`), `_lmPixiPresent` draws it on `#canvas`, which
  that frame shows (POSTR-RETIRE-B2); a normal frame draws it once. Both take the CSS of the world layers
  (shake, join entrance); while the death cinematic plays during the entrance its turn and scale are
  taken back around the map centre (`_lmFrameOverlayCss`: `_lmOvRot`, `_lmOvScale`), and it stays opaque in
  the entrance's fade (the first 15%) as its own layer did: `#canvas` and the PixiJS canvas keep CSS
  opacity 1 and fade what is under it themselves (`_lmOvFade`: a black sprite with blend 'erase' at
  alpha 1 - fade first in the top layer, `_lmPixiOverlayFade`; on `#canvas` a destination-out fill before
  the overlay); the background canvas keeps the entrance's opacity. Text over 256 raster pixels, and a label the atlas
  cannot take (the text pass unavailable, the atlas full), is drawn from a raster of its own (up to
  2048 px, in the atlas quad's box; only text that can be on the canvas; the rasters of the frame stay
  cached) as a picture sprite, not scaled up or dropped (#74 O1/O2); the ghost
  arc-label raster cap is 1024 CSS pixels times the DPR within the texture size (O5). What it cannot
  draw (rotated or clipped text, other clips, a composite or filter, a 9-argument drawImage, a pattern
  that is not `repeat`, other gradients) is counted (`P.fxMiss`, the last reason `P.fxMissWhy`; each reason in `P.fxMissBy` only
  while a diagnostic sets it to `{}`: `glbatch.js --pixi` lists them) and does not disappear (#74 O1,
  PX-12D): each routed painter (sectors, map border, virus ranges, Battle Royale, opponent bubbles,
  debug viewports, the post-cell overlays, cursor bubbles, FB arrow, line split guide, sticky ring,
  pings, spawn burst) draws as one feature (`_lmPixiFeature`): when one of its draws misses, none of
  its stand-in ink is kept and the whole feature is painted by Canvas2D, with the state it started
  with, on a picture of the screen in its layer (`_lmPxRasterIn`, up to 3 a layer in a frame; over the
  cells always, under them while `#canvas` holds no ink) or else on `#canvas` (the bridge); counted in
  `P.fxRouted` and `P.fxBridge`. Its paint must be pure (pings and the spawn burst update their state
  before they paint) and stay in the layer (painters with GPU routes elsewhere, as the helper rings,
  wrap their 2D parts). A picture WebGL may not read (no CORS) PixiJS cannot show at all: counted, the
  rest of its feature stays native. Ghosts keep their own route. Waves and Battle Royale have native routes when their preflight
  succeeds. Standard rectangular, undeformed circular and deformed Expanding Land border glow (blur up to 40, the theme
  slider maximum) is native: the deformed border (a closed polyline of up to 64 segments) in strips that do not overlap,
  one per segment between the rays from its centre through its ends (`_lmBorderPolyStrips`), each summing the blurred
  segments that reach it (`_lmGlslBorderStrip`, the same segment blur as `_lmGlslBorderShadow`; #74 O8). Wider glow,
  and a polyline the strips cannot take, retain the original Canvas2D path in the map layer (`_lmPxRasterIn`). Overlapping ghost discs use one GPU
  union mask and separable blur; an allocation/size rejection finishes the already reconciled ghost
  pass on Canvas2D, preserving skin and label order. Removed fades share the original
  Cell.moveCell/draw/tick/paint path. Bodies are analytical discs at every admitted radius (up to
  8192 physical pixels), their edge one physical pixel wide as the live cell body's (#142): no
  cached Canvas2D disc bitmap is made, uploaded or reserved for them (before, bodies over 128
  physical pixels magnified the 256 px `cellsColored` disc as a sprite, its edge blurred by
  radius / 128 pixels).
  Cached circular skins reserve the same bitmap before painting; body opacity and skin opacity
  remain independent, and each cell's shadow/body/skin precedes the next cell's draw. Ordinary
  cell shadows support the normal blur 0..100 range and offsets up to 32 physical pixels.
  The original 0..20 / 128px radius route is unchanged. Wider blur requires all interpolation
  radius endpoints to project to at least 30 physical pixels. Expanded shadow work is limited
  to a 512px outer radius and 4 Mi estimated full analytical quad pixels per removed pass.
  The circle-virus glow limit is 40, with the same radius/work gate. Tiny wide-blur cells
  retain the original renderer because quantized low-opacity shadow coverage differs.
  Pixi FX resource ownership now also lives in the existing strict TypeScript shader owner:
  the shared picture/tiling texture cache, sweep, source revision tracking, native removed
  sprite and polygon reservations, hue/glow filters, special-picture preview and filter
  retirement. The vendored PixiJS boundary is typed by the pixi.js 8.23.0 declarations
  (`developers/types/pixi-global.d.ts`, a types-only devDependency pinned with the bundle),
  with no runtime import. Failed sprite construction consumes no slot; a texture
  already created before that failure still counts against its bounded extra residency.
  Generated classic JS retains the existing script paths and loading order.
  Stand-in paint, path state, shape/removed-cell drawing, text/image/batch adapters,
  context constructor, FX builder, group helper, layer/frame lifecycle and screen transform
  also live in the checked `render-2d-pixi-*.ts` owners: `_lmPixiInstallPath`,
  `_lmPixiInstallDraw` and `_lmPixiInstallAdapters` install those operations once on the
  cached `_lmPixiCtxClass` prototype alongside `_lmPixiRgba`, `_lmPixiDiscImg`,
  `_lmPixiFxBuild`, `_lmPixiFxGroup`, `_lmPixiCtxFor`, `_lmPixiWith`, `_lmPixiFxClose`,
  `_lmPixiFxFrame` (single-pass trim gate) and `_lmPixiScreen`.
  Explicit internal types describe paint snapshots, transform values, gradient/pattern
  markers, draw/adapter/runtime contexts and pooled subpaths, rather than treating these records as browser objects.
  The actual geometry, arc tessellation, save/restore and dash semantics are retained.
  FX buffer/batch ownership (`_lmPixiFxBatch`, `_lmPixiFxSubmit`, teardown) lives in
  `render-pixi-init.ts`; ghost union mask/raster orchestration (`_lmPixiInstallGhost`,
  `_lmGhostMaskEnsure`, `_lmPixiGhostCan`, `_lmPixiGhostRaster`, `_lmPixiGhostMaskQueue`,
  `_lmPixiGhostMaskPresent`), arc text (`_lmPixiGhosts`, `_lmPixiArcText`), multibox rings
  (`_lmPixiMbRings`, `_lmPixiRingOne`) and specialized public bubble/line draw helpers live in
  checked `render-pixi-fx.ts` (generating `render-pixi-fx.js`, separating raster-only vs built GPU ghost state, transactional target resizing, explicit init failure disposal and input validation).
  Native admission and geometry policy now lives in render-2d-pixi-path.ts and render-2d-pixi-removed.ts: the complete
  two-phase removed-cell resource planner, identity context gate, waves, Battle Royale,
  map-border admission and non-overlapping strips, and physical ghost-mask bounds.
  Typed pooled requests and prepared looks describe the exact resources consumed by
  the existing painter. No separate shader/cache/animation pipeline is introduced.
  Invalid ghost coordinates, negative radii, invalid blur and fractional counts reject
  before writing bounds. Existing whole-list fallback and resource rollback remain.
  B23/B24 removed-virus polygon shadows (static spike strokes and jelly-setting static
  120-pt fill/outline shadows) share the parametrized `uKernel` alpha-blur program via
  `_lmPixiRemovedGlowOwner` / `_lmPixiRemovedGlowPass` (`render-2d-pixi-removed.ts`) and
  `_lmPixiShadowSlotReserve` (`render-2d-pixi-draw.ts`) (independent H/V pairs on full physical DPR up to 8 slots and
  1 MiB polygon / 4 MiB shared coverage budgets), rendering in `_lmRemovedVirusShape` before
  the clipped body stroke while keeping shadowed virus mass labels on the fallback route.
  Shader generation (soft disc, wave annulus, danger, border, shared alpha/ghost blur and
  Canvas line adaptation) now lives in the existing native TypeScript shader owner,
  render-pixi-glsl.ts; typed admission policy lives in render-2d-pixi-path.ts and render-2d-pixi-removed.ts. No new
  script path or loader ordering. The original renderer owns all pulse animation and expiry:
  preflight conservatively reserves the maximum visual radius, without calling the mutating
  _lmEatPulseK helper. Nonfinite pulse timestamps still fall back, and so do, under a replay colour filter, a virus mass label and the Dying Light virus picture (they go through the label atlas, which has no filter of its own) (#74 O3: replays, Expanding Land, opponent-colour virus bands and the Dying Light picture of a virus (in its circle, or its jelly or static polygon: glbatch --pixi --dlvirus V1-9) are native; under Expanding Land's jelly deformation, which translates the context around Cell.draw, the reserved pictures, the clip circle of a video or raw skin and a circle virus contour are placed through that translation, _lmRemovedK; the replay colour filter, which Cell.paint takes from _lmReplayFilterCss, is drawn per draw as Canvas2D draws it: solid ink in the colour the CSS matrix makes of it on straight RGB, clamped (_lmRemovedTintRgba), pictures through the same clamped matrix as a filter role of their own (_lmPixiRemovedMatrix, beside an effect picture's hue), shadows and glows in their own colour, as Canvas2D draws a shadow from the filtered picture's alpha; glbatch --pixi V1-17 compares both with Canvas2D). Circular contours preserve the stroke and its annular shadow;
  opponent colours retain the filled disc behind the body and its inherited shadow.
  Own and unit fades (including slow-motion shrink) share the renderer-owned paint colour rules,
  without changing network colour or ownership. Food/ejects do not get cell shadows.
  Friend badges and normal/heart/smile teammate indicators use their original cached images,
  positions, opacity and order; missing/pending badges do not hide the rest of the cell. All visible
  members must pass preflight before native ink: live proxy references, replay/EL and unsupported shadows remain on the old
  whole-list path. Contours require at least one physical pixel of stroke width and at most 512
  physical pixels of outer radius; shadowed outlines and bands use the shared radius/work gate.
  Raw non-circular skins and ready video frames use the exact source texture with a pooled
  stencil circle at the moved radius, not another cropped Canvas2D raster. Cached animated
  skin halves keep the original getCachedSkin selection; versioned pictures refresh on their
  source revision, unversioned raw canvases at most once per frame. Videos retain the original
  checkVideos scheduler registration, cover/stretch geometry and fade opacity (not skin alpha).
  Decoded-frame serial/seek epoch or currentTime invalidates the existing ImageSource texture;
  there is no Pixi VideoSource playback ticker or extra video copy canvas. Ready, origin-clean
  sources are bounded to 1024px per dimension, 4 MiB RGBA each and 512 physical pixels of
  projected radius. Pending/seeking/incompatible video sources use whole-list fallback.
  Sprite masks are cleared before reuse and renderer teardown; the 64-object polygon pool
  also owns their stencil graphics.
  The original special-skin dispatcher has a read-only resource preview: it preserves the
  original first/last-distinct selection, group priority, geometry, mass-dependent images
  and Hero1 fade without writing the cell cache or running the asset loader. Ready static
  effect and commander images are reserved in the same picture pool. Gladiator uses one
  renderer-owned CSS hue filter with straight-RGB clamping before premultiplication,
  refreshed once per frame and detached before sprite reuse. Admission limits: 64 special
  pictures, 2048 physical pixels per drawn side, 4 Mi physical filter pixels shared with virus strokes, existing
  1024px source dimensions / 32 MiB extra shared texture budget. Missing/tainted assets
  retain whole-list fallback. PanicAtDisco is native: the preview names its picture only,
  and the paint runs its dancer (skin map, waves) once. The WhiteArrow startup ring goes
  through lmDrawSpecialArrow; its preview reads the clock but sets nothing (#74 O3).
  Accessory physics (#208, setting `accessoryPhysics`, on by default since 2026-12-13, an older save gets it on
  once through `lmFoldAccessoryOn`; Settings > Animation): with any cell physics (Classic, Jelly or Liquid) the
  first five accessories (ChristmasHat, King's crown, Sword, MetalOfHonor, SunGlasses) turn
  about their attachment point as their cell speeds up, brakes and turns (`lmAccessoryFrame` / `lmAccessoryAngle`
  in `world/cell-model.js`: one damped spring per accessory, driven by the drawn centre in world units and the
  cells' frame time, exact at any frame rate, at most two slots per cell, stepped once per frame). It writes no
  cell, jelly, liquid, input or network state. A turned picture is painted only on a 2D canvas
  (`lmAccessoryPaint`: Canvas2D, the PixiJS slot and overlay canvases, the raster-backed jelly route after a
  suffix barrier); the scene gate (`_lmCellFg`) sends a cell whose accessories are turned in this frame to
  its 2D canvas as it does the Gladiator, since the text pass and the stand-in draw pictures upright. At rest
  the angle is exactly 0 and every route is the one of before. Limitations: a removed (fading) cell, a
  preview and a context that cannot turn a picture draw the rest pose; a cell not drawn in the previous
  frame (off screen, another multibox or Full Map copy now drawn), a stall over 250 ms, time going back or a
  jump over 10000 units/s start again at rest; the attachment follows the radius-relative placement, not
  the jelly or liquid surface. In a Replay Studio playback the springs run on the replay's time (ACC-R01):
  a speed or direction change swings nothing (the swing is held for that frame and the velocity measured
  again), a pause holds the swing while frames are drawn, a seek, a restart and leaving the replay start at
  rest. Reverse playback rebuilds the world at each step back (a new playback generation), so it draws the
  rest pose, not a swing played backwards; a pause with no frame drawn (a hidden tab) and a generation
  change between two draws of one frame also start at rest (ACC-R07).
  `glbatch.js --self-test` checks it (#208).
  Legend 3D (#222, setting `graphics3d`, "3D Graphics", off by default, Settings > Animation): on the PixiJS
  WebGL2 backend the cell bodies are drawn as lit spheres that roll. It is
  a variant of the classic programs, not a second renderer: `_lmGlslCell(true)`, `_lmGlslJelly(true)` and
  `_lmGlslTextAtlas(banks, true)` add one per-instance (per-vertex for the jelly fill) `a_orient` and the
  functions of `_lmGlsl3d` to the classic sources, which stay byte for byte those of before (the OFF path
  draws the classic programs, writes no orientation and allocates nothing). The variants link off the frame
  (`_lmVariantLink`, `_lmVariantReady`); until then, on another backend or after a failure the frame is
  classic and the setting stays as the player chose it (`lm3dState()`: want / on / why / frames / classic /
  ordered / attempts, of the frame drawn last). A failure (a variant PixiJS will not make, a link that cannot
  start or fails) is kept for the context generation (`P.lm3dBad`, `S.fail`: no retry each frame; what was
  made of it is destroyed); a restored context links again. Ordered frames (P7: transparency, shadows, the
  replay filter, marks over the cells) draw 3D too: the ordered body runs take the variant and read the
  orientations from the cell arena's `a_orient` (`_lmPxRunDraw` points it at each run's first instance), the
  jelly fill runs from the fill's vertices. The teardown (`_lmPixiFreeOwnedDraws`) destroys the variants, the
  nick program, the orientation streams and the pending links once. The roll (`_lm3dRoll`, `cell._lm3d`) is
  a quaternion turned by the drawn world move: angle = distance / mean radius about the ground axis across
  the move, once per frame, at most 30 rad a second (a rate: the same turn at any frame rate; a ball moving
  under 30 radii a second turns exactly, a tiny fast eject is held at the rate so it does not strobe). A
  recycled object (another id), a Replay Studio seek or a world change starts a new life: its roll `q` is the
  identity and it shows its own seeded starting turn (below); no turn across a frame the cell was not drawn in, over 250 ms between
  frames, a coordinate flip (Rotate Map: `_lmCoordRev`, `vnr`), a Replay Studio start, seek or stop
  (`window._lmReplayEpoch`), time going back or a jump over 10000 units/s. Camera, zoom and map rotation
  never turn it. Replay Studio pause, rebuild, reverse playback and pace changes hold the turn and
  reanchor the sample; forward playback scales the velocity guard and angular cap by its speed.
  This is not historical orientation reconstruction on seek. #252: `q` is the roll since the life began; each life starts at its own turn (`_lm3dSeed`:
  a uniform unit quaternion from an integer hash of the cell id XOR the world key `_lm3dWorld`, an FNV-1a hash
  of the server address; no random number, so Multibox copies and Full Map sources of one server agree, and a
  replay uses its own fixed address. Two runs of a server at the same address are one world: the same id
  there starts at the same turn, a known limit, L3D-R11/R19), and the ball shows the roll after it (`_lm3dShow`, `px, py, pz`); a split piece takes
  its parent's start and roll. Lighting (`lm3dShade`, in linear light, from the view normal so it never
  rolls): wrapped Lambert (n.L + 0.3) / 1.3 from the upper left (-0.3815, -0.5220, -0.7629, shared with
  the CPU light of the jelly bands, the Expanding Land relief and the arena border), hemispheric ambient
  0.30 + 0.16 facing², Blinn-Phong specular pow(n.H, 32) x 0.12 partly in the material's colour, rim
  (1 - facing)^3 x 0.05; no outline is added. The skin is printed on the
  ball (the far half mirrored, one seam at the material equator); an animated skin (GIF, video, camera) shows
  its seeded turn and rolls like any skin, lit, and only its nick stays upright on it so the name stays
  readable (#252 L3D-R12).
  The nick is printed on the ball from the label atlas (`_lm3dNick`, one more draw after the label pass,
  depth tested against the bodies in front, in ordered frames too) where it fits at half its size or more,
  and fades out across the far side; mass, clan tags, badges, Multibox marks, timers and indicators stay
  upright; the nick is printed only where its whole box faces the viewer upright enough, never in an ordered
  frame (it would be drawn after later translucent bodies): otherwise the upright label. A virus (orientation
  w 2; a jelly virus's fill -w with its spike height, count and pixel radius) is a volumetric spiked ball
  (`_lmGlsl3dVirus`, #252): an overhead ray against a sphere of radius 1 - h and cones rooted inside it on
  staggered latitude rings over both hemispheres, the nearest hit's normal lit, a cavity between the tips;
  the filled material uses the antialiased projected union of the sphere and cone silhouettes (the
  convex hull of each cone's projected base ellipse and tip, taking the outer radial intersection
  rather than outlining the overlapping individual surfaces).
  At full detail the regular virus stroke (a third lit) and shifted glow follow the same projected
  exterior distance, blending back to the Classic outline at lower detail. Body opacity remains
  independent of stroke/glow. The fill is clipped to the original disc or fan; the existing quad
  bounds, gameplay radius and ground hazard guides are unchanged. Jelly samples the same radial
  cone exterior at its existing membrane points in one reused scratch array, then packs the fan,
  stroke and shifted glow from that shared projected perimeter. The fill carries the original
  membrane radial fraction for lighting; it is not clipped again by a different per-pixel contour.
  This is a sampled polygon (limited by the original Jelly point count, not the analytic regular
  silhouette); the physics points, texture radius, Simple fill marker and band ordering stay intact.
  No extra depth is written.
  Bounded: 10 rings and one cone per ring at most,
  pruned before trigonometry, detail only from 22
  device pixels of radius (full at 40) and at most 28 cones round the equator. The jelly fill's normal is
  divided by each vertex's distance from the centre (|w| - 1 = 1 / s, `_lm3dJellyPut`) and follows the fan's
  centre-to-edge fraction, its light normal apart from the print's, so the light and the print follow the
  membrane's outline (a bulge or a dent is the ball's rim, Jelly and Liquid alike). Food (`_lmGlslFood(true)`,
  linked with the other variants, its shader made once per food mesh and run pair: `_lm3dFoodProg`) eases from
  flat at 2.5 device pixels of radius into a small lit ball at 5; Expanding Land pellets take the same program
  (a negative `u_px` keeps their own edge), its solid rim and debris three and four lit facets inside their
  old strips. Ghosts use the same analytic surface normal and light in their existing GPU union mask
  (`_lmGlslGhostBlur`); the mask stores the lit material in premultiplied RGB, while its alpha, Gaussian
  halo, configured opacity, observation matching/culling and layer order are unchanged. The final pass
  restores the surface colour only when this frame's 3D variant is ready; small ghosts ease to flat.
  The bounded raster fallback remains flat, and Classic disjoint ghosts retain the old analytic path.
  World death particles on the native 3D stage use an explicit soft-disc instance marker
  (`_lmDeathParticle3d`): shared sphere lighting and the original radial fade stops, same centre,
  radius, motion, age and fade. Tiny particles, unsupported transforms and other backends retain
  the cached blob. The world spawn flash selects a separate lit radial material when that same
  native 3D stage is ready, preserving its radius, original alpha profile, timing and ring/ray
  geometry; other backends retain its original gradient. Ground guides, screen-space cinematic
  and accessory sprites keep their original semantics. Circular removed bodies without separately composed skin/effect
  pictures use the same material lighting in the existing soft-disc stream when the current
  GPU generation has a linked 3D variant. Their disc coverage, fade, shrink and shadow order
  stay the same. Ordinary circular cached, raw and ready video skins can use a bounded,
  independently linked spherical quad with the last presented turn held during the fade.
  The reserved shared picture source retains its existing revision/decoded-frame updates;
  stretch and cover crop happen in spherical material coordinates. The original sprite and
  stencil are still available if the optional projection is declined. Jelly and Liquid ordinary
  cells intentionally return to the existing circular fade geometry on removal; their expired
  perimeter is never reused, but the live fan's last presented material turn is retained.
  A removed virus with an ordinary circular fill uses the same lit disc, preserving its actual
  painted radius, body alpha, shadow order and independent circle/spike stroke and glow.
  When `virusSpikes` is active in Classic physics, an independently linked volumetric virus
  shader (`P.removedVirus`, sharing `_lmGlsl3d`, `_lmGlsl3dVirus` and `_lmGlslVirusStar`) renders
  the projected cone silhouettes, outlines, shifted glow and ordinary stroke shadows (`u_virusGlowEnabled == 2`)
  in two bounded passes (up to 16 slots and 4 MiB two-pass submitted fragment area), preserving body
  transparency, fade opacity, shadow order, unified planner/painter readiness (`_lmPixiRemovedVirusEligible`),
  context-restore re-linking, ownership-aware destroyed-slot disposal (disposing only per-slot meshes/shaders/geometry/uniform buffer without touching shared programs, pass uniforms, `fxQuad` or `fxDisc`),
  and fallback isolation when pending, failed, aborted, over budget, replay-tinted or Dying Light.
  Jelly/Liquid virus polygon lighting for fades remains unimplemented.
  Dying Light pictures, replay tint, picture glow, special effects and contours retain the previous route.
  Historical replay orientation is not reconstructed.
  In a 3D frame a filled body or virus casts a compact ground footprint (`_lmPixiShadowDisc`: away
  from the light by 0.21 / 0.29 of its radius, 0.87 of it, the theme's colour, blur and alpha; the GPU shadow
  pass and the ordered runs alike) and the map border gets an exterior bevel (`_lmArena3dBorder`, the Battle
  Royale danger edge `_lmArena3dDanger`), all outside the playable area. `lm3dState()` also reports an aborted
  scene (`why` 'aborted', not counted) and whether the frame's food was lit (`food`). Ejected mass is a lit
  ball without a turn. A piece of a confirmed own split or pop whose
  group has one parent (mergetimer.js `rollInherit`, main and Multibox units) takes the parent's turn
  (`_lm3dInherit`: the parent's starting turn and roll, only from a parent stepped in the current replay epoch
  and world, only in the piece's first 2 frames; a piece's state of an earlier epoch or world is a new life
  there, #252 L3D-R14/R16), then rolls on its own; several parents or a spectated split name none (the piece
  starts at its own seeded turn, identity roll). Contour rings and the jelly bands (the skin border, virus stroke and
  glow bands) keep their classic programs (unlit); WebGPU and the canvas backend draw classic. The #196 angled
  view and #201 Spherical Spectator experiments it replaced are retired (no Director switch, full-frame copy
  or aim unmap left). `glbatch.js --self-test` and `settings.js` check it (#222).
  Multibox glow on removed cells uses the original lmMbShadowColor ownership rule, only
  after the body shadow has been cleared. It renders actual image alpha with the same
  separable Gaussian function as the ghost mask, at half physical resolution (sigma 10
  in that intermediate, equivalent to Canvas shadowBlur 40 at full resolution). One
  private program, one horizontal filter and up to six per-frame colour slots serve
  circular/raw/video skins, badges, effects and marks; the shadow sprite shares the
  original texture and precedes its image. Raw/video shadow and image share the original
  circular mask; hue rotation affects the picture, not the shadow colour. Both filters
  and masks detach before reuse; all owned filters/programs are explicitly destroyed.
  Maximum 8 shadow pictures, 1 Mi estimated padded physical pixels (two half-res
  passes), shared 4 Mi filter budget including hue/polygon coverage. No new texture
  residency beyond the shared source owner. Over-budget lists fall back before ink.
  Circular map borders use the same centred hard-annulus primitive as removed contours,
  avoiding the selected-player ring's intentional half-device-pixel offset. Imported
  border blur above 40 retains Canvas2D (deformed Expanding Land borders: strips, #74 O8).
  Removed viruses retain the original independent body/stroke alpha, colour and mass state.
  Circular paths reuse analytical discs/annuli and validated glow/shadow parameters. The original
  static spike coordinate generator feeds Path2D and the native polygon path, including integer
  rounding. Static jelly and spike strokes reserve renderer-owned Pixi Graphics objects, with
  multisampled, bounded AlphaFilter coverage so overlapping stroke triangles receive opacity once.
  A list may reserve at most 64 polygon objects and 4 Mi physical pixels of estimated stroke
  filter area; the existing renderer teardown disposes their contexts and filters. Existing
  clean local virus mass rasters use the normal mark atlas when no shadow or glow affects them.
  New/unavailable label sources, inverted star geometry, polygon shadows/glow, opponent effects on viruses and other unsupported combinations keep whole-list fallback.
  Requests are bounded to 64 per pass; extra shared FX texture residency is bounded to 64
  sources / 32 MiB of RGBA source pixels and retired by the existing cache sweep. Sprite
  reservations are rolled back on rejection; the frame-local plan is cleared after the pass.
  The bridge is uploaded only in a frame that drew on `#canvas`
  where it can be seen (`P.ink` counts its 2D calls; cells wholly off screen are not drawn,
  `_lmCellOffScreen`; a `drawImage` of a kept cell with its centre off screen that lands outside the
  canvas is not counted: `P.inkOff`, `_lmPixiInkOut`).
- Layers of the page (PX-3): the background picture (custom background, Dying Light's scene) stays on
  `backgroundCanvas`, so what modules put above it (Dying Light's side figures) stays under the grid
  as before PixiJS. A canvas a module puts right after `#canvas` at its z-index (the Practice overlay,
  the Replay Studio cursor and split overlay) lies above the grid, food and sectors and
  under the cells; PixiJS shows it in the stage right above the `#canvas` bridge (`_lmPixiExtras`,
  its element `opacity(0)` meanwhile), so the order is the same. The background picture cannot be a
  layer of the PixiJS canvas: Dying Light's side figures (DOM elements, `utils/dyinglight.js` `mount`) stand
  between it and the grid, which one canvas cannot keep. `backgroundCanvas` (`#legendmod-render-background`)
  therefore stays a DOM canvas by decision (POSTR-RETIRE-B; issue 115 keeps Dying Light's background
  outside PixiJS too); only the overlay canvas left the page.
- Ordered mode (P7, `render-pixi-cells.js`): a frame `canUseWebGLScene` hands to Canvas2D for the order of what is
  drawn (`alpha`, `cellShadows`, `replay`, the `covered*` marks, `mbShadow`, `merge`, `chatNew`,
  `ownLabel`, `cinematic`) is checked again as an ordered one (`_lmPixiCanScene`, `_lmPxOrd`) and drawn
  by PixiJS in the cell order of Cell.draw: shadow (a soft disc), body, ring, labels and marks of a
  cell before the next. The same instances (`_lmCellPack`, the text pass) go in runs, a new run only
  where a body or shadow reaches something of an earlier cell of the run (`_lmPixiOrdAdd`). A cell
  `Cell.draw` draws over the cells (labels on the overlay: an effect the label pass cannot draw, a cell
  outside the GPU view, a "Player 1 & 2" glow) gets a 2D canvas of its own in its place
  (`_lmPixiSlotAdd`; renderFrame's cell loop hands it to Cell.draw, `_lmFgFor` moves it to its box).
  A cell keeps the slot it had in the last frame, so its canvas and texture keep their size (#225:
  handed out in draw order, slots went to cells of other sizes and were made again, about 90 a frame
  with 500 accessory wearers); a new cell takes a slot no cell had in the last frame, a new one while
  there are fewer slots than cells in a frame so far (`P.slotHigh`), else one of the last frame's.
  A virus glow moved by the cell shadow offsets (Cell shadows and Virus glow on, #74 C1 B40.6): a
  circle virus moves its GPU glow by `u_glowShift`; a jelly virus, whose glow band has no shift, takes
  such a slot when `_lmPixiVirusSlotSafe` proves it (current jelly points, offsets up to 32 px, glow
  and stroke up to 40; `_lmPixiSlotBounds` covers the shifted stroke and glow), else the frame stays on
  Canvas2D (`cellShadows`).
  A live video skin (`_lmPixiVideoLayer`) is a skin layer of `glSkinTexSize` (512 px on a desktop) redrawn when its
  clock's decoded-frame serial changes, or, the serial unchanged, when the net playback count of a
  file video (`_lmPixiVideoQuality`: total less dropped frames, read once per element and frame) is not
  the one of the last successful upload (#74 freshness). A cell wider on screen than the layer
  (2 size x scale x DPR) declines it and takes its ordered slot (#74 NV-V1).
  Per-cell live suffix composition (B26-B31 in `render-pixi-cells.ts` and `cell-model.ts`) journals
  ordered circular bodies, opponent bands, cell contours, verified radial live dynamic jelly
  fill/contour, circular cached skins, MB rings, and nick/mass/chat labels right after the
  slot placeholder in `textPool` while sharing the per-frame effect budget (`_lmPixiPublishRemovedEffectBudget`),
  enforcing COW label canvas pins (`_lmPixiPinRaster`/`_lmPixiCowCanvas`), skipping redundant
  slot canvas uploads (`nativeBodyF === frame`), and rolling back / replaying on unsupported
  operations (`_lmPixiSuffixBarrier`). Cell.draw's raster-backed route (a jelly body with a skin,
  then its live special effects, badges, ring and labels in the same transaction, published natively
  by `_lmPixiMirrorFinish`) is on in every WebGL build: `_lmPixiBuild` sets `P.liveJellyRasterProbe`
  and `P.liveJellyNativeProbe` (#74 C2; after a shader link failure, `P.linkFail`, the route declines).
  The replay colour filter is a colour matrix on the cell layers (its texture antialiased as the
  canvas): the clamped one of the removed fades (`_lmPixiReplayFilters`, `_lmPixiRemovedMatrix`), as
  Canvas2D clamps the straight colour before it multiplies the alpha back (glbatch --pixi V1-13). Jelly too: its runs are ranges of the jelly index lists (`cell._lmJellyI`,
  `_lmPixiOrdJSeg`), its bands start a new run where a later body reaches them, its shadow is a soft
  disc of the perimeter's mean radius. A virus's shadow follows its outline: Cell.draw's two shadows
  (its body fill's, then its stroke's, or with `virusGlow` the glow, which keeps the shadow's offsets)
  drawn by Canvas2D with the cell's own outline methods on a picture of the frame's scale, kept while
  its key holds (`_lmPixiVirusShadowPic`; the run then has no glow pass; glbatch --pixi V1-3 V1-4).
  With cell contours a shadow is that of the stroked ring (the outer
  soft disc less the inner one, `_lmGlslSoftDisc`). A hard shadow (blur 0) of a fill has the mean of
  the two edges Chrome's GPU canvas rasters it with (a one pixel ramp, or by its place on the canvas the
  pixel square's coverage); a ring's has the ramp. Cell.draw is split into `tick`
  (redrawed, moveCell) and `paint`.
- Instance arenas (`_lmPxArena`, `render-pixi-init.js`): the draws whose number grows with the scene
  (the ordered runs' bodies, every label batch, the runs' shadows, the ring of one cell) take their
  instances from one buffer and geometry per kind and are drawn at their offset (`_lmPxRun`,
  `_lmPxRunDraw`: a RenderContainer per draw, no GL object), so the GL buffers and vertex arrays do
  not grow with the runs (`glbatch.js --pixi`, Full Map rounds).
- `canUseWebGLScene` keeps its rules; `_lmPixiCan` gives what PixiJS cannot draw yet: `pixiLoading`,
  and `pixiTodo` while a part is not made (label meshes, skin arrays, jelly meshes) (those frames are Canvas2D on `#canvas`, seen through the
  bridge). PixiJS frames count as `pixi` in `_lmGlWhyN`.
- Tests: `node developers/tests/glbatch.js --pixi`
  (Chrome: bodies, grid, food and the Expanding Land land against the custom WebGL renderer of a
  frozen reference read from git (`PIXI_REF`; the working copy has none), the stand-in context's
  layers against Canvas2D, the ordered mode, Full Map rounds: no GL object, PixiJS texture, mesh or
  atlas page more from round to round; `--only TEXT` for some cases), `node developers/tests/glbatch.js`
  (PixiJS against Canvas2D and the PNG goldens). Play it locally: `node developers/tests/lib/bench-client.js --visible`
  (another backend: `--query renderer=webgpu` or `renderer=canvas`).

### WebGPU measurement (#74, D9)

WebGPU stays opt-in (`?renderer=pixi-webgpu`) until it passes the decision rule below; the default
backend is not changed by a measurement. Measured 2026-12-04/05 with the bench of 78a518262 (the
first run, Intel desktop with anti-aliasing on, at 5823137fa: without the page-screenshot timeout) in
Chrome 158 (headless,
real adapters: `meta.adapter` gave `fallback: false`, so no SwiftShader and no `--visible` run was
needed).

Scenes: the three COMPARE_DEFAULTS, the skins-plus-labels scene of the `bots` preset (150 players,
each with its own skin image and name) and the phone view (915x412 at DPR 2) of all four; anti-aliasing
on (the default) and off. Frame p95 / p99 in ms (frames unthrottled, median of 3 repeats); every row
VALID (the expected backend in every frame, no page errors, no failed present). The machine was busy:
other headless Chrome tests shared it, and the in-page CPU check was 55-66 ms against about 32 ms idle
(the gate's `busy` limit is 1.4x). Ratios inside one comparison are indicative; the absolute numbers are not a
baseline: 7 of the 8 Intel Canvas2D scenes had long tasks (400-960 ms/s), 1 of the 8 NVIDIA ones.

#### Intel UHD Graphics (Xe gen-12lp, the default adapter)

| scene | view | AA | Pixi WebGL2 p95 / p99 | Pixi WebGPU p95 / p99 | WebGPU ÷ WebGL2 p95 / p99 | Canvas2D p95 / p99 | Pixi WebGL2 ÷ Canvas2D p95 |
|---|---|---|---|---|---|---|---|
| b100-f2000-s1 | 1600x900 DPR 1 | on | 9.69 / 12 | 71.55 / 73.65 | 7.38 / 6.14 | 130.55 / 149.17 | 0.07 |
| b100-f2000-s1 | 1600x900 DPR 1 | off | 8.5 / 10 | 72.37 / 72.84 | 8.51 / 7.28 | - | - |
| b1000-f10000-s2 | 1600x900 DPR 1 | on | 52.22 / 54.86 | 328.1 / 341.3 | 6.28 / 6.22 | 215.23 / 257.81 | 0.24 |
| b1000-f10000-s2 | 1600x900 DPR 1 | off | 52.1 / 56.75 | 326.45 / 332.65 | 6.27 / 5.86 | - | - |
| b400-f10000-s16-fullmap-ids | 1600x900 DPR 1 | on | 14.6 / 29.16 | 69.18 / 71.61 | 4.74 / 2.46 | 166.48 / 182.49 | 0.09 |
| b400-f10000-s16-fullmap-ids | 1600x900 DPR 1 | off | 16.17 / 30.18 | 69.76 / 71.84 | 4.31 / 2.38 | - | - |
| b150-f2000-s1-bots0.0001 (skins, labels) | 1600x900 DPR 1 | on | 13.12 / 16.26 | 141.75 / 143.2 | 10.80 / 8.81 | 156.8 / 165.65 | 0.08 |
| b150-f2000-s1-bots0.0001 (skins, labels) | 1600x900 DPR 1 | off | 15.34 / 27.06 | 149.73 / 156.37 | 9.76 / 5.78 | - | - |
| b100-f2000-s1 | 915x412 DPR 2 | on | 8 / 10.11 | 55.23 / 55.66 | 6.90 / 5.51 | 285.86 / 697.85 | 0.03 |
| b100-f2000-s1 | 915x412 DPR 2 | off | 6.91 / 8.7 | 54.93 / 55.66 | 7.95 / 6.40 | - | - |
| b1000-f10000-s2 | 915x412 DPR 2 | on | 46.7 / 50.13 | 201.92 / 218.3 | 4.32 / 4.35 | 121.48 / 155.6 | 0.38 |
| b1000-f10000-s2 | 915x412 DPR 2 | off | 39.95 / 42.08 | 193.91 / 208.46 | 4.85 / 4.95 | - | - |
| b400-f10000-s16-fullmap-ids | 915x412 DPR 2 | on | 16.32 / 30.9 | 52.92 / 54.99 | 3.24 / 1.78 | 13.53 / 16.55 | 1.21 |
| b400-f10000-s16-fullmap-ids | 915x412 DPR 2 | off | 12.12 / 12.8 | 54.64 / 55.08 | 4.51 / 4.30 | - | - |
| b150-f2000-s1-bots0.0001 (skins, labels) | 915x412 DPR 2 | on | 11.8 / 12.96 | 88.3 / 89.88 | 7.48 / 6.94 | 164.91 / 181.47 | 0.07 |
| b150-f2000-s1-bots0.0001 (skins, labels) | 915x412 DPR 2 | off | 8.7 / 9.64 | 87.53 / 96.45 | 10.06 / 10.01 | - | - |

#### NVIDIA GeForce RTX 3050 Ti Laptop (ampere, `--high-performance-gpu`)

| scene | view | AA | Pixi WebGL2 p95 / p99 | Pixi WebGPU p95 / p99 | WebGPU ÷ WebGL2 p95 / p99 | Canvas2D p95 / p99 | Pixi WebGL2 ÷ Canvas2D p95 |
|---|---|---|---|---|---|---|---|
| b100-f2000-s1 | 1600x900 DPR 1 | on | 6.8 / 9.06 | 76.68 / 86 | 11.28 / 9.49 | 13.52 / 15.49 | 0.50 |
| b100-f2000-s1 | 1600x900 DPR 1 | off | 6.4 / 7.2 | 70.57 / 71.28 | 11.03 / 9.90 | - | - |
| b1000-f10000-s2 | 1600x900 DPR 1 | on | 53.08 / 131.9 | 428.56 / 434.99 | 8.07 / 3.30 | 98.12 / 105.28 | 0.54 |
| b1000-f10000-s2 | 1600x900 DPR 1 | off | 51.54 / 52.78 | 338.14 / 346.67 | 6.56 / 6.57 | - | - |
| b400-f10000-s16-fullmap-ids | 1600x900 DPR 1 | on | 13.66 / 18.59 | 70.8 / 85.15 | 5.18 / 4.58 | 34.76 / 36.8 | 0.39 |
| b400-f10000-s16-fullmap-ids | 1600x900 DPR 1 | off | 14.8 / 27.24 | 69.41 / 71.49 | 4.69 / 2.62 | - | - |
| b150-f2000-s1-bots0.0001 (skins, labels) | 1600x900 DPR 1 | on | 11.66 / 13.6 | 159.5 / 175.9 | 13.68 / 12.93 | 34.42 / 35.52 | 0.34 |
| b150-f2000-s1-bots0.0001 (skins, labels) | 1600x900 DPR 1 | off | 10.34 / 13.76 | 156.58 / 158.94 | 15.14 / 11.55 | - | - |
| b100-f2000-s1 | 915x412 DPR 2 | on | 5.6 / 6.68 | 53.24 / 56.4 | 9.51 / 8.44 | 6.2 / 6.8 | 0.90 |
| b100-f2000-s1 | 915x412 DPR 2 | off | 4.8 / 5.34 | 51.85 / 54.43 | 10.80 / 10.19 | - | - |
| b1000-f10000-s2 | 915x412 DPR 2 | on | 33.26 / 34.96 | 171.88 / 186.04 | 5.17 / 5.32 | 50.4 / 51.86 | 0.66 |
| b1000-f10000-s2 | 915x412 DPR 2 | off | 33.8 / 34.68 | 167.2 / 183.04 | 4.95 / 5.28 | - | - |
| b400-f10000-s16-fullmap-ids | 915x412 DPR 2 | on | 11.3 / 12.24 | 48.54 / 53.92 | 4.30 / 4.41 | 12.3 / 14.21 | 0.92 |
| b400-f10000-s16-fullmap-ids | 915x412 DPR 2 | off | 10.5 / 11.79 | 53.79 / 55.02 | 5.12 / 4.67 | - | - |
| b150-f2000-s1-bots0.0001 (skins, labels) | 915x412 DPR 2 | on | 7.4 / 8.48 | 71.57 / 72.04 | 9.67 / 8.50 | 10 / 12.12 | 0.74 |
| b150-f2000-s1-bots0.0001 (skins, labels) | 915x412 DPR 2 | off | 6.9 / 7.52 | 71.57 / 79.01 | 10.37 / 10.51 | - | - |

Why WebGPU loses: the LM programs are GLSL on raw WebGL2, so on WebGPU `_lmPixiCan` declines every
cell scene (`whyCounts` all `pixiTodo`, GL share 0): Canvas2D draws the frame and PixiJS uploads the
whole `#canvas` bridge every frame (1600x900: 1 draw and 5906 KB uploaded per frame), with long
tasks of up to 990 ms/s. PixiJS WebGL2 draws every frame itself (`whyCounts` all `pixi`, GL share 1).
What is measured is the bridge, not a WebGPU renderer.

Decision rule (pixi plan, section 2), all needed for an adapter class to enter `auto`:

- (a) every `glbatch.js --pixi` case passes on WebGPU: **not met**. The harness draws the `--pixi`
  cases on a PixiJS WebGL renderer it makes itself (`autoDetectRenderer({ preference: 'webgl' })`)
  and the comparisons are of LM programs that WebGPU does not build; a WebGPU run has nothing to
  compare until WP-G's WGSL programs exist.
- (b) frame p95 <= 0.90x PixiJS WebGL2 in at least 2 of the 4 scenes, none above 1.05x, p99 not
  above 1.05x, on at least 2 adapters: **not met**. Measured on 2 adapters (the Intel iGPU and the
  NVIDIA dGPU of this laptop), WebGPU is 3.2-15.1x WebGL2's p95 and 1.8-12.9x its p99 in every scene,
  view and anti-aliasing setting.
- (c) `whyCounts` and bridge share equal to WebGL2's: **not met** (all `pixiTodo` against all `pixi`).
- (d) a 30-minute soak with 0 device-lost and 0 validation errors: not run; it waits for (a)-(c).
- (e) owner approval: not asked; it waits for (a)-(d).

Result: WebGPU stays opt-in (`?renderer=pixi-webgpu`). What remains is WP-G (after R): rank-separated
depth, `firstInstance` draws, WGSL twins of the world, FX, cell, jelly, text and filter programs, the
texture-upload layer, limits and compile errors; then this measurement again (plus the glbatch
`--pixi` cases on WebGPU and the soak) on the Intel iGPU and at least one other adapter.

Canvas2D baseline for B6: the Canvas2D column is direct Canvas2D (`?renderer=canvas`, which before
#74 R drew with the Canvas2D painters alone; now it is the PixiJS canvas backend) in the same
runs. B6's CanvasRenderer passes when `pixi-canvas` p95 <= 1.10x direct Canvas2D on these scenes;
compare both in one run (same adapter and view), not against the
numbers above, which a busy machine made noisy (Intel's Canvas2D rows above all). The plan's pass
condition is with WebGL off in Chrome (`--disable-webgl`); these runs had WebGL available. PixiJS WebGL2 was
0.03-1.21x direct Canvas2D's p95 here (0.34-0.92x on NVIDIA).
