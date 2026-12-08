/* engine/core/render/render-2d-overlays.js and the render-2d-*.js files split out of it (checked): their
 * members of drawRender are typed in render.d.ts (DrawRender, the render-2d-overlays.js section); here the
 * `this` their frame drawers see and the page globals they use by their bare name, with the file that
 * defines them. */

/* drawRender inside a frame: renderFrame (render-frame.js) returns before drawing anything when
 * there is no 2D context (`if (!this.ctx) return`), so the drawers it calls after that test
 * (drawHelpers, drawFood, drawGhostCells, drawMiscRings, drawRMB ...) see this.ctx set */
type DrawRender2D = DrawRender & { ctx: CanvasRenderingContext2D };

/* multibox/mb-camera-hud.js (checked): lmUnitCellsInto and lmPlayGate are typed by its JSDoc */
/* multibox/mb-players.js (checked): lmMbMainHeld is typed by its JSDoc */
/* multibox/mb-food-dedup.js (checked): lmFoodDrawList, lmFoodDrawOnlyList, lmSrcContributes, _lmMbFeed
 * and _lmMbGrow are typed by its JSDoc */
/* multibox/mb-ghosts.js (checked): the ghost matcher's per-ghost arrays (_lmGhostX ...), its limits
 * (LM_GHOST_COV_SLACK ...) and helpers (lmSrcMainFresh, lmGhostRowLevel, lmGhostName, lmGhostMassMax,
 * _lmGhostMatch) are typed by its JSDoc */
/* LM_TILE_SETTLED, LM_GHOST_TOL0, LM_GHOST_SPEED: engine/spect.js (checked), typed by its JSDoc */
/* no current file defines it: render() calls it only when typeof says it is a function */
declare function ogarhusettings(): void;
/* Show viewports: a connection's food box (n pellets; 0: none) and a settled view of the grid
 * (r its real box, d the box drawn after _lmViewTrim; [minX, minY, maxX, maxY]) */
interface LmViewBox { minX: number; minY: number; maxX: number; maxY: number; n: number; }
interface LmViewGridEntry { name: string; r: number[]; d: number[]; }
/* drawRender._lmEachView: one connection's server view [minX, minY, maxX, maxY] in the main display
 * frame; kind 0 current, 1 a settled verified spectator view (Show viewports trims it), 2 stale or
 * unverified */
type LmViewEmit = (name: string, minX: number, minY: number, maxX: number, maxY: number, color: string, kind: 0 | 1 | 2) => void;
/* performance.memory (Chromium only): the JS heap, logged with a stall */
interface Performance { readonly memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }; }
/* the loaded flags of the render-2d-*.js files split out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT) */
interface Window {
    _lmCore_render_2d_pixi_ctx?: boolean; /* render-2d-pixi-ctx.js */
    _lmCore_render_2d_pixi_draw?: boolean; /* render-2d-pixi-draw.js */
    _lmCore_render_2d_pixi_path?: boolean; /* render-2d-pixi-path.js */
    _lmCore_render_2d_pixi_removed?: boolean; /* render-2d-pixi-removed.js */
    _lmCore_render_2d_guides?: boolean; /* render-2d-guides.js */
    _lmCore_render_2d_map?: boolean; /* render-2d-map.js */
    _lmCore_render_2d_borders_food?: boolean; /* render-2d-borders-food.js */
    _lmCore_render_2d_rings?: boolean; /* render-2d-rings.js */
    _lmCore_render_2d_areas?: boolean; /* render-2d-areas.js */
}
