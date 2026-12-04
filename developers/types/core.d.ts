/* The core area: engine/core/world/cell-model.js and world-state.js (checked) and the page globals they
 * use by their bare name, with the file that defines them. (boot/core-init.js: app-core.d.ts;
 * ui/server-browser.js is checked with its own JSDoc only; boot/runtime-globals.js too:
 * runtime-globals.d.ts.) */

/* A cell: an ogarbasicassembly of engine/core/world/cell-model.js. Its constructor declares the fields
 * with their JSDoc types (the jelly perimeter, position, size, flags, the indexed list slots); its
 * methods are on the prototype (each typed there, `this` an LmCell). The world, multibox, skin and
 * render code add more fields and read the methods, so any other key stays `any` (the compatibility
 * boundary while those files are unchecked). */
interface LmCell extends ogarbasicassembly {
    _lmCanonId: number | undefined;
    _lmMbAmb: boolean | undefined;
    _lmMbPosDup: boolean | undefined;
    _lmMbSeenF: number | undefined;
    _lmMbSticky: number | undefined;
    _lmMbGB: number | undefined;
    _lmMbGO: boolean | undefined;
    _lmMbHidF: number | undefined;
    _lmEaten: boolean | undefined;
    _lmOwnProxy: LmCell | null | undefined;
    _lmMbTwin: LmCell | null | undefined;
    _lmFoodEnt: LmFoodEntry | null;
    _lmObsSet: LmObsSet | null;
    _lmMbLookE: LmMbLook | null | undefined;
    _lmMbLookSE: LmMbLook | null | undefined;
    splitTime: number | undefined;
    _virusCachedPath: Path2D | undefined;
    _lmNickW: number | undefined;
    _lmNickH: number | undefined;
    _lmNickR: number | undefined;
    _lmNickS: number | undefined;
    _lmNickT: string | undefined;
    _lmNickQ: number | undefined;
    _lmFbNick: string | undefined;
    _lmFbKey: string | undefined;
    _lmChatAt: number | undefined;
    _lmChatW: number | undefined;
    _lmChatH: number | undefined;
    _lmChatDy: number | undefined;
    _colorSrc: unknown;
    _colorSrcSet: boolean | undefined;
    _colorResolved: string | undefined;
    _colorFallback: boolean | undefined;
    _virusCachedPathKey: number | undefined;
    _virusCachedPathRatio: number | undefined;
    _virusCachedPathX: number | undefined;
    _virusCachedPathY: number | undefined;
    _virusCachedPathPoints: Float64Array | undefined;
    _virusCachedPathParams: { radius: number; depth: number; pi2: number } | undefined;
    _virusSoundAt: number | undefined;
    _virusSoundMass: number | undefined;
    SpecialEffect: string | null | undefined;
    SpecialEffect2: string | null | undefined;
    _specialEffectNick: string | undefined;
    _specialEffectRaw: unknown;
    [key: string]: any;
    /* multibox/mb-food-dedup.js lmObsVelocity: when its speed (_lmVX / _lmVY) was last recomputed (the packets'
     * Date.now() clock, as updateTime; 0: no speed the motion-aware threat may use) and the authoritative
     * size (targetSize) that speed starts from (lmObsMotionConf's size-jump test) */
    _lmVelocityAt: number;
    _lmVelSize: number;
}
type LmCellConstructor = typeof ogarbasicassembly & {
    new(id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell;
    prototype: LmCell;
};
type LmStaticVirusPathSink = Pick<Path2D, 'moveTo' | 'lineTo'>;
interface LmStaticVirusBodyCapture {
    points: Float64Array;
    count: number;
    path: Path2D;
    x: number;
    y: number;
    size: number;
}
/* cell-model.js irenderfromagario: its label canvas (_lmDrawn: pictures drawn, for the WebGL copy) */
type LmTxtCanvas = HTMLCanvasElement & { _lmDrawn?: number };
/* multibox/mb-food-dedup.js (checked): the food box and the reconciled food list (lmFoodBoxAdd,
 * lmFoodBoxDrop, lmFoodAdd, lmFoodRemove), the look lists (lmMbLookLeave), the frame counter
 * (_lmMbFrame), the gone fade (_lmMbGoneT), lmMbHandoff and lmObsUntrack are typed by its JSDoc */
/* cell-model.js jellyPointType: a record of cell.points as made (LmJellyPoint with its fields set):
 * bound (_c a cell) or detached (_c null, the values in _x / _y / _rl) */
interface LmJellyView extends LmJellyPoint { _c: LmCell | null; _i: number; _x: number; _y: number; _rl: number; parent: LmCell | null; }
/* a chat line a cell shows as a bubble (render-frame.js _chatLookup entries) */
interface LmChatBubbleLine { time: number; message: string; }
/* multibox/mb-ghosts.js (checked): the ghost verdict hold _lmGhostHold (mark notes a cell that left or
 * joined LM.cells) is typed by its JSDoc */
/* checkVideos: agar-config/agar-actions.js (checked) */
/* world-state.js updateQuadtree: the jelly point index of a frame (LM.quadtree) */
interface LmJellyBox { x: number; y: number; w: number; h: number; }
/* engine/wasm_quadtree.js (checked) declares WasmQuadTree, the packed point grid, itself */
/* engine/quadtree.js (not checked): the JS point quadtree, when wasm_quadtree.js did not load */
interface LmPointQuadTree {
    insert(point: LmJellyPoint): void;
    some(box: LmJellyBox, test: (item: LmJellyPoint | null | undefined) => unknown): boolean;
}
declare var PointQuadTree: (new (x: number, y: number, w: number, h: number, maxPoints: number) => LmPointQuadTree) | undefined;
