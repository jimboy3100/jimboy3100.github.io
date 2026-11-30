/* engine/core/render/render-2d-overlays.js (checked): its members of drawRender are typed in
 * render.d.ts (DrawRender, the render-2d-overlays.js section); here the `this` its frame drawers
 * see and the page globals it uses by their bare name, with the file that defines them. */

/* drawRender inside a frame: renderFrame (render-frame.js) returns before drawing anything when
 * there is no 2D context (`if (!this.ctx) return`), so the drawers it calls after that test
 * (drawHelpers, drawFood, drawGhostCells, drawMiscRings, drawRMB ...) see this.ctx set */
type DrawRender2D = DrawRender & { ctx: CanvasRenderingContext2D };

/* multibox/mb-camera-hud.js (not checked): one unit's own cells into out (out returned); the
 * menu's play buttons follow lmPlayBlockReason (the reason, '' none) */
declare function lmUnitCellsInto(n: number, out: LmCell[]): LmCell[];
declare function lmPlayGate(force?: boolean): string;
/* world/profiler.js (not checked): the biggest (or smallest) cell of the list, null for none */
declare function pickPlayerCellBySize(players: ArrayLike<LmCell | null | undefined> | null | undefined, selectBiggest: boolean): LmCell | null;
/* multibox/mb-players.js (not checked): the dead main client's view is held for a unit */
declare function lmMbMainHeld(): boolean;
/* spect.js (not checked): a Full Map tile counts as arrived within this many units of its target */
declare var LM_TILE_SETTLED: number;
/* multibox/mb-food-dedup.js (not checked): the pellets to draw this frame (one per pellet of every
 * connection, or LM.food), the pellets only a not yet verified unit sees (null: none), whether a
 * source's world goes into the frame, the per-connection feed list and the typed-array grower
 * (the same array while it is long enough, else a longer one of its kind with its values) */
declare function lmFoodDrawList(): LmCell[] | null;
declare function lmFoodDrawOnlyList(): LmCell[] | null;
declare function lmSrcContributes(sp: LmMbUnit, now?: number): boolean;
declare var _lmMbFeed: unknown[];
declare function _lmMbGrow<T extends Float64Array | Int32Array | Uint8Array>(a: T, n: number): T;
/* multibox/mb-ghosts.js (not checked): the ghost matcher's per-ghost arrays (x, y, size squared,
 * kind, name, other name, own, generation, hit and the counts), its limits and helpers */
declare var _lmGhostX: Float64Array, _lmGhostY: Float64Array, _lmGhostR2: Float64Array, _lmGhostGen: Float64Array;
declare var _lmGhostKind: Int32Array, _lmGhostCnt: Int32Array, _lmGhostCntH: Int32Array;
declare var _lmGhostMe: Uint8Array, _lmGhostHit: Uint8Array;
declare var _lmGhostNames: string[], _lmGhostAlt: string[];
declare var LM_GHOST_COV_SLACK: number, LM_GHOST_COV_MAX_AGE: number;
/* spect.js (not checked): the ghost position tolerance and its growth per ms */
declare var LM_GHOST_TOL0: number, LM_GHOST_SPEED: number;
declare function lmSrcMainFresh(now: number): boolean;
/* 0 not known, 1 / 2 the list's board row, 3 one of two players */
declare function lmGhostRowLevel(lm: LmConnection, i: number, n?: number): number;
/* the name ghost i is shown with ('' an unnamed player's row), null: not known */
declare function lmGhostName(lm: LmConnection, i: number): string | null;
declare function lmGhostMassMax(age: number): number;
declare function _lmGhostMatch(cells: LmCell[], n: number, maxSz: number, conn: number, hiR: number, mainOk: boolean): void;
/* no current file defines it: render() calls it only when typeof says it is a function */
declare function ogarhusettings(): void;
/* Show viewports: a connection's food box (n pellets; 0: none) and a settled view of the grid
 * (r its real box, d the box drawn after _lmViewTrim; [minX, minY, maxX, maxY]) */
interface LmViewBox { minX: number; minY: number; maxX: number; maxY: number; n: number; }
interface LmViewGridEntry { name: string; r: number[]; d: number[]; }
/* performance.memory (Chromium only): the JS heap, logged with a stall */
interface Performance { readonly memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }; }
