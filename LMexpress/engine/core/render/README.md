# Render: WebGL2 and Canvas2D

The `window.drawRender` object (also `window.legendmod2`), spread over these files. Two renderers draw
the same world: WebGL2 for the cell scene when a frame allows it, Canvas2D for everything else and as
the fallback. Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `render-2d-overlays.js`: `drawRender.init`, the frame loop `drawRender.render`, Canvas2D food,
  guides, minimap battle area, ghosts and fallbacks.
- `render-frame.js`: `setView` (camera) and `renderFrame` (one frame).
- `render-webgl-init.js`: canvases, the GL state cache (`_lmGlPass`), `canUseWebGLScene` and its reasons.
- `render-webgl-shaders.js` (`initWebGL`, shaders, skin texture uploads), `render-webgl-cells.js`
  (`drawWebGLCellBatch`: bodies and jelly), `render-webgl-text.js` (label atlas),
  `render-webgl-shapes.js` (borders, rings, lines), `render-webgl-land.js` (terrain, food, debris),
  `render-el-map.js` (Expanding Land map deformation and effects).
- Canvas2D cells: `Cell.draw` in `../world/cell-model.js`.

## Responsibilities

- One `requestAnimationFrame` loop: FPS limit, Replay Studio hold, then `renderFrame`.
- Per frame: camera (`setView`), the cell scene in WebGL or Canvas2D, the overlay marks above it.
- GPU resources: two contexts, `gl` (cells, skins, labels, rings) and `gridGl` (grid, Expanding Land
  map, food, helper rings, zone); skin texture arrays (`glSkinArray`, a second bank `glSkinArray2`).

## Invariants

- `drawRender.render` always schedules the next frame, also when `renderFrame` throws.
- Every draw pass starts with `_lmGlPass(gl, prog, vao, blend, depthFunc, depthWrite)`, which sets all
  the state it draws with; no pass relies on what the previous one left. Program, VAO, BLEND /
  DEPTH_TEST / CULL_FACE, blend function and viewport change only through `_lmGlProgram`, `_lmGlVao`,
  `_lmGlCap`, `_lmGlBlend`, `_lmGlViewport` (cache `_lmGlSt` per context). The cache is reset when a
  context is made or restored and after `_lmSkinGpuPut`.
- The `gridGl` members are reset in named groups (`_lmGlSets`: grid, retry, rings, elMap, ...) by one
  helper, `_lmGlDispose(gl, names, zero)` (render-webgl-init.js): it deletes their programs, VAOs and
  buffers on a live context (`gl` null: nothing deleted) and sets them to null; the context-loss and
  restore handlers and the lazy builders use it.
- `_lmGlGen` (render-webgl-shaders.js) goes up on every `webglcontextlost` and `webglcontextrestored`
  of `gl`: a skin upload job carries the generation it was queued in and is dropped when it differs
  (a restored context is the same object, so `gl` alone cannot tell).
- Fallback rule: `canUseWebGLScene` is a capability and safety gate, not a second renderer choice. A
  frame it refuses is drawn whole by Canvas2D; the reason is left in `_lmGlWhy` (`GLW`, names in
  `GLW_IDS`, e.g. `off` when the setting `webgl2Acceleration` is false, `contextLost`) and counted by
  `renderFrame` in `_lmGlWhyN`.
- Parity: a frame drawn by WebGL plus the overlay must equal the same scene drawn in Canvas2D order
  (`overlayfx.js` checks it pixel by pixel). A visual change goes into both paths.
- A skin layer drawn in this or the previous frame is never reused (see `skincache.js`).
- Labels made in the text pass are drawn on the atlas's staging canvas and reach their slots together
  (`_lmTextStageFlush`: one canvas upload, one GPU copy each); every path that draws from the atlas or
  puts a label there directly flushes the stage first.

## Entry points

`drawRender.init()`, `drawRender.render(ts)`, `renderFrame()`, `setView()`, `canUseWebGLScene(cells)`,
`drawWebGLCellBatch(cells)`, `_lmGlPass(...)`, `_lmScheduleSkinUploads()`, `_lmSkinGpuPut(src, layer, copy)`.

## Verification

`node developers/tests/<name>.js`: `renderbatch.js`, `overlayfx.js`, `gltextstate.js`, `textskin.js`,
`viewbounds.js`, `hotpaths.js`, `jelly.js`, `jellycadence.js`, `gridclear.js`, `spawnburst.js`,
`frametime.js`, `weightcamera.js`, `skincache.js`, `fullmapgpu.js`, `cellcolors.js --no-chrome`. Headless Chrome checks (`glbatch.js`,
`skinbanks.js`, `skinqueue.js`, `bench.js`) are for releases only.
