/* The core area: engine/core/world/cell-model.js and world-state.js (checked) and the page globals they
 * use by their bare name, with the file that defines them. Not checked yet: boot/core-init.js (the null
 * checks of the multibox session's act() need casts inside it) and boot/runtime-globals.js (see
 * lmDlVirusDraw below). (ui/server-browser.js is checked with its own JSDoc only.) */

/* A cell: an ogarbasicassembly of engine/core/world/cell-model.js. Its constructor declares the fields
 * with their JSDoc types (the jelly perimeter, position, size, flags, the indexed list slots); its
 * methods are on the prototype (each typed there, `this` an LmCell). The world, multibox, skin and
 * render code add more fields and read the methods, so any other key stays `any` (the compatibility
 * boundary while those files are unchecked). */
interface LmCell extends ogarbasicassembly {
    [key: string]: any;
}
/* cell-model.js irenderfromagario: its label canvas (_lmDrawn: pictures drawn, for the WebGL copy) */
type LmTxtCanvas = HTMLCanvasElement & { _lmDrawn?: number };
/* multibox/mb-food-dedup.js (not checked): the food box and the reconciled food list */
declare function lmFoodBoxAdd(arr: LmCell[], c: LmCell): void;
declare function lmFoodBoxDrop(arr: LmCell[], c: LmCell): void;
declare function lmFoodAdd(cell: LmCell): void;
/* cell-model.js jellyPointType: a record of cell.points as made (LmJellyPoint with its fields set):
 * bound (_c a cell) or detached (_c null, the values in _x / _y / _rl) */
interface LmJellyView extends LmJellyPoint { _c: LmCell | null; _i: number; _x: number; _y: number; _rl: number; parent: LmCell | null; }
/* a chat line a cell shows as a bubble (render-frame.js _chatLookup entries) */
interface LmChatBubbleLine { time: number; message: string; }
/* multibox/mb-food-dedup.js (not checked): the look lists, the frame counter, the gone fade and the
 * per-connection observer index */
declare function lmMbLookLeave(cell: LmCell): void;
declare var _lmMbFrame: number;
declare var _lmMbGoneT: number;
declare function lmFoodRemove(cell: LmCell, eaten?: boolean): void;
declare function lmObsUntrack(cell: LmCell): void;
/* engine/anti.js: the merge timer step; agar-config/agar-actions.js: plays a video skin */
declare function CellTimerTrigger(): void;
declare function checkVideos(url: string, nick: string, slot?: number): void;
/* Implicit globals: cell-model.js drawSpecialSkinDancer assigns node2 and c without declaring them
 * (sloppy mode makes them window properties; a bug, left as it is in this comments-only pass).
 * Declared so the file checks: drop these once that code declares its own variables. */
declare var node2: string;
declare var c: number;
/* engine/core/boot/runtime-globals.js (not checked: its Video() factory is called with new and read
 * as an image, which JSDoc on a function declaration cannot say): what cell-model.js calls */
declare function lmDlVirusDraw(ctx: CanvasRenderingContext2D, cell: LmCell, r: number, jelly: boolean): void;
declare function _getFallbackGradient(nameOrId: string | number): HTMLCanvasElement;
/* world-state.js updateQuadtree: the jelly point index of a frame (LM.quadtree) */
interface LmJellyBox { x: number; y: number; w: number; h: number; }
/* engine/wasm_quadtree.js (not checked): the packed point grid; ready once it can build */
interface LmJellyGrid {
    ready: boolean;
    rebuild(x: number, y: number, w: number, h: number, cells: LmCell[]): boolean;
    some(box: LmJellyBox, test: (item: LmJellyPoint | null | undefined) => unknown): boolean;
    clear(): void;
}
declare var WasmQuadTree: LmJellyGrid | undefined;
/* engine/quadtree.js (not checked): the JS point quadtree, when wasm_quadtree.js did not load */
interface LmPointQuadTree {
    insert(point: LmJellyPoint): void;
    some(box: LmJellyBox, test: (item: LmJellyPoint | null | undefined) => unknown): boolean;
}
declare var PointQuadTree: (new (x: number, y: number, w: number, h: number, maxPoints: number) => LmPointQuadTree) | undefined;
