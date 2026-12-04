// @ts-check
/* cell-model.js — Cell class, object pool, indexed array ops, and 2D cell text renderer.
 * Extracted from LMexpress/engine/ogario.v4.js (L39921-L43566).
 */

    /* ═══════════════════════════════════════════════════════════════════════════
     * §5  CELL RENDERING — irenderfromagario
     *     Canvas text renderer for nick labels, mass labels, and stroke effects.
     * ═══════════════════════════════════════════════════════════════════════════ */
    /* the label canvas of a nick, mass, merge timer or chat line (cell.nickCanvas ...) */
type LmLabelText = string | number;
/* Local Canvas boundary: native Web IDL DOMString conversion accepts numeric text. */
interface LmLabelTextContext extends CanvasRenderingContext2D {
    ogarioCtx?: boolean;
    measureText(text: LmLabelText): TextMetrics;
    strokeText(text: LmLabelText, x: number, y: number, maxWidth?: number): void;
    fillText(text: LmLabelText, x: number, y: number, maxWidth?: number): void;
}
interface irenderfromagario {
    txt: LmLabelText;
    txtCanvas: LmTxtCanvas | null;
    txtCtx: LmLabelTextContext | null;
    color: string; stroke: boolean; strokeWidth: number; strokeColor: string;
    font: string; fontFamily: string; fontWeight: number; fontSize: number;
    margin: number; scale: number; quality: number; measuredWidth: number;
    redraw: boolean; remeasure: boolean;
    /* what the last complete raster drew (drawTxt): its device pixel ratio, its text and its
     * baseline mode (custom: the merge timer / chat line baseline); undefined until the first */
    _lmRasterDpr?: number; _lmRasterValue?: string; _lmRasterCustom?: boolean;
    setTxt(ogariosettxtsetter: LmLabelText): void;
    setColor(ogariocolorsetter: string): void;
    setStroke(ogariostrokesetter: boolean): void;
    setStrokeWidth(ogariostrokewidthsetter: number): void;
    setStrokeColor(ogariostrokecolorsetter: string): void;
    setFont(): void;
    setFontFamily(ogariofontfamilysetter: string): void;
    setFontWeight(ogariofontweightsetter: number): void;
    setFontSize(ogariofontsizesetter: number | string): void;
    setMargin(ogariomarginsetter: number): void;
    setScale(ogarioscalesetter: number): void;
    createCanvas(): void;
    setDrawing(ogarsetDrawinglabel1: string, ogarsetDrawinglabel2: string, ogarsetDrawinglabel3: number, ogarsetDrawinglabel4: boolean, ogarsetDrawinglabel5: number, ogarsetDrawinglabel6: string): void;
    measureWidth(): number;
    measureWidthCustom(customTxt: LmLabelText): number;
    drawTxt(customTxt?: LmLabelText): LmTxtCanvas;
}

    function irenderfromagario(this: irenderfromagario) {
        this.txt = '',
            /* both made by createCanvas(), which drawTxt() (the only caller of the measure
             * methods) calls first: typed as made, like a definite assignment */
            this.txtCanvas = ((null)),
            this.txtCtx = ((null)),
            this.color = '#FFFFFF',
            this.stroke = false,
            this.strokeWidth = 2,
            this.strokeColor = '#000000',
            this.font = '700 16px ' + lmLabelFamily('Ubuntu'),
            this.fontFamily = 'Ubuntu',
            this.fontWeight = 700,
            this.fontSize = 16,
            this.margin = 3,
            this.scale = 1,
            this.quality = 1,
            this.measuredWidth = 0,
            this.redraw = false,
            this.remeasure = false,
            this.setTxt = /** @this {irenderfromagario} @param {LmLabelText} ogariosettxtsetter */ function (this: irenderfromagario, ogariosettxtsetter: LmLabelText): void {
                if (this.txt !== ogariosettxtsetter) {
                    this.txt = ogariosettxtsetter;
                    this.redraw = true;
                    this.remeasure = true;
                }
            },
            this.setColor = /** @this {irenderfromagario} @param {string} ogariocolorsetter */ function (this: irenderfromagario, ogariocolorsetter: string): void {
                this.color !== ogariocolorsetter && (this.color = ogariocolorsetter,
                    this.redraw = true);
            },
            this.setStroke = /** @this {irenderfromagario} @param {boolean} ogariostrokesetter */ function (this: irenderfromagario, ogariostrokesetter: boolean): void {
                this.stroke !== ogariostrokesetter && (this.stroke = ogariostrokesetter,
                    this.redraw = true);
            },
            this.setStrokeWidth = /** @this {irenderfromagario} @param {number} ogariostrokewidthsetter */ function (this: irenderfromagario, ogariostrokewidthsetter: number): void {
                this.stroke && this.strokeWidth !== ogariostrokewidthsetter && (this.strokeWidth = ogariostrokewidthsetter,
                    this.redraw = true,
                    this.remeasure = true);
            },
            this.setStrokeColor = /** @this {irenderfromagario} @param {string} ogariostrokecolorsetter */ function (this: irenderfromagario, ogariostrokecolorsetter: string): void {
                this.stroke && this.strokeColor !== ogariostrokecolorsetter && (this.strokeColor = ogariostrokecolorsetter,
                    this.redraw = true);
            },
            this.setFont = /** @this {irenderfromagario} */ function (this: irenderfromagario): void {
                this.font = this.fontWeight + ' ' + this.fontSize + 'px ' + lmLabelFamily(this.fontFamily);
            },
            this.setFontFamily = /** @this {irenderfromagario} @param {string} ogariofontfamilysetter */ function (this: irenderfromagario, ogariofontfamilysetter: string): void {
                if (this.fontFamily !== ogariofontfamilysetter) {
                    this.fontFamily = ogariofontfamilysetter;
                    this.setFont();
                    this.redraw = true;
                    this.remeasure = true;
                }
            },
            this.setFontWeight = /** @this {irenderfromagario} @param {number} ogariofontweightsetter */ function (this: irenderfromagario, ogariofontweightsetter: number): void {
                if (this.fontWeight !== ogariofontweightsetter) {
                    this.fontWeight = ogariofontweightsetter;
                    this.setFont();
                    this.redraw = true;
                    this.remeasure = true;
                }
            },
            this.setFontSize = /** @this {irenderfromagario} @param {number | string} ogariofontsizesetter */ function (this: irenderfromagario, ogariofontsizesetter: number | string): void {
                var nextFontSize =
                    Number(
                        ogariofontsizesetter
                    );

                if (
                    !Number.isFinite(
                        nextFontSize
                    )
                ) {
                    return;
                }

                nextFontSize =
                    Math.max(
                        1,
                        nextFontSize
                    );

                /*
                 * Every cell has its own massCanvas.
                 *
                 * Never use a tolerance here. A tolerance allows different
                 * cells to retain different historical raster sizes even
                 * though they currently request the same mass font size.
                 */
                if (
                    this.fontSize ===
                    nextFontSize
                ) {
                    return;
                }

                this.fontSize =
                    nextFontSize;

                this.margin =
                    ~~(
                        0.2 *
                        nextFontSize
                    );

                this.setFont();

                /*
                 * Recreate the texture immediately at the exact requested
                 * size. Width measurement itself is performed at 10px and
                 * scaled later, so no unnecessary remeasurement is needed.
                 */
                this.redraw =
                    true;
            },
            this.setMargin = /** @this {irenderfromagario} @param {number} ogariomarginsetter */ function (this: irenderfromagario, ogariomarginsetter: number): void {
                if (this.margin !== ogariomarginsetter) {
                    this.margin = ogariomarginsetter;
                    this.redraw = true;
                }
            },
            this.setScale = /** @this {irenderfromagario} @param {number} ogarioscalesetter */ function (this: irenderfromagario, ogarioscalesetter: number): void {
                // drawTxt() never reads this.scale (raster size depends only on
                // fontSize/margin/DPR), so a scale change must not force a
                // re-rasterization; the eased zoom changes it every frame.
                this.scale = ogarioscalesetter;
            },
            this.createCanvas = /** @this {irenderfromagario} */ function (this: irenderfromagario): void {
                this.txtCanvas || (this.txtCanvas = document.createElement('canvas'),
                    /* a new canvas: its 2d context */
                    this.txtCtx = (this.txtCanvas!.getContext('2d')),
                    this.txtCtx!.ogarioCtx = true);
            },
            this.setDrawing = /** @this {irenderfromagario} @param {string} ogarsetDrawinglabel1 colour
             * @param {string} ogarsetDrawinglabel2 font family @param {number} ogarsetDrawinglabel3 font weight
             * @param {boolean} ogarsetDrawinglabel4 stroke @param {number} ogarsetDrawinglabel5 stroke width
             * @param {string} ogarsetDrawinglabel6 stroke colour */ function (this: irenderfromagario, ogarsetDrawinglabel1: string, ogarsetDrawinglabel2: string, ogarsetDrawinglabel3: number, ogarsetDrawinglabel4: boolean, ogarsetDrawinglabel5: number, ogarsetDrawinglabel6: string): void {
                this.setColor(ogarsetDrawinglabel1);
                this.setFontFamily(ogarsetDrawinglabel2);
                this.setFontWeight(ogarsetDrawinglabel3);
                this.setStroke(ogarsetDrawinglabel4);
                this.setStrokeWidth(ogarsetDrawinglabel5);
                this.setStrokeColor(ogarsetDrawinglabel6);
            },
            this.measureWidth = /** @this {irenderfromagario} @returns {number} */ function (this: irenderfromagario): number {
                return this.remeasure && (this.txtCtx!.font = this.fontWeight + ' 10px ' + lmLabelFamily(this.fontFamily),
                    this.measuredWidth = this.txtCtx!.measureText(this.txt).width,
                    this.remeasure = false),
                    ~~(this.fontSize / 10 * this.measuredWidth) + 2 * this.strokeWidth;
            },
            //
            this.measureWidthCustom = /** @this {irenderfromagario} @param {LmLabelText} customTxt @returns {number} */ function (this: irenderfromagario, customTxt: LmLabelText): number {
                return customTxt && this.remeasure && (this.txtCtx!.font = this.fontWeight + ' 10px ' + lmLabelFamily(this.fontFamily),
                    this.measuredWidth = this.txtCtx!.measureText(customTxt).width,
                    this.remeasure = false),
                    ~~(this.fontSize / 10 * this.measuredWidth) + 2 * this.strokeWidth;
            },
            //
            this.drawTxt = /** @this {irenderfromagario} @param {LmLabelText} [customTxt] @returns {LmTxtCanvas} */ function (this: irenderfromagario, customTxt?: LmLabelText): LmTxtCanvas {
                var _dpr = window.LM_DPR || 1;
                this.createCanvas();
                /* the raster's identity: the text it shows and its baseline mode (a truthy custom
                 * text: the merge timer / chat line baseline). A new custom value repaints without
                 * setTxt; a first non-empty custom request paints; an initially empty label does not */
                var custom = !!customTxt, value = String(custom ? customTxt : this.txt);
                if (this._lmRasterValue !== undefined ? this._lmRasterValue !== value || this._lmRasterCustom !== custom : custom) {
                    if (this._lmRasterValue !== value) this.remeasure = true;
                    this.redraw = true;
                }
                /* a raster of another device pixel ratio (one resizeCanvas did not mark dirty) */
                if (!this.redraw && (this._lmRasterDpr === undefined || this._lmRasterDpr === _dpr)) return this.txtCanvas as LmTxtCanvas;
                this.redraw = true;
                if (this.txtCanvas && typeof drawRender !== 'undefined' &&
                    typeof drawRender._lmPixiCowCanvas === 'function') {
                    var _cow = drawRender._lmPixiCowCanvas(this.txtCanvas);
                    if (_cow) {
                        this.txtCanvas = _cow.canvas;
                        this.txtCtx = _cow.ctx;
                    }
                }
                /* the label stays dirty (redraw) until its new pixels exist: a measure, stroke or fill
                 * that throws is tried again on the next call */
                var cv = this.txtCanvas!, ctx = this.txtCtx!;
                var w = custom ? this.measureWidthCustom(customTxt!) : this.measureWidth();
                cv.width = w * _dpr;
                cv.height = (this.fontSize + this.margin * 2) * _dpr;
                ctx.scale(_dpr, _dpr);
                ctx.font = this.font;
                ctx.globalAlpha = 1;
                ctx.lineWidth = this.strokeWidth;
                ctx.strokeStyle = this.strokeColor;
                ctx.fillStyle = this.color;
                var y = custom ? ~~(this.fontSize - this.margin * 0.5) : ~~(this.fontSize + this.margin * 0.5);
                if (this.stroke) ctx.strokeText(value, this.strokeWidth, y);
                ctx.fillText(value, this.strokeWidth, y);
                /* published only after a complete raster: a new picture, so the WebGL copy of a chat
                 * bubble is made again (_lmGlMarkQuad) */
                cv._lmDrawn = (cv._lmDrawn || 0) + 1;
                this._lmRasterDpr = _dpr;
                this._lmRasterValue = value;
                this._lmRasterCustom = custom;
                this.redraw = false;
                return cv as LmTxtCanvas;
            };
    }
    //window.application = application;

    /* O(1) array removal: swap target with last element, then pop.
     * Only safe for unordered arrays (cells, food, viruses, playerCells).
     * When idxProp is given, the swapped element's stored index is updated. */
    /** @param {LmCell[]} arr @param {number} index @param {string} [idxProp] */
    type LmCellIndexKey = "_cellsIdx" | "_virusIdx" | "_foodIdx" | "_foodMultiIdx" | "_playerIdx" | "_playerMultiIdx" | "_removedIdx" | "_lmOwnIdx";
    function quickSwapDelete<T>(arr: T[], index: number): void;
    function quickSwapDelete(arr: LmCell[], index: number, idxProp: LmCellIndexKey): void;
    function quickSwapDelete<T>(arr: T[], index: number, idxProp?: LmCellIndexKey) {
        var last = arr[arr.length - 1];
        if (index !== arr.length - 1) {
            arr[index] = last;
            if (idxProp && last) (last as T & Pick<LmCell, LmCellIndexKey>)[idxProp] = index;
        }
        arr.pop();
    }
    /* Push and store the array index on the cell for O(1) removal. */
    /** @param {LmCell[]} arr @param {LmCell} cell @param {string} idxProp */
    function indexedPush(arr: LmCell[], cell: LmCell, idxProp: LmCellIndexKey): void {
        cell[idxProp] = arr.length;
        arr.push(cell);
        if (idxProp === '_foodIdx') {
            if (typeof lmFoodBoxAdd === 'function') lmFoodBoxAdd(arr, cell);
            /* a main-socket pellet joins the reconciled food list while other connections have food */
            if (typeof _lmFood !== 'undefined' && _lmFood.on) lmFoodAdd(cell);
        } else if (idxProp === '_cellsIdx' && typeof _lmGhostHold !== 'undefined') {
            /* a cell that can be a player came: the ghosts held near it are judged again (mb-ghosts.js) */
            _lmGhostHold.mark(cell);
        }
    }
    /* Slot of cell in an indexed list, or -1. Every insert, move and drop keeps the
     * stored slot right and -1 means "not in the list", so the common case never scans.
     * Only a slot that is unknown or stale (a list replaced by a reset) falls back to a scan. */
    /** @param {LmCell[] | null | undefined} arr @param {LmCell} cell @param {string} idxProp @returns {number} */
    function lmIdxOf(arr: LmCell[] | null | undefined, cell: LmCell, idxProp: LmCellIndexKey): number {
        var i = cell[idxProp];
        if (i === -1 || !arr) return -1;
        if (i >= 0 && i < arr.length && arr[i] === cell) return i;
        i = arr.indexOf(cell);
        cell[idxProp] = i;
        return i;
    }
    /* Remove cell from an indexed list if it is there; it is marked absent either way. */
    /** @param {LmCell[] | null | undefined} arr @param {LmCell} cell @param {string} idxProp @returns {boolean} */
    function lmIdxRemove(arr: LmCell[] | null | undefined, cell: LmCell, idxProp: LmCellIndexKey): boolean {
        var i = lmIdxOf(arr, cell, idxProp);
        if (i !== -1) {
            /* found in it: lmIdxOf gives -1 for no list */
            quickSwapDelete((arr!), i, idxProp);
            if (idxProp === '_foodIdx' && typeof lmFoodBoxDrop === 'function') lmFoodBoxDrop((arr!), cell);
        }
        cell[idxProp] = -1;
        return i !== -1;
    }
    /* filter() for an indexed list: kept cells get their new slot, dropped ones the absent mark */
    /** @param {LmCell[]} arr @param {string} idxProp @param {(cell: LmCell) => unknown} keep @returns {LmCell[]} */
    function lmIdxFilter(arr: LmCell[], idxProp: LmCellIndexKey, keep: (cell: LmCell) => unknown): LmCell[] {
        var out: LmCell[] = [];
        for (var i = 0; i < arr.length; i++) {
            var c = arr[i];
            if (keep(c)) {
                if (c) c[idxProp] = out.length;
                out.push(c);
            } else if (c) c[idxProp] = -1;
        }
        return out;
    }
    /* A list about to be replaced by []: its cells are marked absent first, so a later
     * removeCell() of a cell kept elsewhere (a multibox unit's) does not scan the new list. */
    /** @param {LmCell[] | null | undefined} arr @param {string} idxProp @returns {LmCell[]} */
    function lmIdxClear(arr: LmCell[] | null | undefined, idxProp: LmCellIndexKey): LmCell[] {
        if (arr) for (var i = 0; i < arr.length; i++) if (arr[i]) arr[i][idxProp] = -1;
        return [];
    }

type LmJellyXY = { x: number; y: number };
interface LmJellyTrigTable { c: Float64Array; s: Float64Array; }
type LmJellyViewStorage = Pick<LmJellyView, '_c' | '_i' | '_x' | '_y' | '_rl' | 'parent'>;
interface LmJellyViewConstructor {
    new(): LmJellyView;
    prototype: LmJellyView;
}
type LmJellyCollisionIndex =
    | (LmPointQuadTree & { touches?: never; beginCell?: never; anyForeign?: never })
    | Pick<typeof WasmQuadTree, 'some' | 'touches' | 'beginCell' | 'anyForeign'>;

interface LmJellyCellMethods {
    updateNumPoints(): void;
    sqDist(a: LmJellyXY, b: LmJellyXY): number;
    movePoints(): void;
    jellyTrig(len: number): LmJellyTrigTable;
    placeJellyPoints(cx: number, cy: number): void;
    jellySync(): number;
    jellyAdopt(): number;
    jellyCap(n: number): number[];
    jellyPointType(): LmJellyViewConstructor;
    jellyBind(i: number): LmJellyView;
    jellyRetire(p: LmJellyView | null | undefined): void;
    jellyClear(): void;
}


interface LmCellMotionMethods {
    update(x: number, y: number, mass: number, isVirus: boolean, isPlayer: boolean, nick: string): void;
    removeCell(eaten?: boolean): void;
    moveCell(): void;
    _lmDropRemoved(): void;
    _lmFadeDone(): boolean;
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
    lmLabels(y: number, node: unknown): number;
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
    spectator: any;
    _lmSrc: any;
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
    _lmFadeLook: { skin: string | null; targetNick: string; color: string | null; _lmProfileSkin: boolean | undefined; isPlayerCell: boolean; isPlayerCellMulti: boolean; bodyColor: string | null } | null;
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
    _virusCachedPath: Path2D | undefined;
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
    splitTime: number | undefined;
    _lmGlowFg: number;
    reset(id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell;
    _lmRenew(id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell;
    /* Lazily written by physics, label drawing, the profile owner and packet readers.
     * Do not initialise in the constructor: the original runtime uses absence and
     * explicit undefined differently from a present numeric or Boolean value. */
    _jellyFrameId?: number | undefined;
    _lmJellyTouching?: boolean | undefined;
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
    drawSpecialSkinDancerEnabled?: number;
    drawSpecialSkinDancer(style: LmCellSpecialContext, y: number): void;
    drawImageSpecialSkin(imageSpecial: string, b: number, c: number, d: number, e: number,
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

    /** @type {LmCell[]} */
    var ogarCellPool: LmCell[] = [];
    /** @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string} color
     * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
     * @param {boolean} shortMass @param {boolean} virusMassShots @returns {LmCell} */
    function getPooledCell(id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell {
        if (ogarCellPool.length > 0) {
            var cell = (ogarCellPool.pop()!); /* length > 0 */
            cell.reset(id, e, s, size, color, isFood, isVirus, isPlayer, shortMass, virusMassShots);
            return cell;
        }
        return new (ogarbasicassembly as LmCellConstructor)(id, e, s, size, color, isFood, isVirus, isPlayer, shortMass, virusMassShots);
    }


    /* ═══════════════════════════════════════════════════════════════════════════
     * §6  CELL OBJECT — ogarbasicassembly
     *     Constructor for every cell in the game. Handles position interpolation
     *     (moveCell), removal (removeCell), rendering (draw), and jelly physics.
     * ═══════════════════════════════════════════════════════════════════════════ */
    /* id: the u32 the server sent (main connection); e, s: x, y; isFood, isVirus: 1 / 0 from some
     * connections (updateCells: flags & 1); shortMass, virusMassShots: the Mass format and virus shots settings */
    /** @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string} color
     * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
     * @param {boolean} shortMass @param {boolean} virusMassShots */
    function ogarbasicassembly(this: LmCell, id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean) {
        /*
         * Jelly physics state.
         *
         * The perimeter (Delta-style CPU simulation) is packed per cell: _lmJp is one array
         * of doubles with point i at 3 * i (x, y, rl), _lmJn its point count, _lmJa the
         * points array it belongs to (see jellySync). points keeps one record per point for
         * every other reader: a view of its packed slot (jellyBind). A plain array of numbers
         * (unboxed doubles in V8), not a typed array: no backing store per cell outside the
         * JS heap.
         * A pellet made new on its old object (_lmRenew) keeps its arrays and buffer, emptied:
         * none is made here for it (a new cell has none: the prototype holds no points).
         */
        var _lmPts = this.points, _lmPtsV = this.pointsVel;
        if (_lmPts) _lmPts.length = 0;
        if (_lmPtsV) _lmPtsV.length = 0;
        /** @type {LmJellyPoint[]} */
        this.points = _lmPts || [];
        /** @type {number[]} */
        this.pointsVel = _lmPtsV || [];
        /** @type {number[] | null} */
        this._lmJp = this._lmJp || null;
        this._lmJn = 0;
        /** @type {LmJellyPoint[] | null} */
        this._lmJa = this.points;
        this.maxPointRad = 0;
        /* centre the last movePoints() placed the points around (NaN: none yet) and
         * whether frames between jelly steps moved them since (LM.holdJellyCells) */
        this._lmJellyCX = NaN;
        this._lmJellyCY = NaN;
        this._lmJellyHeld = false;
        /* Multibox: the copy it was last hidden behind (LM.prepareJellyCells) */
        /** @type {LmCell | null} */
        this._lmJellyFrom = null;


        this.oldAlpha = 0;
        this.id = id;
        this.x = e;
        this.y = s;
        this.targetX = e;
        this.targetY = s;
        this.color = color;
        /** @type {string | null} */
        this.oppColor = null;
        this.size = size;
        this.targetSize = size;
        this.alpha = 1;
        this.nick = '';
        this.targetNick = '';
        /** @type {irenderfromagario | null} */
        this.nickCanvas = null;
        this.mass = 0;
        //			this.historyMass = [];
        //			this.historyX = [];
        //			this.historyY = [];
        this.kMass = 0;
        /** @type {irenderfromagario | null} */
        this.massCanvas = null;
        /** @type {irenderfromagario | null} */
        this.mergeCanvas = null;
        /** @type {irenderfromagario | null} */
        this.chatCanvas = null;
        this.massTxt = '';
        this.margin = 0;
        this.scale = 1;
        this.nickScale = 1;
        this.massScale = 1;
        this.virMassScale = 3;
        this.strokeScale = 1;
        this.fontSize = 26;
        this.nickSize = 26;
        this.lastNickSize = 0;
        this.massSize = 26;
        this.virMassSize = 26;
        this.nickStrokeSize = 3;
        this.massStrokeSize = 3;
        this.isFood = isFood;
        this.isVirus = isVirus;
        this.isPlayerCell = isPlayer;

        this.shortMass = shortMass;
        this.virMassShots = virusMassShots;

        this.rescale = false;

        this.redrawNick = true;
        this.redrawMass = true;
        this.redrawMerge = true;
        this.redrawChat = true;

        this.optimizedNames = false;

        this.strokeNick = false;
        this.strokeMass = false;

        this.removed = false;
        /* frames drawn (reset() writes false, which counts as 0) */
        this.redrawed = 0;

        this.time = 0;

        /** @type {string | null} */
        this.skin = null;

        this.pi2 = 2 * Math.PI;

        /** @type {string | null} */
        this.virusColor = null;
        /** @type {string | null} */
        this.virusStroke = null;

        /*
         * ============================================================
         * CINEMATIC TRANSIENT STATE — INITIAL CELL INSTANCE
         * ============================================================
         */
        this._deathSlowMo =
            false;

        this._eatPulseTime =
            0;

        this._webglRendered =
            false;

        this._pixiBodyRendered =
            false;

        this._skipCanvasSkin =
            false;

        this._pixiSkinId =
            0;
        /* not in any indexed list yet (see lmIdxOf) */
        this._cellsIdx = this._virusIdx = this._foodIdx = this._foodMultiIdx = -1;
        /* the multibox food list's entry and observer set (mb-food-dedup) */
        this._lmFoodEnt = this._lmObsSet = (null);
        /* the food list's fields (_lmFoodAttach), there from the start: one object shape */
        this._lmFoodX = this._lmFoodY = this._lmFoodS = this._lmFoodSrcN = 0;
        /* _lmFoodEaten: another connection saw this pellet eaten (lmFoodRemove) */
        this._lmFoodInv = this._lmFoodEaten = false;
        /** @type {string | null} */
        this._lmFoodCol = null;
        this._playerIdx = this._playerMultiIdx = this._removedIdx = -1;
        /* a multibox unit's own cell: its slot in that unit's own list and the unit (spect.js) */
        this._lmOwnIdx = -1;
        /** @type {LmMbUnit | null} */
        this._lmOwner = null;
        /* the fields the connections' updateCells, the twin search and removeCell() set later,
         * there from the start in one order (undefined: not set yet, as before). Set one by one
         * in another order per connection and per path, they gave some 25 object shapes and the
         * hide step's reads went generic (each one a new heap number).
         * Their native contracts preserve the uninitialised and observed states. */
        this.spectator = this._lmSrc = this._lmGen = this._lmRawId = (undefined);
        this._lmRawColor = this.rawServerColor = this._lmServerColor = this._lmSrvName = this._lmRawX = this._lmRawY = (undefined);
        this._lmVX = this._lmVY = this.startX = this.startY = this.startSize = this.updateTime = (undefined);
        /* the time of the last recomputed speed (0: none the threat may use) and the authoritative size it
         * starts from (mb-food-dedup.js lmObsVelocity, lmObsMotionConf) */
        this._lmVelocityAt = this._lmVelSize = 0;
        this.isEjected = this.invisible = this.isPlayerCellMulti = this._lmAnchored = (undefined);
        this._lmMbSeenF = this._lmMbLookT = this._lmMbSticky = this._lmMbTwin = this._lmMbAmb = this._lmMbPosDup = (undefined);
        this._lmMbEaseRev = this._lmMbPhysicalF = this._lmMbKeepF = this._lmMbKeepT = (undefined);
        this._lmMbLook = this._lmMbLookSC = this._lmMbLookST = this._lmMbLookSR = this._lmMbLookSN = this._lmMbLookSE = this._lmMbLookSK = (undefined);
        /* _lmMbLookE: the player's look this piece has, _lmMbLookI: its place on that look's list
         * (mb-food-dedup.js lmMbApplyLook) */
        this._lmMbLookSS = this._lmMbLookSG = this._lmMbLookE = this._lmMbLookI = (undefined);
        this._lmMbGB =this._lmMbGS = this._lmMbGO = this._lmMbCI = (undefined);
        this._lmMbHidF = this._lmMbHidN = this._lmMbHides = this._lmMbHandTo = this._lmMbHandF = this._lmMbHandProven = this._lmMbGoneT = (undefined);
        this._lmEaten = this._lmEatenT = this._lmJellyFromSrc = this._lmJellyFromGen = this._lmJellyFromRaw = (undefined);
        /* the own cell a main copy stands for this frame (lmOwnProxy) and the physical cell's key (lmCellIdentity) */
        this._lmOwnProxy = this._lmCanonId = (undefined);
        /* A retired proxy keeps appearance values only, never its live owner. */
        this._lmFadeLook = (null);
        /* and the drawing's caches (nick and chat textures, colour, virus path and sound, effects) */
        this._lmNickW = this._lmNickH = this._lmNickR = this._lmNickS = this._lmNickT = this._lmNickQ = this._lmFbNick = this._lmFbKey = (undefined);
        this._lmChatAt = this._lmChatW = this._lmChatH = this._lmChatDy = (undefined);
        this._colorSrc = this._colorSrcSet = this._colorResolved = this._colorFallback = (undefined);
        this._virusCachedPath = this._virusCachedPathKey = this._virusCachedPathRatio = this._virusCachedPathX = this._virusCachedPathY = (undefined);
        this._virusCachedPathPoints = this._virusCachedPathParams = (undefined);
        this._virusSoundAt = this._virusSoundMass = this.SpecialEffect = this.SpecialEffect2 = this._specialEffectNick = this._specialEffectRaw = (undefined);
        this.splitTime = (undefined);
        /* the frame canUseWebGLScene put its "Player 1 & 2" glow on the overlay (_lmCellGlow) */
        this._lmGlowFg = 0;
        //this.nHeight = 6;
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
window.ogarCellPool = ogarCellPool;
window.getPooledCell = getPooledCell;
window.ogarbasicassembly = ogarbasicassembly as LmCellConstructor;

(function () {
    var LM = window.legendmod = window.legendmod || (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    (/** @this {LmCell} */ function (this: LmCell) {
        /** @this {LmCell} @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string} color
         * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
         * @param {boolean} shortMass @param {boolean} virusMassShots
         * @returns {LmCell} */
        this.reset = function (this: LmCell, id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell {
            /* an own cell object reused for a new cell: not the old one's merge countdown, even
             * under the same id (mergetimer.js) */
            if (this.isPlayerCell && window.MergeTimerController && window.MergeTimerController.forgetCell) window.MergeTimerController.forgetCell(this);
            this.id = id;

            this.x = e;
            this.y = s;

            this.startX = e;
            this.startY = s;

            this.targetX = e;
            this.targetY = s;

            this.color = color;
            this.oppColor = null;

            this.size = size;
            this.targetSize = size;
            this.startSize = size;

            this.alpha = 1;

            this.nick = '';
            this.targetNick = '';

            this.mass = 0;

            this.removed = false;
            /* false: counted as 0 by the next draw's ++ */
            /* false: counted as 0 by the next draw's ++ */
            this.redrawed = ((false) as unknown as number);

            this.splitTime = 0;

            this.isFood = isFood;
            this.isVirus = isVirus;
            this.isPlayerCell = isPlayer;

            this.shortMass = shortMass;
            this.virMassShots = virusMassShots;

            this.updateTime =
                Date.now();

            this.time = 0;

            /*
             * ============================================================
             * CINEMATIC TRANSIENT STATE
             * ============================================================
             *
             * CRITICAL:
             *
             * ogarbasicassembly instances are pooled/reused.
             *
             * These properties belong to ONE logical cell lifetime only.
             * Never allow a new server cell to inherit a previous dead
             * player's 600 ms death state or an old eater's pulse timestamp.
             */
            this._deathSlowMo =
                false;

            this._eatPulseTime =
                0;

            /*
             * Any previous transient GPU ownership must also be discarded.
             */
            this._webglRendered =
                false;

            this._pixiBodyRendered =
                false;

            this._skipCanvasSkin =
                false;

            this._pixiSkinId =
                0;

            /*
             * IMPORTANT:
             *
             * Cells are pooled and reused.
             *
             * Jelly state belongs to the OLD logical cell and MUST NOT
             * survive when this JavaScript object is recycled for another ID.
             *
             * Without this reset:
             *   - a normal cell can inherit a virus' 100-point perimeter;
             *   - a virus can inherit another cell's radial velocities;
             *   - maxPointRad can belong to a completely different body;
             *   - skins can briefly clip against an old polygon.
             */
            if (this.points) {
                this.points.length = 0;
            }
            else {
                this.points = [];
            }

            if (this.pointsVel) {
                this.pointsVel.length = 0;
            }
            else {
                this.pointsVel = [];
            }
            this._lmJn = 0;
            this._lmJa = this.points;

            this.maxPointRad = 0;
            this._lmJellyCX = this._lmJellyCY = NaN;
            this._lmJellyHeld = false;
            this._lmJellyFrom = null;

            /* a reused object starts outside every indexed list */
            this._cellsIdx = this._virusIdx = this._foodIdx = this._foodMultiIdx = -1;
            this._lmFoodEnt = this._lmObsSet = this._lmFoodCol = null;
            /* a new pellet: not the old one another connection saw eaten (lmFoodRemove) */
            this._lmFoodEaten = false;
            this._playerIdx = this._playerMultiIdx = this._removedIdx = -1;
            this._lmOwnIdx = -1;
            this._lmOwner = null;
            /* and without the old cell's observation and hide-step fields (the constructor's list;
             * startX / startY / startSize / updateTime are set above) */
            this.spectator = this._lmSrc = this._lmGen = this._lmRawId = undefined;
            this._lmRawColor = this.rawServerColor = this._lmServerColor = this._lmSrvName = this._lmRawX = this._lmRawY = undefined;
            this._lmVX = this._lmVY = undefined;
            this._lmVelocityAt = this._lmVelSize = 0;
            this.isEjected = this.invisible = this.isPlayerCellMulti = this._lmAnchored = undefined;
            this._lmMbSeenF = this._lmMbLookT = this._lmMbSticky = this._lmMbTwin = this._lmMbAmb = this._lmMbPosDup = undefined;
            this._lmMbEaseRev = this._lmMbPhysicalF = this._lmMbKeepF = this._lmMbKeepT = undefined;
            this._lmMbLook = this._lmMbLookSC = this._lmMbLookST = this._lmMbLookSR = this._lmMbLookSN = this._lmMbLookSE = this._lmMbLookSK = undefined;
            if (this._lmMbLookE && typeof lmMbLookLeave === 'function') lmMbLookLeave(this);
            this._lmMbLookSS = this._lmMbLookSG = this._lmMbLookE = this._lmMbLookI = undefined;
            this._lmMbGB = this._lmMbGS = this._lmMbGO = this._lmMbCI = undefined;
            this._lmMbHidF = this._lmMbHidN = this._lmMbHides = this._lmMbHandTo = this._lmMbHandF = this._lmMbHandProven = this._lmMbGoneT = undefined;
            this._lmEaten = this._lmEatenT = this._lmJellyFromSrc = this._lmJellyFromGen = this._lmJellyFromRaw = undefined;
            /* a new cell: not the old one's physical cell (lmCellIdentity) */
            this._lmOwnProxy = this._lmCanonId = undefined;
            this._lmFadeLook = null;

            return this;
        };
        /* A removed pellet of a spect.js connection made into that connection's next pellet
         * (Spect._lmFoodRelease): the constructor runs again on it, so every field starts as on a
         * new cell and in the same order (one object shape); the jelly point arrays are kept, empty
         * (the constructor empties and keeps them: it makes no array, no closure for a reused one). */
        /** @this {LmCell} @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string} color
         * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
         * @param {boolean} shortMass @param {boolean} virusMassShots
         * @returns {LmCell} */
        this._lmRenew = function (this: LmCell, id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell {
            ogarbasicassembly.call(this, id, e, s, size, color, isFood, isVirus, isPlayer, shortMass, virusMassShots);
            return this;
        };



        /*
         * ═══════════════════════════════════════════════════════════════
         * JELLY PHYSICS — POINT COUNT
         * ═══════════════════════════════════════════════════════════════
         *
         * Normal cells:
         *     point count depends on visible radius / render scale.
         *
         * Viruses:
         *     ALWAYS use 100 points.
         *
         * This is intentionally global. It has absolutely no dependency on
         * Expanding Land or any particular server type.
         */
        /** @this {LmCell} */
        this.updateNumPoints = function (this: LmCell) {
            var numPoints =
                this.size *
                drawRender.scale |
                0;

            numPoints =
                Math.max(
                    numPoints,
                    5
                );

            numPoints =
                Math.min(
                    numPoints,
                    120
                );

            /*
             * Delta-style virus perimeter density.
             *
             * 100 points means alternating points can produce the dense
             * inner/outer virus edge while still participating in jelly
             * deformation.
             */
            if (this.isVirus) {
                numPoints = 100;
            }

            /* Preserve the exact point count, random index selection, insertion
             * order and velocity sequence. Avoid splice's temporary arrays and
             * recycle retired point records in a bounded shared pool.
             * The collision index is rebuilt after all perimeters are prepared;
             * no queries use the previous frame's retired point records.
             * The packed slots (x, y, rl) move with their records. */
            this.jellySync();
            var points = this.points, velocities = this.pointsVel;
            if (points.length === numPoints) return;
            var len: number, k: number, o: number, velocity: number, copy: LmJellyView, buf: number[];
            while (points.length > numPoints) {
                len = points.length;
                var removeIndex = Math.random() * len | 0;
                /* detached with its values before its slot is overwritten */
                this.jellyRetire(points[removeIndex] as LmJellyView);
                buf = /** @type {number[]} */ (this._lmJp!); /* points.length > numPoints >= 5: packed */
                for (k = removeIndex; k + 1 < len; k++) {
                    points[k] = points[k + 1];
                    points[k]._i = k;
                    velocities[k] = velocities[k + 1];
                    o = k * 3;
                    buf[o] = buf[o + 3];
                    buf[o + 1] = buf[o + 4];
                    buf[o + 2] = buf[o + 5];
                }
                points.pop();
                velocities.pop();
                this._lmJn = len - 1;
            }

            if (points.length === 0 && numPoints !== 0) {
                buf = this.jellyCap(1);
                buf[0] = this.x;
                buf[1] = this.y;
                buf[2] = this.size;
                points.push(this.jellyBind(0));
                velocities.push(Math.random() - 0.5);
                this._lmJn = 1;
            }

            while (points.length < numPoints) {
                len = points.length;
                var insertIndex = Math.random() * len | 0;
                velocity = velocities[insertIndex];
                buf = this.jellyCap(len + 1);
                /* the copy takes insertIndex; the copied point and those after it move up
                 * one, so slot insertIndex keeps its values: they are the copy's */
                copy = this.jellyBind(insertIndex);
                points.push(copy);
                velocities.push(velocity);
                for (k = len; k > insertIndex; k--) {
                    points[k] = points[k - 1];
                    points[k]._i = k;
                    velocities[k] = velocities[k - 1];
                    o = k * 3;
                    buf[o] = buf[o - 3];
                    buf[o + 1] = buf[o - 2];
                    buf[o + 2] = buf[o - 1];
                }
                points[insertIndex] = copy;
                velocities[insertIndex] = velocity;
                this._lmJn = len + 1;
            }
        };


        /** @this {LmCell} @param {{ x: number, y: number }} a @param {{ x: number, y: number }} b @returns {number} */
        this.sqDist = function (this: LmCell, a: { x: number; y: number }, b: { x: number; y: number }): number {
            var dx =
                a.x -
                b.x;

            var dy =
                a.y -
                b.y;

            return (
                dx * dx +
                dy * dy
            );
        };


        /*
         * ═══════════════════════════════════════════════════════════════
         * JELLY PHYSICS — SIMULATION
         * ═══════════════════════════════════════════════════════════════
         */
        /** @this {LmCell} */
        this.movePoints = function (this: LmCell) {
            /* the packed perimeter: point i at 3 * i (x, y, rl) */
            var len =
                this.jellySync();

            /* packed by jellySync (len 0 returns below before any read) */
            var jp =
                /** @type {number[]} */ (this._lmJp!);

            var velocity =
                this.pointsVel;

            if (
                len === 0 ||
                velocity.length !== len
            ) {
                return;
            }

            /* Points below are recomputed around the current this.x/this.y now. */
            this._jellyFrameId =
                drawRender._jellyFrameId;


            /*
             * ───────────────────────────────────────────────────────────
             * PASS A — VELOCITY WAVE
             * ───────────────────────────────────────────────────────────
             *
             * Do this without allocating velocity.slice() every frame.
             *
             * IMPORTANT:
             * the final point's "next" neighbor must use the ORIGINAL
             * velocity[0], not the value already overwritten during this
             * loop.
             */
            var originalFirstVelocity =
                velocity[0];

            var previousOriginalVelocity =
                velocity[
                    len - 1
                ];

            for (
                var i = 0;
                i < len;
                i++
            ) {
                var currentOriginalVelocity =
                    velocity[i];

                var nextOriginalVelocity =
                    (
                        i + 1 <
                        len
                    )
                        ? velocity[
                            i + 1
                        ]
                        : originalFirstVelocity;

                var newVelocity =
                    (
                        currentOriginalVelocity +
                        Math.random() -
                        0.5
                    ) *
                    0.7;

                if (
                    newVelocity > 10
                ) {
                    newVelocity = 10;
                }
                else if (
                    newVelocity < -10
                ) {
                    newVelocity = -10;
                }

                velocity[i] =
                    (
                        previousOriginalVelocity +
                        nextOriginalVelocity +
                        8 *
                        newVelocity
                    ) /
                    10;

                previousOriginalVelocity =
                    currentOriginalVelocity;
            }


            /*
             * ───────────────────────────────────────────────────────────
             * PASS B — RADIAL PERIMETER
             * ───────────────────────────────────────────────────────────
             */
            this.maxPointRad = 0;

            var self =
                this;

            /*
             * Collision index of this frame. The jelly point grid (WasmQuadTree in
             * wasm_quadtree.js) answers the per-point question itself: is a point of
             * another cell within 5 units? It reads a few packed buckets and stops at
             * the first point that passes, with no callback per point found. The JS
             * PointQuadTree (used only when wasm_quadtree.js did not load) keeps the
             * generic some(box, test) path below.
             */
            var collisionIndex: LmJellyCollisionIndex | null =
                LM.quadtree;
            var collisionGrid =
                collisionIndex &&
                typeof collisionIndex.touches === "function"
                    ? collisionIndex
                    : null;
            /* beginCell() before any point of this cell moves: later questions of
             * other cells then read this cell's new positions. */
            var collisionOrd =
                collisionGrid
                    ? collisionGrid.beginCell(this)
                    : -1;

            /* probe, point, test and at are set below whenever collisionIndex is a JS PointQuadTree
             * (no collisionGrid), the only path that reads them: typed as set */
            var collisionProbe: LmJellyBox | null = ((null));
            var collisionPoint: LmJellyXY | null = ((null));
            /** @type {((item: LmJellyPoint | null | undefined) => unknown) | null} */
            var collisionTest: ((item: LmJellyPoint | null | undefined) => unknown) | null = null;
            /* the point a JS PointQuadTree question is about */
            var collisionAt: LmJellyXY | null = ((null));

            /*
             * Broad phase: one query over the bounding box of all this cell's
             * points, widened past the +-5 per-point probe so it contains every
             * per-point probe (also after float32 rounding in the grid). If it
             * holds no point of another cell, no per-point query below can find one
             * and they are skipped (affected stays false). A hit or a non-finite
             * point runs the per-point loop unchanged. A cell that was touching
             * another one last frame goes straight to the per-point loop (the broad
             * query would only hit again). The grid answers it from its packed
             * arrays (anyForeign), the PointQuadTree with some(box, test); neither
             * has a result limit any more (quadtree.wasm stopped at 4096, so a
             * full answer had to be checked for).
             */
            var skipCollisionQueries = false;
            var anyAffected = false;
            if (
                collisionIndex &&
                !collisionGrid
            ) {
                collisionProbe = { x: 0, y: 0, w: 10, h: 10 };
                collisionAt = { x: 0, y: 0 };
                collisionTest = /** @param {LmJellyPoint | null | undefined} item */ function (item: LmJellyPoint | null | undefined) {
                    return (
                        item &&
                        item.parent !== self &&
                        self.sqDist(item, collisionPoint!) <= 25
                    );
                };
            }
            if (
                collisionIndex &&
                !this._lmJellyTouching
            ) {
                var broadMinX = Infinity, broadMinY = Infinity, broadMaxX = -Infinity, broadMaxY = -Infinity;
                var broadOk = true;
                for (var broadIndex = 0; broadIndex < len; broadIndex++) {
                    var broadX = jp[broadIndex * 3], broadY = jp[broadIndex * 3 + 1];
                    if (!isFinite(broadX) || !isFinite(broadY)) { broadOk = false; break; }
                    if (broadX < broadMinX) broadMinX = broadX;
                    if (broadX > broadMaxX) broadMaxX = broadX;
                    if (broadY < broadMinY) broadMinY = broadY;
                    if (broadY > broadMaxY) broadMaxY = broadY;
                }
                if (broadOk && collisionGrid) {
                    skipCollisionQueries =
                        !collisionGrid.anyForeign(
                            broadMinX - 6,
                            broadMinY - 6,
                            broadMaxX - broadMinX + 12,
                            broadMaxY - broadMinY + 12,
                            collisionOrd
                        );
                }
                else if (broadOk) {
                    var broadTest = /** @param {LmJellyPoint | null | undefined} item */ function (item: LmJellyPoint | null | undefined) {
                        return !!item && item.parent !== self;
                    };
                    collisionProbe!.x = broadMinX - 6;
                    collisionProbe!.y = broadMinY - 6;
                    collisionProbe!.w = broadMaxX - broadMinX + 12;
                    collisionProbe!.h = broadMaxY - broadMinY + 12;
                    skipCollisionQueries =
                        !collisionIndex.some(collisionProbe!, broadTest);
                    collisionProbe!.w = 10;
                    collisionProbe!.h = 10;
                }
            }

            /* cos/sin of 2*PI*i/len from a table per point count (same expression, so the
             * same values): 2 trig calls per point per frame for every jelly cell before.
             * Looked up once per cell, not once per point. */
            var _lmTrig = this.jellyTrig(len);
            /* per-cell invariants read once, not once per point (same values: nothing in
             * the loop changes them) */
            var trigC = _lmTrig.c, trigS = _lmTrig.s;
            var cellX = this.x, cellY = this.y, cellSize = this.size;
            var isVirus = this.isVirus;
            var spike = isVirus ? (defaultSettings.virusSpikesSize || 6) : 0;
            var maxRad = 0;
            var gridTouches = collisionGrid && !skipCollisionQueries ? collisionGrid.touches : null;

            for (
                var pointIndex = 0;
                pointIndex < len;
                pointIndex++
            ) {
                var curO =
                    pointIndex * 3;

                var curX =
                    jp[curO];

                var curY =
                    jp[curO + 1];

                var curRl =
                    jp[curO + 2];

                /* neighbours without a modulo (point i - 1 is already this step's) */
                var prevRl =
                    jp[
                        (pointIndex > 0
                            ? pointIndex - 1
                            : len - 1) * 3 + 2
                    ];

                var nextRl =
                    jp[
                        (pointIndex + 1 < len
                            ? pointIndex + 1
                            : 0) * 3 + 2
                    ];


                /*
                 * Collision pressure against jelly points belonging to
                 * OTHER cells.
                 */
                var affected =
                    false;

                if (
                    gridTouches !== null
                ) {
                    affected =
                        gridTouches(
                            curX,
                            curY,
                            collisionOrd
                        );
                }
                else if (
                    collisionIndex &&
                    !collisionGrid &&
                    !skipCollisionQueries
                ) {
                    // Reuse one probe rect and predicate (no per-point allocations).
                    collisionProbe!.x = curX - 5;
                    collisionProbe!.y = curY - 5;
                    collisionAt!.x = curX;
                    collisionAt!.y = curY;
                    collisionPoint = collisionAt;

                    affected =
                        collisionIndex.some(
                            collisionProbe!,
                            collisionTest!
                        );
                }


                var vel =
                    velocity[
                        pointIndex
                    ];

                if (
                    affected
                ) {
                    anyAffected = true;
                    /*
                     * Push the perimeter inward where another cell is touching.
                     */
                    vel =
                        Math.min(
                            vel,
                            0
                        ) - 1;

                    velocity[
                        pointIndex
                    ] = vel;
                }


                curRl +=
                    vel;

                curRl =
                    Math.max(
                        curRl,
                        0
                    );


                /*
                 * Elastic attraction back toward the interpolated cell size.
                 */
                curRl =
                    (
                        9 *
                        curRl +
                        cellSize
                    ) /
                    10;


                /*
                 * Jelly smoothing MUST use both neighboring radii (the old LM
                 * code ignored nextRl, which killed the wave propagation).
                 */
                var newRl =
                    (
                        prevRl +
                        nextRl +
                        8 *
                        curRl
                    ) /
                    10;

                jp[curO + 2] =
                    newRl;


                /*
                 * Delta-style virus jaggedness: every second perimeter point
                 * extends outward, wobbling with the simulated base radius.
                 */
                var renderRadius =
                    isVirus &&
                    (
                        pointIndex &
                        1
                    ) ===
                        0
                        ? newRl + spike
                        : newRl;


                /*
                 * maxPointRad is used for skin sizing: the rendered radius,
                 * virus extension included.
                 */
                if (
                    renderRadius >
                    maxRad
                ) {
                    maxRad =
                        renderRadius;
                }


                jp[curO] =
                    cellX +
                    trigC[pointIndex] *
                    renderRadius;

                jp[curO + 1] =
                    cellY +
                    trigS[pointIndex] *
                    renderRadius;
            }

            this.maxPointRad =
                maxRad;

            this._lmJellyTouching =
                anyAffected;
            this._lmJellyCX = this.x;
            this._lmJellyCY = this.y;
            this._lmJellyHeld = false;
        };

        /* cos/sin of 2*PI*i/len, one shared table per point count (built once per count). */
        /** @this {LmCell} @param {number} len @returns {{ c: Float64Array, s: Float64Array }} */
        this.jellyTrig = function (this: LmCell, len: number): LmJellyTrigTable {
            var _lmTrig: LmJellyTrigTable | undefined = window._lmJellyTrig && window._lmJellyTrig[len];
            if (!_lmTrig) {
                window._lmJellyTrig = window._lmJellyTrig || {};
                _lmTrig = { c: new Float64Array(len), s: new Float64Array(len) };
                for (var _lmTi = 0; _lmTi < len; _lmTi++) {
                    _lmTrig.c[_lmTi] = Math.cos(2 * Math.PI * _lmTi / len);
                    _lmTrig.s[_lmTi] = Math.sin(2 * Math.PI * _lmTi / len);
                }
                window._lmJellyTrig[len] = _lmTrig;
            }
            return _lmTrig;
        };

        /* Lay the points out around (cx, cy) at the radii movePoints() last gave them (rl,
         * plus the virus spike on even points), with the same expressions as the end of
         * movePoints(): around the step's own centre this gives back exactly the points
         * that step left. Changes no radius, velocity or point count. */
        /** @this {LmCell} @param {number} cx @param {number} cy */
        this.placeJellyPoints = function (this: LmCell, cx: number, cy: number) {
            var len = this.jellySync();
            if (len === 0) return;
            var jp = /** @type {number[]} */ (this._lmJp!); /* packed by jellySync (len > 0) */
            var _lmTrig = this.jellyTrig(len);
            var isVirus = this.isVirus;
            for (var i = 0; i < len; i++) {
                var o = i * 3;
                var renderRadius = jp[o + 2];
                if (isVirus && (i & 1) === 0) {
                    renderRadius += (defaultSettings.virusSpikesSize || 6);
                }
                jp[o] = cx + _lmTrig.c[i] * renderRadius;
                jp[o + 1] = cy + _lmTrig.s[i] * renderRadius;
            }
        };

        /*
         * Packed perimeter (see the constructor). jellySync() before the packed values are
         * read: an array put in this.points from outside (records with x, y, rl) or one whose
         * length changed is taken over (jellyAdopt). Returns the point count.
         * Other readers keep using this.points: each record is a view of its slot.
         */
        /** @this {LmCell} @returns {number} */
        this.jellySync = function (this: LmCell): number {
            var pts = this.points;
            if (pts && pts === this._lmJa && pts.length === this._lmJn) return this._lmJn;
            return this.jellyAdopt();
        };
        /* Copy the records of this.points into the packed slots, then make each record a view
         * of its slot (a record that is not already this cell's view of that slot is
         * replaced in the array; its values are those it had). */
        /** @this {LmCell} @returns {number} */
        this.jellyAdopt = function (this: LmCell): number {
            var pts = this.points;
            this._lmJa = pts || null;
            this._lmJn = 0;
            if (!pts) return 0;
            var n = pts.length, i: number, p: LmJellyPoint;
            /* read all first: the records may be views of this cell's own slots */
            var tmp: Float64Array | undefined = LM._lmJellyAdoptTmp;
            if (!tmp || tmp.length < n * 3) tmp = LM._lmJellyAdoptTmp = new Float64Array(Math.max(n * 3, 384));
            for (i = 0; i < n; i++) {
                p = pts[i];
                tmp[i * 3] = p ? p.x : NaN;
                tmp[i * 3 + 1] = p ? p.y : NaN;
                tmp[i * 3 + 2] = p ? p.rl : NaN;
            }
            var buf = this.jellyCap(n);
            for (i = 0; i < n * 3; i++) buf[i] = tmp[i];
            var View = this.jellyPointType();
            for (i = 0; i < n; i++) {
                p = pts[i];
                if (!(p instanceof View && p._c === this && p._i === i)) pts[i] = this.jellyBind(i);
            }
            this._lmJn = n;
            return n;
        };
        /* the packed array with room for n points (grown by doubling, values kept; filled
         * with NaN, a double, so it stays an array of unboxed doubles) */
        /** @this {LmCell} @param {number} n @returns {number[]} */
        this.jellyCap = function (this: LmCell, n: number): number[] {
            var b = this._lmJp;
            if (b && b.length >= n * 3) return b;
            if (!b) b = this._lmJp = [];
            var c = 8;
            while (c < n) c *= 2;
            while (b.length < c * 3) b.push(NaN);
            return b;
        };
        /* The point record type, one per window: x, y and rl read and write slot _i of the
         * cell _c; a detached record (_c null: retired to the pool) keeps its last values. */
        /** @this {LmCell} */
        this.jellyPointType = function (this: LmCell): LmJellyViewConstructor {
            var View: LmJellyViewConstructor | undefined = LM._lmJellyPointType;
            if (View) return View;
            View = function LmJellyPoint(this: LmJellyViewStorage) {
                this._c = null;
                this._i = 0;
                this._x = 0;
                this._y = 0;
                this._rl = 0;
                this.parent = null;
            } as ((this: LmJellyViewStorage) => void) & LmJellyViewConstructor;
            /* a bound record's cell has its packed array (jellyBind comes after jellyCap) */
            var slot = /** @param {number} k @param {'_x' | '_y' | '_rl'} own */ function (k: number, own: '_x' | '_y' | '_rl') {
                return {
                    enumerable: true,
                    get: /** @this {LmJellyView} @returns {number} */ function (this: LmJellyView): number { var c = this._c; return c !== null ? /** @type {number[]} */ (c._lmJp!)[this._i * 3 + k] : this[own]; },
                    set: /** @this {LmJellyView} @param {number} v */ function (this: LmJellyView, v: number) { var c = this._c; if (c !== null) /** @type {number[]} */ (c._lmJp!)[this._i * 3 + k] = v; else this[own] = v; }
                };
            };
            Object.defineProperties(View.prototype, { x: slot(0, '_x'), y: slot(1, '_y'), rl: slot(2, '_rl') });
            LM._lmJellyPointType = View;
            return View;
        };
        /* a record for slot i of this cell, from the shared pool when it has one */
        /** @this {LmCell} @param {number} i @returns {LmJellyView} */
        this.jellyBind = function (this: LmCell, i: number): LmJellyView {
            var View = this.jellyPointType();
            var pool: LmJellyView[] = window._lmJellyPointPool || (window._lmJellyPointPool = []);
            var p = pool.pop();
            if (!(p instanceof View)) p = new View();
            p._c = this;
            p._i = i;
            p.parent = this;
            return p;
        };
        /* A record leaves the perimeter: it keeps its values, holds no cell (never retain the
         * old logical cell) and goes back to the bounded pool. */
        /** @this {LmCell} @param {LmJellyView | null | undefined} p */
        this.jellyRetire = function (this: LmCell, p: LmJellyView | null | undefined) {
            /* only a record bound to this cell: a detached (already pooled) or another cell's
             * record is never pushed into the pool a second time */
            if (!p || p._c !== this) return;
            var c = p._c;
            if (c && c._lmJp) {
                var o = p._i * 3;
                p._x = c._lmJp[o];
                p._y = c._lmJp[o + 1];
                p._rl = c._lmJp[o + 2];
            }
            p._c = null;
            p.parent = null;
            var pool: LmJellyView[] = window._lmJellyPointPool || (window._lmJellyPointPool = []);
            if (pool.length < 8192) pool.push(p);
        };
        /* drop the whole perimeter: its records go back to the pool, points and the packed
         * count are empty (velocities are the caller's) */
        /** @this {LmCell} */
        this.jellyClear = function (this: LmCell) {
            var pts = this.points;
            if (!pts) return;
            this.jellySync();
            for (var i = 0; i < pts.length; i++) this.jellyRetire(pts[i] as LmJellyView);
            pts.length = 0;
            this._lmJn = 0;
        };

        /** @this {LmCell} @param {number} x @param {number} y @param {number} mass @param {boolean} isVirus
         * @param {boolean} isPlayer @param {string} nick */
        this.update = function (this: LmCell, x: number, y: number, mass: number, isVirus: boolean, isPlayer: boolean, nick: string): void {
            this.x = x;
            this.y = y;
            this.isVirus = isVirus;
            this.isPlayerCell = isPlayer;
            this.setMass(mass);
            this.setNick(nick);
        };
        /* eaten: an eat record (the cell itself is gone), not a removal record (it left this
         * connection's view) */
        /** @this {LmCell} @param {boolean} [eaten] */
        this.removeCell = function (this: LmCell, eaten?: boolean): void {
            this.removed = true;
            /* off its player's look's list (mb-food-dedup.js: a list kept its gone pieces) */
            if (this._lmMbLookE && typeof lmMbLookLeave === 'function') lmMbLookLeave(this);
            this._lmEaten = !!eaten;
            /* when it was eaten (its twins stay hidden for LM_MB_EAT_HOLD_MS after that) */
            if (eaten) this._lmEatenT = LM.time;
            /* Multibox: a copy hidden because it sat on this cell (lmMultiboxPositionTwin) is
             * shown right now; the next frame's search hides it again behind another copy
             * of its cell, if one is still there (no frame without the cell). Not after an
             * eat: the other copies show a cell that is gone until their own eat comes, so
             * they stay hidden behind this one while its eat animation runs. */
            /* a hidden copy that goes: one copy fewer behind the drawn one this frame. When the
             * drawn copy left earlier in this frame, the count went to the copy shown in its place
             * (_lmMbHandTo). When that takes a drawn copy that left (not eaten) to none, this is
             * the last copy of the cell: it plays the removal fade (else every copy left in one
             * task and none faded). */
            var _mbTw = this._lmMbTwin;
            if (_mbTw && _mbTw.removed && _mbTw._lmMbHandF === _lmMbFrame && _mbTw._lmMbHandTo) _mbTw = _mbTw._lmMbHandTo;
            var _mbLast = false;
            if (this._lmMbPosDup && _mbTw && _mbTw._lmMbHidF === _lmMbFrame && _mbTw._lmMbHidN! > 0) {
                _mbTw._lmMbHidN!--;
                if (_mbTw._lmMbHides === this) _mbTw._lmMbHides = null;
                if (_mbTw.removed && !_mbTw._lmEaten && _mbTw._lmMbHidN === 0 && _mbTw.redrawed) {
                    _mbLast = true;
                    this.invisible = false;
                }
            }
            var _mbPosHidden = this._lmMbHides;
            /* A live copy goes on drawing the cell: this one plays no removal fade. Counted (every
             * copy hidden behind this one this frame, less those gone since), so it does not
             * depend on which copy was hidden last; not after an eat (the cell is gone). */
            var _mbTakes = !eaten && this._lmMbHidF === _lmMbFrame && this._lmMbHidN! > 0;
            if (!eaten && _mbPosHidden && !_mbPosHidden.removed && _mbPosHidden._lmMbPosDup && _mbPosHidden._lmMbTwin === this) {
                /* the hide step's evidence, read before the bookkeeping below changes it (an older
                 * cached mb-food-dedup.js without the helper grants no identity) */
                var _mbIdSafe = typeof _lmMbHandSafe === 'function' && _lmMbHandSafe(this, _mbPosHidden);
                _mbPosHidden._lmMbPosDup = false;
                _mbPosHidden._lmMbTwin = null;
                _mbPosHidden.invisible = false;
                _mbTakes = true;
                /* the copy shown takes over: the other copies still hidden behind this one count
                 * behind it this frame, and it counts as drawn (so when it leaves in the same task
                 * it plays no fade while another copy still shows the cell, and the last copy
                 * does) */
                if (this._lmMbHidF === _lmMbFrame && this._lmMbHidN! > 1) {
                    _mbPosHidden._lmMbHidF = _lmMbFrame;
                    _mbPosHidden._lmMbHidN = this._lmMbHidN! - 1;
                    _mbPosHidden._lmMbHides = null;
                }
                if (this.redrawed > (_mbPosHidden.redrawed || 0)) _mbPosHidden.redrawed = this.redrawed;
                /* Preserve visual fade routing independently of proof that both observations are one physical cell. */
                this._lmMbHandTo = _mbPosHidden;
                this._lmMbHandF = _lmMbFrame;
                this._lmMbHandProven = _mbIdSafe;
                if (_mbIdSafe) {
                    /* the physical cell's key goes on with the copy that draws it now (lmCellIdentity) */
                    if (this._lmCanonId) _mbPosHidden._lmCanonId = this._lmCanonId;
                    /* drawn on from where this copy was drawn, not where its own packets put it; a
                     * hand-over it cannot smooth is counted as an unavoidable jump (#112 C04-A) */
                    if (typeof lmMbHandoff === 'function' && lmMbHandoff(this, _mbPosHidden) === false && window.lmCounters) window.lmCounters.inc('mbHandoffGaps');
                } else if (window.lmCounters) window.lmCounters.inc('mbTransferRefused');
            }
            this._lmMbHides = null;
            /* a copy the hide step hid is not drawn (unless it is the last copy, above): a packet
             * since that frame set invisible = false on it (spect.js keeps a unit's cells
             * visible), so its removal fade was drawn over the live copy */
            var _mbHid = !!this._lmMbPosDup && !_mbLast;
            if (_mbHid) this.invisible = true;


            /*
             * Leave every indexed list in O(1): each list stores the cell's slot and -1
             * means "not in it", so food, viruses and other players' cells skip the
             * lists they were never in (no scan of LM.cells, the virus list or either
             * player list).
             */
            /* a cell that can be a player gone: the ghosts held near it are judged again (mb-ghosts.js) */
            if (lmIdxRemove(LM.cells, this, '_cellsIdx') && typeof _lmGhostHold !== 'undefined') _lmGhostHold.mark(this);
            lmIdxRemove(LM.viruses, this, '_virusIdx');
            lmIdxRemove(LM.food, this, '_foodIdx');
            lmIdxRemove(LM.foodMulti, this, '_foodMultiIdx');
            lmIdxRemove(LM.playerCellsMulti, this, '_playerMultiIdx');
            /* a multibox unit's own cell leaves that unit's own index and ids (spect.js
             * _lmOwnDrop; nothing when spect.js took it out already) */
            if (this._lmOwner && typeof this._lmOwner._lmOwnDrop === 'function') this._lmOwner._lmOwnDrop(this);
            /* the reconciled food list (another connection's copy is drawn from now on; not
             * after an eat: the pellet is gone, its other copies leave the list with it) and
             * the per-connection index of spect.js cells */
            if (this._lmFoodEnt && typeof lmFoodRemove === 'function') lmFoodRemove(this, eaten);
            if (this._lmObsSet) lmObsUntrack(this);

            /* Main player's cells. */
            if (lmIdxRemove(LM.playerCells, this, '_playerIdx')) {
                LM.removePlayerCell = true;
                /* the last own cell gone: the time alive stops here (not at the later death handling) */
                if (!LM.playerCells.length) lmTimeAlive(LM, 0);
                var cells = LM.playerCellIDs.indexOf(this.id);
                if (cells !== -1) {
                    quickSwapDelete(LM.playerCellIDs, cells);
                    if (LM._playerCellIDSet) LM._playerCellIDSet.delete(this.id);
                }
            }


            /*
             * ========================================================
             * REMOVED-CELL VISUAL LIFETIME
             * ========================================================
             *
             * Normal cells preserve the existing redrawed requirement.
             *
             * Cinematic player deaths MUST survive regardless of redrawed,
             * because their entire 600 ms animation happens AFTER the
             * authoritative cell has been removed.
             *
             * A copy whose live twin from another connection is shown in its
             * place this frame plays no fade (it faded on top of the live cell):
             * only the last copy of a cell does.
             */
            if (
                (this.redrawed && !_mbTakes && !_mbHid) || _mbLast ||
                this._deathSlowMo
            ) {
                /* it left this connection's view (not eaten) while other connections are open: the
                 * next hide step drops its fade when another connection has the cell (it came
                 * into that view between two frames, with no copy hidden behind this one) */
                if (!eaten && !this._deathSlowMo && !this.isFood && !(this.spectator > 0 ? this.isPlayerCellMulti : this.isPlayerCell) &&
                    window.spects && window.spects.length) {
                    this._lmMbGoneT = _lmMbGoneT = LM.time || 1;
                }
                /* _lmOwnProxy is a frame-scoped live relation. A removed body can
                 * fade for several frames, outside the live proxy-reset pass. Keep
                 * only the previously valid appearance; do not retain its owner,
                 * change protocol identity, or make it a player cell. */
                var fadeProxy = this._lmOwnProxy;
                if (fadeProxy && typeof _lmMbOwnLive === 'function' && _lmMbOwnLive(fadeProxy) &&
                    LM.indexedCells[fadeProxy.id] === fadeProxy) {
                    this._lmFadeLook = { skin: fadeProxy.skin, targetNick: fadeProxy.targetNick,
                        color: fadeProxy.color, _lmProfileSkin: fadeProxy._lmProfileSkin,
                        isPlayerCell: true, isPlayerCellMulti: true,
                        bodyColor: lmOwnBodyColor(this) || fadeProxy.color };
                }
                if (
                    this._removedIdx == null ||
                    this._removedIdx < 0 ||
                    this._removedIdx >= LM.removedCells.length ||
                    LM.removedCells[this._removedIdx] !== this
                ) {
                    this._removedIdx =
                        LM.removedCells.length;
                    LM.removedCells.push(
                        this
                    );
                }
            }

            if (this._lmOwnProxy) this._lmOwnProxy = null;


            /*
             * The authoritative lookup can still be removed immediately.
             *
             * removedCells owns the visual reference until moveCell()
             * finishes the fade/shrink animation.
             */
            /* only its own entry: a newer cell stored under the same id keeps its lookup */
            if (LM.indexedCells[this.id] === this) delete LM.indexedCells[
                this.id
            ];
        };
        /** @this {LmCell} */
        this.moveCell = function (this: LmCell): void {
            /* Every copy moves from its own connection's packets. Spectator and multibox copies
             * used to be snapped onto the main socket's cell with the same raw id (x, y, size,
             * targets, alpha): a different cell where the ids are per connection, and the
             * unit's own cells took another cell's position and size. */

            var anim =
                this._deathSlowMo
                    ? _DEATH_SLOWMO_ANIM
                    : (defaultmapsettings.animation || 120);

            var time =
                LM.time - (this.updateTime || this.time);

            var delay = time / anim;

            if (delay < 0) {
                delay = 0;
            } else if (delay > 1) {
                delay = 1;
            }


            /*
             * Position interpolation.
             *
             * Start from initial captured coords if available.
             */
            if (
                this.startX != null &&
                this.targetX != null
            ) {
                this.x =
                    this.startX +
                    (this.targetX - this.startX) * delay;

                this.y =
                    this.startY! +
                    (this.targetY - this.startY!) * delay;
            } else {
                this.x +=
                    (this.targetX - this.x) * delay;

                this.y +=
                    (this.targetY - this.y) * delay;
            }


            /*
             * Size interpolation.
             *
             * _deathSlowMo must shrink to targetSize=0 smoothly over the 600 ms,
             * even if defaultmapsettings.suckAnimation is enabled.
             */
            if (this._deathSlowMo) {
                if (
                    this.startSize != null &&
                    this.targetSize != null
                ) {
                    this.size =
                        this.startSize +
                        (this.targetSize - this.startSize) * delay;
                } else {
                    this.size +=
                        (this.targetSize - this.size) * delay;
                }
                if (this.size < 0) this.size = 0;
            } else if (!defaultmapsettings.suckAnimation) {
                if (
                    this.startSize != null &&
                    this.targetSize != null
                ) {
                    this.size =
                        this.startSize +
                        (this.targetSize - this.startSize) * delay;
                } else {
                    this.size +=
                        (this.targetSize - this.size) * delay;
                }
            } else {
                /* time is the total time since the last update, not a frame delta: clamp the
                 * factor so it never exceeds 1 (it overshot and diverged after ~0.8-1.6 s). */
                this.size +=
                    (this.targetSize - this.size) * Math.min(1, Math.max(0, time / 800));

                if (this.size < 0) this.size = 0;
            }


            /*
             * ============================================================
             * REMOVED-CELL FADE PROGRESS
             * ============================================================
             *
             * draw() renders removed cells using:
             *
             *      style.globalAlpha *= 1 - this.alpha;
             *
             * Therefore this.alpha is NOT the actual visible opacity.
             *
             * It is the removal/fade PROGRESS:
             *
             *      delay = 0.00  -> visible alpha = 1.00
             *      delay = 0.25  -> visible alpha = 0.75
             *      delay = 0.50  -> visible alpha = 0.50
             *      delay = 0.75  -> visible alpha = 0.25
             *      delay = 1.00  -> visible alpha = 0.00
             *
             * This must also apply to _deathSlowMo.
             *
             * The cinematic player therefore simultaneously:
             *
             *      moves toward the eater
             *      shrinks from startSize -> 0
             *      fades from 100% -> 0%
             *
             * over _DEATH_SLOWMO_ANIM (600 ms).
             *
             * NEVER set this.alpha = 1.0 for _deathSlowMo here:
             *
             *      1 - 1.0 = 0
             *
             * which makes the dying cell completely invisible immediately.
             */
            this.alpha =
                delay;


            if (!this.removed) {
                return;
            }


            /*
             * Cleanup from removedCells once the interpolation/fade has
             * completely finished.
             */
            if (delay >= 1) this._lmDropRemoved();
        };
        /* Leave removedCells in O(1) (swap with the last entry). */
        /** @this {LmCell} */
        this._lmDropRemoved = function (this: LmCell): void {
            lmIdxRemove(LM.removedCells, this, '_removedIdx');
        };
        /* The removal fade is over: the same test as delay >= 1 in moveCell(). */
        /** @this {LmCell} */
        this._lmFadeDone = function (this: LmCell): boolean {
            var anim = this._deathSlowMo ? _DEATH_SLOWMO_ANIM : (defaultmapsettings.animation || 120);
            return LM.time - (this.updateTime || this.time) >= anim;
        };
        /** @this {LmCell} */
        this.isInView = function (this: LmCell): boolean {
            /* the screen, with Full Map too (every cell of the map counted as in view, so jelly
             * ran for the whole map's cells every frame) */
            /* Use precomputed viewport bounds (LM.camMinX/Y/MaxX/Y) instead of 4 divisions per call */
            return this.id > 0 &&
                this.x + this.size + 40 > LM.camMinX &&
                this.y + this.size + 40 > LM.camMinY &&
                this.x - this.size - 40 < LM.camMaxX &&
                this.y - this.size - 40 < LM.camMaxY;
        };
        /** @this {LmCell} */
        this.isInV = function (this: LmCell): boolean {
            if (this.x + this.size < LM.camMinX || this.y + this.size < LM.camMinY || this.x - this.size > LM.camMaxX || this.y - this.size > LM.camMaxY) {
                return false;
            }
            return true;
        };
        /** @this {LmCell} @param {number} mass @returns {boolean} */
        this.setMass = function (this: LmCell, mass: number): boolean {
            this.size = mass;
            if (mass <= 40) {
                return false;
            }
            /* create the text canvases and draw in the same frame (like setNick): after a
             * WebGL -> Canvas switch the mass of newer cells was missing for 1-2 frames */
            if (!this.massCanvas) {
                this.massCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): LmCellLabelRenderer })();
            }
            if (window.legendmod5.mergeTimer && window.ExternalScripts && !this.mergeCanvas) {
                this.mergeCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): LmCellLabelRenderer })();
            }
            if (!this.chatCanvas) {
                this.chatCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): LmCellLabelRenderer })();
            }

            this.mass = ~~(mass * mass / 100);
            this.redrawMass = true;
            if (this.isVirus) {
                if (this.mass <= 200) {
                    this.virusColor = defaultSettings.virusColor;
                    this.virusStroke = defaultSettings.virusStrokeColor;
                } else if (this.mass > 220) {
                    this.virusColor = defaultSettings.mVirusColor;
                    this.virusStroke = defaultSettings.mVirusStrokeColor;
                }
                var rawVirusMass = this.mass;
                if (this.virMassShots && rawVirusMass < 200) {
                    this.mass = ~~((200 - rawVirusMass) / 14);
                }
                // Compare raw masses tracked here (this.mass may be "shots left").
                // setMass runs every frame with the
                // interpolated size, so play at most once per 300 ms per virus.
                if (defaultmapsettings.virusSound && this._virusSoundMass && rawVirusMass < this._virusSoundMass) {
                    var virusSoundNow = Date.now();
                    if (!this._virusSoundAt || virusSoundNow - this._virusSoundAt > 300) {
                        this._virusSoundAt = virusSoundNow;
                        void application.playSound(application.virusSoundurl);
                    }
                }
                this._virusSoundMass = rawVirusMass;
                this.massTxt = this.mass.toString();
            }
            this.massTxt = this.mass.toString();

            /* HUD helpers: Mass format auto and relative enemy mass (LMexpress/modules/hudhelpers.js);
             * the ratio changes with your own mass, so redraw whenever the text changes. Exact and
             * 12.3k (Mass format 1 / 2) are the cell's own text below: shortMass follows Mass format. */
            if (!this.isVirus && (defaultmapsettings.massFormat === 3 || defaultmapsettings.hudRelativeMass) && window.LMHudHelpers) {
                this.massTxt = window.LMHudHelpers.massText(this.mass, this);
                return true;
            }
            if (this.shortMass && this.mass >= 1000) {
                this.kMass = Math.round(this.mass / 100) / 10;
                this.massTxt = this.kMass + 'k';
            }
            return true;
        };

        /** @this {LmCell} @param {string} nick @returns {boolean} */
        this.setNick = function (this: LmCell, nick: string): boolean {
            this.nick = nick;
            if (!nick || this.isVirus) {
                return false;
            }
            if (!this.nickCanvas) {
                /* draw it in this frame too: cells shown by the WebGL renderer have no
                 * nick canvas yet, so names blinked out for a frame on the switch to Canvas */
                this.nickCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): LmCellLabelRenderer })();
            }
            return true;
        };
        /** @this {LmCell} @param {number} scale @param {number} nickScale @param {number} massScale
         * @param {number} virusScale @param {number} strokeScale */
        this.setScale = function (this: LmCell, scale: number, nickScale: number, massScale: number, virusScale: number, strokeScale: number): void {
            /* Use exact scale instead of quantizing to 0.1 steps.
             * Quantization caused visible text-size jumping during zoom. */
            this.rescale = false;
            if (this.scale !== scale) {
                this.scale = scale;
                this.rescale = true;
            }
            this.nickScale = nickScale;
            this.massScale = massScale;
            this.virMassScale = virusScale;
            this.strokeScale = strokeScale;
        };

        /** @this {LmCell} */
        this.setFontSize = function (this: LmCell): void {
            /*
             * Virus text remains controlled by the dedicated Virus Mass Scale
             * setting. It is not a normal player-cell mass label.
             */
            if (this.isVirus) {
                this.massSize =
                    Math.max(
                        4,
                        Math.round(
                            this.virMassSize *
                            this.scale *
                            this.virMassScale
                        )
                    );

                return;
            }

            /*
             * Preserve the existing nickname behavior.
             *
             * Nicknames may continue growing with cell radius because the user
             * reported that nickname rendering is already correct.
             */
            var nicknameWorldFontSize =
                Math.max(
                    this.size * 0.3,
                    26
                );

            this.fontSize =
                nicknameWorldFontSize *
                this.scale;

            this.nickSize =
                Math.max(
                    6,
                    Math.round(
                        this.fontSize *
                        this.nickScale
                    )
                );

            /*
             * ONE ordinary-cell mass size model.
             *
             * Legend Mod's normal massScale is 3. Normalize it to 1, then
             * apply Delta's ordinary-mass half-size relationship.
             *
             * The mass follows the ACTUAL nickname size. It is therefore the
             * same proportion on every cell and at every camera zoom.
             */
            var configuredMassScale =
                Number(
                    this.massScale
                );

            if (
                !Number.isFinite(
                    configuredMassScale
                )
            ) {
                configuredMassScale =
                    3;
            }

            var normalizedMassScale =
                Math.max(
                    0,
                    configuredMassScale
                ) /
                3;

            this.massSize =
                Math.max(
                    1,
                    Math.round(
                        this.nickSize *
                        0.85 *
                        normalizedMassScale
                    )
                );

            if (this.optimizedNames) {
                /* Tightened from 0.3 (30%) to 0.05 (5%) so text sprites
                 * re-render more often during zoom, producing smooth scaling
                 * instead of visible discrete jumps. */
                this.redrawNick =
                    Math.abs(
                        (
                            this.nickSize -
                            this.lastNickSize
                        ) /
                        Math.max(
                            1,
                            this.nickSize
                        )
                    ) >= 0.05 ||
                    this.rescale;

                return;
            }

            this.redrawNick =
                true;
        };
        /** @this {LmCell} */
        this.setStrokeSize = function (this: LmCell): void {
            if (this.strokeNick && !this.isVirus) {
                this.nickStrokeSize = ~~(this.nickSize * 0.1 * this.strokeScale);
            }
            if (this.strokeMass) {
                this.massStrokeSize = ~~(this.massSize * 0.1 * this.strokeScale);
            }
        };
        /** @this {LmCell} */
        this.setDrawing = function (this: LmCell): void {
            /* Read from per-frame cached settings (hoisted in renderFrame) */
            var _ds = drawRender._drawSettings as LmCellDrawSettings | undefined;
            if (_ds) {
                this.optimizedNames = _ds.optimizedNames;
                this.shortMass = _ds.shortMass;
                this.virMassShots = _ds.virMassShots;
                this.strokeNick = _ds.namesStroke;
                this.strokeMass = _ds.massStroke;
            } else {
                this.optimizedNames = defaultmapsettings.optimizedNames;
                this.shortMass = defaultmapsettings.shortMass;
                this.virMassShots = defaultmapsettings.virMassShots;
                this.strokeNick = defaultmapsettings.namesStroke;
                this.strokeMass = defaultmapsettings.massStroke;
            }
        };
        /** @this {LmCell} */
        this.setDrawingScale = function (this: LmCell): void {
            this.setScale(ogario.viewScale, defaultSettings.namesScale, defaultSettings.massScale, defaultSettings.virMassScale, defaultSettings.strokeScale);
            this.setFontSize();
            this.setStrokeSize();
            this.margin = 0;
        };
        /* Rasterises the nick and sets this.margin from it (the chat bubble and merge timer are
         * placed with it); also used for WebGL cells, whose nick itself is a GPU label. */
        /** @this {LmCell} */
        this.layoutNick = function (this: LmCell): LmTxtCanvas {
            /* the callers check setNick() first, which makes it */
            var nickCanvas = (this.nickCanvas!);
            nickCanvas.setDrawing(defaultSettings.namesColor, defaultSettings.namesFontFamily, defaultSettings.namesFontWeight, this.strokeNick, this.nickStrokeSize, defaultSettings.namesStrokeColor);
            nickCanvas.setTxt(this.nick);
            if (this.redrawNick) {
                nickCanvas.setFontSize(this.nickSize);
                this.lastNickSize = this.nickSize;
            }
            nickCanvas.setScale(this.scale);
            var nickImg = nickCanvas.drawTxt();
            var _dpr = window.LM_DPR || 1;
            this._lmNickW = ~~(nickImg.width / (this.scale * _dpr));
            this._lmNickH = ~~(nickImg.height / (this.scale * _dpr));
            /* what it was laid out for: the Canvas2D cull scales the width by the cell's growth
             * and the zoom out since (the nick font has a minimum screen size) */
            this._lmNickR = this.size;
            this._lmNickS = this.scale;
            this._lmNickT = this.nick;
            this._lmNickQ = this.nickScale;
            this.margin = ~~(this._lmNickH / 2);
            return nickImg;
        };
        /** @this {LmCell} @param {CanvasRenderingContext2D} ctx */
        this.drawNick = function (this: LmCell, ctx: CanvasRenderingContext2D): void {
            if (!this.nick || !this.nickCanvas || this.isVirus) {
                return;
            }
            var nickImg = this.layoutNick();
            var w = (this._lmNickW!), h = (this._lmNickH!);
            try {
                if (typeof drawRender === 'undefined' ||
                    (typeof drawRender._lmPixiSuffixPaintLabel === 'function'
                        ? !drawRender._lmPixiSuffixPaintLabel(this, ctx, 'nick', nickImg, ~~this.x - ~~(w / 2), ~~this.y - this.margin, w, h)
                        : (typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                            !drawRender._lmPixiSuffixLabel(this, ctx, 'nick', nickImg, ~~this.x - ~~(w / 2), ~~this.y - this.margin, w, h)))) {
                    ctx.drawImage(nickImg, ~~this.x - ~~(w / 2), ~~this.y - this.margin, w, h);
                }
            } catch (e) { }
        };
        /* The labels the Canvas2D text block of draw() shows on this cell: bit 2 the nick, bit 1
         * the mass (the merge timer only comes with it); 0 = no text block.
         * node = its custom skin (hideTeammatesNames). Shared with the WebGL cells so the
         * merge timer shows on exactly the same cells in both renderers. */
        /** @this {LmCell} @param {number} y @param {unknown} node @returns {number} */
        this.lmLabels = function (this: LmCell, y: number, node: unknown): number {
            var ms = defaultmapsettings;
            if (ms.noNames && !ms.showMass || this._lmDrawNoText) return 0;
            var hide = false;
            /* the main copy drawn for a unit's hidden own cell (_lmOwnProxy) labels as that own cell */
            var own = (this._lmOwnProxy || this).isPlayerCell;
            if (!own && (hide = application.setAutoHideCellInfo(y)) && ms.autoHideNames && ms.autoHideMass) return 0;
            var f = 0;
            if (!(ms.noNames || hide && ms.autoHideNames || own && ms.hideMyName || node && ms.hideTeammatesNames)) f = 2;
            if (!(!ms.showMass || hide && ms.autoHideMass || own && ms.hideMyMass || ms.hideEnemiesMass && !own && !this.isVirus)) f |= 1;
            return f;
        };
        /* The Facebook friend badge the Canvas2D branch of draw() puts on this cell, or null:
         * only over a custom skin, not in Teams, once the image has loaded. */
        /** @this {LmCell} */
        this.lmFbBadge = function (this: LmCell): LmSkinPic | null {
            var app = application;
            if (!defaultmapsettings.FBTracking || !defaultmapsettings.customSkins || !LM.showCustomSkins ||
                this.isEjected || LM.gameMode == ":teams" || !app.customSkinsMap) return null;
            /* ID-resolved Facebook friend badge when fbID is known; skip nick fallback when accID proved non-friend. */
            var key: string | null | undefined = null;
            if (typeof this.fbID === 'string' && this.fbID !== '') {
                key = "https://graph.facebook.com/" + this.fbID + "/picture?type=square&width=720&height=720";
            } else if (!this.accID) {
                /* map key kept per nick: no new string per cell and frame */
                if (this._lmFbNick !== this.targetNick) {
                    this._lmFbNick = this.targetNick;
                    this._lmFbKey = this.targetNick + "facebookskin";
                }
                key = app.customSkinsMap[(this._lmFbKey!)];
            }
            if (!key) return null;
            /* MB-R02: a profile skin set by the owner prevents nick-based
             * resolution from overwriting it (matches the Canvas2D main guard). */
            if (this._lmProfileSkin && !this.skin) return null;
            if (!app.getCustomSkin(this.targetNick, this.color, this.skin)) return null;
            var cache = app.customSkinsCache, img = cache[key + "_cached4"];
            if (!img) {
                /* FB-1: the skin cache trim drops a badge picture like any unused skin, and the packet that
                 * named it is not sent again: loaded again here, once (not while its download is pending,
                 * nor a picture that failed: the cheap checks first, this runs per frame) */
                if (!Object.prototype.hasOwnProperty.call(cache, key) && !(app._pendingSkinLoads && app._pendingSkinLoads.has(key)) &&
                    !(app._failedSkinURLs && app._failedSkinURLs[key])) app.loadSkin(cache, key, "fbSkin");
                return null;
            }
            if (img._failed || !((img.naturalWidth!) > 0 || img.width > 0)) return null;
            /* drawn: in use for the cache trim (_lmTrimSkinCache), as getCachedSkin does for skins */
            app._lmTouchSkin(key);
            return img;
        };
        /* The live chat line this cell shows as a bubble, or null. Only showChat (and
         * showChatMyOwn, applied when the lookup is built) decide it, not the nick or mass
         * labels. Keyed by targetNick: this.nick is only refreshed where a nick is laid out.
         * Removed cells drawn without text (_lmDrawNoText) show none. */
        /** @this {LmCell} */
        this.lmChatLine = function (this: LmCell): LmChatBubbleLine | null {
            var map: Map<string, LmChatBubbleLine> | null | undefined = defaultmapsettings.showChat ? drawRender._chatLookup : null;
            if (!map || !map.size || this._lmDrawNoText || !(this.size > 40) || !this.targetNick) return null;
            var ce = map.get(this.targetNick);
            if (!ce || !ce.message) return null;
            var age = LM.time - ce.time;
            return age >= 0 && age < 15000 ? ce : null;
        };
        /* Draws the bubble of chat line ce, last of the cell's text (as before). Placed from the
         * nick layout whether or not the nick is shown, so hiding names does not move it.
         * ready: the text block already ran in this draw (sizes set, textAlpha applied);
         * nickDone: it laid out the nick. */
        /** @this {LmCell} @param {LmCellMarkContext} ctx @param {LmChatBubbleLine | null} ce
         * @param {boolean} ready @param {boolean} nickDone */
        this.lmChatBubble = function (this: LmCell, ctx: LmCellMarkContext, ce: LmChatBubbleLine | null, ready: boolean, nickDone: boolean): void {
            if (!ready) {
                this.setDrawing();
                this.setDrawingScale();
                if (defaultSettings.textAlpha != 1) ctx.globalAlpha *= defaultSettings.textAlpha;
            }
            if (!nickDone) {
                this.margin = 0;
                if (this.setNick(this.targetNick)) this.layoutNick();
            }
            this.drawChat(ctx, ce);
        };
        /** @this {LmCell} @param {LmCellMarkContext} context @param {LmChatBubbleLine | null} [ce] */
        this.drawChat = function (this: LmCell, context: LmCellMarkContext, ce?: LmChatBubbleLine | null): void {
            var _ce = ce || this.lmChatLine();
            if (_ce) {
                if (!this.chatCanvas) this.chatCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): irenderfromagario })();
                var customTxt = _ce.message;
                var temp = LM.time - _ce.time;
                var chatCanvas = this.chatCanvas;
                chatCanvas.setDrawing(defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, this.strokeMass, this.massStrokeSize, defaultSettings.massStrokeColor);
                chatCanvas.setFontSize(this.massSize / 2);
                chatCanvas.setScale(this.scale);
                if (this.redrawChat) {
                    chatCanvas.setTxt(customTxt);
                }
                var data = chatCanvas.drawTxt(customTxt);
                var _dpr2 = window.LM_DPR || 1;
                var width = ~~(data.width / (this.scale * _dpr2));
                var height = ~~(data.height / (this.scale * _dpr2));
                var textureY = this.margin === 0 ? ~~(this.y + height * 1 / 2) : ~~this.y - 4 * this.margin;
                /* where it went, for canUseWebGLScene (it keeps WebGL only while no later cell covers it) */
                this._lmChatAt = _ce.time;
                this._lmChatW = width;
                this._lmChatH = height;
                this._lmChatDy = textureY - this.y;
                // Fade relative to the inherited alpha (textAlpha, removed-cell fade),
                // so the bubble does not jump at 2 s and 13 s.
                var chatBaseAlpha = context.globalAlpha;
                if (temp < 2000) {
                    context.globalAlpha = chatBaseAlpha * (temp / 2000);
                } else if (temp > 13000) {
                    temp = 15000 - temp;
                    context.globalAlpha = chatBaseAlpha * (temp / 2000);
                }
                if (width > 1 && height > 1) {
                    try {
                        if (typeof drawRender === 'undefined' ||
                            (typeof drawRender._lmPixiSuffixPaintLabel === 'function'
                                ? !drawRender._lmPixiSuffixPaintLabel(this, context, 'chat', data, ~~(this.x - width / 2), textureY, width, height)
                                : (typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                                    !drawRender._lmPixiSuffixLabel(this, context, 'chat', data, ~~(this.x - width / 2), textureY, width, height)))) {
                            context.drawImage(data, ~~(this.x - width / 2), textureY, width, height);
                        }
                    } catch (e) { }
                }
                context.globalAlpha = chatBaseAlpha;
            }
        };
        /** @this {LmCell} @param {LmCellMarkContext} context */
        this.drawMerge = function (this: LmCell, context: LmCellMarkContext): void {
            if (this.mergeCanvas && !(this.size <= 40)) {
                var mergeCanvas = this.mergeCanvas;
                mergeCanvas.setDrawing(defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, this.strokeMass, this.massStrokeSize, defaultSettings.massStrokeColor);
                mergeCanvas.setFontSize(this.massSize);
                mergeCanvas.setScale(this.scale);

                if (window.ExternalScripts && defaultmapsettings.mergeTimer && window.playerCellsId && this.isPlayerCell && !this.isVirus) {
                    if (typeof CellTimerTrigger === 'function') CellTimerTrigger();
                    if (window.playerCellsId[this.id] === undefined) {
                        window.playerCellsId[this.id] = { historyMass: [this.mass] };
                    } else {
                        var hMass = window.playerCellsId[this.id].historyMass;
                        if (!hMass) hMass = window.playerCellsId[this.id].historyMass = [];
                        hMass.unshift(this.mass);
                        if (hMass.length > 10) hMass.pop();
                    }
                    /* the whole seconds left of the merge timing state (LMexpress/engine/mergetimer.js, armed from
                     * accepted world updates; the merge rings and sound read the same deadline): null
                     * while unknown or not counting, also for a multibox unit's cells */
                    var _mtSec = window.MergeTimerController && typeof window.MergeTimerController.seconds === 'function' ? window.MergeTimerController.seconds(this) : null;
                    if (_mtSec !== null && _mtSec > 1) {
                        var customTxt = _mtSec;

                        /* the seconds as a number: the canvas text calls take its decimal string */
                        if (this.redrawMerge) {
                            mergeCanvas.setTxt(((customTxt)));
                            //this.lastMass = this.mass;
                        }
                        var data = mergeCanvas.drawTxt(((customTxt)));
                        var _dpr3 = window.LM_DPR || 1;
                        var width = ~~(data.width / (this.scale * _dpr3));
                        //console.log(data.width, this.scale, width, this.x - width / 2);
                        var height = ~~(data.height / (this.scale * _dpr3));
                        var textureY = this.margin === 0 ? ~~(this.y + height * 2) : ~~this.y - 4 * this.margin;
                        if (width > 1 && height > 1) {
                            try {
                                var mx = ~~(this.x - width / 2);
                                if (this.removed || typeof drawRender === 'undefined' ||
                                    typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                                    !drawRender._lmPixiSuffixLabel(this, context, 'merge', data, mx, textureY, width, height)) {
                                    if (!this.removed && typeof drawRender !== 'undefined' &&
                                        typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                        drawRender._lmPixiSuffixBarrier(this);
                                    }
                                    context.drawImage(data, mx, textureY, width, height);
                                }
                            } catch (e) { }
                        }
                        /* where it went, for canUseWebGLScene (_lmCellMerge) */
                        var _mgLen = 1;
                        for (var _mgV = customTxt; _mgV >= 10 && _mgLen < 12; _mgV = ~~(_mgV / 10)) _mgLen++;
                        this._lmMgW = width;
                        this._lmMgH = height;
                        this._lmMgDy = textureY - this.y;
                        this._lmMgLen = _mgLen;
                        this._lmMgS = this.size;
                        this._lmMgZ = drawRender.scale;
                        this._lmMgF = drawRender._glSkinFrame;
                    }

                }
                ///
                //window.counterCell++;
            }
        };
        /** @this {LmCell} @param {LmCellMarkContext} context */
        this.drawMass = function (this: LmCell, context: LmCellMarkContext | null | undefined): void {
            if (
                !context ||
                !this.massCanvas ||
                this.size <= 40
            ) {
                return;
            }

            var massCanvas =
                this.massCanvas;

            massCanvas.setDrawing(
                defaultSettings.massColor,
                defaultSettings.massFontFamily,
                defaultSettings.massFontWeight,
                this.strokeMass,
                this.massStrokeSize,
                defaultSettings.massStrokeColor
            );

            if (this.redrawMass) {
                massCanvas.setTxt(
                    this.massTxt
                );
            }

            /*
             * Every normal cell receives the same this.massSize from
             * setFontSize(). The mass canvas must accept that exact value.
             */
            massCanvas.setFontSize(
                this.massSize
            );

            massCanvas.setScale(
                this.scale
            );

            var data =
                massCanvas.drawTxt();

            if (!data) {
                return;
            }

            var dpr =
                window.LM_DPR ||
                1;

            /*
             * Use the scale stored on the renderer that produced this exact
             * raster instead of independently reading another value.
             */
            var rasterScale =
                massCanvas.scale > 0
                    ? massCanvas.scale
                    : 1;

            var divisor =
                rasterScale *
                dpr;

            var width =
                Math.max(
                    1,
                    Math.round(
                        data.width /
                        divisor
                    )
                );

            var height =
                Math.max(
                    1,
                    Math.round(
                        data.height /
                        divisor
                    )
                );

            var textureY =
                this.margin === 0
                    ? Math.round(
                        this.y -
                        height * 0.5
                    )
                    : Math.round(
                        this.y +
                        this.margin
                    );

            try {
                var massX = Math.round(this.x - width * 0.5);
                if (typeof drawRender === 'undefined' ||
                    (typeof drawRender._lmPixiSuffixPaintLabel === 'function'
                        ? !drawRender._lmPixiSuffixPaintLabel(this, context, 'mass', data, massX, textureY, width, height)
                        : (typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                            !drawRender._lmPixiSuffixLabel(this, context, 'mass', data, massX, textureY, width, height)))) {
                    context.drawImage(
                        data,
                        Math.round(
                            this.x -
                            width * 0.5
                        ),
                        textureY,
                        width,
                        height
                    );
                }
            } catch (
                massDrawError
            ) {
            }
        };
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
            if (cacheHit) {
                if (capture && exactHit && !this._virusCachedPathPoints) {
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
        /** @this {LmCell} @param {LmCellSpecialContext} style @param {number} y */
        this.drawSpecialSkinDancer = function (this: LmCell, style: LmCellSpecialContext, y: number): void {
            let tempcolor: LmCell['color'], node2: string, c: number;
            if (LM.gameMode !== ":party") {
                if (defaultmapsettings.videoSkins && this.targetNick && application.customSkinsMap[this.targetNick] !== "https://dkyriak.github.io/VideoFloRidaLow.mp4") {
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
        /** @this {LmCell} @param {string} imageSpecial @param {number} b @param {number} c @param {number} d
         * @param {number} e @param {LmCellSpecialContext} style @param {LmSpecialSkinPreview} [preview] */
        this.drawImageSpecialSkin = function (this: LmCell, imageSpecial: string, b: number, c: number, d: number, e: number, style: LmCellSpecialContext, preview?: LmSpecialSkinPreview): void {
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
                var originalPaint = () => {
                    paintAttempted = true;
                    try {
                        (style as LmCellMarkContext).drawImage(imgRef, b, c, d, e);
                    } catch (err) {
                        paintThrew = true;
                        throw err;
                    }
                };
                try {
                    if (!this.removed &&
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
                    if (drawRender._lmPixi && !drawRender._lmPixi.linkFail) {
                        drawRender._lmPixi.linkFail = 'B43 special paint bookkeeping failure';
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
                    //style.drawImage(iconSpecialSkinEffectsAbsolutVodka, this.x + 0.1 * y, this.y + 0.15 * y, y / 1.5, y / 1);
                    //style.drawImage(iconSpecialSkinEffectsAbsolutVodka, this.x - window.xx1 * y, this.y - window.xx2 * y, y / window.xx3, y / window.xx4;							
                    //if (!window.xx1) window.xx1 = -0.1
                    //if (!window.xx2) window.xx2= -0.15
                    //if (!window.xx3) window.xx3 = 1.5
                    //if (!window.xx4) window.xx4 = 1			
                } else if (first === "Chemistry" || second === "Chemistry") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsChemistry", this.x + 0.3 * y, this.y - 1.1 * y, y / 2, y / 2, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsChemistry, this.x + 0.3 * y, this.y - 1.1 * y, y / 2, y / 2);
                } else if (first === "Japan" || second === "Japan") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsJapan", this.x - 0.8 * y, this.y - 1 * y, y / 0.5, y / 0.5, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsJapan, this.x - 0.8 * y, this.y - 1 * y, y / 0.5, y / 0.5);
                } else if (first === "Japan2" || second === "Japan2") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsJapan2", this.x - 0.5 * y, this.y + 0.47 * y, y / 1, y / 1, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsJapan2, this.x - 0.5 * y, this.y + 0.47 * y, y / 1, y / 1);
                    /*style.drawImage(iconSpecialSkinEffectsJapan2, this.x - window.xx1 * y, this.y - window.xx2 * y, y / window.xx3, y / window.xx4);							
                        if (!window.xx1) window.xx1= 0.5
                        if (!window.xx2) window.xx2= -0.47
                        if (!window.xx3) window.xx3 = 1
                        if (!window.xx4) window.xx4 = 1							
                        */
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
                    //style.drawImage(iconSpecialSkinEffectsLegendclan, this.x - 0.95 * y, this.y - 5.3 / 4 * y, y / 0.5, y / 4);

                    /*style.drawImage(iconSpecialSkinEffectsLegendclan, this.x - window.xx1 * y, this.y - window.xx2 * y, y/window.xx3, y/window.xx4);	
                    if (!window.xx1) window.xx1 = 0.95
                    if (!window.xx2) window.xx2 = 5.3/4
                    if (!window.xx3) window.xx3 = 0.5
                    if (!window.xx4) window.xx4 = 4*/
                } else if (first === "LegendClan" || second === "LegendClan") {
                    this.drawImageSpecialSkin("iconSpecialSkinEffectsLegendclan2", this.x - 1 / 3 * y, this.y - 5.3 / 4 * y, y / 1.5, y / 6, style, preview);
                    //style.drawImage(iconSpecialSkinEffectsLegendclan2, this.x - 1 / 3 * y, this.y - 5.3 / 4 * y, y / 1.5, y / 6);
                    /*style.drawImage(iconSpecialSkinEffectsLegendclan2, this.x - window.xx5 * y, this.y - window.xx6 * y, y/window.xx7, y/window.xx8);				
                    if (!window.xx5) window.xx5 = 1/3
                    if (!window.xx6) window.xx6 = 5.3/4
                    if (!window.xx7) window.xx7 = 1.5
                    if (!window.xx8) window.xx8 = 6*/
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
                    if (preview) { preview(null, null, 0, 0, style.filter); return; }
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
                    //style.drawImage(iconSpecialSkinEffectsHappyNewYear, this.x + 0.1 * y, this.y + 0.15 * y, y / 1.5, y / 1);
                    //style.drawImage(iconSpecialSkinEffectsHappyNewYear, this.x - window.xx1 * y, this.y - window.xx2 * y, y / window.xx3, y / window.xx4;							
                    //if (!window.xx1) window.xx1 = -0.1
                    //if (!window.xx2) window.xx2= -0.15
                    //if (!window.xx3) window.xx3 = 1.5
                    //if (!window.xx4) window.xx4 = 1	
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
                         * not run it twice or pre-resolve the transition for later cells. */
                        if (window.testAnimatCells) this.lmDrawSpecialArrow('cimg2', cimg2, this.x - 2 * y, this.y - 2 * y, 4 * y, 4 * y, style, preview);
                        else preview(null, null, 0, 0, style.filter);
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
                                        try {
                                            if (!this.removed && typeof drawRender._lmPixiSuffixBarrier === 'function') {
                                                drawRender._lmPixiSuffixBarrier(this);
                                            }
                                            (style as LmCellMarkContext).drawImage(cimg5, this.x - (1.5 + 2 * ab) * y, this.y - (1.5 + 2 * ab) * y, (1.5 + 2 * ab) * 2 * y, (1.5 + 2 * ab) * 2 * y);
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
                    application.customSkinKey(lk.targetNick, lk.color, lk.skin, false, !!(lk.isPlayerCell || lk.isPlayerCellMulti));
            },
            /* draw's Canvas2D paint (a GPU-drawn cell: only what goes around its GPU body) */
            this.paint = /** @this {LmCell} @param {CanvasRenderingContext2D} style @param {boolean} [cellMoved] */ function (this: LmCell, style: CanvasRenderingContext2D, cellMoved?: boolean): void {
                style.save();
                try {
                    if (this.removed) {
                        style.globalAlpha *= 1 - this.alpha;
                    }
                    var value = style.globalAlpha;
                    var s = false;
                    var y = this.isFood ? this.size + defaultSettings.foodSize : this.size;

                    /* ── Eater scale pulse ──
                     * Brief visual size overshoot when this cell eats another (not viruses),
                     * the rule of the WebGL batch (drawRender._lmEatPulseK).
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
                        var _glBodyR = defaultmapsettings.jellyPhisycs ? this.size : y;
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


                        //26/7/2020
                        if (LM._isReplay && window.replayGreyScale) {
                            style.filter = 'grayscale(100%)';
                        } else if (LM._isReplay && window.replaySepia) {
                            style.filter = 'sepia(100%)';
                        } else if (LM._isReplay && window.replayHueRotate) {
                            style.filter = 'hue-rotate(90deg)';
                        }
                        //style.filter='grayscale(100%)';
                        //
                        /* _lmDlFb: undefined on the WebGL path, which skips this block */
                        var node: LmSkinPic | null | undefined = null, _lmSkinKey: string | null = null, _lmDlFb: boolean | undefined = false;
                        var pxSkin: LmPixiCtx2D = (style);
                        var prepared = this.removed && pxSkin._lmRemovedSkinLook ? pxSkin._lmRemovedSkinLook(this) : null;
                        if (lmSkinsShown() && !this.isEjected) {
                            if (prepared) {
                                _lmSkinKey = prepared.key;
                                node = prepared.node;
                                _lmDlFb = prepared.fallback;
                            } else {
                                var _lmOwnKey = this.lmPaintNormalSkinKey();
                                _lmSkinKey = lmWorldSkinKey(this, _lmOwnKey);
                                _lmDlFb = _lmSkinKey !== _lmOwnKey;
                                node = _lmSkinKey ? application.getCachedSkin(application.customSkinsCache, _lmSkinKey) : null;
                            }
                        }
                        var node2: string | undefined, node2IsVideo: boolean | undefined = false;
                        /* The video skin is the cell's skin from that same lookup (no name: none), the one
                         * the WebGL batch hands to this renderer for a video. The name-only map lookup
                         * here missed a video sent with the cell (Expanding Land skin URLs), so such a
                         * cell showed no video in either renderer, and it played custom video skins
                         * with Custom skins off. */
                        if (defaultmapsettings.videoSkins && _lmSkinKey) {
                            node2 = _lmSkinKey;
                            if (typeof node2 === 'string' && node2) {
                                /* cached per URL (a string cannot carry a property: defineProperty threw
                                 * for every skinned cell in every frame) */
                                var _lmVc: Map<string, boolean> = window._lmVideoUrlCache || (window._lmVideoUrlCache = new Map<string, boolean>());
                                node2IsVideo = _lmVc.get(node2);
                                if (node2IsVideo === undefined) {
                                    /* the WebGL batch's test for a video skin */
                                    node2IsVideo = /\.(mp4|webm|ogv)(?:[?#]|$)/i.test(node2);
                                    if (_lmVc.size > 2000) _lmVc.clear();
                                    _lmVc.set(node2, node2IsVideo);
                                }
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
                            var _shBlur = defaultSettings.cellShadowBlur;
                            _shBlur = _shBlur === '' || _shBlur == null ? NaN : +_shBlur;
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
                                defaultmapsettings
                                    .jellyPhisycs &&
                                !this.removed &&
                                this.points &&
                                this.points.length >=
                                    3 &&
                                /* never draw a stale perimeter */
                                this._jellyFrameId ===
                                    drawRender._jellyFrameId
                            );


                        if (
                            _useDynamicJellyPath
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
                            defaultmapsettings
                                .jellyPhisycs &&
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


                            if (
                                defaultmapsettings
                                    .showMass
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
                                                if (jsSaved && !jsRestoreOK && !jsTicket.P.linkFail) {
                                                    jsTicket.P.linkFail = 'B39C original jelly skin restore failed';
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
                                        checkVideos(node2, this.targetNick, typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(this) : undefined);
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
                            /* effects only with custom skins on, as in the WebGL renderer (skins
                             * shown by Vanilla skins alone drew them here only) */
                            if (defaultmapsettings.customSkins) {
                                this.drawSpecialSkin(style, y);
                            }
                        }
                        /* Multibox ring: over the skin, under the nick and mass.
                         * Cells drawn by WebGL get theirs in drawWebGLMultiboxRings(). */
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
                        if (_fgN) {
                            /* MB-R02: a profile skin set by the owner prevents nick-based
                             * resolution from overwriting it (matches the Canvas2D main guard). */
                            node = lmSkinsShown() && !this.isEjected && !(this._lmProfileSkin && !this.skin)
                                ? application.getCustomSkin(this.targetNick, this.color, this.skin, false, !!(this.isPlayerCell || this.isPlayerCellMulti)) : null;
                        }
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
                                if (!(defaultmapsettings.noNames || recursive && defaultmapsettings.autoHideNames || this.isPlayerCell && defaultmapsettings.hideMyName || node && !_lmDlFb && defaultmapsettings.hideTeammatesNames)) {
                                    if (this.setNick(this.targetNick)) {
                                        this.drawNick(_tc);
                                        _nickDone = true;
                                    }
                                }
                                if (!(!defaultmapsettings.showMass || recursive && defaultmapsettings.autoHideMass || this.isPlayerCell && defaultmapsettings.hideMyMass || defaultmapsettings.hideEnemiesMass && !this.isPlayerCell && !this.isVirus)) {
                                    if (this.setMass(this.size)) {

                                        this.drawMass(_tc);
                                        if (window.ExternalScripts && window.legendmod5.mergeTimer) {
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
                        var _mergeOn = !!(window.ExternalScripts && window.legendmod5.mergeTimer) && !drawRender._lmGlMerged(this);
                        /* the GL text pass drew the bubble (_lmGlMarks) */
                        if (_glMk) _chatCe = null;
                        /* MB-R02: a profile skin set by the owner prevents nick-based
                         * resolution from overwriting it (matches the Canvas2D main guard). */
                        var _lab = _mergeOn && !cellMoved ? this.lmLabels(y,
                            (defaultmapsettings.hideTeammatesNames && lmSkinsShown() && !this.isEjected && !(this._lmProfileSkin && !this.skin))
                                ? application.getCustomSkin(this.targetNick, this.color, this.skin, false, !!(this.isPlayerCell || this.isPlayerCellMulti)) : null) : 0;
                        if (!(_lab & 1)) _mergeOn = false;
                        if (_chatCe || _mergeOn) {
                            this.setDrawing();
                            this.setDrawingScale();
                            var _glNick = !!(_lab & 2) && this.setNick(this.targetNick);
                            if (_glNick) this.layoutNick();
                            if (_mergeOn) _mergeOn = this.setMass(this.size);
                            var _fg2 = drawRender._lmFgFor(style), _c2 = _fg2 || style;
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
                        finally { style.restore(); }
                    }
                }
            }
    }).call(ogarbasicassembly.prototype);
    window.legendmod1 = ogarbasicassembly as LmCellConstructor;
    /* spect.js keeps the same indexed lists (cells, viruses, foodMulti, playerCellsMulti) */
    window.lmCellIdx = { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter };


    /* an integer only (master.getClientVersion removes anything else): it goes into the handshake */
    if (/^\d{1,9}$/.test(localStorage.getItem("ogarioProtocolVersion") || '')) {
        //console.log('ProtocolVersion changed to,' + localStorage.getItem("ogarioProtocolVersion"))
        master.protocolVersion = Number(localStorage.getItem("ogarioProtocolVersion"));
    }

})();
window._lmCore_cell_model = true;
