/* Opponent colours and split range rings are judged against this frame's view: the world frame
 * step (core/world/frame-step.js lmWorldFrameStep, which renderFrame calls once a frame before it
 * draws) computes the view box (LM.camMin/Max) right after the camera moves and before
 * compareCells, which culls the cells by it. The real code runs in a vm: lmWorldFrameStep,
 * lmWorldChatLookup, the start of renderFrame (to its return without a 2D context) and
 * LM.compareCells from ogario/ogario.v4.js; also the profiler's phase timing of the step.
 * node developers/tests/viewbounds.js   (LM_SRC=<ogario.v4.js> runs it on another copy) */
'use strict';
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { needBlock } = testHelpers;

const src = _lmReadSource(process.env.LM_SRC || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (info ? '  (' + info + ')' : '')); if (!c) fail++; };

/* from a marker to the brace that closes its first block (skips strings and comments) */
const block = (from: string): string => needBlock(src, from, 'ogario.v4.js');

interface ViewCell {
    id?: number; x: number; y: number; size: number;
    targetX?: number; targetY?: number; isPlayerCell?: boolean; oppColor?: string | null;
    nick?: string; targetNick?: string; redrawed?: number; lmChatLine?: () => string | null;
    _lmNickW?: number | undefined; _lmNickT?: string | undefined; _lmNickR?: number | undefined; _lmNickS?: number | undefined; _lmNickQ?: number | undefined;
    setDrawing?: () => void; setDrawingScale?: () => void; setNick?: (nick: string) => void; layoutNick?: () => void;
    moveCell?: () => void;
}
interface ViewChatLine { nick: string; message: string; time: number }
/* the profiler as the world frame step uses it: the real recordPhase / recordStep / _recordMetric / _push */
interface ViewProfiler {
    isEnabled(): boolean;
    phases: Record<string, number>;
    stats: { stepMs: number; stepAvgMs: string; stepMinMs: number; stepMaxMs: number };
    _history: { step: { buf: Float64Array; head: number; n: number } };
    recordPhase(name: string, start: number): number;
    recordStep(ms: number): void;
}
interface ViewCtx {
    console: Console; Math: Math; Number: NumberConstructor; Infinity: number; NaN: number;
    window?: ViewCtx;
    LM?: {
        play: boolean; playerCells: ViewCell[]; cells: ViewCell[];
        playerMaxMass: number; playerMinMass: number; selectBiggestCell: boolean;
        camMinX: number; camMaxX: number; camMinY: number; camMaxY: number;
        srvViewMinX: number; srvViewMaxX: number; srvViewMinY: number; srvViewMaxY: number;
        mapMinX?: number; mapMinY?: number; mapMaxX?: number; mapMaxY?: number;
        biggerSTECellsCache: ViewCell[]; biggerTSTECellsCache: ViewCell[];
        getCursorPosition(): void; sortCells(): void;
        time?: number; gameMode?: string;
    };
    frame?: () => void;
    performance?: { now(): number };
    LMEvents?: { _has(name: string): boolean; emit(name: string, data: unknown): void };
    clientProfiler?: ViewProfiler;
    lmWorldFrameStep?: (this: unknown, now: number, cells: ViewCell[], view: unknown, nick: string | null, frameAt?: number) => void;
    stepRenderer?: { renderFrame(): void; renderStarted?: number };
    makeProfiler?: () => ViewProfiler;
    fullSpectator?: boolean;
    multiboxPlayerEnabled?: boolean;
    defaultmapsettings?: { noNames?: boolean; autoHideNames?: boolean; videoSkins?: boolean; videoSkinsMusic2?: boolean; optimizedNames?: boolean; namesStroke?: boolean; showMass?: boolean; tripleSplitRange?: boolean };
    defaultSettings?: { namesScale?: number; namesColor?: string; namesFontFamily?: string; namesFontWeight?: number; namesStrokeColor?: string; massScale?: number; strokeScale?: number; virMassScale?: number };
    application?: {
        top5?: Array<{ nick: string; mass: number }>;
        chatHistory?: ViewChatLine[]; commandHistory?: ViewChatLine[]; lastSentNick?: string | null;
    };
    document?: {
        createElement(): { width: number; height: number; getContext(): Record<string, unknown> };
        getElementById?: (id: string) => { value: string } | null;
    } | undefined;
    ogario?: { viewScale: number };
    LM_DPR?: number;
    lmCellText?: (this: ViewCell) => void;
    SpecialEffectPlayers?: Record<string, string> | unknown[] | undefined;
    testAnimatCells?: boolean | undefined;
}

const g: ViewCtx = { console, Math, Number, Infinity, NaN };
g.window = g;
vm.createContext(g);
vm.runInContext([
    'var defaultmapsettings = { oppColors: true, oppRings: true, splitRange: true, tripleSplitRange: false, dominationRate: 1.33, dominatedRate: 0.75 };',
    'var defaultSettings = { enemyBSTEDColor: "bsted", enemyBSTEColor: "bste", enemyBColor: "b", enemySColor: "s", enemySSTEColor: "sste", enemySSTEDColor: "ssted" };',
    'var ogarcopythelb = { color: "own" };',
    'function getActiveSpect() { return null; }',
    /* the multibox hide step of the frame (no other connection here; fullmaplifecycle.js tests it) */
    'function lmMbFrameHide() { }',
    /* Dying Light on / off for the frame (overlayfx.js tests it) */
    'function lmDlSync() { return false; }',
    'var _lmDlThr = false, _lmDlThreat = { t: 0, unit: 0, level: 0, valid: false };',
    'var LM = {', block('        compareCells() {'), '};',
    'var legendmod = LM; window.legendmod = LM;',
    /* no script listens to the game mode (section 7 adds one) */
    'window.LMEvents = { _has: function () { return false; }, emit: function () { } };',
    'this.LM = LM;',
    block('function lmWorldFrameStep('),
    block('function lmWorldChatLookup('),
    /* a frame: the world frame step 16 ms after the last one (the cells here stand still) */
    'this.frame = function () {',
    '    lmWorldFrameStep((LM.time || 1000) + 16, LM.cells, this, null);',
    '};'
].join('\n'), g);
const LM = g.LM!;

/* a world at the camera: the own cell and a bigger enemy next to it */
function world(x: number, y: number): ViewCell {
    const own: ViewCell = { id: 1, x: x, y: y, size: 100, targetX: x, targetY: y, isPlayerCell: true, moveCell() { } };
    const enemy: ViewCell = { id: 2, x: x + 400, y: y, size: 170, targetX: x + 400, targetY: y, oppColor: null, moveCell() { } };
    LM.play = true; LM.playerCells = [own]; LM.cells = [own, enemy];
    LM.playerMaxMass = LM.playerMinMass = 100; LM.selectBiggestCell = false;
    return enemy;
}
const foe = (id: number, x: number, y: number): ViewCell => ({ id, x, y, size: 170, targetX: x, targetY: y, oppColor: null, moveCell() { } });
/* the renderer: setView moves the camera to (x, y) */
function renderer(x: number, y: number) {
    return { scale: 1, canvasWidth: 1920, canvasHeight: 1080, camX: 0, camY: 0, setView() { this.camX = x; this.camY = y; } };
}
LM.getCursorPosition = LM.sortCells = function () { };
g.fullSpectator = false; g.multiboxPlayerEnabled = false;

/* 1. the last frame looked at (0, 0), and the server's view was there too; the camera jumps
 * to (6000, 6000) (respawn, spectating another player): the enemy at the new place gets its
 * colour and its split ring in this frame */
{
    LM.camMinX = -960; LM.camMaxX = 960; LM.camMinY = -540; LM.camMaxY = 540;
    LM.srvViewMinX = -1200; LM.srvViewMaxX = 1200; LM.srvViewMinY = -700; LM.srvViewMaxY = 700;
    const enemy = world(6000, 6000);
    g.frame!.call(renderer(6000, 6000));
    check('camera jump: the view box is the new one when compareCells runs', LM.camMinX === 6000 - 960 && LM.camMaxY === 6000 + 540, LM.camMinX + '..' + LM.camMaxX);
    check('camera jump: the enemy on screen gets its opponent colour in the first frame', enemy.oppColor === 'bste', String(enemy.oppColor));
    check('camera jump: and its split ring (ring list of bigger cells)', LM.biggerSTECellsCache.length === 1 && LM.biggerSTECellsCache[0].x === 6400, 'listed ' + LM.biggerSTECellsCache.length);
}

/* 2. cells inside the server's view but off the camera (zoomed in) are judged as before
 * (the last frame's calMinMax left the camera box grown by the server's view) */
{
    LM.srvViewMinX = -5000; LM.srvViewMaxX = 5000; LM.srvViewMinY = -5000; LM.srvViewMaxY = 5000;
    LM.camMinX = LM.camMinY = -5000; LM.camMaxX = LM.camMaxY = 5000;
    world(0, 0);
    const far = foe(3, 4000, -4000);
    LM.cells.push(far);
    g.frame!.call(renderer(0, 0));
    check('a cell in the server\'s view off the camera keeps its opponent colour', far.oppColor === 'bste', String(far.oppColor));
}

/* 2b. the camera on a multibox unit far from the main player: the main server view does not
 * overlap the camera, so it is not added (as in calMinMax); a cell there is skipped */
{
    LM.srvViewMinX = LM.srvViewMinY = -2500; LM.srvViewMaxX = LM.srvViewMaxY = 2500;
    world(9000, 6000);
    const far = foe(3, 1000, 0);
    LM.cells.push(far);
    g.frame!.call(renderer(9000, 6000));
    check('camera on a unit far away: a cell in the main server view far off screen is skipped', far.oppColor === null, String(far.oppColor));
}

/* 3. without a server view (no food: NaN) only the camera box counts; a cell far away is skipped */
{
    LM.srvViewMinX = LM.srvViewMinY = LM.srvViewMaxX = LM.srvViewMaxY = NaN;
    world(0, 0);
    const far = foe(3, 9000, 0);
    LM.cells.push(far);
    g.frame!.call(renderer(0, 0));
    check('no server view: a cell far off screen is skipped (no work for it)', far.oppColor === null && LM.biggerSTECellsCache.length === 1, String(far.oppColor));
}

/* 4. Full Map: the spectators bring the cells of the whole map, but only the view (and the ring
 * margin) is judged, as without it (every cell of the map was judged each frame, for colours
 * and rings nobody sees); a cell whose ring can reach the screen is judged */
{
    g.fullSpectator = true;
    LM.mapMinX = LM.mapMinY = -7071; LM.mapMaxX = LM.mapMaxY = 7071;
    LM.srvViewMinX = LM.srvViewMinY = LM.srvViewMaxX = LM.srvViewMaxY = NaN;
    world(0, 0);
    const far = foe(3, 7000, 7000);
    const near = foe(4, 960 + 700, 0);
    LM.cells.push(far, near);
    g.frame!.call(renderer(0, 0));
    check('full map: a cell far off screen is skipped, as without Full Map', far.oppColor === null, String(far.oppColor));
    check('full map: a cell off screen whose ring reaches it is judged', near.oppColor === 'bste', String(near.oppColor));
    g.fullSpectator = false;
}

/* 5. The Canvas2D cell pass leaves out a cell (the GL batch did not draw) whose body, rings,
 * teammate indicator and nick are all off screen. Each cell had 600 screen pixels more on
 * top (1500 units at zoom 0.4), so with Full Map ~250 cells of the map were drawn in Canvas2D
 * every frame for nothing; now only a nick never laid out (or changed since) gets that margin,
 * and a laid out one its own half width, grown with the cell, the zoom out and the names scale
 * since. The nick drawn is targetNick: cell.nick is only set where a nick is laid out, so a
 * cell never drawn yet has none (it must still get the margin), and none is drawn while names
 * are hidden for the cell (No names, auto hidden small cells). */
{
    const a = src.indexOf('var _dcSt = '), b = src.indexOf('/* EXPANDING LAND', a);
    if (a < 0 || b < 0) throw new Error('Canvas2D cell pass cull not found');
    vm.runInContext('var ogario = { viewScale: 0.4 }; var application = {' + block('        setAutoHideCellInfo(t) {') + '};', g);
    /* the special effect margin: the effect list (none here), the eat pulse, the split reach */
    vm.runInContext('var SpecialEffectPlayers; var _EAT_PULSE_MAGNITUDE = 0.08;\n' + block('var lmPhysicsRules = {') + ';', g);
    const dms = g.defaultmapsettings!, ds = g.defaultSettings!;
    dms.noNames = false; dms.autoHideNames = false; ds.namesScale = 1;
    /* the cut ends inside the loop body; the loop runs in a try whose finally puts the PixiJS slot
     * context and inkClip back (PX-FRAME-STATE-BOUNDARY, render-frame.js): each try the cut opens
     * is closed (nothing of the PixiJS state is set here) */
    const passSrc = src.slice(a, b), passTries = (passSrc.match(/\btry \{/g) || []).length;
    const pass = vm.runInContext('(function (LM) { var out = []; ' + passSrc + ' out.push(drawCell); }' + ' } finally { }'.repeat(passTries) + ' return out; })', g) as (cam: unknown) => ViewCell[];
    /* the cull itself: drawRender._lmCellCullFrame / _lmCellOffScreen (the GL jelly batch uses them too) */
    const cull = vm.runInContext('({' + block('        _lmDeformCullPad() {') + ',' + block('        _lmCellCullFrame() {') + ',' +
        block('        _lmCellOffScreen(cell, st) {') + ',' + block('        _lmCullNickReach(cell) {') + ',' + block('        _lmSpFxReach(raw) {') + '})', g) as Record<string, unknown>;
    /* zoom 0.4, screen 1600x900: the view is -2000..2000 x -1125..1125 */
    const cam = { cells: [] as ViewCell[], camMinX: -2000, camMaxX: 2000, camMinY: -1125, camMaxY: 1125, hideSmallBots: false };
    const cell = (o: Partial<ViewCell>): ViewCell => Object.assign({ x: 0, y: 0, size: 100, nick: '', targetNick: '', redrawed: 0, lmChatLine() { return null; } }, o);
    const drawn = (c: ViewCell, scale?: number): boolean => {
        cam.cells = [c];
        /* the grown box: LM.camMin/Max */
        Object.assign(LM, { camMinX: cam.camMinX, camMaxX: cam.camMaxX, camMinY: cam.camMinY, camMaxY: cam.camMaxY });
        return pass.call(Object.assign(Object.create(cull), { scale: scale || 0.4, canvasWidth: 1600, canvasHeight: 900, camX: 0, camY: 0 }), cam).length === 1;
    };
    check('a cell without nick 500 past the screen (4 radii 400) is left out', !drawn(cell({ x: 2500 })));
    check('a cell without nick 350 past the screen is drawn', drawn(cell({ x: 2350 })));
    /* as a cell arrives: its packets set targetNick, nick stays '' until the text pass ran */
    check('a nick never laid out, no text canvas to measure it (no WebGL): 600 screen px kept (1500 at zoom 0.4)', drawn(cell({ x: 3000, targetNick: 'abc' })) && !drawn(cell({ x: 4000, targetNick: 'abc' })));
    const laid = { nick: 'a long nick', targetNick: 'a long nick', size: 30, _lmNickW: 1200, _lmNickT: 'a long nick', _lmNickR: 30, _lmNickS: 0.4, _lmNickQ: 1 };
    check('a laid out nick: its half width (600)', drawn(cell(Object.assign({}, laid, { x: 2550 }))) && !drawn(cell(Object.assign({}, laid, { x: 2650 }))));
    check('the cell grew since its nick was laid out: the width grows with it', drawn(cell(Object.assign({}, laid, { x: 3150, size: 60 }))));
    check('zoomed out since the nick was laid out: the width grows with it', drawn(cell(Object.assign({}, laid, { x: 3150, _lmNickS: 0.8 }))));
    check('the nick changed since (new targetNick, the old one laid out): 600 screen px kept', drawn(cell(Object.assign({}, laid, { x: 3150, targetNick: 'another' }))));
    ds.namesScale = 2;
    check('names scale raised since the nick was laid out: the width grows with it', drawn(cell(Object.assign({}, laid, { x: 3150 }))));
    ds.namesScale = 1;
    dms.noNames = true;
    check('No names: no nick margin', !drawn(cell({ x: 3000, targetNick: 'abc' })) && !drawn(cell(Object.assign({}, laid, { x: 2550 }))));
    dms.noNames = false; dms.autoHideNames = true;
    check('a small cell whose nick is auto hidden: no nick margin, an own cell keeps it', !drawn(cell({ x: 2250, size: 30, targetNick: 'abc' })) &&
        drawn(cell({ x: 2250, size: 30, targetNick: 'abc', isPlayerCell: true })) && drawn(cell({ x: 3000, size: 100, targetNick: 'abc' })));
    dms.autoHideNames = false;
    check('a small cell below the screen whose teammate indicator reaches it is drawn', drawn(cell({ y: 1125 + 170, size: 20 })) && !drawn(cell({ y: 1125 + 190, size: 20 })));
    check('a cell with a chat line far off screen is drawn', drawn(cell({ x: 6000, lmChatLine() { return 'hi'; } })));
    check('a cell left out still counts as drawn (its removal fades)', (() => { const c = cell({ x: 9000 }); drawn(c); return c.redrawed === 1; })());
    /* The pass culls by the screen, not by LM.camMin/Max: calMinMax grows that box by the server
     * views, so zoomed in (or on a phone) every cell the server sends off screen was painted, body,
     * skin and labels. Zoom 1, screen 1600x900: -800..800 x -450..450; the server view -2000..2000. */
    const zoomIn = (c: ViewCell): boolean => drawn(c, 1);
    check('zoomed in: a cell in the server view whose body, rings and labels are off screen is left out', !zoomIn(cell({ x: 1500 })) && !zoomIn(cell({ y: 900, size: 50 })));
    check('zoomed in: a cell just off screen whose rings reach it is drawn', zoomIn(cell({ x: 1150 })) && zoomIn(cell({ y: 450 + 170, size: 20 })));
    check('zoomed in: a cell off screen whose laid out nick reaches it is drawn, a shorter nick not', zoomIn(cell(Object.assign({}, laid, { x: 1350, _lmNickW: 1200, _lmNickS: 1 }))) &&
        !zoomIn(cell(Object.assign({}, laid, { x: 1350, _lmNickW: 600, _lmNickS: 1 }))));
    check('zoomed in: a nick never laid out keeps its 600 screen px', zoomIn(cell({ x: 1500, targetNick: 'abc' })) && !zoomIn(cell({ x: 1900, targetNick: 'abc' })));
    /* a teammate's video skin music plays while his cells are drawn: they keep the server view box */
    g.application!.top5 = [{ nick: 'mate  one', mass: 5000 }];
    dms.videoSkins = true; dms.videoSkinsMusic2 = true; dms.noNames = true;
    const mate = () => cell({ x: 1500, targetNick: 'mate one' });
    const mateOn = zoomIn(mate()), mateFar = zoomIn(cell({ x: 2500, targetNick: 'mate one' })), other = zoomIn(cell({ x: 1500, targetNick: 'someone' }));
    dms.videoSkinsMusic2 = false;
    const mateOff = zoomIn(mate());
    dms.videoSkins = false; dms.noNames = false; g.application!.top5 = [];
    check('zoomed in: a teammate of the top 5 with video skin music is drawn in the server view, not past it, others and without music not',
        mateOn && !mateFar && !other && !mateOff, [mateOn, mateFar, other, mateOff].join(' '));
    /* A nick never laid out (the WebGL cells and jelly bodies lay it out only for a chat bubble
     * or merge timer, so most of them never have one): with the text canvas of the WebGL
     * renderer the reach of its labels (_lmCullNickReach: the larger of _lmLabelExt and
     * _lmLabelExt2D, from the nick measured with the label font), not 600 screen pixels. The
     * reach is never shorter than the nick raster cell.layoutNick makes (the real code, here
     * with a text canvas whose glyph widths are those of a bold font: ASCII, wide letters,
     * CJK, emoji, a ligature wider than 3 em, 5 % wider at small sizes as hinted text can be). */
    {
        const glyph = (ch: string): number => { const c = ch.codePointAt(0)!; return c > 0xffff ? 1.3 : c === 0xfdfd ? 3.6 : c >= 0x2e80 ? 1.0 : /[WMmw@]/.test(ch) ? 0.95 : /[il.,'|!]/.test(ch) ? 0.3 : 0.62; };
        const textW = (t: string, font: string): number => { const px = +/([\d.]+)px/.exec(font)![1]; let w = 0; for (const ch of String(t)) w += glyph(ch); return w * px * (px < 20 ? 1.05 : 1); };
        const ctx2d = () => ({ font: '', measureText(t: string) { return { width: textW(t, this.font) }; }, scale() { }, strokeText() { }, fillText() { } });
        g.document = { createElement: () => ({ width: 0, height: 0, getContext: ctx2d }) };
        vm.runInContext(block('function lmLabelFamily(') + '\n' + block('    function irenderfromagario() {') + '\nthis.irenderfromagario = irenderfromagario;\n' +
            'var drawRender = {};\n' +
            'this.lmCellText = function () {\n' + ['this.setScale = function (', 'this.setFontSize = function () {', 'this.setStrokeSize = function () {',
                'this.setDrawing = function () {', 'this.setDrawingScale = function () {', 'this.layoutNick = function () {', 'this.setNick = function (nick) {']
                .map((m) => block(m) + ';').join('\n') + '\n};', g);
        Object.assign(ds, { namesColor: '#fff', namesFontFamily: 'Ubuntu', namesFontWeight: 700, namesStrokeColor: '#000', massScale: 3, strokeScale: 1, virMassScale: 3 });
        Object.assign(dms, { optimizedNames: true, namesStroke: true, showMass: false });
        g.LM_DPR = 1;
        const text = vm.runInContext('({' + ['        _lmLabelExt(cell) {', '        _lmLabelExt2D(cell) {', '        _lmNickEm(cell) {', '        _lmMassEm() {',
            '        _lmEmCheck() {', '        _lmCullNickReach(cell) {'].map(block).join(',') + '})', g) as Record<string, unknown>;
        const R = (scale: number) => Object.assign(Object.create(cull), text, { scale, canvasWidth: 1600, canvasHeight: 900, camX: 0, camY: 0, _textCtx: ctx2d(), _glSkinFrame: 1 }) as { _lmCullNickReach(c: ViewCell): number };
        /* the nick raster of a cell as the text pass makes it, at zoom z: its reach from the centre
         * (the raster is drawn at ~~x - ~~(w / 2): one unit more on either side) */
        const laidOut = (c: ViewCell, z: number): number => { g.ogario!.viewScale = z; c.setDrawing!(); c.setDrawingScale!(); c.setNick!(c.targetNick!); c.layoutNick!(); return c._lmNickW! / 2 + 1; };
        const textCell = (nick: string, size: number): ViewCell => { const c = cell({ size, targetNick: nick }); g.lmCellText!.call(c); return c; };
        const nicks = ['abc', 'i', 'WWWWWWWWWWWWWWW', 'Legend Mod Player', '中文名字玩家', '\u{1F600}\u{1F525}\u{1F451}', '\u{1F600}x\u{1F600}y\u{1F600}',
            '﷽﷽', 'a'.repeat(60), 'W'.repeat(40) + '\u{1F600}'.repeat(10)];
        const bad: string[] = [];
        let n = 0;
        for (const nick of nicks) for (const z of [0.05, 0.15, 0.4, 1, 2.5]) for (const ns of [0.5, 1, 2.5]) for (const size of [12, 40, 150, 900]) for (const stroke of [true, false]) {
            ds.namesScale = ns; dms.namesStroke = stroke;
            const c = textCell(nick, size), real = laidOut(c, z);
            c._lmNickT = undefined;
            const est = R(z)._lmCullNickReach(c);
            n++;
            if (!(est >= real)) bad.push(JSON.stringify(nick) + ' z' + z + ' ns' + ns + ' size' + size + ' stroke ' + stroke + ': ' + est.toFixed(1) + ' < ' + real.toFixed(1));
            /* renamed with the zoom 4 % out: optimizedNames keeps the old font size (the raster up to 5 % wider) */
            const c2 = textCell('x', size);
            laidOut(c2, z * 1.04);
            c2.targetNick = nick;
            const real2 = laidOut(c2, z);
            c2._lmNickT = undefined;
            const est2 = R(z)._lmCullNickReach(c2);
            n++;
            if (!(est2 >= real2)) bad.push('renamed ' + JSON.stringify(nick) + ' z' + z + ' ns' + ns + ' size' + size + ' stroke ' + stroke + ': ' + est2.toFixed(1) + ' < ' + real2.toFixed(1));
        }
        ds.namesScale = 1; dms.namesStroke = true;
        check('a nick never laid out: its measured reach is never shorter than the raster layoutNick makes (ASCII, CJK, emoji, long, zoom 0.05-2.5, names scale 0.5-2.5, ' + n + ' cases)',
            bad.length === 0, bad.slice(0, 4).join('; '));
        /* in the Canvas2D pass, zoom 0.4 (the screen -2000..2000): a cell off screen whose real nick reaches it is drawn */
        const passT = (c: ViewCell, z: number): boolean => {
            cam.cells = [c];
            Object.assign(LM, { camMinX: -1e5, camMaxX: 1e5, camMinY: -1e5, camMaxY: 1e5 });
            g.ogario!.viewScale = z;
            return pass.call(R(z), cam).length === 1;
        };
        const longNick = 'W'.repeat(40);
        const reach = laidOut(textCell(longNick, 30), 0.4);
        const near = textCell(longNick, 30), far = textCell(longNick, 30);
        near.x = 2000 + reach - 20; far.x = 2000 + reach * 1.2 + 40;
        check('a cell off screen whose nick (never laid out) reaches the screen is drawn; one whose nick ends well before it not', passT(near, 0.4) && !passT(far, 0.4),
            'reach ' + reach.toFixed(0) + ' est ' + R(0.4)._lmCullNickReach(textCell(longNick, 30)).toFixed(0));
        const short = textCell('abc', 30);
        short.x = 2000 + 400;
        check('a short nick never laid out 400 past the screen at zoom 0.4: left out (the 600 screen px margin, 1500 units, drew it)', !passT(short, 0.4));
        g.document = undefined;
        g.ogario!.viewScale = 0.4;
    }
    /* Special effects (cell.drawSpecialSkin): the White Arrow grows to 11.5 radii (12 with the eat
     * pulse) in the first 5 s after its first draw, until window.testAnimatCells; a Panic At Disco
     * dancer moves and restarts its waves (out to its split reach) where it is drawn. Zoom 0.4,
     * size 100 (4 radii: 400), names off (no nick margin). */
    {
        dms.noNames = true;
        const fxCell = (nick: string, x: number): ViewCell => cell({ x, size: 100, targetNick: nick });
        g.SpecialEffectPlayers = { arrow: 'WhiteArrow', both: 'Hat;WhiteArrow', hat: 'Hat', dancer: 'PanicAtDisco' };
        g.testAnimatCells = undefined;
        const introOn = drawn(fxCell('arrow', 2000 + 1150)) && drawn(fxCell('both', 2000 + 1150)) && !drawn(fxCell('arrow', 2000 + 1350));
        g.testAnimatCells = true;
        const introOff = !drawn(fxCell('arrow', 2000 + 1150)) && drawn(fxCell('arrow', 2000 + 350));
        g.testAnimatCells = undefined;
        check('a White Arrow cell whose intro (11.5 radii) can still run is drawn while it reaches the screen, not past 12 radii; after the intro 4 radii', introOn && introOff, introOn + ' ' + introOff);
        check('other effect images keep the 4 radii', !drawn(fxCell('hat', 2000 + 450)) && drawn(fxCell('hat', 2000 + 350)));
        check('a Panic At Disco dancer is drawn while its waves (quick double split reach, 960) can reach the screen', drawn(fxCell('dancer', 2000 + 900)) && !drawn(fxCell('dancer', 2000 + 1000)));
        /* the list is an Array in the client: a nick naming one of its methods is no effect */
        g.SpecialEffectPlayers = [];
        check('a nick that names a method of the effect list gets no effect margin', !drawn(fxCell('map', 2000 + 450)));
        g.SpecialEffectPlayers = undefined;
        dms.noNames = false;
    }
}

/* Triple split range (Helpers, off by default): enemies 8x your mass or more are listed for their
 * rings, only while it is on */
{
    const enemy = world(0, 0);
    enemy.size = 340;
    LM.camMinX = -960; LM.camMaxX = 960; LM.camMinY = -540; LM.camMaxY = 540;
    g.frame!.call(renderer(0, 0));
    const off = LM.biggerTSTECellsCache ? LM.biggerTSTECellsCache.length : 0;
    g.defaultmapsettings!.tripleSplitRange = true;
    g.frame!.call(renderer(0, 0));
    const on = LM.biggerTSTECellsCache ? LM.biggerTSTECellsCache.length : 0;
    const small = world(0, 0);
    g.frame!.call(renderer(0, 0));
    const smallOn = LM.biggerTSTECellsCache.length;
    g.defaultmapsettings!.tripleSplitRange = false;
    check('triple split range: an enemy 11x your mass is listed only with the option on, a 3x one never', off === 0 && on === 1 && LM.biggerTSTECellsCache.length === 0 && smallOn === 0 && small.size === 170, off + ' ' + on + ' ' + smallOn);
}

/* 6. The world frame step (PERF-R1): the real renderFrame (up to its return without a 2D
 * context, right after the step) calls lmWorldFrameStep once a frame, with the frame time, the
 * world's cells, itself (the camera) and the nick field's value; the step times each of its
 * phases in clientProfiler (the real recordPhase / recordStep) while the profiler is on, and
 * reads no clock while it is off. A fake clock advances 0.5 ms a read. */
{
    const PHASES = ['move', 'camera', 'cursor', 'sort', 'hide', 'dl', 'compare', 'chat'];
    let clock = 0, reads = 0, on = true;
    g.performance = { now() { reads++; clock += 0.5; return clock; } };
    vm.runInContext('this.makeProfiler = function () { return {' + [
        '_history: { step: { buf: new Float64Array(120), head: 0, n: 0 } },',
        'stats: { stepMs: 0, stepAvgMs: "0.00", stepMinMs: 999, stepMaxMs: 0 },',
        'phases: { move: 0, camera: 0, cursor: 0, sort: 0, hide: 0, dl: 0, compare: 0, chat: 0 },',
        block('        _push(cat, ms) {') + ',', block(src.indexOf('        _recordMetric(cat, msKey, _avgKey, minKey, maxKey, ms) {') >= 0
            ? '        _recordMetric(cat, msKey, _avgKey, minKey, maxKey, ms) {' : '        _recordMetric(cat, msKey, avgKey, minKey, maxKey, ms) {') + ',',
        block('        recordPhase(name, start) {') + ',', block('        recordStep(ms) {')
    ].join('\n') + '}; };\nthis.stepRenderer = {' + block('        renderFrame() {') + '};', g);
    const make = g.makeProfiler, R = g.stepRenderer, realStep = g.lmWorldFrameStep;
    if (!make || !R || !realStep) throw new Error('the world frame step, the profiler methods or renderFrame not found');
    const prof = make(), realPhase = prof.recordPhase;
    prof.isEnabled = () => on;
    let order: string[] = [];
    prof.recordPhase = function (name: string, start: number): number { order.push(name); return realPhase.call(prof, name, start); };
    g.clientProfiler = prof;
    const calls: { now: number; cells: ViewCell[]; view: unknown; nick: string | null; reads: number; frameAt: number | undefined; started: number | undefined }[] = [];
    g.lmWorldFrameStep = function (now, cells, view, nick, frameAt) {
        const r0 = reads;
        realStep.call(this, now, cells, view, nick, frameAt);
        calls.push({ now, cells, view, nick, reads: reads - r0, frameAt, started: cam.renderStarted });
    };
    /* the time each setView of the step was handed */
    const viewAts: (number | undefined)[] = [];
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }), getElementById: (id: string) => (id === 'nick' ? { value: 'me' } : null) };
    const app = g.application || (g.application = {});
    app.chatHistory = [{ nick: 'me', message: 'mine', time: Date.now() }, { nick: 'other', message: 'hello', time: Date.now() }];
    app.commandHistory = []; app.lastSentNick = null;
    const dms = g.defaultmapsettings || {};
    Object.assign(dms, { showChat: true, showChatMyOwn: false });
    const enemy = world(0, 0);
    LM.time = Date.now() - 16; /* the last frame: no background-tab recovery */
    const cam = Object.assign(R, renderer(0, 0), {
        setView(frameAt?: number) { viewAts.push(frameAt); },
        _lmGlFrameStart() { }, _lmFrameHours() { }, ctx: null, _chatLookup: new Map<string, ViewChatLine>()
    });
    const perFrame: string[][] = [];
    for (let f = 0; f < 3; f++) { order = []; cam.renderFrame(); perFrame.push(order); }
    check('renderFrame: one lmWorldFrameStep call per frame (3 frames, 3 calls)', calls.length === 3, calls.length);
    check('  with the frame time, LM.cells, the renderer itself and the nick field\'s value',
        calls.every((c) => c.cells === LM.cells && c.view === cam && c.nick === 'me' && Math.abs(c.now - Date.now()) < 60000), JSON.stringify(calls.map((c) => c.nick)));
    check('  the step ran: the view box is the camera\'s and the enemy has its colour', LM.camMinX === -960 && LM.camMaxY === 540 && enemy.oppColor === 'bste', LM.camMinX + ' ' + enemy.oppColor);
    check('  the chat lookup of the step has the other nick\'s line, not your own (the nick read by renderFrame)',
        cam._chatLookup.has('other') && !cam._chatLookup.has('me'), [...cam._chatLookup.keys()].join(','));
    check('every frame records the 8 phases in the step\'s order', perFrame.every((o) => o.join() === PHASES.join()), JSON.stringify(perFrame[0]));
    check('  each phase\'s time in clientProfiler.phases (0.5 ms: one clock read a phase)', PHASES.every((p) => prof.phases[p] === 0.5), JSON.stringify(prof.phases));
    check('  the whole step in the step part of the profiler (4 ms, 3 samples)', prof.stats.stepMs === 4 && prof.stats.stepMaxMs === 4 && prof._history.step.n === 3,
        prof.stats.stepMs + ' ms, ' + prof._history.step.n + ' samples');
    check('  9 clock reads a step while the profiler is on (its start and one per phase)', calls.every((c) => c.reads === 9), calls.map((c) => c.reads).join(','));
    on = false; order = [];
    cam.renderFrame();
    const offCall = calls[calls.length - 1];
    check('profiler off: the step reads no clock and records no phase', calls.length === 4 && offCall.reads === 0 && order.length === 0, offCall.reads + ' reads, ' + order.length + ' phases');
    const rfSrc = block('        renderFrame() {'), svSrc = block('        setView(frameAt) {');
    check('renderFrame has one lmWorldFrameStep call; no game mode compare left in the renderer (setView, renderFrame)',
        rfSrc.split('lmWorldFrameStep(').length === 2 && rfSrc.indexOf('_lmEvGm') < 0 && svSrc.indexOf('_lmEvGm') < 0);
    /* CAM-TIMING: the camera glide is timed by the frame's preparation time, not by a clock read of its own */
    check('renderFrame passes its renderStarted as the step\'s frameAt, and the step hands it to setView',
        calls.length === 4 && calls.every((c, i) => typeof c.frameAt === 'number' && c.frameAt === c.started && viewAts[i] === c.frameAt) && viewAts.length === 4,
        JSON.stringify(calls.map((c) => [c.frameAt, c.started])) + ' ' + JSON.stringify(viewAts));
    const rfAt = rfSrc.indexOf('lmWorldFrameStep('), rfCall = rfSrc.slice(rfAt, rfSrc.indexOf(';', rfAt));
    check('  source: the one lmWorldFrameStep call ends with this.renderStarted', rfCall.endsWith('this.renderStarted)'), rfCall);
    const stepSrc6 = block('function lmWorldFrameStep(') || '', svAt = stepSrc6.indexOf('view.setView(frameAt)');
    check('  source: the step has one setView call, setView(frameAt), and the camera phase follows it',
        stepSrc6.split('view.setView(').length === 2 && svAt >= 0 && stepSrc6.indexOf('recordPhase(\'camera\'', svAt) > svAt);
    check('  source: setView reads neither renderStarted nor _lmRafTs (one clock: its frameAt or performance.now)',
        svSrc.length > 0 && svSrc.indexOf('renderStarted') < 0 && svSrc.indexOf('_lmRafTs') < 0);
    Object.assign(dms, { showChat: false });
    delete g.clientProfiler;
}

/* 7. LMEvents 'gameModeChange' is not the world frame step's (EV-10a): its writer lmSetGameMode
 * (world-state.js) sends it when the mode changes (reconnect.js tests it), so frames compare
 * nothing and send nothing, even while a script listens and the mode differs from the last frame */
{
    const sent: unknown[] = [];
    g.LMEvents = { _has: (n: string) => n === 'gameModeChange', emit: (n: string, d: unknown) => { sent.push([n, d]); } };
    world(0, 0);
    LM.gameMode = ':ffa';
    const run = () => { if (g.frame) g.frame.call(renderer(0, 0)); };
    run(); run();
    LM.gameMode = ':teams';
    run(); run();
    const stepSrc = block('function lmWorldFrameStep(') || '';
    check('gameModeChange: the frame step sends none and keeps no mode of its own (no per-frame compare)',
        sent.length === 0 && stepSrc.indexOf('gameModeChange') < 0 && stepSrc.indexOf('_lmEvGm') < 0 && !('_lmEvGm' in LM), JSON.stringify(sent));
}

console.log(fail ? fail + ' check(s) failed' : 'all checks passed');
process.exit(fail ? 1 : 0);
