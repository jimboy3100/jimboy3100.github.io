# Render: PixiJS, WebGL2 and Canvas2D

The `window.drawRender` object (also `window.legendmod2`), spread over these files. The GPU scene is
drawn by PixiJS (the default renderer, below) or by WebGL2 (Settings "Renderer: PixiJS" off, or when
PixiJS cannot run), for the cell scene when a frame allows it; Canvas2D draws everything else and is
the fallback of a frame. Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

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
`frametime.js`, `weightcamera.js`, `skincache.js`, `fullmapgpu.js`, `cellcolors.js --no-chrome`, `pixiscene.js`, `pixibackend.js`. Headless Chrome checks (`glbatch.js`, `glbatch.js --pixi`,
`skinbanks.js`, `skinqueue.js`, `bench.js`) are for releases only.

## PixiJS (the default renderer)

PixiJS 8.23.0 (`LMexpress/vendor/pixi-8.23.0.min.js`) draws the GPU scene for every player unless the
Settings switch "Renderer: PixiJS" (`pixiRenderer`, with Anti-aliasing) is off: then WebGL2 as before.
`?renderer=pixi`, `=pixi-webgpu`, `=webgl` or `=canvas` chooses over the setting for that page only (not
stored; the Settings switch changed on the page decides again). `pixi-webgpu` is the opt-in WebGPU
backend (WebGPU stays opt-in until it measurably wins, #74): PixiJS on WebGPU first, then PixiJS WebGL2. `canvas` is a Canvas2D page: WebGL acceleration off
for it (`_lmGlOff`, which every "acceleration off" test asks; the saved `webgl2Acceleration` is not
changed), so neither WebGL frames nor PixiJS. A choice
an older version stored in `localStorage.lmRenderer` counts once, for the next page without a query,
and is removed.

- Start and fallback (`render-pixi-init.js`, `_lmPixiTick` at every frame start): `setCanvas` always
  sets up WebGL, which draws until PixiJS is ready. PixiJS is loaded through the feature loader
  (`L.load('pixi')`, never at boot, only with WebGL acceleration on and WebGL2, `_lmGl2Ok`: else the
  bundle is not downloaded and no PixiJS canvas added) on a hidden canvas beside it;
  once its async init is done, the start of the next frame hands over (`_lmPixiAdopt`: the WebGL
  contexts lost and their canvases removed, their GL objects and skin / label caches dropped; the
  PixiJS context and canvas are checked first, a cleanup step that throws does not stop the others,
  and the PixiJS canvas is shown and ready only after its stage and size), and
  that frame is drawn by PixiJS: no blank frame. If the library does not load (or not within 15 s),
  its init throws, the GPU gives no WebGL2, a shader does not link (`_lmPixiLinkWatch`), a frame
  throws (`_lmPixiPresent`), or its context is lost and not restored within 5 s of frames (time with a
  phone app or tab in the background is not counted), the WebGL renderer draws (`_lmPixiFail`, one
  console note). Then the failure chain (`_lmPixiFailStep`, 2 s of frames later, `_lmPixiRetryMs`): the
  failed backend is made once more on a fresh canvas (skins and label atlas uploaded again), then the
  next backend of `_lmPixiChain`; after the last one (or when the library itself did not load) the
  WebGL renderer stays for the rest of the page. A change of backend is told once per page in a toast
  naming what draws now (`_lmPixiNotice`, `_lmPixiBackendLabel`). Each candidate has its own hidden
  canvas and backend (`P.kind`; `P.backend` is the made renderer's name, checked per backend by
  `_lmPixiBackendBad`). On WebGPU (`?renderer=pixi-webgpu`, `isWebGPUSupported` asked first; no
  adapter: the next backend at once) a lost device is never restored (it fails into the chain) and an
  uncaptured error fails the next present; the LM programs are GLSL on raw WebGL2, so none is built
  there and `_lmPixiCan` declines every cell scene (Canvas2D through the bridge) until WebGPU programs
  exist. Overlay canvases whose computed visibility is hidden (HUD hide) are left out of the stage
  (`_lmPixiExtras`). Tests: `node developers/tests/pixibackend.js` (quick). The switch changed applies at the next frame,
  both ways, without a reload (`_lmPixiDrop` sets WebGL up as `setCanvas` does). Frames PixiJS cannot
  draw yet are Canvas2D, as WebGL's are.
- A `window.PIXI` already on the page (a userscript's): used as it is only when its `VERSION` is ours
  (`_lmPixiVer`, 8.23.0). Any other version is left alone and the WebGL renderer draws (one console
  note): loading ours would replace `window.PIXI` under that script, and keeping ours privately while
  giving `window.PIXI` back would mean every `render-pixi-*.js` file reading PIXI from `drawRender`
  instead of `window.PIXI`. A script that sets another `window.PIXI` after ours loaded is not guarded.
- `render-pixi-init.js`: the choice, the lazy load, the one PixiJS canvas in the place of `glCanvas`
  (no `gl` / `gridGl` while it draws), resize, context loss, the bridge of `#canvas` (a sprite of it; `#canvas` itself gets
  `filter: opacity(0)`, its taps stay), frame start and present (`render()` after `renderFrame`).
- `render-pixi-cells.js`: bodies, viruses, ejected mass: the GLSL of `initWebGL` (`_lmGlslCell`) and
  the instance writer of `drawWebGLCellBatch` (`_lmCellPack`) in one instanced Mesh.
  Skins: the WebGL upload queue and layers (`uploadSkinTexture`, `_lmSkinGpuPut`) on PixiJS's context
  (`_lmSkinGl`), the two skin arrays PixiJS texture array sources (`_lmGlSkinArrayMake`, `_lmSkinBankAdd`).
  Jelly: the vertex / index writer of the jelly batch (`_lmJellyPack`) and its GLSL (`_lmGlslJelly`) in an
  indexed fill mesh and a band mesh, depth LEQUAL.
- `render-pixi-text.js`: nicks, mass, merge timer and the per-cell marks: the WebGL text pass
  (`_lmTextPassCells`), its rasterizer and label atlas (pages as PixiJS texture array sources,
  `_lmTextGl`), each batch one Mesh with the atlas GLSL (`_lmGlslTextAtlas`), depth LEQUAL.
  Fonts that finish loading (`window._lmFontRev`, one `loadingdone` listener in `runtime-globals.js`)
  give the nick and FX text keys, the mass style, the measured label widths (`_lmEmCheck`) and the FX
  text offsets (`_lmPixiTextOff`) a new revision: labels rastered with a fallback font are made again,
  the old entries leave by the caches' own trimming.
- `render-pixi-world.js`: grid (`_lmGlslGrid`, `_lmGridUniforms`), helper rings (`_lmGlslHelperRings`,
  `_lmRingsPack`) and food (`_lmGlslFood`, `_lmFoodPrep` / `_lmFoodFill`) under the bridge. The food layer
  lies in the Canvas2D order, over the map and help layers (sectors, borders and their glow, virus
  ranges, waves, Battle Royale, helpers): `_lmFoodGpuOk` sends the food to Canvas2D on `#canvas` only
  when `#canvas` already holds ink this frame (its instrumented context, `P.ink`). Pellet colours are
  any opaque CSS colour (`_lmFoodRGB`); translucent ones stay with Canvas2D. The other layers of
  `gridGl` (grid, rings, debris) are drawn with its blend (premultiplied `gridGl`, `_lmGlBlend` 1:
  PixiJS's `normal-npm`) straight on the canvas where `gridGl` lies (`_lmPixiGridGroup`); on a
  multisampled canvas the helper rings' quads are a pixel wider with the pixels outside their own quad
  discarded (`_lmPixiRingPad`), so they keep `gridGl`'s pixels. A frame that draws Expanding Land
  triangles on a multisampled canvas draws the layers into one render texture without multisampling
  instead, shown with the premultiplied blend (one full-screen pass more). Pixel-equal in glbatch.
  Expanding Land: the triangles
  `drawLegendWorldMapMaterialWebGL` / `drawLegendWorldMapDebrisWebGL` write, one mesh per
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
  (`_lmPixiDiscImg`, the death cinematic's skins). The spawn burst is in the layer over the cells. The
  team pie and the Expanding Land death cinematic stay on `overlayCanvas` (base z + 4) as with WebGL,
  above the overlay marks and the PixiJS canvas (z + 3): master's order (the move into the PixiJS layer
  fixed nothing; it put them under those marks). Text over 256 raster pixels, and a label the atlas
  cannot take (the text pass unavailable, the atlas full), is drawn from a raster of its own (up to
  2048 px, in the atlas quad's box; only text that can be on the canvas; the rasters of the frame stay
  cached) as a picture sprite, not scaled up or dropped (#74 O1/O2); the ghost
  arc-label raster cap is 1024 CSS pixels times the DPR within the texture size (O5). What it cannot
  draw (rotated text, other gradients and clips) is counted (`P.fxMiss`, the last reason `P.fxMissWhy`; each reason in `P.fxMissBy` only
  while a diagnostic sets it to `{}`: `glbatch.js --pixi` lists them). Waves and Battle Royale have native routes when their preflight
  succeeds. Standard rectangular and undeformed circular border glow (blur up to 40, the theme slider maximum) is native;
  wider or deformed glow retains the original Canvas2D path. Overlapping ghost discs use one GPU
  union mask and separable blur; an allocation/size rejection finishes the already reconciled ghost
  pass on Canvas2D, preserving skin and label order. Removed fades share the original
  Cell.moveCell/draw/tick/paint path. Simple bodies are analytical discs through 128 physical
  pixels of radius; larger bodies (up to 8192 physical pixels) reuse the original cached
  Canvas2D disc bitmap as a Pixi sprite.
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
  retirement. The vendored PixiJS boundary uses structural resource contracts, with no
  runtime import or new dependency. Failed sprite construction consumes no slot; a texture
  already created before that failure still counts against its bounded extra residency.
  Generated classic JS retains the existing script paths and loading order.
  Stand-in paint, path state, shape/removed-cell drawing, text/image/batch adapters,
  context constructor, FX builder, group helper, layer/frame lifecycle and screen transform
  also live in the checked `render-2d-overlays.ts` owner: `_lmPixiInstallPath`,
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
  Native admission and geometry policy now lives in render-2d-overlays.ts: the complete
  two-phase removed-cell resource planner, identity context gate, waves, Battle Royale,
  map-border admission and non-overlapping strips, and physical ghost-mask bounds.
  Typed pooled requests and prepared looks describe the exact resources consumed by
  the existing painter. No separate shader/cache/animation pipeline is introduced.
  Invalid ghost coordinates, negative radii, invalid blur and fractional counts reject
  before writing bounds. Existing whole-list fallback and resource rollback remain.
  B23/B24 removed-virus polygon shadows (static spike strokes and jelly-setting static
  120-pt fill/outline shadows) share the parametrized `uKernel` alpha-blur program via
  `_lmPixiRemovedGlowOwner` / `_lmPixiRemovedGlowPass` and `_lmPixiShadowSlotReserve` in
  `render-webgl-shaders.ts` (independent H/V pairs on full physical DPR up to 8 slots and
  1 MiB polygon / 4 MiB shared coverage budgets), rendering in `_lmRemovedVirusShape` before
  the clipped body stroke while keeping shadowed virus mass labels on the fallback route.
  Shader generation (soft disc, wave annulus, danger, border, shared alpha/ghost blur and
  Canvas line adaptation) now lives in the existing native TypeScript shader owner,
  render-webgl-shaders.ts; typed admission policy lives in render-2d-overlays.ts. No new
  script path or loader ordering. The original renderer owns all pulse animation and expiry:
  preflight conservatively reserves the maximum visual radius, without calling the mutating
  _lmEatPulseK helper. Nonfinite pulse timestamps, a replay colour filter and Expanding Land's jelly deformation still fall back (#74 O3: replays, Expanding Land, opponent-colour virus bands and the Dying Light picture of a circle virus are native). Circular contours preserve the stroke and its annular shadow;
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
  border blur above 40 and deformed Expanding Land paths retain Canvas2D.
  Removed viruses retain the original independent body/stroke alpha, colour and mass state.
  Circular paths reuse analytical discs/annuli and validated glow/shadow parameters. The original
  static spike coordinate generator feeds Path2D and the native polygon path, including integer
  rounding. Static jelly and spike strokes reserve renderer-owned Pixi Graphics objects, with
  multisampled, bounded AlphaFilter coverage so overlapping stroke triangles receive opacity once.
  A list may reserve at most 64 polygon objects and 4 Mi physical pixels of estimated stroke
  filter area; the existing renderer teardown disposes their contexts and filters. Existing
  clean local virus mass rasters use the normal mark atlas when no shadow or glow affects them.
  New/unavailable label sources, inverted star geometry, polygon shadows/glow, Dying Light virus
  pictures, opponent effects on viruses and other unsupported combinations keep whole-list fallback.
  Requests are bounded to 64 per pass; extra shared FX texture residency is bounded to 64
  sources / 32 MiB of RGBA source pixels and retired by the existing cache sweep. Sprite
  reservations are rolled back on rejection; the frame-local plan is cleared after the pass.
  The bridge is uploaded only in a frame that drew on `#canvas`
  where it can be seen (`P.ink` counts its 2D calls; cells wholly off screen are not drawn,
  `_lmCellOffScreen`; a `drawImage` of a kept cell with its centre off screen that lands outside the
  canvas is not counted: `P.inkOff`, `_lmPixiInkOut`).
- Layers of the page (PX-3): the background picture (custom background, Dying Light's scene) stays on
  `backgroundCanvas`, so what modules put above it (Dying Light's side figures) stays under the grid
  as with WebGL. A canvas a module puts right after `#canvas` at its z-index (the Practice overlay,
  the Replay Studio cursor and split overlay) lies with WebGL above the grid, food and sectors and
  under the cells; PixiJS shows it in the stage right above the `#canvas` bridge (`_lmPixiExtras`,
  its element `opacity(0)` meanwhile), so the order is the same.
- Ordered mode (P7, `render-pixi-cells.js`): a frame WebGL hands to Canvas2D for the order of what is
  drawn (`alpha`, `cellShadows`, `replay`, the `covered*` marks, `mbShadow`, `merge`, `chatNew`,
  `ownLabel`, `cinematic`) is checked again as an ordered one (`_lmPixiCanScene`, `_lmPxOrd`) and drawn
  by PixiJS in the cell order of Cell.draw: shadow (a soft disc), body, ring, labels and marks of a
  cell before the next. The same instances (`_lmCellPack`, the text pass) go in runs, a new run only
  where a body or shadow reaches something of an earlier cell of the run (`_lmPixiOrdAdd`). A cell
  `Cell.draw` draws over the cells (labels on the overlay: an effect the label pass cannot draw, a cell
  outside the GPU view, a "Player 1 & 2" glow) gets a 2D canvas of its own in its place
  (`_lmPixiSlotAdd`; renderFrame's cell loop hands it to Cell.draw, `_lmFgFor` moves it to its box).
  Per-cell live suffix composition (B26-B31 in `render-pixi-cells.ts` and `cell-model.ts`) journals
  ordered circular bodies, opponent bands, cell contours, verified radial live dynamic jelly
  fill/contour, circular cached skins, MB rings, and nick/mass/chat labels right after the
  slot placeholder in `textPool` while sharing the per-frame effect budget (`_lmPixiPublishRemovedEffectBudget`),
  enforcing COW label canvas pins (`_lmPixiPinRaster`/`_lmPixiCowCanvas`), skipping redundant
  slot canvas uploads (`nativeBodyF === frame`), and rolling back / replaying on unsupported
  operations (`_lmPixiSuffixBarrier`).
  The replay colour filter is a colour matrix on the cell layers (its texture antialiased as the
  canvas). Jelly too: its runs are ranges of the jelly index lists (`cell._lmJellyI`,
  `_lmPixiOrdJSeg`), its bands start a new run where a later body reaches them, its shadow is a soft
  disc of the perimeter's mean radius. With cell contours a shadow is that of the stroked ring (the outer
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
- Tests: `node developers/tests/pixiscene.js` (quick), `node developers/tests/glbatch.js --pixi`
  (Chrome: bodies against the WebGL batch, grid and food against `gridGl`, the stand-in context's
  layers against Canvas2D, the Expanding Land land against `gridGl`, the ordered mode, Full Map rounds:
  no GL object, PixiJS texture, mesh or atlas page more from round to round; `--only TEXT` for some
  cases), `node developers/tests/fullmapgpu.js --pixi` (those Full Map rounds). Play it locally:
  `node developers/tests/lib/bench-client.js --visible` (WebGL: `--query renderer=webgl`).
