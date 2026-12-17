// @ts-check
/* cell-labels.js — The labels of a cell: the label canvas renderer irenderfromagario (its text cache)
 * and the nick, mass, merge timer, chat and badge labels (setMass .. drawMass on the prototype).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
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
    /* #262: the speaker drawn before the text with this many sound waves (1-3; 0: none), a chat line only */
    icon: number;
    /* what the last complete raster drew (drawTxt): its device pixel ratio, its text, its
     * baseline mode (custom: the merge timer / chat line baseline) and the font revision
     * (window._lmFontRev) it was drawn at; undefined until the first */
    _lmRasterDpr?: number; _lmRasterValue?: string; _lmRasterCustom?: boolean; _lmRasterRev?: number;
    setTxt(ogariosettxtsetter: LmLabelText): void;
    setIcon(waves: number): void;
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
            this.icon = 0,
            this.setIcon = /** @this {irenderfromagario} @param {number} waves */ function (this: irenderfromagario, waves: number): void {
                var n = waves === 1 || waves === 2 || waves === 3 ? waves : 0;
                if (this.icon !== n) {
                    this.icon = n;
                    this.redraw = true;
                }
            },
            this.setTxt =/** @this {irenderfromagario} @param {LmLabelText} ogariosettxtsetter */ function (this: irenderfromagario, ogariosettxtsetter: LmLabelText): void {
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
                    this.measuredWidth = typeof customTxt === 'string' && customTxt.includes('\n')
                    ? Math.max(...customTxt.split('\n').map(line => this.txtCtx!.measureText(line).width))
                    : this.txtCtx!.measureText(customTxt).width,
                    this.remeasure = false),
                    ~~(this.fontSize / 10 * this.measuredWidth) + 2 * this.strokeWidth;
            },
            //
            this.drawTxt = /** @this {irenderfromagario} @param {LmLabelText} [customTxt] @returns {LmTxtCanvas} */ function (this: irenderfromagario, customTxt?: LmLabelText): LmTxtCanvas {
                var _dpr = window.LM_DPR || 1, _rev = window._lmFontRev || 0;
                this.createCanvas();
                /* fonts finished loading since the raster was drawn (#74 PX-70, window._lmFontRev): it
                 * may show a fallback font, so it is measured and painted again */
                if (this._lmRasterRev !== undefined && this._lmRasterRev !== _rev) this.redraw = this.remeasure = true;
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
                /* #262: the speaker's slot before the text, the same width for 1-3 waves (the text never moves) */
                var ic = this.icon || 0, slot = ic ? Math.ceil(this.fontSize * 1.5) : 0;
                cv.width = (w + slot) * _dpr;
                var rows = custom && typeof customTxt === 'string' && value.includes('\n') ? value.split('\n') : null;
                var rowHeight = this.fontSize + this.margin * 2;
                cv.height = rowHeight * (rows ? rows.length : 1) * _dpr;
                ctx.scale(_dpr, _dpr);
                ctx.font = this.font;
                ctx.globalAlpha = 1;
                ctx.lineWidth = this.strokeWidth;
                ctx.strokeStyle = this.strokeColor;
                ctx.fillStyle = this.color;
                var y = custom ? ~~(this.fontSize - this.margin * 0.5) : ~~(this.fontSize + this.margin * 0.5);
                if (rows) {
                    for (var ri = 0; ri < rows.length; ri++) {
                        var rowText = rows[ri]!, rx = slot + (w - ctx.measureText(rowText).width) / 2;
                        if (this.stroke) ctx.strokeText(rowText, rx, y + ri * rowHeight);
                        ctx.fillText(rowText, rx, y + ri * rowHeight);
                    }
                } else if (value) {
                    if (this.stroke) ctx.strokeText(value, this.strokeWidth + slot, y);
                    ctx.fillText(value, this.strokeWidth + slot, y);
                }
                if (ic) {
                    /* the speaker (a box and a cone) and its waves: vector paths in the text's colour and stroke,
                     * after the text so its stroke keeps its joins */
                    var s = this.fontSize, x0 = this.strokeWidth, cy = rowHeight * (rows ? rows.length : 1) / 2;
                    ctx.lineJoin = 'round';
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(x0, cy - 0.17 * s);
                    ctx.lineTo(x0 + 0.25 * s, cy - 0.17 * s);
                    ctx.lineTo(x0 + 0.55 * s, cy - 0.4 * s);
                    ctx.lineTo(x0 + 0.55 * s, cy + 0.4 * s);
                    ctx.lineTo(x0 + 0.25 * s, cy + 0.17 * s);
                    ctx.lineTo(x0, cy + 0.17 * s);
                    ctx.closePath();
                    if (this.stroke) ctx.stroke();
                    ctx.fill();
                    for (var wi = 1; wi <= ic; wi++) {
                        ctx.beginPath();
                        ctx.arc(x0 + 0.55 * s, cy, 0.24 * s * wi, -0.85, 0.85);
                        if (this.stroke) {
                            ctx.lineWidth = 0.1 * s + 2 * this.strokeWidth;
                            ctx.strokeStyle = this.strokeColor;
                            ctx.stroke();
                        }
                        ctx.lineWidth = 0.1 * s;
                        ctx.strokeStyle = this.color;
                        ctx.stroke();
                    }
                }
                /* published only after a complete raster: a new picture, so the WebGL copy of a chat
                 * bubble is made again (_lmGlMarkQuad) */
                cv._lmDrawn = (cv._lmDrawn || 0) + 1;
                /* text only (no picture drawn into it): it cannot be tainted, so it is marked clean for
                 * this revision, as the Pixi text rasters are (render-pixi-fx.ts). Unmarked, the Pixi
                 * stand-in's drawImage (_lmMkClean) probed each new revision with a 1x1 getImageData, a
                 * GPU readback of about 6 ms: a cell on the 2D route (an accessory turned by Accessory
                 * physics, #208 ACC-R04) whose mass changed probed its mass label in every frame (500
                 * bodies in a crowd: 7 fps against 53 with the setting off) */
                cv._lmCl = true;
                cv._lmClV = cv._lmDrawn;
                cv._lmClU = '';
                cv._lmClW = cv.width;
                cv._lmClH = cv.height;
                this._lmRasterDpr = _dpr;
                this._lmRasterRev = _rev;
                this._lmRasterValue = value;
                this._lmRasterCustom = custom;
                this.redraw = false;
                return cv as LmTxtCanvas;
            };
    }

/* #275 Virus mass display (virMassType: 0 Off, 1 Full mass, 2 Virus shots / Mothercell feeds,
 * 3 Simple fill ring): the one policy both label owners (Cell.setMass here, the Pixi label pass of
 * render-pixi-label-atlas) and the Canvas fill ring of cell-model use. Primitive in, primitive out:
 * nothing is made per cell or frame. cell.mass keeps the raw mass; only the text shown changes.
 *
 * Ordinary virus (unchanged since the original Virus Shots): base 100 mass, it splits at 200, one
 * ejected blob adds 14 (practice-sim EJECT_MASS; 100 + 7 x 14 = 198, the 7 shots of a fresh virus), so
 * it shows the shots left, trunc((200 - mass) / 14), and 0 from 200 on (never its raw mass).
 * Mothercell: it grows when fed and never splits, so it counts UP: round((mass - 222) / 14), never below
 * 0. 222 (radius 149) is the smallest heavy spiked mass seen on official Experimental (#275 report:
 * 222, 223, 225) and the first whole mass above the 220 colour threshold; 14 is the mass of one ejected
 * blob as above. The repository has no measured Experimental mothercell base or per-feed gain, so this
 * is a feed-EQUIVALENT estimate of the mass it holds above its base: food it spawns, growth seen before
 * the cell came into view or another server's rules move it, and it is not a lifetime count. */
var LM_VIRUS_SPLIT_MASS = 200, LM_VIRUS_FEED_MASS = 14;
var LM_MOTHER_BASE_MASS = 222, LM_MOTHER_FEED_MASS = 14;
/* the setting's mode: virMassType, or for a settings object from before it the old switch virMassShots
 * (true: the shots, false: the mass) */
function lmVirusMassMode(legacyShots: boolean): number {
    var t: unknown = defaultmapsettings.virMassType;
    return typeof t === 'number' ? t : (legacyShots ? 2 : 1);
}
/* a virus shows a number in this mode (Full mass, shots / feeds); Off and Simple fill ring show none */
function lmVirusTextShown(mode: number): boolean {
    return mode === 1 || mode === 2;
}
/* the existing normal / mother split by mass with its 201-220 hysteresis (a visual estimate, not a
 * species the protocol reports): at most 200 normal, above 220 mother, in between as it was (a
 * virus first seen in between is normal). Sets the virus's colours from the class's current theme
 * colours on every call (inside the band too, so a theme edit applies at once: #276 A2-GFX-04) and
 * returns the class. */
function lmVirusMother(cell: ogarbasicassembly, mass: number): boolean {
    if (mass <= LM_VIRUS_SPLIT_MASS) cell._lmMotherVirus = false;
    else if (mass > 220) cell._lmMotherVirus = true;
    var mother = cell._lmMotherVirus === true;
    cell.virusColor = mother ? defaultSettings.mVirusColor : defaultSettings.virusColor;
    cell.virusStroke = mother ? defaultSettings.mVirusStrokeColor : defaultSettings.virusStrokeColor;
    return mother;
}
/* the number a virus of this raw mass and class shows in this mode; -1: none */
function lmVirusLabel(mode: number, mass: number, mother: boolean): number {
    if (mode === 1) return mass;
    if (mode !== 2) return -1;
    if (mother) return Math.max(0, Math.round((mass - LM_MOTHER_BASE_MASS) / LM_MOTHER_FEED_MASS));
    return mass < LM_VIRUS_SPLIT_MASS ? ~~((LM_VIRUS_SPLIT_MASS - mass) / LM_VIRUS_FEED_MASS) : 0;
}
/* Simple fill ring: the radius of the fill inside a virus of this drawn size (0: none). A normal virus
 * fills as before, 3 x (size - 100) (from 100 mass to about 200-220), at most its body; a mothercell's
 * fill is f / (f + 3) of its body for f feed equivalents (one feed a quarter, three half): it grows with
 * every feed and never reaches the body, as there is no split target to fill up to. */
function lmVirusFill(size: number, mass: number, mother: boolean): number {
    if (!(size > 2)) return 0;
    if (mother) {
        var feeds = (mass - LM_MOTHER_BASE_MASS) / LM_MOTHER_FEED_MASS;
        return feeds > 0 ? (size - 2) * feeds / (feeds + 3) : 0;
    }
    return size > 100 ? Math.min(size - 2, 3 * (size - 100)) : 0;
}

(function () {
    var LM = window.legendmod;
    var application = window.application;
    var drawRender = window.drawRender;
    /* the Pixi label painters as the chat, merge and mass labels call them: their context may also be
     * the GL mark context (LmMarkCtx), which is never a slot's context, so the painters refuse it
     * (false) and the label is drawn on that context itself */
    interface LmCellLabelPainter {
        _lmPixiSuffixPaintLabel(cell: LmCell, style: LmCellMarkContext, kind: 'mass' | 'merge' | 'chat', img: LmFxPicture, x: number, y: number, w: number, h: number): boolean;
        _lmPixiSuffixLabel(cell: LmCell, style: LmCellMarkContext, kind: 'mass' | 'merge' | 'chat', img: LmFxPicture, x: number, y: number, w: number, h: number): boolean;
    }
    var labelPainter: LmCellLabelPainter = drawRender;
    /* a line of drawRender._chatLookup (application.chatHistory / commandHistory: LmChatLine) with a text */
    function lmBubbleLine(ce: { time: number; [key: string]: unknown } | undefined): ce is { time: number; message: string; [key: string]: unknown } {
        return !!ce && typeof ce['message'] === 'string' && ce['message'] !== '';
    }
    (/** @this {LmCell} */ function (this: LmCell) {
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
            if (!this.mergeCanvas && window.MergeTimerController && window.MergeTimerController.secondsOn()) {
                this.mergeCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): LmCellLabelRenderer })();
            }
            if (!this.chatCanvas) {
                this.chatCanvas = new (irenderfromagario as typeof irenderfromagario & { new(): LmCellLabelRenderer })();
            }

            this.mass = ~~(mass * mass / 100);
            var _lmMuCfg = +defaultmapsettings.massUpdateInterval || 0;
            var _lmMuMs = typeof lmMassDisplayInterval === 'function' ? lmMassDisplayInterval(_lmMuCfg, !!this.isVirus) : (_lmMuCfg > 0 ? _lmMuCfg : (this.isVirus ? 0 : 150));
            /* a mass drawn before a wall clock set back (a negative time since) is due: it froze until the clock caught up */
            var _lmMuAge = Date.now() - this._lmMassAt;
            var _lmMuDue = !(_lmMuMs > 0 && this._lmMassAt > 0 && _lmMuAge >= 0 && _lmMuAge < _lmMuMs);
            this.redrawMass = _lmMuDue;
            /* the number shown: the mass, or a virus's shots left (Virus Shots) */
            var shownMass = this.mass;
            if (this.isVirus) {
                /* this.mass stays the raw mass (#266 FX-RENDER-19): the shots / feeds counter is
                 * only the text shown (massTxt below), so no reader converts it twice (#275 lmVirusLabel) */
                var rawVirusMass = this.mass;
                var virusLabel = lmVirusLabel(lmVirusMassMode(this.virMassShots), rawVirusMass, lmVirusMother(this, rawVirusMass));
                var virusShown = virusLabel < 0 ? rawVirusMass : virusLabel;
                // setMass runs every frame with the
                // interpolated size, so play at most once per 300 ms per virus.
                if (defaultmapsettings.virusSound && this._virusSoundMass && rawVirusMass < this._virusSoundMass) {
                    var virusSoundNow = Date.now();
                    if (!this._virusSoundAt || virusSoundNow - this._virusSoundAt > 300) {
                        this._virusSoundAt = virusSoundNow;
                        var _vShotRid = typeof lmRawCellId === 'function' ? lmRawCellId(this.id) : (Number(this.id) % 4294967296);
                        void application.playSound(application.virusSoundurl, this.x, this.y, { family: 'virusPop', priority: 85, cooldownMs: 300, dedupKey: 'vir:' + _vShotRid });
                    }
                }
                if (defaultmapsettings.virusFeedSound && this._virusSoundMass && rawVirusMass > this._virusSoundMass) {
                    var _vfNow = Date.now();
                    if (!this._virusFeedSoundAt || _vfNow - this._virusFeedSoundAt > 300) {
                        this._virusFeedSoundAt = _vfNow;
                        if (typeof application.playVirusFeedSound === 'function') void application.playVirusFeedSound(this.x, this.y, this.id);
                    }
                }
                this._virusSoundMass = rawVirusMass;
                shownMass = virusShown;
            }
            this.massTxt = shownMass.toString();

            /* HUD helpers: Mass format auto and relative enemy mass (LMexpress/modules/hudhelpers.js);
             * the ratio changes with your own mass, so redraw whenever the text changes. Exact and
             * 12.3k (Mass format 1 / 2) are the cell's own text below: shortMass follows Mass format. */
            if (!this.isVirus && (defaultmapsettings.massFormat === 3 || defaultmapsettings.hudRelativeMass) && window.LMHudHelpers) {
                this.massTxt = window.LMHudHelpers.massText(this.mass, this);
                return true;
            }
            if (this.shortMass && shownMass >= 1000) {
                this.kMass = Math.round(shownMass / 100) / 10;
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
            /* Continuous scaling for consistent label geometry. */
            this.rescale = this.scale !== scale;
            if (this.rescale) {
                this.scale = scale;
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
            var nickW = ~~(nickImg.width / (this.scale * _dpr));
            var nickH = ~~(nickImg.height / (this.scale * _dpr));
            if (defaultmapsettings.fitLongNames && this.size > 0 && nickW > 0 && nickH > 0) {
                var maxNickW = this.size * 2 * 1.5;
                if (nickW > maxNickW) {
                    var nickFit = maxNickW / nickW;
                    nickW = Math.max(1, ~~(nickW * nickFit));
                    nickH = Math.max(1, ~~(nickH * nickFit));
                } else if (nickW < nickH) {
                    var nickBoost = Math.min(maxNickW / nickW, nickH / nickW);
                    nickW = Math.max(1, ~~(nickW * nickBoost));
                    nickH = Math.max(1, ~~(nickH * nickBoost));
                }
            }
            this._lmNickW = nickW;
            this._lmNickH = nickH;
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
         * Shared with the WebGL cells so the merge timer shows on exactly the same cells in
         * both renderers. */
        /** @this {LmCell} @param {number} y @returns {number} */
        this.lmLabels = function (this: LmCell, y: number): number {
            var ms = defaultmapsettings;
            if (this.isFood || this.isEjected || this._lmDrawNoText || (ms.noNames && !ms.showMass)) return 0;
            var hide = false;
            /* the main copy drawn for a unit's hidden own cell (_lmOwnProxy) labels as that own cell */
            var own = (this._lmOwnProxy || this).isPlayerCell;
            if (!own && !this.isVirus && (hide = application.setAutoHideCellInfo(y)) && ms.autoHideNames && ms.autoHideMass) return 0;
            var f = 0;
            if (!this.isVirus && this.targetNick && !(ms.noNames || hide && ms.autoHideNames || own && ms.hideMyName || this.lmTeamNickHidden())) f = 2;
            if (!(!ms.showMass || !(y > 40) || hide && ms.autoHideMass || own && ms.hideMyMass || ms.hideEnemiesMass && !own && !this.isVirus ||
                (this.isVirus && typeof lmVirusTextShown === 'function' && typeof lmVirusMassMode === 'function' && !lmVirusTextShown(lmVirusMassMode(ms.virMassShots))))) f |= 1;
            return f;
        };
        /* #270 VIS-04: whether "Hide teammates names" hides this cell's nick: another player's cell whose
         * nick is on the team list (window._lmTeammateNickSet, the teammate check of the teammate
         * indicator and the cell colours), never an own or unit cell, whatever skin it is drawn with
         * (its own, a Dying Light or camera one, or none). One rule for the Canvas2D text, the PixiJS
         * labels and the merge timer: it used to hide the nick of any cell with a custom skin. */
        /** @this {LmCell} @returns {boolean} */
        this.lmTeamNickHidden = function (this: LmCell): boolean {
            if (!defaultmapsettings.hideTeammatesNames || this.isEjected || this.isVirus || this.isFood || !this.targetNick) return false;
            var me = this._lmOwnProxy || this;
            if (me.isPlayerCell || me.isPlayerCellMulti) return false;
            var mates = window._lmTeammateNickSet;
            return !!mates && mates.has(this.targetNick);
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
            /* #257 FB-R08: a cell with an account is a friend while the current friends list (LM.fbOnline,
             * the indexed _lmFbFriend lookup: one Map get) has its account, not while the fbID the last
             * identity update cached says so: a list that dropped him took the badge away only at his
             * next identity update, and a list that came after it showed it only then. */
            var fr = this.accID && LM.fbOnline && LM.fbOnline.length ? _lmFbFriend(LM.fbOnline, this.accID) : undefined;
            var fid = fr ? fr['fbId'] : undefined;
            if (typeof fid === 'string' && fid !== '') {
                /* the picture's key kept per id: no new string per cell and frame */
                if (this._lmFbIdKey !== fid) {
                    this._lmFbIdKey = fid;
                    this._lmFbIdUrl = "https://graph.facebook.com/" + fid + "/picture?type=square&width=720&height=720";
                }
                key = this._lmFbIdUrl;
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
            var cache = app.customSkinsCache;
            /* the key the picture is cached under (loadSkin's alias for another spelling of it, #74
             * PX-SKIN-VARIANT-DEMAND C) */
            var ck = typeof app._lmSkinCacheKey === 'function' ? app._lmSkinCacheKey(key) : key;
            var img = cache[ck + "_cached4"];
            if (!img) {
                /* the cheap checks first: this runs per frame */
                if (app._pendingSkinLoads && app._pendingSkinLoads.has(ck)) return null;
                var srcPic = cache[ck];
                if (srcPic && !srcPic._failed) {
                    /* the picture is loaded (as a cell skin, say) without its badge canvas: made from
                     * it, no download (#74 PX-SKIN-VARIANT-DEMAND B) */
                    if (typeof app._lmSkinVariantAsk === 'function') app._lmSkinVariantAsk(ck, 'badge');
                    return null;
                }
                /* FB-1: the skin cache trim drops a badge picture like any unused skin, and the packet that
                 * named it is not sent again: loaded again here. A picture that failed is asked again at
                 * most every 5 s (loadSkin keeps its growing cooldown), not never (#74 PX-SKIN-VARIANT-DEMAND C) */
                if (app._failedSkinURLs && app._failedSkinURLs[ck]) {
                    var retry = app._lmFbRetryAt || (app._lmFbRetryAt = new Map<string, number>());
                    var now = Date.now(), last = retry.get(ck);
                    if (last === undefined || now - last < 0) {
                        if (retry.size >= 500) retry.clear();
                        retry.set(ck, now);
                        return null;
                    }
                    if (now - last < 5000) return null;
                    retry.set(ck, now);
                }
                app.loadSkin(cache, key, "fbSkin");
                return null;
            }
            if (img._failed || !((img.naturalWidth!) > 0 || img.width > 0)) return null;
            /* a badge canvas made at another graphics size is made again (#74 PX-SKIN-VARIANT-DEMAND A:
             * its variant's quality revision, _lmSkinRedepth) */
            if (img._lmVariant && typeof app._lmSkinRedepth === 'function') app._lmSkinRedepth(ck, /** @type {LmAppSkinCanvas} */ ((img) as LmAppSkinCanvas));
            /* drawn: in use for the cache trim (_lmTrimSkinCache), as getCachedSkin does for skins */
            app._lmTouchSkin(ck);
            return img;
        };
        /* The live chat line this cell shows as a bubble, or null. Only showChat (and
         * showChatMyOwn, applied when the lookup is built) decide it, not the nick or mass
         * labels. Keyed by targetNick: this.nick is only refreshed where a nick is laid out.
         * Removed cells drawn without text (_lmDrawNoText) show none. */
        /** @this {LmCell} */
        this.lmChatLine = function (this: LmCell): LmChatBubbleLine | null {
            if (!defaultmapsettings.showChat || defaultmapsettings.disableChat ||
                (typeof lmWorldChatSuppressed === 'function' && lmWorldChatSuppressed())) return null;
            var map = drawRender._chatLookup;
            if (!map || !map.size || this._lmDrawNoText || !(this.size > 40) || !this.targetNick) return null;
            var anchors = drawRender._chatAnchors;
            if (anchors && anchors.has(this.targetNick) && anchors.get(this.targetNick) !== this) return null;
            var ce = map.get(this.targetNick);
            if (!lmBubbleLine(ce)) return null;
            var age = LM.time - ce.time;
            return age >= 0 && (ce['voiceActivity'] === true || age < 15000) ? ce : null;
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
                /* Already prepared at receipt; old histories keep their original text. #262: a speaker
                 * (voiceLevel 1-3 waves) goes before the text on the same line; a speaker alone has no text. */
                var waves = _ce.voiceLevel || 0;
                var customTxt = _ce.voiceActivity && waves ? '' : _ce.cellText || _ce.message;
                var temp = LM.time - _ce.time;
                var chatCanvas = this.chatCanvas;
                chatCanvas.setDrawing(_ce.voiceActivity ? '#8ee6a5' : _ce.urgent ? '#ffdb78' : defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, this.strokeMass, this.massStrokeSize, defaultSettings.massStrokeColor);
                chatCanvas.setFontSize(this.massSize / 2);
                chatCanvas.setScale(this.scale);
                chatCanvas.setIcon(waves);
                if (this.redrawChat || !customTxt) {
                    chatCanvas.setTxt(customTxt);
                }
                var data = chatCanvas.drawTxt(customTxt);
                var _dpr2 = window.LM_DPR || 1;
                var width = ~~(data.width / (this.scale * _dpr2));
                var height = ~~(data.height / (this.scale * _dpr2));
                /* Keep the original nickname-relative anchor. Cap the displayed width
                 * proportionally rather than stretching text or covering neighbouring cells. */
                var maxChatW = Math.max(1, this.size * 2);
                var maxChatH = this.margin > 0 ? this.margin * 3 : this.size;
                var chatFit = Math.min(1, maxChatW / Math.max(1, width), maxChatH / Math.max(1, height));
                if (chatFit < 1) {
                    height = Math.max(1, Math.floor(height * chatFit));
                    width = Math.max(1, Math.floor(width * chatFit));
                }
                var textureY = this.margin === 0 ? ~~(this.y + height * 1 / 2) : ~~this.y - 4 * this.margin;
                /* where it went, for canUseWebGLScene (it keeps WebGL only while no later cell covers it) */
                this._lmChatAt = _ce.time;
                this._lmChatIc = waves > 0;
                this._lmChatW = width;
                this._lmChatH = height;
                this._lmChatDy = textureY - this.y;
                // Fade relative to the inherited alpha (textAlpha, removed-cell fade),
                // so the bubble does not jump at 2 s and 13 s.
                var chatBaseAlpha = context.globalAlpha;
                var fadeIn = _ce.command ? 150 : 2000;
                if (!_ce.voiceActivity && !_ce.typingActivity && temp < fadeIn) {
                    context.globalAlpha = chatBaseAlpha * (temp / fadeIn);
                } else if (!_ce.voiceActivity && !_ce.typingActivity && temp > 13000) {
                    temp = 15000 - temp;
                    context.globalAlpha = chatBaseAlpha * (temp / 2000);
                }
                if (width > 1 && height > 1) {
                    try {
                        if (typeof drawRender === 'undefined' ||
                            (typeof drawRender._lmPixiSuffixPaintLabel === 'function'
                                ? !labelPainter._lmPixiSuffixPaintLabel(this, context, 'chat', data, ~~(this.x - width / 2), textureY, width, height)
                                : (typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                                    !labelPainter._lmPixiSuffixLabel(this, context, 'chat', data, ~~(this.x - width / 2), textureY, width, height)))) {
                            context.drawImage(data, ~~(this.x - width / 2), textureY, width, height);
                        }
                    } catch (e) { }
                }
                context.globalAlpha = chatBaseAlpha;
            }
        };
        var _lmMergePool: Map<string, LmTxtCanvas> | null = null;
        /** @this {LmCell} @param {LmCellMarkContext} context */
        this.drawMerge = function (this: LmCell, context: LmCellMarkContext): void {
            if (!this.mergeCanvas || this.size <= 40) return;
            var _mtC = window.MergeTimerController;
            if (!_mtC || !_mtC.secondsOn() || !this.isPlayerCell || this.isVirus) return;
            if (typeof CellTimerTrigger === 'function') CellTimerTrigger();
            /* (window.playerCellsId and its historyMass: written by mergetimer.js only,
             * once per accepted update, #266 FX-RENDER-24) */
            /* the whole seconds left of the merge timing state (LMexpress/engine/mergetimer.js, armed from
             * accepted world updates; the merge rings and sound read the same deadline): null
             * while unknown or not counting, also for a multibox unit's cells */
            var _mtSec = typeof _mtC.seconds === 'function' ? _mtC.seconds(this) : null;
            if (_mtSec === null || _mtSec <= 1) return;

            var customTxt = _mtSec;
            var _dpr3 = window.LM_DPR || 1, _rev = window._lmFontRev || 0;
            var _mc = defaultSettings.massColor, _mff = defaultSettings.massFontFamily, _mfw = defaultSettings.massFontWeight;
            var _ms = this.strokeMass, _mss = this.massStrokeSize, _msc = defaultSettings.massStrokeColor;
            var _fs = this.massSize >= 1 ? this.massSize : 1;
            var mKey = _rev + '|' + _dpr3 + '|' + _fs + '|' + (_ms ? 1 : 0) + '|' + _mss + '|' + _mc + '|' + _msc + '|' + _mfw + '|' + _mff + '|' + customTxt;
            if (!_lmMergePool) _lmMergePool = new Map();
            var data = _lmMergePool.get(mKey);
            if (data) {
                _lmMergePool.delete(mKey);
                _lmMergePool.set(mKey, data);
            } else {
                var r = new (irenderfromagario as unknown as new () => irenderfromagario)();
                r.setDrawing(_mc, _mff, _mfw, _ms, _mss, _msc);
                r.setFontSize(_fs);
                r.setScale(this.scale);
                if (this.redrawMerge) r.setTxt(customTxt);
                data = r.drawTxt(customTxt);
                if (_lmMergePool.size >= 32) {
                    var oldest = _lmMergePool.keys().next().value;
                    if (oldest !== undefined) _lmMergePool.delete(oldest);
                }
                _lmMergePool.set(mKey, data);
            }
            var width = ~~(data.width / (this.scale * _dpr3));
            //console.log(data.width, this.scale, width, this.x - width / 2);
            var height = ~~(data.height / (this.scale * _dpr3));
            var textureY = this.margin === 0 ? ~~(this.y + height * 2) : ~~this.y - 4 * this.margin;
            if (width > 1 && height > 1) {
                try {
                    var mx = ~~(this.x - width / 2);
                    if (this.removed || typeof drawRender === 'undefined' ||
                        typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                        !labelPainter._lmPixiSuffixLabel(this, context, 'merge', data, mx, textureY, width, height)) {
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
            this._lmMgF = drawRender._lmGlAge;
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
            if (this.redrawMass) this._lmMassAt = Date.now();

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
                        ? !labelPainter._lmPixiSuffixPaintLabel(this, context, 'mass', data, massX, textureY, width, height)
                        : (typeof drawRender._lmPixiSuffixLabel !== 'function' ||
                            !labelPainter._lmPixiSuffixLabel(this, context, 'mass', data, massX, textureY, width, height)))) {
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
    }).call(ogarbasicassembly.prototype);
})();

window._lmCore_cell_labels = true;
