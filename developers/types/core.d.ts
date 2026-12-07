/* The core area: engine/core/world/cell-model.js and world-state.js (checked) and the page globals they
 * use by their bare name, with the file that defines them. (boot/core-init.js: app-core.d.ts;
 * ui/server-browser.js is checked with its own JSDoc only; boot/runtime-globals.js too:
 * runtime-globals.d.ts.) */

/* A cell: an ogarbasicassembly of engine/core/world/cell-model.js. Its constructor declares the fields
 * with their JSDoc types (the jelly perimeter, position, size, flags, the indexed list slots); its
 * methods are on the prototype (each typed there, `this` an LmCell). The fields the world, multibox,
 * skin and render code add are declared here; there is no other key. */
interface LmCell extends ogarbasicassembly {
    /* its colour: a private-world or Senpa record without one (and so the own cell made from it) writes
     * null; its readers take it as a string */
    get color(): string;
    set color(v: string | null);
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
    /* the renderer's per-cell memos (undefined until the first frame that draws the cell): the
     * frame (drawRender._glSkinFrame) its label / mass / merge text was looked at (_lmFgLab, ...At)
     * and found ready (...Ok), its body radius and index in the GPU lists (_lmGpuR, _lmGpuI, _lmJellyI,
     * _webglZ, _webglCellIdx), the parsed colours of its last colour strings, the nick width memo
     * (_lmEm*) and the text texture key (_lmNickKey) */
    _lmFgLab: number | undefined;
    _lmFgOk: number | undefined;
    _lmFgAt: number | undefined;
    _lmMgOk: number | undefined;
    _lmMgAt: number | undefined;
    _lmMkOk: number | undefined;
    _lmMkAt: number | undefined;
    _lmGpuR: number | undefined;
    _lmGpuI: number | undefined;
    _lmJellyI: number | undefined;
    _webglZ: number | undefined;
    _webglCellIdx: number | undefined;
    _gpuColorRaw: string | undefined;
    _gpuColorValid: string | undefined;
    _gpuColorFb: boolean | undefined;
    _colorInt: number | undefined;
    _colorStr: string | undefined;
    _colorBad: boolean | undefined;
    _jellyBodyRGB: number[] | undefined;
    _jellyBodyHex: string | undefined;
    _jellyBodyFb: string | undefined;
    _jellyStrokeRGB: number[] | undefined;
    _jellyStrokeHex: string | undefined;
    _jellyStrokeFb: string | undefined;
    /* the nick width memo: _lmEm is written with _lmEmGen / _lmEmNick and read only after them */
    _lmEm: number;
    _lmEmNick: string | undefined;
    _lmEmFont: string | undefined;
    _lmEmGen: number | undefined;
    _lmNickKey: LmTextMemo | undefined;
    /* render-pixi-cells.js: the frame its Pixi slot was assigned and the slot's key (both written
     * together; the key is read only while _lmPxSlotF is the current frame) */
    _lmPxSlotF: number | undefined;
    _lmPxSlotK: number;
    /* render-2d-guides.js split prediction: this cell does not split */
    _lmNoSplit: boolean | undefined;
    /* world-state.js jellyFromOk: the jelly pass this cell last gave its shape in */
    _lmJellyGaveP: number | undefined;
    /* wasm_quadtree.js: the index build its point order (_lmJellyQtOrd) belongs to (the order is
     * written with it and read only while the build is current) */
    _lmJellyQtBuild: number | undefined;
    _lmJellyQtOrd: number;
    /* Imsolo: the owner id of a cell (agar-world-updates.js) and a potion pickup */
    imsoloOwnerID: number | undefined;
    isPotion: boolean | undefined;
    /* the previous position spect.js moves with the frame (never set by the world code) */
    oldX: number | undefined;
    oldY: number | undefined;
    /* an Imsolo cell without a nick: its owner's name (packet-dispatcher.js, from the opcode 69 list);
     * any other cell's name is its nick (autoplay.js reads it) */
    name?: string | undefined;
    /* anti.js: the mass history of an own cell, copied from window.playerCellsId */
    historyMass?: number[] | undefined;
    /* multibox/mb-observations.js lmObsVelocity: when its speed (_lmVX / _lmVY) was last recomputed (the packets'
     * Date.now() clock, as updateTime; 0: no speed the motion-aware threat may use) and the authoritative
     * size (targetSize) that speed starts from (lmObsMotionConf's size-jump test) */
    _lmVelocityAt: number;
    _lmVelSize: number;
    /* world/cell-motion.js lmMotionCaptureAt: the radius drawn when the last packet came and that
     * packet's time (the multibox size-lag evidence, lmMotionMatchStartSize; read only while it equals
     * updateTime; never geometry). Cleared by the constructor and reset (cell-entity.js). */
    _lmMatchStartSize: number | undefined;
    _lmMatchStartAt: number | undefined;
}
type LmCellConstructor = typeof ogarbasicassembly & {
    new(id: CellId, e: number, s: number, size: number, color: string | null, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell;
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
/* checkVideos: app/video-skins.js (checked) */
/* world-state.js updateQuadtree: the jelly point index of a frame (LM.quadtree) */
interface LmJellyBox { x: number; y: number; w: number; h: number; }
/* engine/wasm_quadtree.js (checked) declares WasmQuadTree, the packed point grid, itself */
/* engine/quadtree.js (not checked): the JS point quadtree, when wasm_quadtree.js did not load */
interface LmPointQuadTree {
    insert(point: LmJellyPoint): void;
    some(box: LmJellyBox, test: (item: LmJellyPoint | null | undefined) => unknown): boolean;
}
declare var PointQuadTree: (new (x: number, y: number, w: number, h: number, maxPoints: number) => LmPointQuadTree) | undefined;
/* world/cell-motion.js (#115 P11): a pose of the shared motion evaluator (lmMotionEvaluate: the
 * caller's output, moveCell passes the cell) and what the segment's durations read */
interface LmMotionPose {
    x: number;
    y: number;
    size: number;
    alpha: number;
}
interface LmMotionDurationView {
    updateTime?: number | undefined;
    time?: number | undefined;
    _deathSlowMo?: boolean | undefined;
}
