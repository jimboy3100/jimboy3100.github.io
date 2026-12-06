/* Per-frame and per-second hot paths in ogario.v4.js:
 * - LM.sortCells: budgeted insertion sort with the native sort as fallback must give exactly
 *   the order of the old full insertion sort (size, then id), and be fast on bad input.
 * - lmTop5TempTeammates: a temporary (socket 3) teammate expires 6 s after its last update,
 *   is not added twice, and fresh ones stay listed.
 * - application._lmTop5Write: teamboard DOM writes only when something changed.
 * - split range with multibox units: each unit's own cell index, no list per unit per frame.
 * - ghost cells: _lmGhostMatch stays one pass over the cells with a binary search over the ghosts.
 * Usage: node developers/tests/hotpaths.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import benchDense = require('./bench-dense');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
let failed = 0;
function check(name: string, ok: boolean, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (info !== undefined && !ok ? ' [' + info + ']' : ''));
    if (!ok) failed++;
}
function slice(from: string, to: string): string {
    const a = src.indexOf(from);
    const b = src.indexOf(to, a + 1);
    if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + from);
    return src.slice(a, b);
}

/* ---- sortCells ---- */
interface SortCell { size: number; id: number; tag: number }
const LM = vm.runInNewContext('({\n' + slice('        sortCells() {', '        calculatePlayerMassAndPosition() {') + '})') as {
    cells?: Array<SortCell | null>;
    sortCells(): void;
};

/* the insertion sort as it was before the budget */
function oldSort(a: Array<SortCell | null>): void {
    for (let i = 1, len = a.length; i < len; i++) {
        const tmp = a[i];
        if (!tmp) continue;
        const tSize = tmp.size, tId = tmp.id;
        let j = i - 1;
        while (j >= 0 && a[j] && (a[j]!.size > tSize || (a[j]!.size === tSize && a[j]!.id > tId))) {
            a[j + 1] = a[j]; j--;
        }
        a[j + 1] = tmp;
    }
}
function newSort(a: Array<SortCell | null>): void { LM.cells = a; LM.sortCells(); }

let seed = 12345;
function rnd(): number { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const N = 2500;
function cell(i: number, size: number, id: number): SortCell { return { size, id, tag: i }; }
const cases: Record<string, () => Array<SortCell | null>> = {
    reversed: () => Array.from({ length: N }, (_, i) => cell(i, N - i, N - i)),
    random: () => Array.from({ length: N }, (_, i) => cell(i, Math.floor(rnd() * 3000) + 10, Math.floor(rnd() * 1e6))),
    nearlySorted: () => {
        const a: Array<SortCell | null> = Array.from({ length: N }, (_, i) => cell(i, 10 + i * 0.5 + (rnd() - 0.5) * 2, i));
        for (let k = 0; k < 40; k++) { const i = Math.floor(rnd() * (N - 1)); const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; }
        return a;
    },
    equalSizes: () => Array.from({ length: N }, (_, i) => cell(i, 50, N - i)),
    equalSizesAndDuplicateIds: () => Array.from({ length: N }, (_, i) => cell(i, 50 + (i % 3), (N - i) % 97)),
    reversedWithHoles: () => { const a = cases.reversed(); for (let i = 7; i < N; i += 131) a[i] = null; return a; },
    appendedBatch: () => {
        const a: Array<SortCell | null> = Array.from({ length: 1500 }, (_, i) => cell(i, 10 + i, i));
        for (let i = 0; i < 1000; i++) a.push(cell(1500 + i, 5 + rnd() * 2000, 5000 + i));
        return a;
    },
    empty: () => [],
    one: () => [cell(0, 3, 3)]
};
const tagsOf = (a: Array<SortCell | null>): string => a.map((c) => (c ? c.tag : 'x')).join(',');
function time(fn: (a: Array<SortCell | null>) => void, make: () => Array<SortCell | null>, reps: number): number {
    let best = Infinity;
    for (let r = 0; r < reps; r++) {
        const a = make();
        const t0 = process.hrtime.bigint();
        fn(a);
        best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
    }
    return best;
}
const timings: Record<string, { old: number; now: number }> = {};
for (const name of Object.keys(cases)) {
    seed = 777;
    const base = cases[name]();
    const a = base.slice(), b = base.slice();
    oldSort(a);
    newSort(b);
    check('sortCells ' + name + ': same draw order as the full insertion sort', tagsOf(a) === tagsOf(b));
    const again = b.slice();
    newSort(again);
    check('sortCells ' + name + ': sorting a sorted list changes nothing', tagsOf(again) === tagsOf(b));
    if (base.length > 1) {
        seed = 777;
        timings[name] = { old: time(oldSort, cases[name], 3), now: time(newSort, cases[name], 3) };
    }
}
for (const name of Object.keys(timings)) {
    console.log('     ' + name.padEnd(26) + ' old ' + timings[name].old.toFixed(2).padStart(8) + ' ms   new ' + timings[name].now.toFixed(2).padStart(8) + ' ms');
}
check('2500 reversed cells: at least 5x faster than before', timings.reversed.now * 5 < timings.reversed.old);
check('2500 reversed cells: under 20 ms', timings.reversed.now < 20);
check('appended batch of 1000: faster than before', timings.appendedBatch.now < timings.appendedBatch.old);
check('nearly sorted: not slower than before (2x + 0.5 ms margin)', timings.nearlySorted.now <= timings.nearlySorted.old * 2 + 0.5);

/* ---- temporary teammates on the skin teamboard ---- */
interface TempPlayer { id: string; nick?: string; lbgpi: number; mass: number; alive: boolean; temp?: boolean; lastUpdatedTime?: number }
const tempCode = slice('var LM_TEMP_TEAMMATE_TIMEOUT', '//Socket3.send(JSON.stringify({ com: "death"');
const T = vm.runInNewContext(tempCode + '; ({ run: lmTop5TempTeammates, timeout: LM_TEMP_TEAMMATE_TIMEOUT })') as {
    run(players: TempPlayer[], top5: Array<Record<string, unknown>>, now: number): void;
    timeout: number;
};
check('temp teammate timeout is 6 s', T.timeout === 6000);
const now = 1000000;
function temp(id: string, age: number, extra?: Partial<TempPlayer>): TempPlayer { return Object.assign({ id, nick: id, lbgpi: -2, mass: 500, alive: true, temp: true, lastUpdatedTime: now - age }, extra || {}); }
{
    const players: TempPlayer[] = [temp('fresh', 500), temp('stale', 6500), temp('edge', 6000), { id: 'normal', lbgpi: 3, mass: 900, alive: true }];
    const top5: Array<Record<string, unknown>> = [];
    T.run(players, top5, now);
    check('fresh temp teammate stays alive with its mass', players[0].alive === true && players[0].mass === 500);
    check('temp teammate silent for over 6 s is marked dead (mass 1)', players[1].alive === false && players[1].mass === 1);
    check('exactly 6 s is not yet stale', players[2].alive === true);
    check('normal teammates are left alone', players[3].alive === true && players[3].mass === 900);
    check('fresh ones missing from the list are added once', top5.length === 2 && top5[0] === (players[0] as unknown) && top5[1] === (players[2] as unknown));
    T.run(players, top5, now);
    check('a second refresh (row limit click) adds no duplicate', top5.length === 2);
}
{
    const p = temp('copy', 100);
    const top5 = [{ id: 'copy', nick: 'copy', mass: 500, lbgpi: -2 }];
    T.run([p], top5, now);
    check('teammate already listed as a copy by updateTeamPlayers is not added again', top5.length === 1);
}
{
    const players = [temp('dead', 100, { alive: false }), temp('nomass', 100, { mass: 1 }), temp('notime', 0, { lastUpdatedTime: 0 })];
    const top5: Array<Record<string, unknown>> = [];
    T.run(players, top5, now);
    check('dead or massless temp teammates are not listed; one without a time is', top5.length === 1 && top5[0] === (players[2] as unknown));
}
check('old reversed test would kill a 0.5 s old update (the bug)', (now - 500) - now < 6000);

/* ---- teamboard DOM writes ---- */
interface WritesEl { writes: number; _v: string; innerHTML: string; textContent: string | number }
const writeCode = slice('        _lmTop5Write(html, mass, players) {', '\n        },\n') + '\n        }';
const W = vm.runInNewContext('({ shortMassFormat(v) { return v < 1000 ? v : Math.round(v / 100) / 10 + "k"; },\n' + writeCode + '})') as {
    top5pos: WritesEl; top5totalMass: WritesEl; top5totalPlayers: WritesEl;
    _lmTop5Write(html: string, mass: number, players: number): void;
};
function el(): WritesEl {
    const e = { writes: 0, _v: '' } as WritesEl;
    ['innerHTML', 'textContent'].forEach((k) => Object.defineProperty(e, k, { get() { return e._v; }, set(v) { e._v = String(v); e.writes++; } }));
    return e;
}
W.top5pos = el(); W.top5totalMass = el(); W.top5totalPlayers = el();
W._lmTop5Write('<li>a</li>', 1500, 2);
check('first write fills list and totals', W.top5pos.innerHTML === '<li>a</li>' && W.top5totalMass.textContent === '1.5k' && W.top5totalPlayers.textContent === '2');
W._lmTop5Write('<li>a</li>', 1500, 2);
check('unchanged teamboard writes nothing', W.top5pos.writes === 1 && W.top5totalMass.writes === 1 && W.top5totalPlayers.writes === 1);
W.top5totalPlayers.textContent = 40;
W._lmTop5Write('<li>a</li>', 1500, 2);
check('player count overwritten elsewhere is written back', String(W.top5totalPlayers.textContent) === '2');
W._lmTop5Write('', 0, 0);
check('an empty team clears the list', W.top5pos.innerHTML === '' && W.top5totalMass.textContent === '0');

/* ---- displayTop5 source checks ---- */
const top5Src = slice('        displayTop5() {\n            if (defaultmapsettings.top5skins', '        _lmTop5Write(');
check('skin rows use the effective theme without a picker lookup', !top5Src.includes("$('#hudMainColor')") && /if \(totalMass === undefined\)/.test(top5Src));
check('reversed time test is gone', !/lastUpdatedTime\) - tempTime < 6000/.test(top5Src));

/* ---- displayTop5 run (LB-R11) ---- */
{
    const ge = src.indexOf('function lmGhostListExpired(lm, now) {');
    const geCode = (src.match(/\nvar LM_GHOST_LIST_MAX_AGE = [^\n]*\n/) || [''])[0] + src.slice(ge, src.indexOf('\n}\n', ge) + 3);
    const tctx: {
        console: Console; LM: Record<string, unknown> | null; ogario: { play: boolean }; defaultmapsettings: Record<string, unknown>;
        lmTop5TempTeammates(): void; _lmBlankSkins: Record<string, unknown>; externalScriptMassBar: unknown[]; _lmThemeOv: boolean;
        LM_THEME_COLOR: RegExp; lmThemeEffective: () => Record<string, string>; $: () => unknown[];
        window?: unknown; application?: unknown; legendmod?: unknown; predictedGhostCells?: unknown[];
        lmGhostListExpired?: unknown; LM_GHOST_LIST_MAX_AGE?: number;
    } = {
        console, LM: null, ogario: { play: false }, defaultmapsettings: {}, lmTop5TempTeammates() {},
        _lmBlankSkins: {}, externalScriptMassBar: [], _lmThemeOv: false,
        LM_THEME_COLOR: /^(#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|[a-z]+)$/i,
        lmThemeEffective: () => ({ hudTextColor: '#fff', hudMainColor: '#fff' }), $: () => []
    };
    tctx.window = tctx;
    vm.createContext(tctx);
    vm.runInContext(geCode, tctx);
    const A = tctx.application = vm.runInContext('({' + top5Src + '})', tctx) as {
        top5: Array<{ nick: string; id: number; x: number; y: number; mass: number; lbgpi: number; color: string }>;
        html: string | null;
        customSkinsMap: Record<string, unknown>; customSkinsCache: Record<string, unknown>; teamPlayers: unknown[];
        calculateMapSector(x: number, y: number): string; shortMassFormat(v: number): number; escapeHTML(s: string): string;
        _lmSkinCacheKey(s: string): string; loadSkin(): void; _lmTop5Write(html: string): void; displayTop5(): void;
    };
    Object.assign(A, {
        html: null, customSkinsMap: {}, customSkinsCache: {}, teamPlayers: [],
        calculateMapSector: (x: number, y: number) => 'S' + x + '/' + y, shortMassFormat: (v: number) => v, escapeHTML: (s: string) => s,
        _lmSkinCacheKey: (s: string) => s, loadSkin() {}, _lmTop5Write(html: string) { A.html = html; }
    });
    const run = (skins: boolean, age: number): string => {
        tctx.defaultmapsettings = { top5skins: skins, showTop5: true, teamboardlimit: 10, showTargeting: false };
        tctx.LM = tctx.legendmod = { integrity: true, gameMode: ':ffa', mapOffsetX: 100, mapOffsetY: 200, ghostCells: [{ x: 1, y: 1, rawX: 1 }], ghostCellsTime: Date.now() - age };
        tctx.predictedGhostCells = [{ nick: 'mate', x: 4000, y: -4000 }];
        A.top5 = [{ nick: 'mate', id: 7, x: -3000, y: 3000, mass: 500, lbgpi: 0, color: '#f00' }];
        A.html = null;
        A.displayTop5();
        return A.html || '';
    };
    run(true, 0);
    A.top5[0].color = 'red" data-unexpected="1';
    tctx.lmThemeEffective = () => ({ hudTextColor: 'red;display:none', hudMainColor: 'red" data-unexpected="2' });
    A.displayTop5();
    const h1 = A.html || '';
    check('teamboard: invalid colour strings cannot inject attributes or declarations',
        !h1.includes('data-unexpected') && !h1.includes('display:none') &&
        h1.includes('background-color: transparent') && h1.includes('background-color:#01d9cc') &&
        h1.includes('color: #ffffff'));
    A.top5[0].mass = 0;
    A.displayTop5();
    const h2 = A.html || '';
    check('teamboard: zero mass does not produce NaN or Infinity CSS', h2.includes('width: 0%') && !/NaN|Infinity/.test(h2));
    tctx.lmThemeEffective = () => ({ hudTextColor: '#fff', hudMainColor: '#fff' });
    check('displayTop5 run: lmGhostListExpired loaded from the source', typeof tctx.lmGhostListExpired === 'function' && tctx.LM_GHOST_LIST_MAX_AGE === 3000);
    ([[false, 'text rows'], [true, 'skin rows']] as const).forEach(([skins, name]) => {
        const fresh = run(skins, 0), old = run(skins, 10000);
        check('displayTop5 ' + name + ': a fresh ghost list shows the ghost sector', fresh.includes('[S4100/-3800]') && !fresh.includes('[S-3000/3000]'));
        check('displayTop5 ' + name + ': an expired ghost list (10 s) shows the teammate own sector', old.includes('[S-3000/3000]') && !old.includes('[S4100/-3800]'));
    });
}

/* ---- spect.js onmessage ---- */
{
    const spect = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
    const om = spect.slice(spect.indexOf('\n    onmessage(message) {'), spect.indexOf('\n    onerror(socket, generation) {'));
    const reads: string[] = [];
    const win = new Proxy({}, { get(_t, k) { reads.push(String(k)); return undefined; } });
    const sctx = vm.createContext({ window: win, DataView, RangeError, console });
    const U = vm.runInContext('(class {' + om + '\n})', sctx) as (new () => { protocolKey?: number; clientVersion?: number; number?: number; onmessage(m: { data: unknown }): void }) & { prototype: Record<string, unknown> };
    let handled: unknown = null;
    U.prototype.handleMessage = function (v: unknown) { handled = v; };
    const buf = new ArrayBuffer(8);
    new U().onmessage({ data: buf });
    check('a unit message reads only the role timing switch (' + reads.join() + ') and is handled as before', om.length > 0 && reads.join() === 'clientProfiler' && handled instanceof DataView && handled.buffer === buf);
    const got: Array<unknown[]> = [], nctx = vm.createContext({ DataView, RangeError, console, performance: { now: () => 5 } }) as { window?: unknown };
    nctx.window = { clientProfiler: { netOn: true, net: { packet: (c: { number: number }, t0: number, v: DataView) => got.push(['packet', c.number, t0, v.byteLength]), error: (c: { number: number }) => got.push(['error', c.number]) } } };
    const N = vm.runInContext('(class {' + om + '\n})', nctx) as (new () => { number?: number; onmessage(m: { data: unknown }): void }) & { prototype: Record<string, unknown> };
    N.prototype.handleMessage = function () { };
    const nu = new N();
    nu.number = 3;
    nu.onmessage({ data: buf });
    N.prototype.handleMessage = function () { throw new RangeError('short'); };
    nu.onmessage({ data: buf });
    check('role timing on: each unit message (a refused one too, with its error) is recorded with its start and size (' + JSON.stringify(got) + ')',
        JSON.stringify(got) === JSON.stringify([['packet', 3, 5, 8], ['error', 3], ['packet', 3, 5, 8]]));
    U.prototype.handleMessage = function () { throw new RangeError('short'); };
    let thrown = false;
    try { new U().onmessage({ data: buf }); } catch { thrown = true; }
    check('a truncated unit message is still swallowed', !thrown);
    const seen: unknown[] = [];
    U.prototype._lmDecodeError = function (e: { constructor?: { name?: string } }) { seen.push(e && e.constructor && e.constructor.name); };
    U.prototype.handleMessage = function () { seen.push('handled'); };
    U.prototype.shiftMessage = function () { throw new RangeError('shift'); };
    thrown = false;
    try {
        new U().onmessage({ data: 'text' });
        const k = new U();
        k.protocolKey = 5;
        k.clientVersion = 1;
        k.onmessage({ data: buf });
    } catch { thrown = true; }
    check('a non-buffer payload and a failing protocol shift reach _lmDecodeError, not the socket (' + seen.join() + ')', !thrown && seen.join() === 'TypeError,RangeError');
    const ungated = (spect.match(/^\s*console\.log\('\[SPECT\] case \d+'/gm) || []).length, traced = (spect.match(/lmSpectTrace\('\[SPECT\] case \d+'\)/g) || []).length;
    const tf = spect.indexOf('function lmSpectTrace('), logs: string[] = [];
    const tctx = vm.createContext({ console: { log: (m: string) => logs.push(m) }, defaultmapsettings: { debug: false } }) as { defaultmapsettings: { debug: boolean }; lmSpectTrace(s: string): void };
    vm.runInContext(spect.slice(tf, spect.indexOf('\n}\n', tf) + 3), tctx);
    tctx.lmSpectTrace('off');
    tctx.defaultmapsettings.debug = true;
    tctx.lmSpectTrace('on');
    check('routine opcode notes are written only with the debug switch on (' + ungated + ' ungated, ' + traced + ' traced)', ungated === 0 && traced >= 17 && logs.join() === 'on');
}

/* ---- opponent colours (LM.compareCells) ---- */
{
    interface CmpCell { x: number; y: number; size: number; isPlayerCell: boolean; oppColor?: string }
    interface CmpApp {
        cells: CmpCell[]; playerCellsMulti: Array<{ x: number; y: number; size: number; spectator: number }>;
        _lmUnitPlaying?: boolean; compareCells(): void;
        play: boolean; playerCells: CmpCell[]; selectBiggestCell: boolean;
        camMinX: number; camMinY: number; camMaxX: number; camMaxY: number;
    }
    const cctx = vm.createContext({
        window: {} as unknown, Math, Number, _lmDlThr: false,
        defaultmapsettings: { oppColors: true, dominationRate: 4 / 3, dominatedRate: 3 / 4 },
        defaultSettings: { enemyBSTEDColor: 'BSTED', enemyBSTEColor: 'BSTE', enemyBColor: 'B', enemySColor: 'S', enemySSTEColor: 'SSTE', enemySSTEDColor: 'SSTED' }
    }) as {
        window: unknown;
        getActiveSpect?: (n: number) => { number: number; player: boolean; active: boolean; playerMinMass: number; playerMaxMass: number } | null;
        spects?: Array<{ number: number; player: boolean; active: boolean }>;
        _cmp?: CmpApp;
        legendmod?: CmpApp; LM?: CmpApp;
        multiboxPlayerEnabled?: number;
    };
    cctx.window = cctx;
    const fnText = (name: string): string => { const i = src.indexOf('function ' + name + '('); return i < 0 ? '' : src.slice(i, src.indexOf('\n}\n', i) + 3); };
    /* the selected unit counts while it may hold the focus and lives (lmMbUnitValid, lmMbAlive: RINGS-STATE) */
    vm.runInContext(fnText('lmUnitCellsInto') + fnText('lmMbAlive') + fnText('lmMbUnitValid') +
        'var _cmp = ({\n' + slice('        compareCells() {', '        setCellOppColor(isPlayer, mass) {') + '});', cctx);
    const units: Record<number, { number: number; player: boolean; active: boolean; playerMinMass: number; playerMaxMass: number }> = {
        2: { number: 2, player: true, active: false, playerMinMass: 0, playerMaxMass: 0 },
        3: { number: 3, player: true, active: true, playerMinMass: 900, playerMaxMass: 900 }
    };
    cctx.spects = [units[2], units[3]];
    cctx.getActiveSpect = (n) => units[n] || null;
    const enemy = (): CmpCell => ({ x: 0, y: 0, size: Math.sqrt(90000), isPlayerCell: false });
    const L = cctx.legendmod = cctx.LM = Object.assign(cctx._cmp!, {
        cells: [] as CmpCell[], playerCellsMulti: [] as Array<{ x: number; y: number; size: number; spectator: number }>,
        play: false, playerCells: [] as CmpCell[], selectBiggestCell: false, camMinX: -1e4, camMinY: -1e4, camMaxX: 1e4, camMaxY: 1e4
    });
    L.playerCellsMulti = [{ x: 50, y: 0, size: 300, spectator: 3 }];
    cctx.multiboxPlayerEnabled = 2;
    L.cells = [enemy()];
    L.compareCells();
    const deadSel = L.cells[0].oppColor, deadFlag = L._lmUnitPlaying;
    cctx.multiboxPlayerEnabled = 3;
    L.cells = [enemy()];
    L.compareCells();
    const liveSel = L.cells[0].oppColor, liveFlag = L._lmUnitPlaying;
    check('compareCells: a dead selected unit is not playing (another unit\'s cells made every enemy "much smaller")', deadSel === undefined, deadSel);
    check('compareCells: the selected live unit is the reference (900 vs 900)', liveSel === '#FFDC00', liveSel);
    check('main player dead: _lmUnitPlaying only while the selected unit has own cells (' + deadFlag + ' / ' + liveFlag + ')', deadFlag === false && liveFlag === true);
    const vs = src.indexOf('        setVirusStrokeColor(size) {'), ve = src.indexOf('        setAutoHideCellInfo(t) {', vs);
    const vctx = vm.createContext({ window: cctx, getActiveSpect: cctx.getActiveSpect, ogario: L, defaultSettings: { virusStrokeColor: 'DEF' } });
    const app = vm.runInContext('({\n' + src.slice(vs, ve) + '})', vctx) as { setVirusStrokeColor(s: number): string };
    const virus = Math.sqrt(80000);
    const vLive = app.setVirusStrokeColor(virus);
    L._lmUnitPlaying = false;
    const vNone = app.setVirusStrokeColor(virus);
    check('virus colours with the main player dead: against the selected live unit (800 vs 900), none without one (' + vLive + ' / ' + vNone + ')', vLive === '#FFDC00' && vNone === 'DEF');
    const gates = (src.match(/\((LM|lm)\.play \|\| \1\._lmUnitPlaying\)/g) || []).length;
    check('the opponent colour rings (2: 2D and WebGL) and the virus colours (3: Canvas, GL _lmGlVirus, and Pixi) are drawn for the selected live unit, not only while playing (' + gates + ')', gates === 5);
}

/* ---- jelly ---- */
{
    const J = benchDense.loadJelly() as {
        Cell: new () => { id?: number; x?: number; y?: number; size?: number; isVirus?: boolean; isFood?: boolean; removed?: boolean; invisible?: boolean; points: Array<{ parent: unknown }>; pointsVel?: unknown[]; maxPointRad?: number; _lmMbTwin?: unknown };
        LM: { cells: unknown[]; prepareJellyCells(cells: unknown[], out: unknown[]): void };
        window: { _lmJellyPointPool?: Array<{ parent: unknown }> };
    };
    benchDense.setCamera(J as unknown as Parameters<typeof benchDense.setCamera>[0]);
    const body = (id: number, x: number) => Object.assign(new J.Cell(), { id, x, y: 0, size: 100, isVirus: false, isFood: false, removed: false, invisible: false, points: [], pointsVel: [], maxPointRad: 0 });
    const a = body(1, 0), b = body(2, 3);
    J.LM.cells = [a, b];
    J.LM.prepareJellyCells(J.LM.cells, []);
    const old = b.points.slice();
    b.invisible = true; b._lmMbTwin = a;
    J.LM.prepareJellyCells(J.LM.cells, []);
    const pool = J.window._lmJellyPointPool || [];
    check('hidden multibox copy: its jelly point records go back to the pool once each, holding no cell',
        old.length >= 5 && b.points.length === 0 && old.every((p) => pool.indexOf(p) >= 0 && p.parent === null) &&
        new Set(pool).size === pool.length && !a.points.some((p) => pool.indexOf(p) >= 0));
}

/* ---- split range (drawHelpers) with multibox units ---- */
{
    const a = src.indexOf('                if (defaultmapsettings.splitRange) {\n');
    const b = src.indexOf('/* Triple split range', a);
    const calls: Array<[string, unknown, Array<{ id: number; size: number }>]> = [];
    const R = {
        ctx: {},
        drawSplitRange(_ctx: unknown, e: unknown, players: Array<{ id: number; size: number }>) { calls.push(['range', e, players]); },
        drawDoubleSplitRange(_ctx: unknown, e: unknown, players: Array<{ id: number; size: number }>) { calls.push(['double', e, players]); }
    };
    const own = (n: number) => { const list = [{ id: n, size: 100 }]; return { number: n, player: true, active: true, playerMass: 500, playerCellIDs: [n], getOwnPlayerCells: () => list, list }; };
    const u2 = own(2), u5 = own(5), dead = Object.assign(own(9), { playerCellIDs: [] as number[] });
    const fm = { number: 3, player: false, playerCellIDs: [7], getOwnPlayerCells: () => [{ id: 7, size: 50 }] };
    const LMx = { playerMass: 500, playerCells: [{ id: 1, size: 80 }], selectBiggestCell: false, biggerSTECellsCache: ['E1'], biggerSTEDCellsCache: ['E2'], indexedCells: { 7: { id: 7, size: 50 } } };
    /* only a living unit of ours draws (lmMbAlive of the engine; lmMbUnitValid: every unit listed here is current) */
    const ai = src.indexOf('function lmMbAlive(');
    const alive = new Function('window', src.slice(ai, src.indexOf('\n}\n', ai) + 3) + 'return lmMbAlive;')({ legendmod: LMx });
    const run = new Function('LM', 'spects', 'defaultmapsettings', 'lmMbAlive', 'lmMbUnitValid', src.slice(a, b)) as
        (this: typeof R, l: typeof LMx, s: unknown[], d: { splitRange: boolean }, al: unknown, va: (sp: unknown) => boolean) => void;
    const frame = () => { calls.length = 0; run.call(R, LMx, [fm, u2, dead, u5], { splitRange: true }, alive, () => true); return calls.slice(); };
    const f1 = frame(), f2 = frame();
    const unitLists = (f: typeof calls) => f.filter((c) => c[2] && c[2] !== LMx.playerCells).map((c) => c[2]);
    check('split range: each unit draws from its own cell index (the same list every frame)', unitLists(f1).length === 4 && unitLists(f1).every((l, i) => l === unitLists(f2)[i]) &&
        unitLists(f1)[0] === u2.list && unitLists(f1)[2] === u5.list);
    check('split range: a Full Map spectator and a dead unit draw no own rings', !f1.some((c) => c[2] && (c[2][0].id === 7 || c[2][0].id === 9)));
    check('split range: the enemy rings are drawn once (by the main player)', f1.filter((c) => c[1] === LMx.biggerSTECellsCache).length === 1);
    check('split range: no list is built per unit per frame', !/var unitCells = \[\];/.test(src.slice(a, b)));
}

/* ---- the action resolver ---- */
{
    const fnOf = (name: string): string => { const i = src.indexOf('\nfunction ' + name + '('); return i < 0 ? '' : src.slice(i + 1, src.indexOf('\n}\n', i) + 3); };
    interface ActiveRes { target: unknown; cells: unknown[]; index: number; minMass: number; maxMass: number; mass: number; refMass: number; playing: boolean }
    const actx = vm.createContext({ Math, Number }) as {
        window?: unknown;
        spects?: unknown[];
        legendmod?: { play: boolean; socket: Record<string, unknown>; playerCells?: unknown[] };
        multiboxPlayerEnabled?: number;
        lmActiveUnit?: (lite?: boolean) => ActiveRes;
        lmSessionType?: () => string;
    };
    actx.window = actx;
    vm.runInContext(fnOf('getActiveSpect') + fnOf('lmActiveUnit'), actx);
    let reads = 0;
    const u = { number: 2, player: true, active: true, socket: {}, connectionGeneration: 3, playerCellIDs: [1], playerMass: 50, getOwnPlayerCells() { reads++; return [{ size: 100 }]; } };
    actx.spects = [u];
    actx.legendmod = { play: true, socket: {}, get playerCells() { reads++; return []; } };
    actx.multiboxPlayerEnabled = 2;
    const lite = actx.lmActiveUnit!(true);
    actx.multiboxPlayerEnabled = 0;
    const liteMain = actx.lmActiveUnit!(true);
    const litereads = reads;
    actx.multiboxPlayerEnabled = 2;
    const full = actx.lmActiveUnit!();
    check('lmActiveUnit(true) copies no cells (unit and main player); the full form still does', litereads === 0 && lite.target === u && liteMain.target === actx.legendmod &&
        !('cells' in lite) && full.cells.length === 1 && full.index === 1, litereads);
    const own = [{ size: 100 }, { size: 50 }];
    u.getOwnPlayerCells = () => own;
    const f1 = actx.lmActiveUnit!(), f1cells = f1.cells, f1min = f1.minMass, f1max = f1.maxMass;
    own[1].size = 30;
    const f2 = actx.lmActiveUnit!();
    check('lmActiveUnit(): the same result and cells list each call, its stats from this call', f2 === f1 && f2.cells === f1cells && f1min === 25 && f1max === 100 &&
        f2.minMass === 9 && f2.maxMass === 100 && f2.mass === 50 && f2.playing === true);
    own.length = 0;
    const f3 = actx.lmActiveUnit!();
    check('lmActiveUnit(): no own cell: not playing, mass / min / max / ref 0 (playerMass still says 50)', f3.playing === false && f3.mass === 0 && f3.minMass === 0 &&
        f3.maxMass === 0 && f3.refMass === 0 && f3.cells.length === 0);
    vm.runInContext(fnOf('lmSessionType') + 'var __au = lmActiveUnit; lmActiveUnit = function (lite) { if (lite !== true) throw new Error("full form"); return __au(true); };', actx);
    own.push({ size: 80 });
    const liveUnit = actx.lmSessionType!();
    own.length = 0;
    const deadUnit = actx.lmSessionType!();
    actx.multiboxPlayerEnabled = 0;
    const mainNoCells = actx.lmSessionType!();
    actx.legendmod = { play: true, socket: {}, playerCells: [{ size: 60, removed: true }, { size: 60 }] };
    const mainLive = actx.lmSessionType!();
    actx.legendmod.play = false;
    const mainDead = actx.lmSessionType!();
    check('lmSessionType: live while the player you control has an own cell (the lite resolver only), else menu',
        liveUnit === 'live' && deadUnit === 'menu' && mainNoCells === 'menu' && mainLive === 'live' && mainDead === 'menu');
}

/* ---- ghost cells ---- */
{
    const a = src.indexOf('function _lmGhostMatch('), b = src.indexOf('\nfunction _lmGhostGroups(', a);
    const body = a >= 0 && b > a ? src.slice(a, b) : '';
    const consts = (src.match(/\nvar LM_GHOST_ID_MIN = ([\d.]+), LM_GHOST_ID_MAX = ([\d.]+), LM_GHOST_REACH = ([\d.]+);/) || []).slice(1).join();
    check('ghost match: one pass over the cells (one cells loop), the ghosts of its square of the reach grid, no per-ghost cell scan',
        !!body && (body.match(/for \(var i = 0; i < cells\.length; i\+\+\)/g) || []).length === 1 && (body.match(/cells\.length/g) || []).length === 1 &&
        /_lmGhostGrid\(n\);/.test(body) && /e0 = gs\[sq\], e1 = gs\[sq \+ 1\]/.test(body) && /for \(e = e0; e < e1; e\+\+\)/.test(body) && /\nfunction _lmGhostGrid\(n\)/.test(src));
    check('ghost match: the reach grid is kept while the ghosts in view are the same numbers (_lmGhostGridKept), not built every frame',
        /\nfunction _lmGhostGrid\(n\) \{\s+if \(_lmGhostGridKept\(n\)\)\s+return;/.test(src) && /\nfunction _lmGhostGridKept\(n\)/.test(src));
    check('ghost match: LM_GHOST_ID_MIN 0.5, LM_GHOST_ID_MAX 1.5, LM_GHOST_REACH 2.5 kept', consts === '0.5,1.5,2.5');
}

/* AP-17: the friend arrow */
{
    const reads = src.match(/arrowFB\[0\]\.visible(?! = )[^\n]{0,60}/g) || [];
    const live = reads.filter((s) => /^arrowFB\[0\]\.visible && LM\.arrowFB\[0\]\.seq === \(LM\._connectSeq \|\| 0\)/.test(s));
    check('friend arrow: its 3 per-frame readers check the connection (seq === _connectSeq), no other visible read', reads.length === 3 && live.length === 3);
    check('friend arrow: opcode 160 stores the connection with the position', /fbArrow\.visible = true;[\s\S]{0,700}fbArrow\.seq = this\._connectSeq \|\| 0;/.test(src));
}

/* ---- PERF-12: updateTarget (app-targeting.js, real code) looks #target-skin and its img up once and
 * writes the background and the picture only on change ---- */
{
    interface HudEl { 0?: { isConnected: boolean }; css(k: string, v?: string): HudEl; attr(k: string, v?: string): HudEl | string | undefined; text(): HudEl; html(): HudEl }
    const els: Record<string, HudEl> = {}, attrs: Record<string, string> = {};
    let q: Record<string, number> = {}, cssW = 0, attrW = 0;
    const $ = (sel: string): HudEl => {
        q[sel] = (q[sel] || 0) + 1;
        const el: HudEl = els[sel] || (els[sel] = {
            css(_k, v) { if (v !== undefined) cssW++; return el; },
            attr(k, v) { if (v === undefined) return attrs[sel + ' ' + k]; attrW++; attrs[sel + ' ' + k] = v; return el; },
            text() { return el; }, html() { return el; }
        });
        return el;
    };
    const app = { escapeHTML: (s: string) => s, shortMassFormat: (m: number) => String(m), calculateMapSector: () => 'C3', targetStatus: 1, customSkinsCache: {} };
    const hctx: Record<string, unknown> = { $, Number, String, Date, Math, ogario: { setTargetPosition() { }, targetDistance: 0 }, textLanguage: { targetDistance: 'd', targetMass: 'm' }, application: app, legendmod: {} };
    hctx.window = hctx; vm.createContext(hctx);
    const guard = _lmReadSource('LMexpress/engine/core/boot/lib-guard.js'), ga = guard.indexOf('window._lmMergeDescriptors = function'), gb = guard.indexOf('window._lmCore_boot_lib_guard', ga);
    vm.runInContext(guard.slice(ga, gb), hctx);
    vm.runInContext(_lmReadSource('LMexpress/engine/core/app/app-targeting.js'), hctx);
    const upd: unknown = Reflect.get(app, 'updateTarget');
    if (typeof upd !== 'function') throw new Error('updateTarget missing in app-targeting.js');
    const call = (color: string): void => { upd.call(app, 'Mate', '', 100, 100, 500, color); };
    const reset = (): void => { q = {}; cssW = 0; attrW = 0; };
    const skinQ = (): number => (q['#target-skin'] || 0) + (q['#target-skin img'] || 0);
    call('#ff0000');
    check('updateTarget, first call: background and blank picture written once, both elements looked up', cssW === 1 && attrW === 1 && q['#target-skin'] === 1 && q['#target-skin img'] === 1, [cssW, attrW, skinQ()]);
    reset();
    for (let i = 0; i < 100; i++) call('#ff0000');
    check('updateTarget: 100 unchanged calls give 0 css / attr writes and 0 #target-skin lookups', cssW === 0 && attrW === 0 && skinQ() === 0, [cssW, attrW, skinQ()]);
    reset(); call('#00ff00');
    check('updateTarget: a new colour is one css write, no lookup', cssW === 1 && attrW === 0 && skinQ() === 0, [cssW, attrW, skinQ()]);
    /* the HUD rebuilt: the cached node left the page; the next call looks both up again and writes
     * the colour and the picture to the new nodes (the DOM src stays the authority) */
    els['#target-skin'][0] = { isConnected: false }; delete els['#target-skin']; delete els['#target-skin img']; delete attrs['#target-skin img src'];
    reset(); call('#00ff00'); call('#00ff00');
    check('updateTarget after the HUD was rebuilt: one lookup each, colour and picture written again once', q['#target-skin'] === 1 && q['#target-skin img'] === 1 && cssW === 1 && attrW === 1, [cssW, attrW, skinQ()]);
}

console.log(failed ? 'FAILED: ' + failed : 'all hotpaths checks passed');
process.exit(failed ? 1 : 0);
