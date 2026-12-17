// @ts-check
/* cell-model.js — The Cell class: its types, the Canvas2D drawing of a cell (virus paths, special
 * skins, draw / paint on ogarbasicassembly.prototype), the window aliases of the cell files and
 * window.legendmod1 / window.lmCellIdx. Extracted from LMexpress/engine/ogario.v4.js (L39921-L43566).
 * Split unchanged by owner (#80 B2, A7) into files loaded just before this one, in this order:
 * cell-index.js (the indexed lists quickSwapDelete, indexedPush, lmIdx*), cell-pool.js (the pellet
 * pools lmPelletPut / lmPelletTake), cell-entity.js (the constructor ogarbasicassembly, reset, _lmRenew), cell-jelly.js
 * (jelly physics), cell-motion.js (update, removeCell, moveCell) and cell-labels.js
 * (irenderfromagario, the nick / mass / chat labels). Their window aliases stay below.
 */

    //window.application = application;

type LmJellyXY = { x: number; y: number };
interface LmJellyTrigTable { c: Float64Array; s: Float64Array; }
type LmJellyViewStorage = Pick<LmJellyView, '_c' | '_i' | '_x' | '_y' | '_rl' | 'parent'>;
interface LmJellyViewConstructor {
    new(): LmJellyView;
    prototype: LmJellyView;
}
type LmJellyCollisionIndex =
    | (LmPointQuadTree & { touches?: never; beginCell?: never; anyForeign?: never; at?: never; touchesAt?: never; anyForeignAt?: never })
    | Pick<typeof WasmQuadTree, 'some' | 'touches' | 'beginCell' | 'anyForeign' | 'at' | 'touchesAt' | 'anyForeignAt'>;

interface LmJellyCellMethods {
    updateNumPoints(): void;
    sqDist(a: LmJellyXY, b: LmJellyXY): number;
    movePoints(): void;
    jellyTrig(len: number): LmJellyTrigTable;
    placeJellyPoints(cx: number, cy: number): void;
    jellyRest(): void;
    jellySync(): number;
    jellyAdopt(): number;
    jellyCap(n: number): number[];
    jellyPointType(): LmJellyViewConstructor;
    jellyBind(i: number): LmJellyView;
    jellyRetire(p: LmJellyView | null | undefined): void;
    jellyClear(): void;
    jellyFit(n: number): number[];
}


interface LmCellMotionMethods {
    update(x: number, y: number, mass: number, isVirus: boolean, isPlayer: boolean, nick: string): void;
    removeCell(eaten?: boolean): void;
    _lmRemoveRun(eaten?: boolean): void;
    _lmLeaveLists(eaten: boolean | undefined, from: number, to: number): void;
    _lmLeaveAll(eaten?: boolean): void;
    moveCell(): void;
    _lmDropRemoved(): void;
    _lmMoveFrom(now: number): number;
    isInView(): boolean;
    isInV(): boolean;
    setMass(mass: number): boolean;
    setNick(nick: string): boolean;
    setScale(scale: number, nickScale: number, massScale: number, virusScale: number, strokeScale: number): void;
}
type LmCellLabelRenderer = irenderfromagario;

type LmCellDrawSettings = Pick<LmSettingsValues, 'optimizedNames' | 'shortMass' | 'virMassShots' | 'namesStroke' | 'massStroke'>;
type LmCellMarkContext = CanvasRenderingContext2D | LmMarkCtx;
type LmCellSpecialContext = CanvasRenderingContext2D | LmMarkCtx | LmFxPreviewStyle;
interface LmCellTextMethods {
    setFontSize(): void;
    setStrokeSize(): void;
    setDrawing(): void;
    setDrawingScale(): void;
    layoutNick(): LmTxtCanvas;
    drawNick(ctx: CanvasRenderingContext2D): void;
    lmLabels(y: number): number;
    lmTeamNickHidden(): boolean;
    lmFbBadge(): LmSkinPic | null;
    lmChatLine(): LmChatBubbleLine | null;
    lmChatBubble(ctx: LmCellMarkContext, ce: LmChatBubbleLine | null, ready: boolean, nickDone: boolean): void;
    drawChat(context: LmCellMarkContext, ce?: LmChatBubbleLine | null): void;
    drawMerge(context: LmCellMarkContext): void;
    drawMass(context: LmCellMarkContext | null | undefined): void;
    lmStaticVirusBodyPath(out: LmStaticVirusPathSink): void;
    lmVirusSpikePath(ctxfx: Pick<Path2D, 'lineTo'>, shadowXpos: number, shadowYpos: number, zeroSizeMax: number, pixelSizeTargetMax: number): void;
    createStrokeVirusPath(shadowXpos: number, shadowYpos: number, zeroSizeMax: number, pixelSizeTargetMax: number, capture?: boolean): Path2D;
}

interface ogarbasicassembly extends LmJellyCellMethods, LmCellMotionMethods, LmCellTextMethods {
    points: LmJellyPoint[];
    pointsVel: number[];
    _lmJp: number[] | null;
    _lmJn: number;
    _lmJa: LmJellyPoint[] | null;
    maxPointRad: number;
    _lmJellyCX: number;
    _lmJellyCY: number;
    _lmJellyHeld: boolean;
    /* liquid contour had no deformation this frame (_jellyFrameId): round circle optimization on Canvas2D fallback */
    _lmLqRound?: number;
    /* jelly level of detail: drawn at rest this frame, too small on the screen (LM.prepareJellyCells) */
    _lmJellyRest: boolean;
    _lmJellyFrom: LmCell | null;
    oldAlpha: number;
    id: CellId;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    color: string;
    oppColor: string | null;
    size: number;
    targetSize: number;
    alpha: number;
    nick: string;
    targetNick: string;
    nickCanvas: irenderfromagario | null;
    mass: number;
    kMass: number;
    massCanvas: irenderfromagario | null;
    mergeCanvas: irenderfromagario | null;
    chatCanvas: irenderfromagario | null;
    massTxt: string | number;
    margin: number;
    scale: number;
    nickScale: number;
    massScale: number;
    virMassScale: number;
    strokeScale: number;
    fontSize: number;
    nickSize: number;
    lastNickSize: number;
    massSize: number;
    virMassSize: number;
    nickStrokeSize: number;
    massStrokeSize: number;
    isFood: boolean | number;
    isVirus: boolean | number;
    isPlayerCell: boolean;
    shortMass: boolean;
    virMassShots: boolean;
    rescale: boolean;
    redrawNick: boolean;
    redrawMass: boolean;
    redrawMerge: boolean;
    redrawChat: boolean;
    optimizedNames: boolean;
    strokeNick: boolean;
    strokeMass: boolean;
    removed: boolean;
    /* frames drawn (reset() writes false, which counts as 0) */
    redrawed: number;
    time: number;
    skin: string | null;
    pi2: number;
    virusColor: string | null;
    virusStroke: string | null;
    _lmMotherVirus: boolean;
    _deathSlowMo: boolean;
    _eatPulseTime: number;
    _webglRendered: boolean;
    _pixiBodyRendered: boolean;
    _skipCanvasSkin: boolean;
    _pixiSkinId: number;
    _cellsIdx: number;
    _virusIdx: number;
    _foodIdx: number;
    _foodMultiIdx: number;
    _lmFoodEnt: LmFoodEntry | null;
    _lmObsSet: LmObsSet | null;
    _lmFoodX: number;
    _lmFoodY: number;
    _lmFoodS: number;
    _lmFoodSrcN: number;
    _lmFoodInv: boolean;
    _lmFoodEaten: boolean;
    _lmFoodCol: string | null;
    _playerIdx: number;
    _playerMultiIdx: number;
    _removedIdx: number;
    _lmOwnIdx: number;
    _lmOwner: LmMbUnit | null;
    /* Compatibility boundary fields shared with world, multibox, and spectator consumers. */
    spectator: LmCellSpectator;
    _lmSrc: LmCellSource;
    _lmGen: ConnectionGeneration | 0 | undefined;
    _lmRawId: number | undefined;
    _lmRawColor: string | null | undefined;
    rawServerColor: string | null | undefined;
    _lmServerColor: string | null | undefined;
    _lmSrvName: string | null | undefined;
    _lmRawX: number | undefined;
    _lmRawY: number | undefined;
    _lmVX: number | undefined;
    _lmVY: number | undefined;
    startX: number | undefined;
    startY: number | undefined;
    startSize: number | undefined;
    updateTime: number | undefined;
    /* moveCell: the frame's motion time it last moved the cell to, and the start of the glide of the
     * stamp _lmFromUt (_lmMoveFrom) */
    _lmMovedAt: number | undefined;
    _lmFrom: number | undefined;
    _lmFromUt: number | undefined;
    _lmVelocityAt: number;
    _lmVelSize: number;
    isEjected: boolean | undefined;
    invisible: boolean | undefined;
    isPlayerCellMulti: boolean | undefined;
    _lmAnchored: LmFoodAnchor | true | undefined;
    _lmMbSeenF: number | undefined;
    _lmMbLookT: number | undefined;
    _lmMbSticky: number | undefined;
    _lmMbTwin: LmCell | null | undefined;
    _lmMbAmb: boolean | undefined;
    _lmMbPosDup: boolean | undefined;
    _lmMbEaseRev: number | undefined;
    _lmMbPhysicalF: number | undefined;
    _lmMbPhysicalEvidence: LmMbPhysicalEvidence | undefined;
    _lmMbKeepF: number | undefined;
    _lmMbKeepT: number | undefined;
    _lmMbLook: string | null | undefined;
    _lmMbLookSC: string | undefined;
    _lmMbLookST: number | undefined;
    _lmMbLookSR: string | null | undefined;
    _lmMbLookSN: string | undefined;
    _lmMbLookSE: LmMbLook | null | undefined;
    _lmMbLookSK: string | null | undefined;
    _lmMbLookSS: ConnectionId | 0 | undefined;
    _lmMbLookSG: ConnectionGeneration | 0 | undefined;
    _lmMbLookE: LmMbLook | null | undefined;
    _lmMbLookI: number | undefined;
    _lmMbGB: number | undefined;
    _lmMbGS: number | undefined;
    _lmMbGO: boolean | undefined;
    _lmMbCI: number | undefined;
    _lmMbHidF: number | undefined;
    _lmMbHidN: number | undefined;
    _lmMbHides: LmCell | null | undefined;
    _lmMbHandTo: LmCell | null | undefined;
    _lmMbHandF: number | undefined;
    _lmMbHandProven: boolean | undefined;
    _lmMbGoneT: number | undefined;
    _lmEaten: boolean | undefined;
    _lmEatenT: number | undefined;
    _lmJellyFromSrc: ConnectionId | 0 | undefined;
    _lmJellyFromGen: ConnectionGeneration | 0 | undefined;
    _lmJellyFromRaw: number | undefined;
    _lmOwnProxy: LmCell | null | undefined;
    _lmCanonId: number | undefined;
    _lmFadeLook: { skin: string | null; targetNick: string; color: string | null; _lmProfileSkin: boolean | undefined; _lmSrvSkin?: string | null | undefined; isPlayerCell: boolean; isPlayerCellMulti: boolean; bodyColor: string | null } | null;
    _lmNickW: number | undefined;
    _lmNickH: number | undefined;
    _lmNickR: number | undefined;
    _lmNickS: number | undefined;
    _lmNickT: string | undefined;
    _lmNickQ: number | undefined;
    _lmFbNick: string | undefined;
    _lmFbKey: string | undefined;
    _lmFbIdKey: string | undefined;
    _lmFbIdUrl: string | undefined;
    _lmChatAt: number | undefined;
    _lmChatIc: boolean | undefined;
    _lmChatW: number | undefined;
    _lmChatH: number | undefined;
    _lmChatDy: number | undefined;
    _colorSrc: unknown;
    _colorSrcSet: boolean | undefined;
    _colorResolved: string | undefined;
    _colorFallback: boolean | undefined;
    _virusCachedPath: Path2D | undefined;
    _virusCachedPathKey: number | undefined;
    _virusCachedPathRatio: number | undefined;
    _virusCachedPathX: number | undefined;
    _virusCachedPathY: number | undefined;
    _virusCachedPathPoints: Float64Array | undefined;
    _virusCachedPathParams: { radius: number; depth: number; pi2: number } | undefined;
    _virusSoundAt: number | undefined;
    _virusFeedSoundAt: number | undefined;
    _virusSoundMass: number | undefined;
    SpecialEffect: string | null | undefined;
    SpecialEffect2: string | null | undefined;
    _specialEffectNick: string | undefined;
    _specialEffectRaw: unknown;
    splitTime: number | undefined;
    _lmGlowFg: number;
    /* the screen-cull box (_lmCellCullFrame's gen) this cell was found off screen in (_lmCellCulled, #256) */
    _lmOffAt: number;
    reset(id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell;
    _lmRenew(id: CellId, e: number, s: number, size: number, color: string | null, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell;
    /* Written later by physics, label drawing, the profile owner and packet readers; the constructor
     * creates them undefined (one object shape, PERF-JELLY-SHAPE), which every reader treats as not
     * set yet. No numeric or Boolean start value: undefined is not the same as one. */
    _jellyFrameId?: number | undefined;
    _lmJellyTouching?: boolean | undefined;
    /* the Liquid slot detailing this cell (world-state.js prepareLiquidCells; null: none) */
    _lmLq?: LmLiquidSlot | null | undefined;
    _lmDrawNoText?: boolean | undefined;
    _lmMgW?: number | undefined;
    _lmMgH?: number | undefined;
    _lmMgDy?: number | undefined;
    _lmMgLen?: number | undefined;
    _lmMgS?: number | undefined;
    _lmMgZ?: number | undefined;
    _lmMgF?: number | undefined;
    _lmProfileSkin?: boolean | undefined;
    _lmSrvSkin?: string | null | undefined;
    accID?: number | null | undefined;
    fbID?: unknown;
    isFriend?: number | undefined;
    drawSpecialSkinDancerEnabled?: number | undefined;
    /* Accessory physics (#208): the accessories' swing, made on the first moving accessory drawn */
    _lmAcc?: LmAccessoryState | undefined;
    /* 3D Graphics (#222): the ball's roll, made at the cell's first 3D frame (render-pixi-cells.js _lm3dRoll) */
    _lm3d?: LmRoll3d | undefined;
    _lmPoolN?: number | undefined;
    drawSpecialSkinDancer(style: LmCellSpecialContext, y: number): void;
    drawImageSpecialSkin(imageSpecial: LmSpecialIconName, b: number, c: number, d: number, e: number,
        style: LmCellSpecialContext, preview?: LmSpecialSkinPreview): void;
    lmDrawSpecialArrow(name: string, img: HTMLImageElement, x: number, y: number, w: number, h: number,
        style: LmCellSpecialContext, preview?: LmSpecialSkinPreview): void;
    drawSpecialSkin(style: LmCellSpecialContext, y: number, preview?: LmSpecialSkinPreview): void;
    drawCircle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void;
    draw(style: CanvasRenderingContext2D, cellMoved?: boolean): void;
    tick(cellMoved?: boolean): void;
    lmPaintNormalSkinKey(): string | null;
    paint(style: CanvasRenderingContext2D, cellMoved?: boolean): void;
}
    /* Methods live on the prototype (they only use `this`), so creating a
     * cell no longer allocates ~26 closures. Inside this block `this` is
     * ogarbasicassembly.prototype. */
window.irenderfromagario = irenderfromagario as typeof irenderfromagario & { new(): irenderfromagario };
window.quickSwapDelete = quickSwapDelete;
window.indexedPush = indexedPush;
window.lmIdxOf = lmIdxOf;
window.lmIdxRemove = lmIdxRemove;
window.lmIdxFilter = lmIdxFilter;
window.lmIdxClear = lmIdxClear;
window.ogarbasicassembly = ogarbasicassembly as LmCellConstructor;

/* Accessory physics (#208, setting accessoryPhysics, on by default since 2026-12-13): with any cell physics
 * (Classic, Jelly or Liquid: it reads none of their state) a Shop accessory swings a little as its cell speeds up, brakes and turns, then settles in the place
 * drawSpecialSkin has always given it. Visual only: it reads the cell's drawn centre (cell.x, cell.y,
 * already moved by moveCell for this frame) and the cells' frame time, in world units, so the camera,
 * zoom, map rotation and spectating cause no swing, and it writes nothing but its own state. The cell,
 * its jelly or liquid body, the input and the server are untouched. The frame (drawRender._jellyFrameId,
 * counted at every renderFrame start) and the frame time (LM._lmMoveT, set by every frame step) run with
 * any cell physics.
 * One spring per accessory, a turn about its attachment point: a change of the cell's velocity kicks
 * it across the lever from that point to the accessory's weight (a hat tilts back as the cell speeds
 * up, a hanging medal swings back), the damped spring brings it back exactly (the same motion at 30,
 * 60 or 144 frames per second), limited to its largest tilt, and at rest it is exactly 0: the
 * placement and the drawing of before. A steady pace settles too: the small speed steps of the glide
 * between unevenly arriving packets stay inside a band (LM_ACCESSORY_BAND) and swing nothing. Only the five accessories of the first phase move; every
 * other effect, badge and arrow keeps its place.
 * State: one object per cell object (_lmAcc), made when it first draws a moving accessory, kept in
 * its two accessory slots (a cell shows at most two effects); updated once per frame by whichever
 * asks first (the WebGL scene gate or the draw); started again at rest for a new or recycled cell
 * (also under the same id: Cell.reset lets the state go), a cell not drawn in the previous frame, a
 * stall over 250 ms, time going back (a replay seek), a jump, or a new world orientation (LM.vnr: the
 * team's map alignment mirrors every place, which is no motion); a slot not drawn in the previous
 * frame is let go. A removed (fading) cell, a preview and a
 * context that cannot turn a picture (the PixiJS text pass and stand-in) draw the rest pose. */
interface LmAccessorySpec {
    /* attachment point: a fraction of the rectangle drawSpecialSkin draws the picture in */
    readonly px: number;
    readonly py: number;
    /* unit lever from that point to the accessory's weight (world axes, y down) */
    readonly lx: number;
    readonly ly: number;
    /* largest tilt (radians); spring: natural angular frequency (1/s) and damping ratio */
    readonly max: number;
    readonly w: number;
    readonly z: number;
    /* angular velocity kick (radians/s) per world unit/s of velocity change across the lever */
    readonly k: number;
}
interface LmAccessorySlot {
    /* the picture's name ('' free), its tilt (radians), angular velocity and the frame it was drawn in */
    n: string;
    a: number;
    w: number;
    f: number;
}
interface LmAccessoryState {
    /* the cell id it belongs to, the frame and time (ms) of its last sample, the drawn centre then,
     * the smoothed velocity (world units/s), the velocity the springs last followed (ux, uy) and how
     * many samples it has (0, 1: a place, 2: a velocity); r: the world orientation (LM.vnr) of the
     * samples; g, k: the Replay Studio playback generation (its seek / session epoch, -1 outside a replay)
     * and rate (speed times direction, 0 paused, 1 outside a replay) of the samples */
    id: CellId | -1;
    r: number;
    g: number;
    k: number;
    f: number;
    t: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    ux: number;
    uy: number;
    n: number;
    /* some slot is turned this frame (the scene gate sends such a cell's effects to a 2D canvas) */
    tilt: boolean;
    s0: LmAccessorySlot;
    s1: LmAccessorySlot;
}
/* The five accessories of the first phase, by picture name: attachment point (fraction of the drawn
 * rectangle, from the pictures: the hat's brim, the crown's band, the sword's grip, the medal's ribbon,
 * the glasses turn about the cell's centre), lever, largest tilt (degrees), settling time (ms) and
 * damping ratio. A sudden velocity change of LM_ACCESSORY_V_FULL world units/s would tilt one to its limit. */
var LM_ACCESSORY_V_FULL = 500;
/* A tilt below this (0.34 degrees, under a pixel at a hat's size) is drawn as the rest pose: the
 * cell stays on its usual route while the spring dies out or barely stirs. */
var LM_ACCESSORY_REST = 0.006;
/* The springs follow the smoothed velocity only once it is more than this (world units/s) from the
 * velocity they follow: the uneven arrival of packets makes a cell's glide speed up and slow down a
 * little at a steady pace, which must not swing anything; a real change of pace does. */
var LM_ACCESSORY_BAND = 60;
function lmAccessorySpecTable(): Readonly<Record<string, LmAccessorySpec>> {
    var rows: Array<[string, number, number, number, number, number, number, number]> = [
        ['iconSpecialSkinEffectsChristmasHat', 0.38, 0.42, 0, -1, 25, 500, 0.3],
        ['iconSpecialSkinEffectsCrown', 0.5, 0.72, 0, -1, 8, 250, 0.55],
        ['iconSpecialSkinEffectsSword', 0.2, 0.2, Math.SQRT1_2, Math.SQRT1_2, 35, 450, 0.35],
        ['iconSpecialSkinEffectsMetalOfHonor', 0.5, 0, 0, 1, 40, 700, 0.2],
        ['iconSpecialSkinEffectsSunGlasses', 0.5, 1.1 / 1.4, 0, -1, 2, 100, 0.7]
    ];
    var t: Record<string, LmAccessorySpec> = Object.create(null);
    for (var i = 0; i < rows.length; i++) {
        var r = rows[i], max = r[5] * Math.PI / 180, z = r[7], w = 4 / (z * r[6] / 1000);
        /* the first swing of a kick k0 from rest reaches k0 / w * e^(-z w t*), t* its time */
        var b = w * Math.sqrt(1 - z * z), peak = Math.exp(-z * w * Math.atan2(b, z * w) / b);
        t[r[0]] = Object.freeze({ px: r[1], py: r[2], lx: r[3], ly: r[4], max: max, w: w, z: z, k: max * w / (peak * LM_ACCESSORY_V_FULL) });
    }
    return Object.freeze(t);
}
var LM_ACCESSORY_SPECS = lmAccessorySpecTable();
/* One slot over dt seconds after its cell's velocity changed by (dvx, dvy) world units/s: the kick
 * across the lever, then the damped spring's exact motion, limited to the largest tilt, 0 at rest. */
function lmAccessoryStep(s: LmAccessorySpec, slot: LmAccessorySlot, dvx: number, dvy: number, dt: number): void {
    var a = slot.a, v = slot.w + s.k * (s.ly * dvx - s.lx * dvy);
    if (a === 0 && v === 0) return;
    var al = s.z * s.w, be = s.w * Math.sqrt(1 - s.z * s.z), e = Math.exp(-al * dt), c = Math.cos(be * dt), sn = Math.sin(be * dt);
    var a1 = e * (a * c + (v + al * a) / be * sn);
    var v1 = e * (v * c - (s.w * s.w * a + al * v) / be * sn);
    if (a1 > s.max) { a1 = s.max; if (v1 > 0) v1 = 0; }
    else if (a1 < -s.max) { a1 = -s.max; if (v1 < 0) v1 = 0; }
    if (!(Math.abs(a1) >= 0.0015 || Math.abs(v1) >= 0.02)) a1 = v1 = 0;
    slot.a = a1;
    slot.w = v1;
}
function lmAccessorySlotFree(slot: LmAccessorySlot): void {
    slot.n = '';
    slot.a = slot.w = 0;
    slot.f = -1;
}
/* This frame's state of a cell's accessories (sampled and stepped once per frame), null while the
 * setting or the cell's life says no motion */
function lmAccessoryFrame(cell: LmCell): LmAccessoryState | null {
    if (!defaultmapsettings.accessoryPhysics || cell.removed) return null;
    var dr = window.drawRender, f = dr ? dr._jellyFrameId || 0 : 0;
    var st = cell._lmAcc;
    if (!st) {
        st = cell._lmAcc = {
            id: -1, r: 0, g: -1, k: 1, f: -1, t: 0, x: 0, y: 0, vx: 0, vy: 0, ux: 0, uy: 0, n: 0, tilt: false,
            s0: { n: '', a: 0, w: 0, f: -1 }, s1: { n: '', a: 0, w: 0, f: -1 }
        };
    }
    var LM = window.legendmod, r = LM ? +LM.vnr || 0 : 0;
    /* #208 review ACC-R01: while Replay Studio plays the main client's replay, the springs run on the
     * replay's time, not the wall clock's: its seek / session generation (a seek, a step back, a restart)
     * starts them at rest, a pause (or a seek being rebuilt) holds the swing where it is, a new speed or
     * direction measures the velocity again from the place (no kick from the jump in pace) and the time
     * between frames counts at the playback speed. Outside a replay: generation -1, rate 1, as before.
     * Reverse playback rebuilds the world from an earlier point at each step back (replaystudio.js
     * seekTo(back, true, true): a new generation), so it draws the rest pose, not a swing played backwards.
     * A pause holds the swing only while frames are drawn: a pause with no frame drawn (a hidden tab) starts at
     * rest, as any frame not drawn does */
    var g = -1, rk = 1, rs = window.LMReplayStudio, rc = rs ? rs.core : undefined;
    if (rs && rc && rc.P.driving && typeof rs.isDriving === 'function' && rs.isDriving()) {
        g = rc.epoch;
        rk = window._lmReplayPaused || !rc.P.playing ? 0 : rc.P.speed * rc.P.dir;
    }
    /* #208 review 7650843101 ACC-R02: this frame's state is reused only for the same life, the same world
     * orientation and (ACC-R07) the same replay generation (a change between two draws of one frame starts at
     * rest below, as one between frames); a new pace within the frame counts from the next frame */
    if (st.f === f && st.id === cell.id && st.r === r && st.g === g) return st;
    var now = LM && typeof LM._lmMoveT === 'number' ? LM._lmMoveT : Date.now();
    var x = cell.x, y = cell.y, dt = (now - st.t) / 1000, dvx = 0, dvy = 0;
    if (st.n && st.id === cell.id && st.r === r && st.g === g && st.k === rk && st.f === f - 1 && dt === 0) {
        /* (the same time again: nothing moved) */
        st.f = f;
        return st;
    }
    /* (paused, a long wait between frames keeps the swing: the replay's time does not run) */
    var hold = false, gapOk = rk === 0 ? dt >= 0 : rk !== st.k ? dt >= 0 && dt <= 0.25 : dt > 0 && dt <= 0.25;
    if (st.id !== cell.id || st.r !== r || st.g !== g || st.f !== f - 1 || !gapOk || !(Number.isFinite(x) && Number.isFinite(y))) {
        st.id = cell.id;
        st.r = r;
        st.g = g;
        st.k = rk;
        st.n = 0;
        lmAccessorySlotFree(st.s0);
        lmAccessorySlotFree(st.s1);
    } else if (rk === 0 || rk !== st.k) {
        /* paused, or a new pace: the slots hold this frame, the velocity is measured again from here */
        hold = true;
        st.k = rk;
        st.n = 1;
    } else {
        /* the replay's time between the two frames (rk 1 outside a replay) */
        if (rk !== 1) dt *= Math.abs(rk);
        var rx = (x - st.x) / dt, ry = (y - st.y) / dt;
        if (rx * rx + ry * ry > 1e8) {
            /* a jump (over 10000 units/s, faster than a split flies: a teleport, a replay seek forward,
             * a recycled object): from its new place, no swing */
            st.n = 0;
            lmAccessorySlotFree(st.s0);
            lmAccessorySlotFree(st.s1);
        } else if (st.n < 2) {
            st.vx = st.ux = rx;
            st.vy = st.uy = ry;
            st.n = 2;
        } else {
            /* velocity smoothed over 100 ms (the same at any frame rate): the small steps of the
             * glide between packets (their uneven arrival) do not swing anything */
            var q = 1 - Math.exp(-dt / 0.1);
            st.vx += (rx - st.vx) * q;
            st.vy += (ry - st.vy) * q;
            /* the springs' drive: how far the smoothed velocity left the band around the followed one */
            var ex = st.vx - st.ux, ey = st.vy - st.uy, el = Math.sqrt(ex * ex + ey * ey);
            if (el > LM_ACCESSORY_BAND) {
                var m = (el - LM_ACCESSORY_BAND) / el;
                dvx = ex * m;
                dvy = ey * m;
            }
            /* and the band slides back over the pace held (over half a second, without a swing), so a
             * steady pace sits in its middle, not at the edge where every small step would push */
            var q2 = 1 - Math.exp(-dt / 0.5);
            st.ux += dvx + (st.vx - st.ux - dvx) * q2;
            st.uy += dvy + (st.vy - st.uy - dvy) * q2;
        }
    }
    if (st.n === 0) st.n = 1;
    st.f = f;
    st.t = now;
    st.x = x;
    st.y = y;
    var s0 = st.s0, s1 = st.s1, sp;
    if (s0.n && s0.f !== f - 1) lmAccessorySlotFree(s0);
    if (s1.n && s1.f !== f - 1) lmAccessorySlotFree(s1);
    if (!hold && s0.n && (sp = LM_ACCESSORY_SPECS[s0.n])) lmAccessoryStep(sp, s0, dvx, dvy, dt);
    if (!hold && s1.n && (sp = LM_ACCESSORY_SPECS[s1.n])) lmAccessoryStep(sp, s1, dvx, dvy, dt);
    st.tilt = Math.abs(s0.a) >= LM_ACCESSORY_REST || Math.abs(s1.a) >= LM_ACCESSORY_REST;
    return st;
}
/* The tilt (radians) to draw this accessory picture of the cell with on this context: 0 for a picture
 * that does not move, without motion (lmAccessoryFrame) and on a context that cannot turn a picture
 * (the slot is still kept for the frames after) */
function lmAccessoryAngle(cell: LmCell, name: string, style: unknown): number {
    /* off: one read, nothing else */
    if (!defaultmapsettings.accessoryPhysics || !LM_ACCESSORY_SPECS[name]) return 0;
    var st = lmAccessoryFrame(cell);
    if (!st) return 0;
    var slot = st.s0.n === name ? st.s0 : st.s1.n === name ? st.s1 : !st.s0.n ? st.s0 : !st.s1.n ? st.s1 : null;
    /* (a third accessory in one frame: at rest) */
    if (!slot) return 0;
    if (slot.n !== name) {
        slot.n = name;
        slot.a = slot.w = 0;
    }
    slot.f = st.f;
    return Math.abs(slot.a) >= LM_ACCESSORY_REST && typeof CanvasRenderingContext2D === 'function' && style instanceof CanvasRenderingContext2D ? slot.a : 0;
}
/* The scene gate (render-scene-gate.js _lmCellFg): whether a cell's accessories are turned this frame */
function lmAccessoryTilted(cell: LmCell): boolean {
    var st = lmAccessoryFrame(cell);
    return !!st && st.tilt;
}
/* drawImage of a turned accessory: the picture in its rectangle, turned by a about its attachment point */
function lmAccessoryPaint(style: CanvasRenderingContext2D, img: CanvasImageSource, name: string, a: number, x: number, y: number, w: number, h: number): void {
    var s = LM_ACCESSORY_SPECS[name], ox = x + (s ? s.px : 0.5) * w, oy = y + (s ? s.py : 0.5) * h;
    style.save();
    try {
        style.translate(ox, oy);
        style.rotate(a);
        style.drawImage(img, x - ox, y - oy, w, h);
    } finally {
        style.restore();
    }
}

(function () {
    var LM = window.legendmod;
    var application = window.application;
    var drawRender = window.drawRender;
    (/** @this {LmCell} */ function (this: LmCell) {
        /** Authoritative 120-point static virus fallback perimeter shared between painter and capture.
         * @this {LmCell} @param {LmStaticVirusPathSink} out */
        this.lmStaticVirusBodyPath = function (this: LmCell, out: LmStaticVirusPathSink): void {
            if (!window._virusSinTable) {
                window._virusSinTable = new Float32Array(120);
                window._virusCosTable = new Float32Array(120);
                for (var i = 0; i < 120; i++) {
                    var a = i * (Math.PI * 2 / 120);
                    window._virusSinTable[i] = Math.sin(a);
                    window._virusCosTable[i] = Math.cos(a);
                }
            }
            var sin = window._virusSinTable;
            var cos = window._virusCosTable;
            out.moveTo(this.x, this.y + this.size + 3);
            for (var i = 1; i < 120; i++) {
                var d = this.size - 3 + ((i & 1) ? 0 : 6);
                out.lineTo(this.x + d * sin[i], this.y + d * cos[i]);
            }
            out.lineTo(this.x, this.y + this.size + 3);
        };
        /** The authoritative static spike outline, shared by Path2D and the native removed path.
         * Keep its integer coordinates and open-path endpoint behaviour.
         * @this {LmCell} @param {Pick<Path2D, 'lineTo'>} ctxfx @param {number} shadowXpos
         * @param {number} shadowYpos @param {number} zeroSizeMax @param {number} pixelSizeTargetMax */
        this.lmVirusSpikePath = function (this: LmCell, ctxfx: Pick<Path2D, 'lineTo'>, shadowXpos: number, shadowYpos: number, zeroSizeMax: number, pixelSizeTargetMax: number): void {
            var spikesRatio = defaultSettings.virusSpikesRatio;
            /* At least 3 spikes: a ratio of 0 would give GROUPSIZE = Infinity and NaN points. */
            const nAngelsOfVirus = Math.max(3, ~~(zeroSizeMax * spikesRatio) || 0);
            const GROUPSIZE = this.pi2 / nAngelsOfVirus;
            const degreeStep = GROUPSIZE / 2;
            const radiusX = zeroSizeMax - pixelSizeTargetMax;
            const tileHeight = radiusX + pixelSizeTargetMax;
            const n = this.pi2 + GROUPSIZE;
            for (let i = 0, j = degreeStep; i <= n; j = (i = i + GROUPSIZE) + degreeStep) {
                ctxfx.lineTo(~~(shadowXpos + radiusX * Math.sin(i)), ~~(shadowYpos + radiusX * Math.cos(i)));
                ctxfx.lineTo(~~(shadowXpos + tileHeight * Math.sin(j)), ~~(shadowYpos + tileHeight * Math.cos(j)));
            }
        };
        /** @this {LmCell} @param {number} shadowXpos @param {number} shadowYpos @param {number} zeroSizeMax
         * @param {number} pixelSizeTargetMax @param {boolean} [capture] @returns {Path2D} */
        this.createStrokeVirusPath = function (this: LmCell, shadowXpos: number, shadowYpos: number, zeroSizeMax: number, pixelSizeTargetMax: number, capture?: boolean): Path2D {
            /* Cache Path2D on the cell — only rebuild when size changes */
            var cacheKey = zeroSizeMax * 10000 + pixelSizeTargetMax;
            /* The spike count depends on virusSpikesRatio too, so it is part of the key. */
            var spikesRatio = defaultSettings.virusSpikesRatio;
            var cacheHit = !!(this._virusCachedPath &&
                this._virusCachedPathKey === cacheKey &&
                this._virusCachedPathRatio === spikesRatio &&
                this._virusCachedPathX === shadowXpos &&
                this._virusCachedPathY === shadowYpos);
            var params = this._virusCachedPathParams;
            var exactHit = cacheHit && !!params &&
                params.radius === zeroSizeMax &&
                params.depth === pixelSizeTargetMax &&
                params.pi2 === this.pi2;
            if (exactHit) {
                if (capture && !this._virusCachedPathPoints) {
                    var recoveredHolder: { values: number[] | null } = { values: [] };
                    this.lmVirusSpikePath({
                        lineTo(x: number, y: number): void {
                            if (!recoveredHolder.values) return;
                            if (recoveredHolder.values.length >= 1024 ||
                                !Number.isFinite(x) || !Number.isFinite(y)) {
                                recoveredHolder.values = null;
                                return;
                            }
                            recoveredHolder.values.push(x, y);
                        }
                    }, shadowXpos, shadowYpos, zeroSizeMax, pixelSizeTargetMax);
                    if (recoveredHolder.values && recoveredHolder.values.length >= 4) {
                        this._virusCachedPathPoints = new Float64Array(recoveredHolder.values);
                    }
                }
                return this._virusCachedPath!;
            }
            const ctxfx = new Path2D();
            var pointsHolder: { values: number[] | null } = { values: capture ? [] : null };
            if (capture) {
                this.lmVirusSpikePath({
                    lineTo(x: number, y: number): void {
                        ctxfx.lineTo(x, y);
                        if (!pointsHolder.values) return;
                        if (pointsHolder.values.length >= 1024 ||
                            !Number.isFinite(x) || !Number.isFinite(y)) {
                            pointsHolder.values = null;
                            return;
                        }
                        pointsHolder.values.push(x, y);
                    }
                }, shadowXpos, shadowYpos, zeroSizeMax, pixelSizeTargetMax);
            } else {
                this.lmVirusSpikePath(ctxfx, shadowXpos, shadowYpos, zeroSizeMax, pixelSizeTargetMax);
            }
            this._virusCachedPath = ctxfx;
            this._virusCachedPathKey = cacheKey;
            this._virusCachedPathRatio = spikesRatio;
            this._virusCachedPathX = shadowXpos;
            this._virusCachedPathY = shadowYpos;
            this._virusCachedPathParams = {
                radius: zeroSizeMax,
                depth: pixelSizeTargetMax,
                pi2: this.pi2
            };
            this._virusCachedPathPoints = pointsHolder.values && pointsHolder.values.length >= 4 ?
                new Float64Array(pointsHolder.values) : undefined;
            return ctxfx;
        };
        /** @this {LmCell} @param {LmCellSpecialContext} _style @param {number} _y */
        this.drawSpecialSkinDancer = function (this: LmCell, _style: LmCellSpecialContext, _y: number): void {
            let tempcolor: LmCell['color'], node2: string, c: number;
            if (LM.gameMode !== ":party") {
                if (defaultmapsettings.videoSkins && this.targetNick && application.customSkinsMap[this.targetNick] !== "https://dkyriak.github.io/VideoFloRidaLow.mp4") {
                    /* #276 SKIN-R11: what it replaces comes back when the effect goes (_lmSetSpfxSlot) */
                    if (typeof application._lmDancerNote === 'function') application._lmDancerNote(this.targetNick, this.targetNick);
                    application.customSkinsMap[this.targetNick] = "https://dkyriak.github.io/VideoFloRidaLow.mp4"
                    node2 = application.customSkinsMap[this.targetNick]
                    if (ogarcopythelb.nick === this.targetNick) {
                        ogarcopythelb.skinURL = node2
                    }

                    //checkVideos(node2, this.targetNick);
                }
            }
            else {
                if (defaultmapsettings.videoSkins && this.targetNick && application.customSkinsMap[this.targetNick + this.color] !== "https://dkyriak.github.io/VideoFloRidaLow.mp4") {
                    if (typeof application._lmDancerNote === 'function') application._lmDancerNote(this.targetNick, this.targetNick + this.color);
                    application.customSkinsMap[this.targetNick + this.color] = "https://dkyriak.github.io/VideoFloRidaLow.mp4"
                    node2 = application.customSkinsMap[this.targetNick + this.color]
                    if (ogarcopythelb.nick === this.targetNick) {
                        ogarcopythelb.skinURL = node2
                    }

                    //checkVideos(node2, this.targetNick);
                }
            }

            var startWaves: boolean | undefined;
            if (!this.drawSpecialSkinDancerEnabled) {
                this.drawSpecialSkinDancerEnabled = Date.now()
                startWaves = true
            }
            else if (Date.now() - this.drawSpecialSkinDancerEnabled > 15000) {
                this.drawSpecialSkinDancerEnabled = Date.now()
                startWaves = true
            }

            if (LM.Waves && LM.Waves.length === 0 && startWaves) {
                tempcolor = this.color;
                if (application.teamPlayers.length > 0) {
                    c = 0;
                    for (; c < application.teamPlayers.length; c++) {
                        if (application.teamPlayers[c].nick === this.targetNick) tempcolor = (application.teamPlayers[c].color as string)
                    }
                }
                /* the waves reach as far as the split range (lmPhysicsRules) */
                LM.sendWaves(this.x, this.y, tempcolor, lmPhysicsRules.singleSplitReach(this.size), this.targetNick, true)
                //application.teamPlayers[0].color
            }
            else if (LM.Waves && LM.Waves.length > 0) {

                tempcolor = this.color;
                if (application.teamPlayers.length > 0) {
                    c = 0;
                    for (; c < application.teamPlayers.length; c++) {
                        if (application.teamPlayers[c].nick === this.targetNick) tempcolor = (application.teamPlayers[c].color as string)
                    }
                }
                if (this.mass && this.mass >= 1560 && defaultmapsettings.qdsplitRange) {
                    LM.changeWaves(this.x, this.y, tempcolor, lmPhysicsRules.quickDoubleSplitReach(this.size), this.targetNick, true)
                }
                else {
                    LM.changeWaves(this.x, this.y, tempcolor, lmPhysicsRules.singleSplitReach(this.size), this.targetNick, true)
                }

            }
        };
        /* imageSpecial: the window global of the effect's image (loadIconSpecialSkins makes it) */
        /** @this {LmCell} @param {LmSpecialIconName} imageSpecial @param {number} b @param {number} c @param {number} d
         * @param {number} e @param {LmCellSpecialContext} style @param {LmSpecialSkinPreview} [preview] */
        this.drawImageSpecialSkin = function (this: LmCell, imageSpecial: LmSpecialIconName, b: number, c: number, d: number, e: number, style: LmCellSpecialContext, preview?: LmSpecialSkinPreview): void {
            var tempImgSp: LmSkinImage | undefined = window[imageSpecial];
            if (preview) { preview(imageSpecial, tempImgSp, d, e, style.filter); return; }
            if (!tempImgSp) {
                loadIconSpecialSkins(imageSpecial);
            }
            else if (tempImgSp && !tempImgSp._failed && ((tempImgSp.naturalWidth > 0 && tempImgSp.naturalHeight > 0) || (tempImgSp.width > 0 && tempImgSp.height > 0))) {
                /* Do not poison a shared image's decode state when a GPU submission fails. */
                var px: LmPixiCtx2D = ((style) as LmPixiCtx2D);
                if (this.removed && px._lmRemovedSpecialDraw &&
                    px._lmRemovedSpecialDraw(this, imageSpecial, tempImgSp, b, c, d, e)) return;
                var paintAttempted = false;
                var paintThrew = false;
                var imgRef = tempImgSp;
                /* Accessory physics (#208): its tilt, 0 (the drawing of before) unless it swings on a
                 * 2D canvas; a turned picture is painted there, never by the axis-aligned PixiJS suffix.
                 * (typeof: the glbatch page builds this method without the cell file's functions) */
                var tilt = typeof lmAccessoryAngle === 'function' ? lmAccessoryAngle(this, imageSpecial, style) : 0;
                var originalPaint = () => {
                    paintAttempted = true;
                    try {
                        if (tilt !== 0) lmAccessoryPaint(style as CanvasRenderingContext2D, imgRef, imageSpecial, tilt, b, c, d, e);
                        else (style as LmCellMarkContext).drawImage(imgRef, b, c, d, e);
                    } catch (err) {
                        paintThrew = true;
                        throw err;
                    }
                };
                try {
                    if (tilt === 0 && !this.removed &&
                        typeof CanvasRenderingContext2D === 'function' &&
                        style instanceof CanvasRenderingContext2D &&
                        typeof drawRender._lmPixiSuffixPaintSpecial === 'function' &&
                        drawRender._lmPixiSuffixPaintSpecial(this, style, imageSpecial, imgRef, b, c, d, e, originalPaint)) {
                        return;
                    }
                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                        drawRender._lmPixiSuffixBarrier(this);
                    }
                    if (!paintAttempted) originalPaint();
                } catch (eSpecialDraw) {
                    if (paintThrew) {
                        imgRef._failed = true;
                        return;
                    }
                    if (drawRender._lmPixi && !drawRender._lmPixi['linkFail']) {
                        drawRender._lmPixi['linkFail'] = 'B43 special paint bookkeeping failure';
                    }
                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                        try { drawRender._lmPixiSuffixBarrier(this); } catch (_be) { }
                    }
                    if (!paintAttempted) {
                        try { originalPaint(); } catch (_pe) { if (paintThrew) imgRef._failed = true; }
                    }
                }
            }
        };
        /** Existing commander pictures have no lazy icon loader or failed-image flag.
         * @this {LmCell} @param {string} name @param {HTMLImageElement} img
         * @param {number} x @param {number} y @param {number} w @param {number} h
         * @param {LmCellSpecialContext} style @param {LmSpecialSkinPreview} [preview] */
        this.lmDrawSpecialArrow = function (this: LmCell, name: string, img: HTMLImageElement, x: number, y: number, w: number, h: number, style: LmCellSpecialContext, preview?: LmSpecialSkinPreview): void {
            if (preview) { preview(name, img, w, h, style.filter); return; }
            var px: LmPixiCtx2D = ((style) as LmPixiCtx2D);
            if (!(this.removed && px._lmRemovedSpecialDraw &&
                px._lmRemovedSpecialDraw(this, name, img, x, y, w, h))) {
                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                    drawRender._lmPixiSuffixBarrier(this);
                }
                (style as LmCellMarkContext).drawImage(img, x, y, w, h);
            }
        };
        /** The same selection runs in a read-only resource preview and in the painter.
         * Preview must never load assets, update cached effect fields or run gameplay actions.
         * @this {LmCell} @param {LmCellSpecialContext} style @param {number} y
         * @param {LmSpecialSkinPreview} [preview] */
        this.drawSpecialSkin = function (this: LmCell, style: LmCellSpecialContext, y: number, preview?: LmSpecialSkinPreview): void {
            /* effect strings only: the list is an Array, so a nick such as "map" or "at" found one
             * of its methods (split threw in every frame and the cell lost its labels) */
            var _spRaw = SpecialEffectPlayers[this.targetNick];
            if (typeof _spRaw === 'string' && _spRaw) {
                /* Cache split result on cell — only recompute when nick changes */
                /* Re-split when the effect string itself changes, not only the nick. */
                var first: string | null | undefined = this.SpecialEffect, second: string | null | undefined = this.SpecialEffect2;
                if (!first || this._specialEffectNick !== this.targetNick || this._specialEffectRaw !== _spRaw) {
                    first = second = null;
                    var temp = _spRaw.split(';');
                    for (var i = 0; i < temp.length; i++) {
                        if (!first) first = temp[i];
                        else if (first !== temp[i]) second = temp[i];
                    }
                    if (!preview) {
                        this._specialEffectNick = this.targetNick;
                        this._specialEffectRaw = _spRaw;
                        this.SpecialEffect = first;
                        this.SpecialEffect2 = second;
                    }
                }
                /*if (!window.eud){
                    console.log('draw',this.targetNick,this.SpecialEffect)
                    window.eud=true
                }*/

                if (first === "Hat" || second === "Hat") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsHat3", this.x - 1 / 2 * y, this.y - 3 / 2 * y, y, y, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsHat3, this.x - 1 / 2 * y, this.y - 3 / 2 * y, y, y);

                    //style.drawImage(cimg7, this.x - 1/2 * y, this.y - 1/2 * y, y, y); //center 1/2 size 
                    //style.drawImage(iconSpecialSkinEffectsHat3, this.x - 1/2 * y, this.y - y, y, y); //top middle 1/2 size 
                    // the bigger the -y, the upper it draws
                } else if (first === "ChristmasHat" || second === "ChristmasHat") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsChristmasHat", this.x - 0.42 * y, this.y - 1.26 * y, 0.9 * y, 1.265 * y, style, preview);
                } else if (first === "JellyFish" || second === "JellyFish") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsJellyFish", this.x - 1 / 3 * y, this.y - 3 / 2 * y, y, y, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsJellyFish, this.x - 1 / 3 * y, this.y - 3 / 2 * y, y, y);
                } else if (first === "King" || second === "King") {
                    //style.drawImage(iconSpecialSkinEffectsCrown	, this.x - 1/4 * y, this.y - 5/4 * y, y/2, y/2); 
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsCrown", this.x - 1 / 4 * y, this.y - 5.3 / 4 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsCrown, this.x - 1 / 4 * y, this.y - 5.3 / 4 * y, y / 2, y / 2);
                }
                if (first === "Smoke" || second === "Smoke") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsSmoke", this.x - 2 / 3 * y, this.y - 4 / 3 * y, y, y, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsSmoke, this.x - 2 / 3 * y, this.y - 4 / 3 * y, y, y);
                } else if (first === "USA" || second === "USA") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsUSA", this.x - 5 / 7 * y, this.y - 1 / 2 * y, y * 2, y * 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsUSA, this.x - 5 / 7 * y, this.y - 1 / 2 * y, y * 2, y * 2);
                } else if (first === "SunGlasses" || second === "SunGlasses") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsSunGlasses", this.x - 0.85 * y, this.y - 1.1 * y, y * 1.7, y * 1.4, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsSunGlasses, this.x - 0.85 * y, this.y - 1.1 * y, y * 1.7, y * 1.4);
                } else if (first === "Moderator" || second === "Moderator") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsModerator", this.x - 0.333 * y, this.y - 1.325 * y, y / 1.5, y / 6, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsModerator, this.x - 0.333 * y, this.y - 1.325 * y, y / 1.5, y / 6);
                } else if (first === "Turtle" || second === "Turtle") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsTurtle", this.x - 0.999 * y, this.y - 0.810 * y, y / 0.5, y / 0.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsTurtle, this.x - 0.999 * y, this.y - 0.810 * y, y / 0.5, y / 0.5);
                    //style.drawImage(iconSpecialSkinEffectsTurtle, this.x - window.xx1 * y, this.y - window.xx2 * y, y/window.xx3, y/window.xx4);					                     
                } else if (first === "Shiro" || second === "Shiro") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsShiro", this.x + 0.05 * y, this.y - 1.2 * y, y, y, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsShiro, this.x + 0.05 * y, this.y - 1.2 * y, y, y);
                } else if (first === "Bird" || second === "Bird") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsBird", this.x - 0 * y, this.y - 1.3 * y, y / 1, y / 1, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsBird, this.x - 0 * y, this.y - 1.3 * y, y / 1, y / 1);
                } else if (first === "AbsolutVodka" || second === "AbsolutVodka") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsAbsolutVodka", this.x + 0.1 * y, this.y + 0.15 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "Chemistry" || second === "Chemistry") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsChemistry", this.x + 0.3 * y, this.y - 1.1 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsChemistry, this.x + 0.3 * y, this.y - 1.1 * y, y / 2, y / 2);
                } else if (first === "Japan" || second === "Japan") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsJapan", this.x - 0.8 * y, this.y - 1 * y, y / 0.5, y / 0.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsJapan, this.x - 0.8 * y, this.y - 1 * y, y / 0.5, y / 0.5);
                } else if (first === "Japan2" || second === "Japan2") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsJapan2", this.x - 0.5 * y, this.y + 0.47 * y, y / 1, y / 1, style, preview);
                } else if (first === "Byzantium" || second === "Byzantium") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsByzantium", this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsByzantium, this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Close" || second === "Close") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsClose", this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsClose, this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Earth" || second === "Earth") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsEarth", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsEarth, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "FootStep" || second === "FootStep") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsFootStep", this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsFootStep, this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Forward" || second === "Forward") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsForward", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsForward, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Forever" || second === "Forever") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsFriendsForever", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsFriendsForever, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Forever2" || second === "Forever2") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsFriendsForever2", this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsFriendsForever2, this.x + 0.6 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Forever3" || second === "Forever3") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsFriendsForever3", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsFriendsForever3, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Police" || second === "Police") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsPolice", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsPolice, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Police2" || second === "Police2") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsPolice2", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsPolice2, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Unrest" || second === "Unrest") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsUnrest", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsUnrest, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Eagle" || second === "Eagle") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsEagle", this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsEagle, this.x + 0.65 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "BobMarley" || second === "BobMarley") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsBobMarley", this.x + 0.6 * y, this.y + 0.6 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsBobMarley, this.x + 0.6 * y, this.y + 0.6 * y, y / 3, y / 3);
                } else if (first === "Einstein" || second === "Einstein") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsEinstein", this.x + 0.65 * y, this.y + 0.65 * y, y / 2.5, y / 2.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsEinstein, this.x + 0.65 * y, this.y + 0.65 * y, y / 2.5, y / 2.5);
                } else if (first === "DeadTable" || second === "DeadTable") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsDeadTable", this.x + 0.7 * y, this.y + 0.7 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsDeadTable, this.x + 0.7 * y, this.y + 0.7 * y, y / 3, y / 3);
                } else if (first === "Kebab" || second === "Kebab") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsKebab", this.x + 0.4 * y, this.y - 1 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsKebab, this.x + 0.4 * y, this.y - 1 * y, y / 2, y / 2);
                } else if (first === "Meditation" || second === "Meditation") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsMeditation", this.x + 0.4 * y, this.y - 1 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsMeditation, this.x + 0.4 * y, this.y - 1 * y, y / 2, y / 2);
                } else if (first === "Splash" || second === "Splash") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsSplash", this.x - 1.15 * y, this.y - 1.3 * y, y / 0.36, y / 0.36, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsSplash, this.x - 1.15 * y, this.y - 1.3 * y, y / 0.36, y / 0.36);
                } else if (first === "Butterfly" || second === "Butterfly") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsButterfly", this.x - 1 * y, this.y - 0.6 * y, y / 2, y / 4, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsButterfly, this.x - 1 * y, this.y - 0.6 * y, y / 2, y / 4);
                } else if (first === "Mouse" || second === "Mouse") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsMouse", this.x + 0.5 * y, this.y - 0.1 * y, y / 3, y / 1, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsMouse, this.x + 0.5 * y, this.y - 0.1 * y, y / 3, y / 1);
                } else if (first === "Sword" || second === "Sword") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsSword", this.x - 0.8 * y, this.y - 3 / 5 * y, y * 1.6, y * 1.6, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsSword, this.x - 0.8 * y, this.y - 3 / 5 * y, y * 1.6, y * 1.6);
                }
                if (first === "Mask" || second === "Mask") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsMask", this.x - 1 / 2 * y, this.y + 1 / 4 * y, y, y, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsMask, this.x - 1 / 2 * y, this.y + 1 / 4 * y, y, y);
                } else if (first === "Heart" || second === "Heart") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsHeart", this.x - 1 / 2 * y, this.y + 1 / 3 * y, y, y, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsHeart, this.x - 1 / 2 * y, this.y + 1 / 3 * y, y, y);
                }
                if (first === "Vip" || second === "Vip") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsVip", this.x - 1 / 8 * y, this.y - 5.3 / 4 * y, y / 5, y / 5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsVip, this.x - 1 / 8 * y, this.y - 5.3 / 4 * y, y / 5, y / 5);
                } else if (first === "Ddev" || second === "Ddev") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsDdev", this.x - 1 / 8 * y, this.y - 4.6 / 4 * y, y / 3, y / 5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsDdev, this.x - 1 / 8 * y, this.y - 4.6 / 4 * y, y / 3, y / 5);
                } else if (first === "Youtube" || second === "Youtube") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsYoutube", this.x - 1 / 6 * y, this.y - 5.3 / 4 * y, y / 3, y / 3, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsYoutube, this.x - 1 / 6 * y, this.y - 5.3 / 4 * y, y / 3, y / 3);
                    //style.drawImage(iconSpecialSkinEffectsYoutube, this.x - 1/2 * y, this.y - 3/2 * y, y, y); 
                } else if (first === "LegendHeroes" || second === "LegendHeroes") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsLegendclan", this.x - 0.95 * y, this.y - 5.3 / 4 * y, y / 0.5, y / 4, style, preview);
                } else if (first === "LegendClan" || second === "LegendClan") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsLegendclan2", this.x - 1 / 3 * y, this.y - 5.3 / 4 * y, y / 1.5, y / 6, style, preview);
                } else if (first === "BabyBoss" || second === "BabyBoss") {
                    if (this.mass < 3000) {
                        this.drawImageSpecialSkin("iconSpecialSkinEffectsBabyBoss", this.x - 0.95 * y, this.y - 1.2 * y, y / 1.5, y / 1.5, style, preview);
                        //style.drawImage(iconSpecialSkinEffectsBabyBoss, this.x - 0.95 * y, this.y - 1.2 * y, y / 1.5, y / 1.5);
                    } else {
                        this.drawImageSpecialSkin("iconSpecialSkinEffectsBabyBoss1", this.x - 0.95 * y, this.y - 1.2 * y, y / 1.5, y / 1.5, style, preview);
                        //style.drawImage(iconSpecialSkinEffectsBabyBoss1, this.x - 0.95 * y, this.y - 1.2 * y, y / 1.5, y / 1.5);
                    }
                } else if (first === "Gladiator" || second === "Gladiator") {
                    var n = drawRender._frameSeconds;
                    /*
                    var e;
                    if (n<30){ e = n / 30}
                    else { e = (n /30) - 1}						
                    style.filter = 'contrast(1.4) sepia(' + e + ')';
                    */
                    // save/restore so the filter does not tint the nick, mass and indicators drawn later.
                    style.save();
                    style.filter = 'hue-rotate(-' + n / 60 + 'turn)';
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsGladiator", this.x - 0.85 * y, this.y - 1.2 * y, y / 1.5, y / 1.5, style, preview);
                    style.restore();
                    //style.drawImage(iconSpecialSkinEffectsGladiator, this.x - 0.85 * y, this.y - 1.2 * y, y / 1.5, y / 1.5);
                } else if (first === "Hero" || second === "Hero") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsHero", this.x - 0.35 * y, this.y - 1.35 * y, y / 1.5, y / 1.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsHero, this.x - 0.35 * y, this.y - 1.35 * y, y / 1.5, y / 1.5);
                } else if (first === "Hero1" || second === "Hero1") {
                    var n = drawRender._frameSeconds;
                    var e;
                    if (n < 30) {
                        e = n / 30
                    } else {
                        n = 60 - n
                        e = n / 30
                    }
                    style.save();
                    style.globalAlpha *= e; // keep the removed-cell fade / transparency
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsHero1", this.x - 0.1 * y, this.y - 1.35 * y, y / 1, y / 1, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsHero1, this.x - 0.1 * y, this.y - 1.35 * y, y / 1, y / 1);
                    style.restore();

                } else if (first === "Hero2" || second === "Hero2") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsHero2", this.x - 0.3 * y, this.y - 1.48 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsHero2, this.x - 0.3 * y, this.y - 1.48 * y, y / 2, y / 2);
                } else if (first === "Key" || second === "Key") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsKey", this.x + 0.4 * y, this.y - 1.15 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsKey, this.x + 0.4 * y, this.y - 1.15 * y, y / 2, y / 2);
                } else if (first === "MetalOfHonor" || second === "MetalOfHonor") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsMetalOfHonor", this.x - 0.25 * y, this.y + 0.8 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsMetalOfHonor, this.x - 0.25 * y, this.y + 0.8 * y, y / 2, y / 2);
                } else if (first === "PeaceMaker" || second === "PeaceMaker") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsPeaceMaker", this.x - 0.6 * y, this.y - 1.2 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsPeaceMaker, this.x - 0.6 * y, this.y - 1.2 * y, y / 2, y / 2);
                } else if (first === "Survivor" || second === "Survivor") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsSurvivor", this.x - 0.6 * y, this.y - 1.2 * y, y / 2, y / 1.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsSurvivor, this.x - 0.6 * y, this.y - 1.2 * y, y / 2, y / 1.5);
                } else if (first === "Tiger" || second === "Tiger") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsTiger", this.x - 1.1 * y, this.y - 1.3 * y, y / 1.5, y / 1.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsTiger, this.x - 1.1 * y, this.y - 1.3 * y, y / 1.5, y / 1.5);
                } else if (first === "PanicAtDisco" || second === "PanicAtDisco") {
                    /* O3: the preview names the picture only; the dancer (skin map, waves) runs in the paint, once */
                    if (preview) { this.drawImageSpecialSkin("iconSpecialSkinEffectsPanicAtDisco", this.x - 1 * y, this.y - 1 * y, y / 1, y / 4, style, preview); return; }
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsPanicAtDisco", this.x - 1 * y, this.y - 1 * y, y / 1, y / 4, style);
                    //style.drawImage(iconSpecialSkinEffectsPanicAtDisco, this.x - 1 * y, this.y - 1 * y, y/1, y/4);	
                    this.drawSpecialSkinDancer(style, y);
                } else if (this.targetNick.includes("The Dying Light") || first === "RedArrow" || second === "RedArrow") {
                    if (cimg5 && cimg5.complete && cimg5.naturalWidth > 0) {
                        if (preview) this.lmDrawSpecialArrow('cimg5', cimg5, this.x - 2 * y, this.y - 2 * y, 4 * y, 4 * y, style, preview);
                        else { try { this.lmDrawSpecialArrow('cimg5', cimg5, this.x - 2 * y, this.y - 2 * y, 4 * y, 4 * y, style); } catch (e) { } }
                    }
                } else if (first === "HappyNewYear" || second === "HappyNewYear") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsHappyNewYear", this.x + 0.2 * y, this.y + 0.3 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "Coffee" || second === "Coffee") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsCoffee", this.x + 0.2 * y, this.y + 0.3 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "ThanksGivings" || second === "ThanksGivings") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsThanksGivings", this.x + 0.2 * y, this.y + 0.3 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "ChristmasTree" || second === "ChristmasTree") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsChristmasTree", this.x + 0.4 * y, this.y + 0.2 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "SantaHat" || second === "SantaHat") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsSantaHat", this.x - 1.05 * y, this.y + 1.5 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "Flag4July" || second === "Flag4July") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsUSAFlag4July", this.x - 0.9 * y, this.y + 1.1 * y, y / 1.5, y / 1, style, preview);
                } else if (first === "WhiteArrow" || second === "WhiteArrow") {
                    if (preview) {
                        /* The startup branch mutates shared clock/animation state. Do
                         * not run it twice or pre-resolve the transition for later cells.
                         * O3: the startup picture the paint draws in this frame, read only (the
                         * paint sets abam / abah and ends the startup) */
                        if (window.testAnimatCells) this.lmDrawSpecialArrow('cimg2', cimg2, this.x - 2 * y, this.y - 2 * y, 4 * y, 4 * y, style, preview);
                        else if (!window.testAnimCell) {
                            var pvNow = Date.now() / 1000, pvAb = pvNow - (window.abam || pvNow);
                            if (drawRender._frameHours === (window.abah || drawRender._frameHours) && pvAb < 5 &&
                                cimg5 && cimg5.complete && cimg5.naturalWidth > 0) {
                                this.lmDrawSpecialArrow('cimg5', cimg5, this.x - (1.5 + 2 * pvAb) * y, this.y - (1.5 + 2 * pvAb) * y, (1.5 + 2 * pvAb) * 2 * y, (1.5 + 2 * pvAb) * 2 * y, style, preview);
                            }
                        }
                        return;
                    }
                    //style.drawImage(cimg2, this.x - y * 2, this.y - 2 * y, 2 * 2 * y, 2 * 2 * y);
                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                        drawRender._lmPixiSuffixBarrier(this);
                    }

                    try {
                        if (!window.testAnimatCells) {
                            if (!window.testAnimCell) {
                                var ab = Date.now() / 1000
                                if (!window.abam) {
                                    window.abam = ab
                                }
                                if (!window.abah) {
                                    window.abah = drawRender._frameHours
                                }
                                ab = ab - window.abam;
                                if (drawRender._frameHours === window.abah && ab < 5) {
                                    if (cimg5 && cimg5.complete && cimg5.naturalWidth > 0) {
                                        /* O3: through lmDrawSpecialArrow (its suffix barrier, the removed-fade picture) */
                                        try {
                                            this.lmDrawSpecialArrow('cimg5', cimg5, this.x - (1.5 + 2 * ab) * y, this.y - (1.5 + 2 * ab) * y, (1.5 + 2 * ab) * 2 * y, (1.5 + 2 * ab) * 2 * y, style);
                                        } catch (e) { }
                                    }
                                } else {
                                    window.testAnimatCells = true;
                                }
                            }
                        } else {
                            this.lmDrawSpecialArrow('cimg2', cimg2, this.x - 2 * y, this.y - 2 * y, 4 * y, 4 * y, style);
                        }
                    } catch (e) { }
                }
            }
        }
        /* (one statement with draw below: the types sit on the function) */
        this.drawCircle = /** @this {LmCell} @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y
         * @param {number} radius @param {string} color */ function (this: LmCell, ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
            //ctx.lineWidth = radius * 2;
            //ctx.lineCap = 'round';
            ctx.beginPath();
            //ctx.moveTo(x, y);
            //ctx.lineTo(x, y);
            //ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.arc(x, y, radius, 0, 6.283185307179586);
            ctx.fill();
            //ctx.closePath();
            //ctx.stroke();

        },
            this.draw = /** @this {LmCell} @param {CanvasRenderingContext2D} style @param {boolean} [cellMoved] */ function (this: LmCell, style: CanvasRenderingContext2D, cellMoved?: boolean): void { //this function draws each cell/virus/food 1 time only
                if ((LM.hideSmallBots && this.size <= 36) || this.invisible === true) {
                    return;
                }
                /* the state of a drawn frame, then the Canvas2D paint (split for PixiJS) */
                this.tick(cellMoved);
                this.paint(style, cellMoved);
            },
            /* draw's state: counted as drawn, moved (the removal fade and its end are in moveCell) */
            this.tick = /** @this {LmCell} @param {boolean} [cellMoved] */ function (this: LmCell, cellMoved?: boolean): void {
                this.redrawed++;
                if (cellMoved) {
                    this.moveCell();
                }
            },
            this.lmPaintNormalSkinKey = /** @this {LmCell} */ function (this: LmCell): string | null {
                /* One identity rule for the painter and removed-fade resource preflight. */
                var lk = this._lmOwnProxy || this._lmFadeLook || this;
                return (lk._lmProfileSkin && !lk.skin) ? null :
                    application.customSkinKey(lk.targetNick, lk.color, lk.skin, false, !!(lk.isPlayerCell || lk.isPlayerCellMulti),
                        /* #276 SKIN-R05: the server's skin, when the profile skin may not show */
                        lk._lmProfileSkin ? lk._lmSrvSkin : null);
            },
            /* draw's Canvas2D paint (a GPU-drawn cell: only what goes around its GPU body) */
            this.paint = /** @this {LmCell} @param {CanvasRenderingContext2D} style @param {boolean} [cellMoved] */ function (this: LmCell, style: CanvasRenderingContext2D, cellMoved?: boolean): void {
                /* the save of style that the finally below restores. A live GPU-drawn cell writes to
                 * style itself only where _lmSv is set below (badge or effect, teammate indicator,
                 * merge timer or chat bubble with no overlay canvas; its opponent band saves on its
                 * own): its save is made there, so a dense frame's cells skip one save and restore
                 * each (a pair with no change between gives back the same state) (#233 DLM-06) */
                var _lmSv = !this._webglRendered || !!this.removed;
                if (_lmSv) style.save();
                try {
                    if (this.removed) {
                        style.globalAlpha *= 1 - this.alpha;
                    }
                    var value = style.globalAlpha;
                    var s = false;
                    var y = this.isFood ? this.size + defaultSettings.foodSize : this.size;

                    /* ── Eater scale pulse ──
                     * Brief visual size overshoot when this cell eats another (not viruses),
                     * the rule of the GPU cells (drawRender._lmEatPulseK).
                     * Purely cosmetic — does not affect this.size or game logic. */
                    if (this._eatPulseTime) y *= drawRender._lmEatPulseK(this, Date.now());

                    /* WebGL2 hybrid: if body+text were already drawn on the GPU, skip body+text.
                     * Depth testing in WebGL handles z-ordering, no Canvas2D mask needed. */
                    var _wasWebGL = this._webglRendered;
                    if (_wasWebGL) {
                        this._webglRendered = false;
                        /* Body+skin already on GPU, skip to effects-only section.
                         * Opponent colours: the GPU body keeps the player's own colour (a split
                         * player showed two colours, one per cell size), the class is a ring as on
                         * Canvas2D; the body is already drawn, so the ring is a band just outside it. */
                        /* (the rule: drawRender._lmOppBand; PixiJS draws it itself, _lmOppBandsAt) */
                        var _lmBand = drawRender._lmOppBand(this);
                        if (_lmBand && drawRender._lmOppBandsAt !== drawRender._glSkinFrame) {
                            style.save();
                            style.beginPath();
                            style.arc(this.x, this.y, y + 5, 0, this.pi2, false);
                            style.lineWidth = 10;
                            style.strokeStyle = _lmBand;
                            style.globalAlpha *= 0.45;
                            style.stroke();
                            style.restore();
                        }
                        /* The FB friend badge and the special effects (hats, crowns, smoke...), in
                         * the order of the Canvas2D branch, on the overlay. There they sit under
                         * the cell's own multibox ring and labels: for the cells canUseWebGLScene
                         * checked (_lmLabelsOnFg) those follow on the overlay too, below, and the
                         * GL ring and text passes skipped them. The GL text pass may have drawn
                         * them already, at the cell's depth (_lmGlFgDone). */
                        var _glFgDone = drawRender._lmGlFgDone(this);
                        var _fbImg = defaultmapsettings.FBTracking && !_glFgDone ? this.lmFbBadge() : null;
                        /* (Canvas2D draws the effects only with custom skins on) */
                        var _spFx = !_glFgDone && defaultmapsettings.customSkins && LM.showCustomSkins &&
                            typeof SpecialEffectPlayers !== 'undefined' && typeof SpecialEffectPlayers[this.targetNick] === 'string' &&
                            SpecialEffectPlayers[this.targetNick];
                        var _onFg: boolean | undefined = drawRender._lmLabelsOnFg(this);
                        if (_fbImg || _spFx) {
                            var _fg1 = drawRender._lmFgFor(style), _c1 = _fg1 || style;
                            if (!_fg1 && !_lmSv) { style.save(); _lmSv = true; }
                            try {
                                if (_fbImg) {
                                    var _a1 = _c1.globalAlpha;
                                    /* the skin alpha it is drawn with in the Canvas2D branch */
                                    if ((defaultmapsettings.transparentSkins && !(this.isPlayerCell && !defaultmapsettings.myTransparentSkin)) ||
                                        (this.isPlayerCell && defaultmapsettings.myTransparentSkin && defaultSettings.skinsAlpha < 0.99)) {
                                        _c1.globalAlpha = _a1 * defaultSettings.skinsAlpha;
                                    }
                                    try {
                                        _c1.drawImage(_fbImg, this.x - 1 / 2 * y, this.y - y, y, y);
                                    } catch (e) { }
                                    _c1.globalAlpha = _a1;
                                }
                                if (_spFx) this.drawSpecialSkin(_c1, y);
                            } finally {
                                if (_fg1) _fg1.restore();
                            }
                        }
                        /* the GL body's radius: a jelly perimeter does not pulse */
                        var _glBodyR = (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') ? this.size : y;
                        var _mbRingFg = _onFg ? lmMultiboxRing(this, _glBodyR, drawRender.scale) : null;
                        if (_mbRingFg) {
                            var _fgR = drawRender._lmFgFor(style);
                            if (_fgR) {
                                try {
                                    drawRender.strokeMultiboxRing(_fgR, this.x, this.y, _glBodyR, _mbRingFg);
                                } finally {
                                    _fgR.restore();
                                }
                            }
                        }
                    } else {


                        //26/7/2020: the replay colour filter (its one owner: drawRender._lmReplayFilterCss)
                        if (LM._isReplay) {
                            var _lmReplayCss = drawRender._lmReplayFilterCss();
                            if (_lmReplayCss) style.filter = _lmReplayCss;
                        }
                        var node: LmSkinPic | null | undefined = null, _lmSkinKey: string | null = null;
                        var pxSkin: LmPixiCtx2D = (style);
                        var prepared = this.removed && pxSkin._lmRemovedSkinLook ? pxSkin._lmRemovedSkinLook(this) : null;
                        if (lmSkinsShown() && !this.isEjected) {
                            if (prepared) {
                                _lmSkinKey = prepared.key;
                                node = prepared.node;
                            } else {
                                _lmSkinKey = lmWorldSkinKey(this, this.lmPaintNormalSkinKey());
                                node = _lmSkinKey ? application.getCachedSkin(application.customSkinsCache, _lmSkinKey) : null;
                            }
                        }
                        var node2: string | undefined, node2IsVideo: boolean | undefined = false;
                        /* The video skin is the cell's skin from that same lookup (no name: none), the one
                         * the GPU cell pass hands to this painter for a video. The name-only map lookup
                         * here missed a video sent with the cell (Expanding Land skin URLs), so such a
                         * cell showed no video in either renderer, and it played custom video skins
                         * with Custom skins off. */
                        if (defaultmapsettings.videoSkins && _lmSkinKey) {
                            node2 = _lmSkinKey;
                            if (typeof node2 === 'string' && node2) {
                                /* the GPU cell pass's test for a video skin, cached per URL (a string
                                 * cannot carry a property: defineProperty threw for every skinned cell
                                 * in every frame); its one owner: drawRender._lmVideoUrl */
                                node2IsVideo = drawRender._lmVideoUrl(node2);
                            }
                        }
                        if (defaultmapsettings.transparentCells && defaultSettings.cellsAlpha < 0.99) {
                            style.globalAlpha *= defaultSettings.cellsAlpha;
                            s = true;
                        }

                        /* ── Cell Shadows ──────────────────────────────────────────
                         * Canvas2D drop shadow beneath non-food, non-ejected cells.
                         * Applied before body fill so the shadow renders underneath.
                         * The existing style.save()/restore() in the try/finally
                         * block ensures shadowBlur is reset even on error. */
                        var _appliedShadow = false;
                        if (defaultmapsettings.showCellShadows && !this.isFood && !this.isEjected) {
                            style.shadowColor = defaultSettings.cellShadowColor || 'rgba(0,0,0,0.35)';
                            /* 0 is a valid blur (a hard shadow): only a missing or invalid value means 20 */
                            var _shRaw: unknown = defaultSettings.cellShadowBlur;
                            var _shBlur = _shRaw === '' || _shRaw == null ? NaN : +_shRaw;
                            style.shadowBlur = _shBlur >= 0 && _shBlur < Infinity ? _shBlur : 20;
                            style.shadowOffsetX = (defaultSettings.cellShadowOffsetX || 0);
                            style.shadowOffsetY = (defaultSettings.cellShadowOffsetY || 0);
                            _appliedShadow = true;
                        }

                        /* the own colour is drawn, not written into the cell (as WebGL does): with
                         * "my custom colour" turned off the cell shows its server colour again */
                        var _lmBodyColor = drawRender._lmPaintBodyColor(this);
                        var _lmOppPaint = drawRender._lmPaintOppColor(this);
                        var _lmBandNative = false;
                        if (_lmOppPaint) {
                            /* The original filled disc BEHIND the body, not an outer stroke.
                             * The inherited cell shadow also applies to this fill. */
                            style.save();
                            style.globalAlpha *= 0.45;
                            var _pxBand: LmPixiCtx2D = (style);
                            if (this.removed && _pxBand._lmRemovedBand &&
                                _pxBand._lmRemovedBand(this.x, this.y, y + 10, _lmOppPaint)) {
                                /* removed native band */
                            } else if (!this.removed && typeof drawRender._lmPixiSuffixBand === 'function' &&
                                drawRender._lmPixiSuffixBand(this, style, this.x, this.y, y + 10, _lmOppPaint)) {
                                _lmBandNative = true;
                            } else {
                                style.beginPath();
                                style.arc(this.x, this.y, y + 10, 0, this.pi2, false);
                                style.fillStyle = _lmOppPaint;
                                style.fill();
                            }
                            style.restore();
                        }
                        /*
                         * Resolve the body color after all player/opponent overrides.
                         *
                         * A missing, malformed or explicitly transparent color must
                         * never produce an invisible ordinary cell. Instead of flat
                         * #808080 grey, use a deterministic gradient avatar.
                         */
                        var color2 = _lmBodyColor;
                        var _useFallbackGradient = false;

                        /* Cache the resolved colour per cell; it only changes on a server update. */
                        if (this._colorSrc === color2 && this._colorSrcSet) {
                            color2 = ((this._colorResolved) as string);
                            _useFallbackGradient = ((this._colorFallback) as boolean);
                        }
                        else if (typeof color2 !== "string") {
                            color2 = "#808080";
                            _useFallbackGradient = true;
                        }
                        else {
                            color2 = color2.trim();

                            var _cellColorLower =
                                color2
                                    .toLowerCase()
                                    .replace(/\s+/g, "");

                            if (
                                !color2 ||
                                _cellColorLower === "transparent" ||
                                /^rgba\([^)]*,0(?:\.0+)?\)$/.test(
                                    _cellColorLower
                                )
                            ) {
                                color2 = "#808080";
                                _useFallbackGradient = true;
                            }
                            /* A string that is no colour ('#f80ff', '#NaNNaNNaN'): Canvas2D ignores it
                             * and fills with its default black (the cached disc stayed black), WebGL
                             * drew it grey. Both now give the fallback; real '#000000' stays black. */
                            else if (lmColorInt(color2) < 0) {
                                color2 = "#808080";
                                _useFallbackGradient = true;
                            }
                        }
                        if (this._colorSrc !== _lmBodyColor || !this._colorSrcSet) {
                            this._colorSrc = _lmBodyColor;
                            this._colorSrcSet = true;
                            this._colorResolved = color2;
                            this._colorFallback = _useFallbackGradient;
                        }
                        /* No colors / Simplified cell colors (lmBodyColorOverride): after the cache,
                         * so switching them off shows the real colours again. Same rule in both
                         * WebGL paths. */
                        var _lmOvColor = lmBodyColorOverride(this);
                        if (_lmOvColor) {
                            color2 = _lmOvColor;
                            _useFallbackGradient = false;
                        }
                        if (typeof lmCellBodyTint === 'function') color2 = lmCellBodyTint(this, color2);

                        /*
                         * Build the body path for EVERY cell.
                         *
                         * Never guard this with `if (!node)`.
                         *
                         * getCustomSkin() may return a valid-sized cached canvas
                         * whose pixels are still entirely transparent. In that
                         * situation `node` is truthy, but drawing the node produces
                         * nothing. The old code consequently skipped both the body
                         * color and the visible skin.
                         *
                         * The invariant is now:
                         *
                         *     body color first
                         *     skin second
                         *
                         * A skin is always an overlay, never the only cell body.
                         */
                        var _staticVirusBody: LmStaticVirusBodyCapture | null = null;
                        style.beginPath();

                        /*
                         * A valid dynamic jelly perimeter exists only when
                         * jelly physics has prepared at least three points for
                         * this active cell during the current frame.
                         */
                        var _useDynamicJellyPath =
                            !!(
                                (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') &&
                                !this.removed &&
                                this.points &&
                                this.points.length >=
                                    3 &&
                                /* never draw a stale perimeter */
                                this._jellyFrameId ===
                                    drawRender._jellyFrameId
                            );
                        var _lmRoundLiquid =
                            !!(
                                _useDynamicJellyPath &&
                                !this.isVirus &&
                                this._lmLqRound === drawRender._jellyFrameId &&
                                !drawRender._lmPxSlots &&
                                !defaultmapsettings.cellContours
                            );


                        if (
                            _useDynamicJellyPath &&
                            !(_lmRoundLiquid && this.points.length >= 24)
                        ) {
                            /*
                             * NORMAL CELLS AND VIRUSES USE THE SAME AUTHORITATIVE
                             * JELLY PERIMETER.
                             *
                             * Viruses already received alternating outward
                             * jaggedness inside movePoints().
                             */
                            var jellyPointCount =
                                this.jellySync();

                            var jellyXY =
                                ((this._lmJp) as number[]); /* packed by jellySync */

                            style.moveTo(
                                jellyXY[0],
                                jellyXY[1]
                            );

                            for (
                                var jellyPointIndex =
                                    1;

                                jellyPointIndex <
                                jellyPointCount;

                                jellyPointIndex++
                            ) {
                                style.lineTo(
                                    jellyXY[jellyPointIndex * 3],
                                    jellyXY[jellyPointIndex * 3 + 1]
                                );
                            }
                        }
                        else if (
                            _lmRoundLiquid &&
                            this.points.length >= 24
                        ) {
                            var _lqPathRad = this.maxPointRad > 0 ? this.maxPointRad : y;
                            style.arc(
                                this.x,
                                this.y,
                                _lqPathRad,
                                0,
                                this.pi2,
                                false
                            );
                            style.closePath();
                        }
                        else if (
                            (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') &&
                            this.isVirus
                        ) {
                            /*
                             * STATIC VIRUS FALLBACK.
                             *
                             * This exists only for a virus that does not have a
                             * valid dynamic jelly perimeter yet.
                             *
                             * It must NOT replace a working jelly virus.
                             */
                            style.lineJoin = "miter";

                            var wantStaticCapture =
                                !this.removed && !_lmDlVirus && !_lmOppPaint &&
                                typeof Path2D === 'function' &&
                                typeof drawRender._lmPixiSuffixStaticVirus === 'function' &&
                                this._lmPxSlotF === drawRender._glSkinFrame &&
                                !!drawRender._lmPixi &&
                                Number.isFinite(this.x) && Number.isFinite(this.y) &&
                                Number.isFinite(this.size) &&
                                this.size >= 15 && this.size <= 253;

                            if (!wantStaticCapture) {
                                this.lmStaticVirusBodyPath(style);
                            } else {
                                var cap: LmStaticVirusBodyCapture | null = null;
                                try {
                                    cap = {
                                        points: new Float64Array(242),
                                        count: 0,
                                        path: new Path2D(),
                                        x: this.x, y: this.y, size: this.size
                                    };
                                } catch (e) {
                                    cap = null;
                                }
                                if (!cap) {
                                    this.lmStaticVirusBodyPath(style);
                                } else {
                                    var holder = { capture: cap as LmStaticVirusBodyCapture | null };
                                    var appendStaticPt = function (pxv: number, pyv: number, move: boolean): void {
                                        var c = holder.capture;
                                        if (!c) return;
                                        try {
                                            if (c.count >= 121 || !Number.isFinite(pxv) || !Number.isFinite(pyv)) {
                                                holder.capture = null;
                                                return;
                                            }
                                            c.points[c.count * 2] = pxv;
                                            c.points[c.count * 2 + 1] = pyv;
                                            c.count++;
                                            if (move) c.path.moveTo(pxv, pyv);
                                            else c.path.lineTo(pxv, pyv);
                                        } catch (err) {
                                            holder.capture = null;
                                        }
                                    };
                                    this.lmStaticVirusBodyPath({
                                        moveTo(pxv: number, pyv: number): void {
                                            style.moveTo(pxv, pyv);
                                            appendStaticPt(pxv, pyv, true);
                                        },
                                        lineTo(pxv: number, pyv: number): void {
                                            style.lineTo(pxv, pyv);
                                            appendStaticPt(pxv, pyv, false);
                                        }
                                    });
                                    var complete = holder.capture;
                                    if (complete && complete.count === 121) {
                                        try {
                                            complete.path.closePath();
                                            _staticVirusBody = complete;
                                        } catch (err) {
                                            _staticVirusBody = null;
                                        }
                                    }
                                }
                            }
                        }
                        else {
                            style.arc(
                                this.x,
                                this.y,
                                y,
                                0,
                                this.pi2,
                                false
                            );
                        }

                        style.closePath();


                        /*
                         * ═══════════════════════════════════════════════════
                         * VIRUS BODY
                         * ═══════════════════════════════════════════════════
                         *
                         * CRITICAL RULE:
                         *
                         * If the virus has an active jelly perimeter, FILL AND
                         * STROKE THAT SAME PATH.
                         *
                         * Do NOT paint createStrokeVirusPath() over it, because
                         * that is a rigid independent polygon and visually hides
                         * the wobbling perimeter.
                         */
                        if (
                            this.isVirus
                        ) {
                            /* its normal / mother class and colours in every mode (#275): setMass
                             * does not run when no virus text is shown (Off, Simple fill ring) */
                            var _lmVirMass = ~~(this.size * this.size / 100);
                            var _lmVirMother = lmVirusMother(this, _lmVirMass);
                            var _lmVirMode = lmVirusMassMode(this.virMassShots);
                            if (
                                defaultmapsettings
                                    .transparentViruses &&
                                defaultSettings
                                    .virusAlpha <
                                    0.99
                            ) {
                                style.globalAlpha *=
                                    defaultSettings
                                        .virusAlpha;

                                s = true;
                            }


                            if (
                                defaultmapsettings
                                    .virColors &&
                                (LM.play || LM._lmUnitPlaying)
                            ) {
                                style.fillStyle =
                                    application
                                        .setVirusColor(
                                            y
                                        );

                                style.strokeStyle =
                                    application
                                        .setVirusStrokeColor(
                                            y
                                        );
                            }
                            else {
                                style.fillStyle =
                                    this.virusColor ||
                                    defaultSettings
                                        .virusColor ||
                                    "#33ff33";

                                style.strokeStyle =
                                    this.virusStroke ||
                                    defaultSettings
                                        .virusStrokeColor ||
                                    "#2ca52c";
                            }
                            /* the visible stroke colour (dynamic Virus Colors included): the Simple
                             * fill ring below is drawn in it, as the GPU body shader does (#276 A2-GFX-06) */
                            var _lmVirStroke = style.strokeStyle;


                            /*
                             * Fill the SAME path constructed above.
                             */
                            var pxVirus: LmPixiCtx2D = (style);
                            if (!(this.removed && pxVirus._lmRemovedVirusFill &&
                                pxVirus._lmRemovedVirusFill(this))) {
                                var nativeFill = false;
                                if (!this.removed && !_lmDlVirus && !_lmOppPaint) {
                                    if (_staticVirusBody && typeof drawRender._lmPixiSuffixStaticVirus === 'function') {
                                        nativeFill = drawRender._lmPixiSuffixStaticVirus(this, style, 'fill', _staticVirusBody);
                                    } else if (typeof drawRender._lmPixiSuffixVirus === 'function') {
                                        nativeFill = drawRender._lmPixiSuffixVirus(this, style, 'fill', this.x, this.y, y, _useDynamicJellyPath, true);
                                    }
                                }
                                if (!nativeFill) {
                                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                        drawRender._lmPixiSuffixBarrier(this);
                                    }
                                    style.fill();
                                }
                            }

                            /* Dying Light: its virus picture inside this body, before the
                             * body alpha is restored (lmDlVirusDraw) */
                            if (_lmDlVirus) {
                                lmDlVirusDraw(style, this, y, _useDynamicJellyPath);
                            }


                            if (
                                s
                            ) {
                                style.globalAlpha =
                                    value;

                                s = false;
                            }


                            style.lineWidth =
                                defaultSettings
                                    .virusStrokeSize;


                            if (
                                defaultmapsettings
                                    .virusGlow
                            ) {
                                style.shadowBlur =
                                    defaultSettings
                                        .virusGlowSize;

                                style.shadowColor =
                                    defaultSettings
                                        .virusGlowColor;
                            }


                            if (this.removed && pxVirus._lmRemovedVirusStroke) {
                                if (defaultmapsettings.virusSpikes && !_useDynamicJellyPath) {
                                    style.beginPath();
                                    this.lmVirusSpikePath(style, this.x, this.y, this.size - 2, defaultSettings.virusSpikesSize);
                                }
                                pxVirus._lmRemovedVirusStroke(this);
                            } else if (!this.removed && !_lmDlVirus && !_lmOppPaint &&
                                _staticVirusBody && !defaultmapsettings.virusSpikes &&
                                typeof drawRender._lmPixiSuffixStaticVirus === 'function' &&
                                drawRender._lmPixiSuffixStaticVirus(this, style, 'stroke', _staticVirusBody)) {
                                /* Same captured closed static virus path, independent stroke state. */
                            } else if (!this.removed && !_lmDlVirus && !_lmOppPaint &&
                                !_staticVirusBody &&
                                (_useDynamicJellyPath || !defaultmapsettings.virusSpikes) &&
                                typeof drawRender._lmPixiSuffixVirus === 'function' &&
                                drawRender._lmPixiSuffixVirus(this, style, 'stroke', this.x, this.y, y, _useDynamicJellyPath, true)) {
                                /* Dynamic / circular B40 native virus stroke. */
                            }
                            else if (
                                _useDynamicJellyPath
                            ) {
                                /*
                                 * JELLY VIRUS:
                                 *
                                 * Stroke its real simulated perimeter.
                                 *
                                 * The spike/jagged shape already exists in
                                 * this.points because movePoints() adds radius
                                 * to alternating virus points.
                                 */
                                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                    drawRender._lmPixiSuffixBarrier(this);
                                }
                                style.stroke();
                            }
                            else if (
                                defaultmapsettings
                                    .virusSpikes
                            ) {
                                /*
                                 * NON-JELLY / FALLBACK SPIKED VIRUS:
                                 *
                                 * Keep the static open spike stroke path and native capture.
                                 */
                                var zr = this.size - 2;
                                var sp = defaultSettings.virusSpikesSize;
                                var wantSpikeCapture = !this.removed && !_lmDlVirus && !_lmOppPaint &&
                                    typeof drawRender._lmPixiSuffixVirusSpike === 'function' &&
                                    this._lmPxSlotF === drawRender._glSkinFrame &&
                                    !!drawRender._lmPixi;
                                var spikePath = this.createStrokeVirusPath(this.x, this.y, zr, sp, wantSpikeCapture);
                                var nativeSpike = wantSpikeCapture &&
                                    drawRender._lmPixiSuffixVirusSpike(this, style, spikePath, zr, sp);
                                if (!nativeSpike) {
                                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                        drawRender._lmPixiSuffixBarrier(this);
                                    }
                                    style.stroke(spikePath);
                                }
                            }
                            else {
                                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                    drawRender._lmPixiSuffixBarrier(this);
                                }
                                style.stroke();
                            }


                            if (_lmVirMode === 3) {
                                var _lmFillR = lmVirusFill(this.size, _lmVirMass, _lmVirMother);
                                if (_lmFillR > 0) {
                                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                        drawRender._lmPixiSuffixBarrier(this);
                                    }
                                    style.save();
                                    style.beginPath();
                                    style.arc(this.x, this.y, _lmFillR, 0, this.pi2, false);
                                    style.fillStyle = _lmVirStroke;
                                    style.globalAlpha = 0.45 * value;
                                    style.fill();
                                    style.restore();
                                }
                            }

                            if (
                                defaultmapsettings
                                    .showMass &&
                                lmVirusTextShown(_lmVirMode)
                            ) {
                                this.setDrawing();

                                this.setDrawingScale();

                                this.setMass(
                                    this.size
                                );

                                this.drawMass(
                                    style
                                );
                            }


                            return;
                        }

                        /*
                         * ═══════════════════════════════════════════════════
                         * ORDINARY CELL BODY
                         * ═══════════════════════════════════════════════════
                         *
                         * Use the SAME validity decision that created the path.
                         *
                         * `_useDynamicJellyPath` means:
                         *
                         *      jelly enabled
                         *      AND cell is active
                         *      AND current points exist
                         *      AND >= 3 perimeter vertices
                         *
                         * Never separately test merely `this.points.length`,
                         * otherwise stale point arrays can become renderable.
                         */
                        if (
                            defaultmapsettings
                                .cellContours
                        ) {
                            style.lineWidth =
                                20;

                            style.strokeStyle =
                                color2;

                            var _pxContour: LmPixiCtx2D = (style);
                            if (this.removed && _pxContour._lmRemovedContour &&
                                _pxContour._lmRemovedContour(this.x, this.y, y, style.lineWidth, color2)) {
                                /* removed native contour */
                            } else if (!this.removed && _useDynamicJellyPath &&
                                !!node && !node2IsVideo && !_lmOppPaint && !cellMoved &&
                                typeof drawRender._lmPixiJellyRasterProbeEnabled === 'function' &&
                                drawRender._lmPixiJellyRasterProbeEnabled() &&
                                typeof drawRender._lmPixiSuffixJelly === 'function' &&
                                drawRender._lmPixiSuffixJelly(this, style, style.lineWidth, color2, true, true, true)) {
                                style.stroke();
                                drawRender._lmPixiConfirmJellyRasterBody(this, style);
                            } else if (!this.removed && _useDynamicJellyPath && typeof drawRender._lmPixiSuffixJelly === 'function' &&
                                drawRender._lmPixiSuffixJelly(this, style, style.lineWidth, color2, true,
                                    !_lmOppPaint && !cellMoved && !node && !node2IsVideo)) {
                                /* native live jelly contour */
                            } else if (!this.removed && !_useDynamicJellyPath && typeof drawRender._lmPixiSuffixContour === 'function' &&
                                drawRender._lmPixiSuffixContour(this, style, this.x, this.y, y, style.lineWidth, color2,
                                    (!_lmOppPaint || _lmBandNative) && !cellMoved && !node2IsVideo && (!node || !!node._lmCircle && node.width > 0))) {
                                /* native live circular contour */
                            } else {
                                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                style.stroke();
                            }
                        }
                        else if (
                            _useDynamicJellyPath
                        ) {
                            /*
                             * The active path is already the current jelly
                             * polygon from this.points.
                             */
                            style.fillStyle =
                                color2;

                            if (!this.removed && !!node && !node2IsVideo &&
                                !_lmOppPaint && !cellMoved &&
                                typeof drawRender._lmPixiJellyRasterProbeEnabled === 'function' &&
                                drawRender._lmPixiJellyRasterProbeEnabled() &&
                                typeof drawRender._lmPixiSuffixJelly === 'function' &&
                                drawRender._lmPixiSuffixJelly(this, style, 0, color2, false, true, true)) {
                                style.fill();
                                drawRender._lmPixiConfirmJellyRasterBody(this, style);
                            } else if (!this.removed && typeof drawRender._lmPixiSuffixJelly === 'function' &&
                                drawRender._lmPixiSuffixJelly(this, style, 0, color2, false,
                                    !_lmOppPaint && !cellMoved && !node && !node2IsVideo)) {
                                /* native live jelly fill */
                            } else {
                                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                style.fill();
                            }
                        }
                        else {
                            var _pxRemovedStyle: LmPixiCtx2D = (style);
                            if (this.removed && typeof _pxRemovedStyle._lmRemovedBody === 'function' &&
                                _pxRemovedStyle._lmRemovedBody(this.x, this.y, y, color2, _useFallbackGradient, this)) {
                                /* native removed-cell disc emitted */
                            } else {
                                /*
                                 * ───────────────────────────────────────────────
                                 * CIRCULAR / TEXTURE FALLBACK
                                 * ───────────────────────────────────────────────
                                 *
                                 * No valid current jelly perimeter exists.
                                 */
                                if (
                                    _useFallbackGradient &&
                                    !this.isFood &&
                                    !this.isEjected
                                ) {
                                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                    var _gradCvs =
                                        _getFallbackGradient(
                                            this.targetNick ||
                                            this.id
                                        );

                                    if (
                                        _gradCvs
                                    ) {
                                        style.drawImage(
                                            _gradCvs,
                                            this.x -
                                                y,
                                            this.y -
                                                y,
                                            y *
                                                2,
                                            y *
                                                2
                                        );
                                    }
                                    else {
                                        style.fillStyle =
                                            color2;

                                        style.fill();
                                    }
                                }
                                else {
                                    var _bodyTexture =
                                        window
                                            .drawRender
                                            .cellsColored[
                                                color2
                                            ];

                                    /*
                                     * preDrawCellsColors() is synchronous because it now
                                     * stores the canvas directly. Retrieve and draw it
                                     * during the same frame instead of waiting until the
                                     * next frame.
                                     */
                                    if (!_bodyTexture) {
                                        window
                                            .drawRender
                                            .preDrawCellsColors(
                                                color2
                                            );

                                        _bodyTexture =
                                            window
                                                .drawRender
                                                .cellsColored[
                                                    color2
                                                ];
                                    }

                                    if (_bodyTexture) {
                                        if (this.removed || typeof drawRender._lmPixiSuffixBody !== 'function' ||
                                            !drawRender._lmPixiSuffixBody(this, style, _bodyTexture,
                                                this.x, this.y, y, color2,
                                                (!_lmOppPaint || _lmBandNative) && !cellMoved && !node2IsVideo &&
                                                (!node || !!node._lmCircle && node.width > 0))) {
                                            if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                            style.drawImage(
                                                _bodyTexture,
                                                this.x - y,
                                                this.y - y,
                                                y * 2,
                                                y * 2
                                            );
                                        }
                                    }
                                    else {
                                        if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                        /*
                                         * Last-resort synchronous fill. Even if cache
                                         * creation fails, the cell remains visible.
                                         */
                                        style.fillStyle =
                                            color2;

                                        style.fill();
                                    }
                                }
                            }
                        }

                        /*
                         * Food and other tiny unnamed ordinary cells can return
                         * only after their body has actually been painted.
                         */
                        if (
                            this.size <= 38 &&
                            /* targetNick is what packets set; nick is only filled by setNick in the text pass below */
                            !this.targetNick &&
                            this.nick === "" &&
                            !this.isPlayerCell
                        ) {
                            return;
                        }

                        if (s) {
                            style.globalAlpha =
                                value;

                            s = false;
                        }
                        /* Clear cell shadow after body fill — shadow must not
                         * bleed into text, skin overlays, or nick labels. */
                        if (_appliedShadow) {
                            style.shadowColor = 'transparent';
                            style.shadowBlur = 0;
                            style.shadowOffsetX = 0;
                            style.shadowOffsetY = 0;
                        }

                        //var node = null;
                        /* "Player 1 & 2" glow: own cells by ownership, not by nick */
                        var _lmMbGlow = defaultmapsettings.multiBoxShadow ? lmMbShadowColor(this) : null;
                        if (_lmMbGlow) {
                            style.shadowBlur = 40;
                            style.shadowColor = _lmMbGlow;
                        }
                        //lylko
                        if (
                            lmSkinsShown()
                        ) {
                            //node = application.getCustomSkin(this.targetNick, this.color);
                            if (
                                node
                            ) {
                                /*
                                 * Skin alpha remains independent from the jelly
                                 * geometry decision.
                                 */
                                var preSkinAlpha = style.globalAlpha;
                                if (
                                    (
                                        defaultmapsettings
                                            .transparentSkins &&
                                        !(
                                            this.isPlayerCell &&
                                            !defaultmapsettings
                                                .myTransparentSkin
                                        )
                                    ) ||
                                    (
                                        this.isPlayerCell &&
                                        defaultmapsettings
                                            .myTransparentSkin &&
                                        defaultSettings
                                            .skinsAlpha <
                                            0.99
                                    )
                                ) {
                                    style.globalAlpha *=
                                        defaultSettings
                                            .skinsAlpha;
                                }


                                if (
                                    legendmod.gameMode !=
                                    ":teams"
                                ) {
                                    /*
                                     * ═══════════════════════════════════════
                                     * CUSTOM SKIN + JELLY PERIMETER
                                     * ═══════════════════════════════════════
                                     *
                                     * IMPORTANT:
                                     *
                                     * Use the SAME authoritative boolean that
                                     * selected the body path.
                                     *
                                     * DO NOT independently use:
                                     *
                                     *   jellyPhisycs && points.length
                                     *
                                     * because an eaten/removed pooled cell can
                                     * still possess old point objects even
                                     * though those points are no longer the
                                     * current rendered perimeter.
                                     */
                                    if (
                                        _useDynamicJellyPath &&
                                        _lmRoundLiquid &&
                                        !this.removed &&
                                        node &&
                                        node._lmCircle &&
                                        node.width > 0 &&
                                        !node._failed
                                    ) {
                                        if (typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                            drawRender._lmPixiSuffixBarrier(this);
                                        }
                                        var _lqSkinRad = this.maxPointRad > 0 ? this.maxPointRad : y;
                                        style.drawImage(
                                            node,
                                            this.x - _lqSkinRad,
                                            this.y - _lqSkinRad,
                                            _lqSkinRad * 2,
                                            _lqSkinRad * 2
                                        );
                                    }
                                    else if (
                                        _useDynamicJellyPath
                                    ) {
                                        var lineWidth = Math.max(~~(y / 50), 10);
                                        var jellySkinRadius = this.maxPointRad > 0 ? this.maxPointRad : y;
                                        var jsX = this.x - jellySkinRadius - lineWidth;
                                        var jsY = this.y - jellySkinRadius - lineWidth;
                                        var jsW = 2 * jellySkinRadius + lineWidth * 2;
                                        var jsH = 2 * jellySkinRadius + lineWidth * 2;
                                        var jsTicket: LmLiveRasterTicket | null = null;
                                        if (!this.removed &&
                                            typeof drawRender._lmPixiJellyRasterProbeEnabled === 'function' &&
                                            drawRender._lmPixiJellyRasterProbeEnabled() &&
                                            typeof drawRender._lmPixiSuffixJellySkinRaster === 'function' &&
                                            drawRender._lmPixiRasterTx(this)) {
                                            jsTicket = drawRender._lmPixiSuffixJellySkinRaster(
                                                this, style, node, jsX, jsY, jsW, jsH, lineWidth, color2);
                                        }
                                        if (!jsTicket && !this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                            drawRender._lmPixiSuffixBarrier(this);
                                        }
                                        var jsImageOK = false, jsStrokeOK = false;
                                        var jsRestoreOK = false, jsSaved = false;
                                        try {
                                            style.save();
                                            jsSaved = true;
                                            try {
                                                style.clip();
                                                if (node && !node._failed &&
                                                    (((node.naturalWidth) as number) > 0 || node.width > 0 || ((node.videoWidth) as number) > 0)) {
                                                    style.drawImage(node, jsX, jsY, jsW, jsH);
                                                    jsImageOK = true;
                                                }
                                            } catch (eJellySkin) {
                                                console.error('[OGARIO JELSKIN DRAW EXCEPTION]', eJellySkin);
                                            } finally {
                                                try {
                                                    style.globalCompositeOperation = 'source-over';
                                                    style.lineWidth = lineWidth;
                                                    style.strokeStyle = color2;
                                                    style.stroke();
                                                    style.globalCompositeOperation = 'source-over';
                                                    jsStrokeOK = true;
                                                } finally {
                                                    style.restore();
                                                    jsRestoreOK = true;
                                                }
                                            }
                                        } finally {
                                            if (jsTicket) {
                                                if (jsSaved && !jsRestoreOK && !jsTicket.P['linkFail']) {
                                                    jsTicket.P['linkFail'] = 'B39C original jelly skin restore failed';
                                                }
                                                drawRender._lmPixiRasterConfirm(jsTicket, jsImageOK && jsStrokeOK && jsRestoreOK);
                                            }
                                        }
                                    }
                                    else {
                                        /*
                                         * No valid current jelly perimeter.
                                         *
                                         * This includes:
                                         *
                                         *   - jelly disabled;
                                         *   - removed/eaten cells;
                                         *   - cells whose point simulation has
                                         *     not been prepared this frame;
                                         *   - freshly created cells before a
                                         *     perimeter exists.
                                         *
                                         * Always use the current circular
                                         * geometry rather than old point state.
                                         */
                                        /* a cached skin canvas is already circular: the clip per
                                         * skinned cell per frame only cost time */
                                        var pxSkinDraw: LmPixiCtx2D = (style);
                                        if (this.removed && pxSkinDraw._lmRemovedSkinDraw &&
                                            pxSkinDraw._lmRemovedSkinDraw(this, node, this.x, this.y, y)) {
                                            /* The prepared sprite owns the exact cached or raw skin. */
                                        } else if (node && node._lmCircle && node.width > 0) {
                                            if (this.removed || typeof drawRender._lmPixiSuffixSkin !== 'function' ||
                                                !drawRender._lmPixiSuffixSkin(this, style, node, this.x - y, this.y - y, 2 * y, 2 * y)) {
                                                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                                style.drawImage(node, this.x - y, this.y - y, 2 * y, 2 * y);
                                            }
                                        } else {
                                        if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                        style.save();


                                        try {
                                            style.beginPath();


                                            style.arc(
                                                this.x,
                                                this.y,
                                                y,
                                                0,
                                                2 *
                                                    Math.PI,
                                                false
                                            );


                                            style.closePath();


                                            style.clip();


                                            if (
                                                node &&
                                                !node._failed &&
                                                (
                                                    ((node.naturalWidth) as number) >
                                                        0 ||
                                                    node.width >
                                                        0 ||
                                                    ((node.videoWidth) as number) >
                                                        0
                                                )
                                            ) {
                                                style.drawImage(
                                                    node,

                                                    this.x -
                                                        y,

                                                    this.y -
                                                        y,

                                                    2 *
                                                        y,

                                                    2 *
                                                        y
                                                );
                                            }
                                        }
                                        catch (
                                            eSkinDraw
                                        ) {
                                            console.error(
                                                '[OGARIO SKIN DRAW EXCEPTION]',
                                                eSkinDraw
                                            );
                                        }
                                        finally {
                                            style.restore();
                                        }
                                        }
                                    }


                                    /* Facebook friend badge: the one lookup lmFbBadge (the WebGL rule; it touches the
                                     * picture for the skin cache trim and loads it again once the trim dropped it) */
                                    var nodeFB = prepared ? prepared.badge : this.lmFbBadge();
                                    if (nodeFB) {
                                        try {
                                            var pxBadge: LmPixiCtx2D = (style);
                                            var badgeX = this.x - 1 / 2 * y;
                                            var badgeY = this.y - y;
                                            if (!(this.removed && pxBadge._lmRemovedPictureDraw &&
                                                pxBadge._lmRemovedPictureDraw(this, nodeFB, badgeX, badgeY, y, y, 'badge'))) {
                                                if (this.removed || typeof drawRender._lmPixiSuffixMark !== 'function' ||
                                                    !drawRender._lmPixiSuffixMark(this, style, 'badge', nodeFB, badgeX, badgeY, y, y)) {
                                                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                                    style.drawImage(nodeFB, badgeX, badgeY, y, y);
                                                }
                                            }
                                        }
                                        catch (e) {
                                        }
                                    }


                                    //this.drawSpecialSkin(style, y)
                                }
                                // Undo the skin alpha so effects, nick and mass are not faded too.
                                style.globalAlpha = preSkinAlpha;
                            }
                            else {
                                if (defaultmapsettings.videoSkins) {
                                    if (node2 && node2IsVideo) {
                                        /* MB-R05: whose cell (a proxy as the unit's own) decides its sound, not its nick */
                                        var vidSlot = typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(this) : undefined;
                                        checkVideos(node2, this.targetNick, vidSlot);
                                        if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                        style.save();
                                        try {
                                            var vidElement = window.videoSkinPlayer[node2];
                                            if (vidElement && (vidElement.videoWidth > 0 || vidElement.width > 0)) {
                                                /* Both renderers use the same cover/stretch geometry.
                                                 * The longer side is cropped by the circular clip. */
                                                var sx = 1, sy = 1;
                                                if (defaultmapsettings.videoDestorted) {
                                                    var vw = vidElement.videoWidth || vidElement.width, vh = vidElement.videoHeight || vidElement.height;
                                                    var ar = vw > 0 && vh > 0 ? vw / vh : 1;
                                                    sx = Math.max(1, ar);
                                                    sy = Math.max(1, 1 / ar);
                                                }
                                                var pxVideo: LmPixiCtx2D = (style);
                                                if (!(this.removed && pxVideo._lmRemovedVideoDraw &&
                                                    pxVideo._lmRemovedVideoDraw(this, vidElement, this.x, this.y, y, sx, sy))) {
                                                    style.clip();
                                                    style.drawImage(vidElement, this.x - y * sx, this.y - y * sy, 2 * y * sx, 2 * y * sy);
                                                    /* #244: drawn (no throw) with its body in the viewport: shown, the
                                                     * only thing that lets another player's video be heard (not a
                                                     * removed cell, not one drawn for its margins) */
                                                    if (!this.removed && typeof checkVideosShown === 'function' &&
                                                        typeof drawRender._lmCellOnScreen === 'function' && drawRender._lmCellOnScreen(this)) {
                                                        checkVideosShown(node2, this.targetNick, vidSlot);
                                                    }
                                                }
                                            }
                                        } catch (eVidDraw) {
                                            console.error('[OGARIO VIDEO DRAW EXCEPTION]', eVidDraw);
                                        } finally {
                                            style.restore();
                                        }
                                    }
                                }
                            }
                            /* effects only with custom skins on, as on the GPU cells (skins
                             * shown by Vanilla skins alone drew them here only) */
                            if (defaultmapsettings.customSkins) {
                                this.drawSpecialSkin(style, y);
                            }
                        }
                        /* Multibox ring: over the skin, under the nick and mass.
                         * Cells drawn on the GPU get theirs from PixiJS (_lmPixiMbRings). */
                        /* around the body as drawn: a jelly perimeter does not pulse */
                        var _bodyR = _useDynamicJellyPath ? this.size : y;
                        var _mbRing = lmMultiboxRing(this, _bodyR, drawRender.scale);
                        if (_mbRing) {
                            if (this.removed ||
                                (typeof drawRender._lmPixiSuffixPaintRing === 'function'
                                    ? !drawRender._lmPixiSuffixPaintRing(this, style, this.x, this.y, _bodyR, _mbRing)
                                    : (typeof drawRender._lmPixiSuffixRing !== 'function' ||
                                        !drawRender._lmPixiSuffixRing(this, style, this.x, this.y, _bodyR, _mbRing)))) {
                                if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                                drawRender.strokeMultiboxRing(style, this.x, this.y, _bodyR, _mbRing);
                            }
                        }
                    } /* end of else-block for non-WebGL body rendering */
                    /* (a WebGL cell's indicator may be drawn by the GL text pass already) */
                    var _glMk = _wasWebGL && drawRender._lmGlMarked(this);
                    if (defaultmapsettings.teammatesInd && !this.isPlayerCell && y <= 800 && !_glMk &&
                        window.teammatenicks && this.targetNick != "" &&
                        (window._lmTeammateNickSet ? window._lmTeammateNickSet.has(this.targetNick) : window.teammatenicks.includes(this.targetNick))) {
                        /* WebGL cell: on the overlay canvas above the GL layer (this.ctx is
                         * below it), with this cell's transform and alpha */
                        var _fgT = _wasWebGL ? drawRender._lmFgFor(style) : null;
                        if (!_fgT && !_lmSv) { style.save(); _lmSv = true; }
                        try {
                            drawRender.drawTeammatesInd(_fgT || style, this.x, this.y, y, this);
                        } finally {
                            if (_fgT) _fgT.restore();
                        }
                    }

                    /* Skip Canvas2D nick/mass text for WebGL-rendered cells — text is now drawn
                     * as WebGL textured quads with depth testing for correct z-order.
                     * Chat bubbles and merge timers still render on Canvas2D (overlay effects).
                     * A WebGL cell of _lmLabelsOnFg (FB badge, special effect) gets this Canvas2D
                     * text on the overlay instead, over its badge / effect as in Canvas2D. */
                    /* the chat bubble has its own setting: drawn whether or not the nick and
                     * mass are (it used to need the mass label) */
                    var _chatCe = cellMoved ? null : this.lmChatLine();
                    var _fgN: CanvasRenderingContext2D | null | undefined = _wasWebGL && _onFg ? drawRender._lmFgFor(style) : null;
                    if (!_wasWebGL || _fgN) {
                        var _tc = _fgN || style;
                        var _txtReady = false, _nickDone = false;
                        if (defaultmapsettings.noNames && !defaultmapsettings.showMass || cellMoved || this._lmDrawNoText) {
                            //return;
                        }
                        else {
                            var recursive = false;
                            if (!(!this.isPlayerCell && (recursive = application.setAutoHideCellInfo(y)) && defaultmapsettings.autoHideNames && defaultmapsettings.autoHideMass)) {
                                this.setDrawing();
                                this.setDrawingScale();
                                if (defaultSettings.textAlpha != 1) {
                                    _tc.globalAlpha *= defaultSettings.textAlpha;
                                }
                                _txtReady = true;
                                if (!(defaultmapsettings.noNames || recursive && defaultmapsettings.autoHideNames || this.isPlayerCell && defaultmapsettings.hideMyName || this.lmTeamNickHidden())) {
                                    if (this.setNick(this.targetNick)) {
                                        this.drawNick(_tc);
                                        _nickDone = true;
                                    }
                                }
                                if (!(!defaultmapsettings.showMass || recursive && defaultmapsettings.autoHideMass || this.isPlayerCell && defaultmapsettings.hideMyMass || defaultmapsettings.hideEnemiesMass && !this.isPlayerCell && !this.isVirus || (this.isVirus && !lmVirusTextShown(lmVirusMassMode(this.virMassShots))))) {
                                    if (this.setMass(this.size)) {

                                        this.drawMass(_tc);
                                        if (window.MergeTimerController && window.MergeTimerController.secondsOn()) {
                                            this.drawMerge(_tc);
                                        }
                                    }
                                }
                            }

                        }
                        if (_chatCe) this.lmChatBubble(_tc, _chatCe, _txtReady, _nickDone);
                    } else {
                        /* WebGL cell: its nick and mass are GPU labels. The merge timer (on the
                         * cells lmLabels gives a mass) and the chat bubble the Canvas2D branch
                         * draws after them go on the overlay canvas, at the same place
                         * (this.margin from the nick layout) and with the same alpha (textAlpha). */
                        /* (the GL text pass drew the timer: _lmGlMerge) */
                        var _mergeOn = !!(window.MergeTimerController && window.MergeTimerController.secondsOn()) && !drawRender._lmGlMerged(this);
                        /* the GL text pass drew the bubble (_lmGlMarks) */
                        if (_glMk) _chatCe = null;
                        var _lab = _mergeOn && !cellMoved ? this.lmLabels(y) : 0;
                        if (!(_lab & 1)) _mergeOn = false;
                        if (_chatCe || _mergeOn) {
                            this.setDrawing();
                            this.setDrawingScale();
                            var _glNick = !!(_lab & 2) && this.setNick(this.targetNick);
                            if (_glNick) this.layoutNick();
                            if (_mergeOn) _mergeOn = this.setMass(this.size);
                            var _fg2 = drawRender._lmFgFor(style), _c2 = _fg2 || style;
                            if (!_fg2 && !_lmSv) { style.save(); _lmSv = true; }
                            var _a2 = _c2.globalAlpha;
                            try {
                                if (defaultSettings.textAlpha != 1) _c2.globalAlpha = _a2 * defaultSettings.textAlpha;
                                if (_mergeOn) this.drawMerge(_c2);
                                if (_chatCe) this.lmChatBubble(_c2, _chatCe, true, _glNick);
                            } finally {
                                if (_fg2) _fg2.restore();
                                else _c2.globalAlpha = _a2;
                            }
                        }
                    }
                } catch (eCellDraw) {
                    if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') drawRender._lmPixiSuffixBarrier(this);
                    console.error('[OGARIO CELL DRAW ERROR] Failed drawing cell ID ' + this.id + ' (nick: "' + (this.targetNick || '') + '", skin: "' + (this.skin || '') + '"):', eCellDraw);
                } finally {
                    try {
                        if (!this.removed && typeof drawRender._lmPixiSuffixFinish === 'function') drawRender._lmPixiSuffixFinish(this);
                    } finally {
                        /* Restore both contexts even if the native finalizer or overlay restore throws. */
                        try { if (_fgN) _fgN.restore(); }
                        finally { if (_lmSv) style.restore(); }
                    }
                }
            }
    }).call(ogarbasicassembly.prototype);
    window.legendmod1 = ogarbasicassembly as LmCellConstructor;
    /* spect.js keeps the same indexed lists (cells, viruses, foodMulti, playerCellsMulti) */
    window.lmCellIdx = { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter };


    /* an integer only (master.getClientVersion removes anything else): it goes into the handshake */
    /* a blocked storage throws: null, as nothing stored (a throw left _lmCore_cell_model unset). Inline:
     * ogario.v4.js can load this file before utils/_namespace.js (window.lmUtil) */
    var _lmSavedProtocol: string | null = null;
    try { _lmSavedProtocol = localStorage.getItem("ogarioProtocolVersion"); } catch (e) { }
    if (/^\d{1,9}$/.test(_lmSavedProtocol || '')) {
        master.protocolVersion = Number(_lmSavedProtocol);
    }

})();
window._lmCore_cell_model = true;
