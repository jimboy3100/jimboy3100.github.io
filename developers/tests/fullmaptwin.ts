// Live Full Map slice through the real multibox / Full Map hide step (lmMultiboxPositionTwin and the
// frame compaction cut from drawRender in ogario.v4.js): agar.io gives every connection its own
// colour for one player cell, so copies are matched by kind, size, server name and time-aligned
// position, never by colour. Checks, on 19 frames (every 5th of 91, 2.6 s) of a live agar.io FFA
// capture (main + 15 Full Map spectators gliding to their tiles, so views overlap a lot): every
// physical cell is drawn once (cells seen by up to 10 connections, each copy in its own server
// colour), a cell next to a copy is never hidden, the drawn copy does not switch while the same
// connections see the cell, and the drawn colour does not change.
// Usage: node developers/tests/fullmaptwin.js [ogario.v4.js]
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import vmGlobal = require('./lib/vm-global');
import MB = require('./lib/mbplayers');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { globalContext } = vmGlobal; /* a global without the sandbox interceptor (lib/vm-global.js) */

interface TwinCell {
    id: number;
    spectator: number;
    color: string;
    _lmRawColor: string;
    isFood: boolean;
    removed: boolean;
    invisible: boolean;
    isVirus: boolean;
    isEjected: boolean;
    isPlayerCell: boolean;
    isPlayerCellMulti: boolean;
    x?: number;
    y?: number;
    targetX?: number;
    targetY?: number;
    size?: number;
    targetSize?: number;
    updateTime?: number;
    _lmVX?: number;
    _lmVY?: number;
    _lmSrvName?: string | undefined;
    _lmMbPut?: boolean;
    _lmMbLookT?: number;
    _lmGen?: number;
    _lmMbTwin?: TwinCell | null;
}

interface TwinSpect {
    number: number;
    staticX: number;
    time?: number;
    _lmCoverageOk?: () => boolean;
    _lmServerViewDisplay?: (out: number[]) => number[] | null;
    _lmWorldStamp?: () => number;
    _lmFeedOk?: () => boolean;
}

interface TwinLm {
    cells: TwinCell[];
    indexedCells: Record<number, TwinCell>;
    time: number;
    srvViewMinX?: number;
    srvViewMinY?: number;
    srvViewMaxX?: number;
    srvViewMaxY?: number;
    _lmLastWorldUpdate?: number;
}

interface TwinContext extends Record<string, unknown> {
    window: { legendmod: TwinLm; spects: TwinSpect[] };
    _c?: TwinCell;
    _a?: Record<string, unknown>;
    _b?: Record<string, unknown>;
    _live?: TwinCell[];
    _frame: () => void;
    lmMbLookPut?: (...args: unknown[]) => unknown;
    _lmMbFreshView: (sp: TwinSpect, now: number, out: number[]) => number[] | null;
}

interface TwinFix {
    fields: number;
    strs: string[];
    frames: [number, number[]][];
}

interface GtCellSnap {
    id: number;
    spectator: number;
    size: number;
    _lmSrvName: string | undefined;
    _lmRawColor: string;
    targetX: number;
    targetY: number;
    updateTime: number;
    _lmVX: number;
    _lmVY: number;
    drawn: boolean;
    colour: string;
}

interface GtFrame {
    now: number;
    cells: GtCellSnap[];
}

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/ogario.v4.js')).replace(/\r\n/g, '\n');
const start = src.indexOf('var LM_UNIT_ID_STEP');
const endMark = src.indexOf('function lmMultiboxPositionTwin(');
const end = src.indexOf('\n}\n', endMark);
if (start < 0 || endMark < 0 || end < 0) throw new Error('multibox twin functions not found in ogario.v4.js');
const code = src.slice(start, end + 3);
/* the frame compaction: renderFrame's _lmFrameCompact from var _cW = 0 to the end of its body */
const ca = src.indexOf('var _cW = 0;'), cb = src.indexOf('\n        },', ca);
if (ca < 0 || cb < 0) throw new Error('frame compaction not found in ogario.v4.js');
const compact = src.slice(ca, cb);
/* the frame: its hide step (lmMbFrameHide, before compareCells), then the compaction */
const loop = 'function _frame() { var LM = window.legendmod, i, cell;\nlmMbFrameHide();\n' + compact + '\n}';

let failed = 0;
function check(name: string, ok: unknown, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
}

const fix = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib/fullmap-twin-live.json'), 'utf8')) as TwinFix;
const NF = fix.fields, S = fix.strs, T0 = 100000;
/* the capture through the hide step; lagOf(n): how many ms connection n's (0: the main socket's)
 * world updates are behind (GP-10: sockets held up) */
function replayLive(lagOf: ((conn: number) => number) | null) {
    const spects: TwinSpect[] = [];
    for (let k = 1; k <= 15; k++) spects.push({ number: k, staticX: 0 });
    const ctx = globalContext({
        window: { legendmod: { cells: [], indexedCells: {}, time: 0 } as TwinLm, spects },
        Number, Math, Map, Float64Array, Int32Array, Array
    }) as unknown as vm.Context & TwinContext;
    vm.runInContext(code + '\n' + loop, ctx);
    const LM = ctx.window.legendmod;

    const obs = new Map<number, TwinCell>();
    const conns = new Set<number>();
    const gtFrames: GtFrame[] = [];
    for (const [ft, rows] of fix.frames) {
        const now = T0 + ft, seen = new Set<TwinCell>();
        for (let o = 0; o < rows.length; o += NF) {
            const conn = rows[o], key = rows[o + 1], fl = rows[o + 7];
            conns.add(conn);
            let c = obs.get(key);
            /* a cell that left the view and came back is a new cell object, as in LM */
            if (!c || c.removed) {
                const raw = S[rows[o + 5]];
                c = {
                    id: key, spectator: conn, color: raw, _lmRawColor: raw, isFood: false, removed: false, invisible: false,
                    isVirus: !!(fl & 4), isEjected: !!(fl & 8), isPlayerCell: !!(fl & 16), isPlayerCellMulti: !!(fl & 32)
                };
                obs.set(key, c);
                LM.cells.push(c);
            }
            const nick = rows[o + 6] >= 0 ? S[rows[o + 6]] : null;
            /* as the parsers do with a player cell's first record and with a name that comes later:
             * the player's look on its connection (lmMbLookPut, from the colour the piece has), which
             * the piece joins */
            if ((!c._lmMbPut || (nick && c._lmSrvName !== nick)) && typeof ctx.lmMbLookPut === 'function' && !c.isVirus && !c.isEjected && !c.isPlayerCell && !c.isPlayerCellMulti) {
                ctx._c = c;
                c._lmMbPut = true;
                vm.runInContext('lmMbApplyLook(_c, lmMbLookPut(' + conn + ', 0, _c._lmRawColor, ' + JSON.stringify(nick || '') + ', _c.color, false))', ctx);
            }
            if (nick) c._lmSrvName = nick;
            c.x = c.targetX = rows[o + 2];
            c.y = c.targetY = rows[o + 3];
            c.size = c.targetSize = rows[o + 4];
            c.updateTime = T0 + rows[o + 8];
            c._lmVX = rows[o + 9] / 1000;
            c._lmVY = rows[o + 10] / 1000;
            seen.add(c);
        }
        for (const c of obs.values()) if (!c.removed && !seen.has(c)) c.removed = true;
        /* each connection's server view (the capture has none): the box its cells reach this frame (a
         * cell touching the view is sent), fresh; a look is shared only inside both views */
        const box = new Map<number, number[]>(), wall = Date.now();
        for (const c of seen) {
            const b = box.get(c.spectator) || [Infinity, Infinity, -Infinity, -Infinity];
            b[0] = Math.min(b[0], c.x! - c.size!); b[1] = Math.min(b[1], c.y! - c.size!);
            b[2] = Math.max(b[2], c.x! + c.size!); b[3] = Math.max(b[3], c.y! + c.size!);
            box.set(c.spectator, b);
        }
        const b0 = box.get(0);
        if (b0) Object.assign(LM, { srvViewMinX: b0[0], srvViewMinY: b0[1], srvViewMaxX: b0[2], srvViewMaxY: b0[3], _lmLastWorldUpdate: wall - (lagOf ? lagOf(0) : 0) });
        for (const sp of spects) {
            const b = box.get(sp.number);
            sp.time = wall;
            sp._lmCoverageOk = () => true;
            sp._lmServerViewDisplay = (out) => { if (!b) return null; out[0] = b[0]; out[1] = b[1]; out[2] = b[2]; out[3] = b[3]; return out; };
            if (lagOf) sp._lmWorldStamp = () => wall - lagOf(sp.number);
        }
        LM.time = now;
        ctx._frame();
        /* this frame's state of each observation (the cell objects go on to the next frame) */
        const snap: GtCellSnap[] = [...seen].filter((c) => !c.isVirus && !c.isEjected).map((c) => ({
            id: c.id, spectator: c.spectator, size: c.targetSize!, _lmSrvName: c._lmSrvName,
            _lmRawColor: c._lmRawColor, targetX: c.targetX!, targetY: c.targetY!, updateTime: c.updateTime!,
            _lmVX: c._lmVX!, _lmVY: c._lmVY!, drawn: !c.invisible, colour: c.color
        }));
        gtFrames.push({ now, cells: snap });
    }
    return { ctx, LM, conns, gtFrames };
}
const R0 = replayLive(null), ctx = R0.ctx, conns = R0.conns, gtFrames = R0.gtFrames;

/* Ground truth, independent of the rule: copies of one cell are the mutual nearest cells of two
 * connections with the same size (2 %, it grows between packets) and name, within max(20, 0.2 r) + 60 ms of their speeds of each
 * other (positions moved to the frame's time), joined into one cell per group (one per connection). */
function truth(f: GtFrame): GtCellSnap[][] {
    const pos = (c: GtCellSnap): [number, number] => {
        const dt = Math.max(-200, Math.min(200, f.now - c.updateTime));
        return [c.targetX + c._lmVX * dt, c.targetY + c._lmVY * dt];
    };
    const P = new Map<GtCellSnap, [number, number]>(f.cells.map((c) => [c, pos(c)]));
    const same = (a: GtCellSnap, b: GtCellSnap) =>
        a.spectator !== b.spectator && Math.abs(a.size - b.size) <= Math.max(2, 0.02 * a.size) && (a._lmSrvName || '') === (b._lmSrvName || '');
    const d = (a: GtCellSnap, b: GtCellSnap) => Math.hypot(P.get(a)![0] - P.get(b)![0], P.get(a)![1] - P.get(b)![1]);
    const nearestOn = (a: GtCellSnap, conn: number): GtCellSnap | null => {
        let best: GtCellSnap | null = null, bd = Infinity;
        for (const b of f.cells) if (b.spectator === conn && same(a, b) && d(a, b) < bd) { bd = d(a, b); best = b; }
        return best;
    };
    const parent = new Map<GtCellSnap, GtCellSnap>(f.cells.map((c) => [c, c]));
    const root = (c: GtCellSnap): GtCellSnap => { while (parent.get(c) !== c) c = parent.get(c)!; return c; };
    const members = new Map<GtCellSnap, Set<number>>(f.cells.map((c) => [c, new Set([c.spectator])]));
    for (const a of f.cells) for (const b of f.cells) {
        if (a.id >= b.id || !same(a, b)) continue;
        const sp = Math.abs(a._lmVX) + Math.abs(a._lmVY) + Math.abs(b._lmVX) + Math.abs(b._lmVY);
        if (d(a, b) > Math.max(20, 0.2 * a.size) + 60 * sp) continue;
        if (nearestOn(a, b.spectator) !== b || nearestOn(b, a.spectator) !== a) continue;
        const ra = root(a), rb = root(b);
        if (ra === rb) continue;
        const ma = members.get(ra)!, mb = members.get(rb)!;
        if ([...mb].some((x) => ma.has(x))) continue;
        parent.set(rb, ra);
        for (const x of mb) ma.add(x);
    }
    const groups = new Map<GtCellSnap, GtCellSnap[]>();
    for (const c of f.cells) { const r = root(c); let arr = groups.get(r); if (!arr) { arr = []; groups.set(r, arr); } arr.push(c); }
    return [...groups.values()];
}

interface PrevInfo {
    rep: number | null;
    sig: string;
    colour: string | null;
    cols: Set<string>;
}

let groups = 0, multi = 0, maxCopies = 0, five = 0, sameColourCopies = 0, copies = 0, twice = 0, never = 0, hiddenAlone = 0;
let switches = 0, linked = 0, colourChanges = 0, colourLinked = 0, namelessChanges = 0, turnedBack = 0, sameCopiesChanges = 0;
const changedCells = new Map<number, number>();
let prev: Map<number, PrevInfo> | null = null;
for (const f of gtFrames) {
    const gs = truth(f), now = new Map<number, PrevInfo>();
    for (const g of gs) {
        groups++;
        const drawnCopies = g.filter((c) => c.drawn);
        if (g.length > 1) {
            multi++;
            copies += g.length;
            maxCopies = Math.max(maxCopies, g.length);
            if (g.length >= 5) five++;
            if (new Set(g.map((c) => c._lmRawColor)).size !== g.length) sameColourCopies++;
            if (drawnCopies.length > 1) twice++;
        } else if (!drawnCopies.length) hiddenAlone++;
        if (!drawnCopies.length && g.length > 1) never++;
        const rep = drawnCopies[0] || null, sig = g.map((c) => c.id).sort((a, b) => a - b).join(',');
        const seenCols = new Set<string>();
        for (const c of g) { const h = prev && prev.get(c.id); if (h) for (const x of h.cols) seenCols.add(x); }
        if (rep) seenCols.add(rep.colour);
        for (const c of g) now.set(c.id, { rep: rep ? rep.id : null, sig, colour: rep ? rep.colour : null, cols: seenCols });
        if (prev && rep) {
            const p = g.map((c) => prev!.get(c.id)).find(Boolean);
            if (p && p.rep) {
                colourLinked++;
                if (p.colour !== rep.colour) {
                    colourChanges++;
                    /* a look is shared between copies proven to be one cell: a cell changes colour
                     * only when its copies first meet (another set of connections sees it) and
                     * take the one look, never back, never while the same copies see it */
                    if (!rep._lmSrvName) namelessChanges++;
                    if (p.cols.has(rep.colour)) turnedBack++;
                    if (p.sig === sig) sameCopiesChanges++;
                    for (const c of g) changedCells.set(c.id, (changedCells.get(c.id) || 0) + 1);
                }
                if (p.sig === sig) { linked++; if (p.rep !== rep.id) switches++; }
            }
        }
    }
    prev = now;
}
console.log('slice: ' + gtFrames.length + ' frames, ' + conns.size + ' connections, ' + groups + ' cells (frames x cells), ' + multi + ' seen by 2 to ' + maxCopies + ' connections (' + copies + ' copies)');
check('live slice: cells seen by 5 or more connections at once', conns.size >= 5 && maxCopies >= 5 && five >= 50, conns.size + ' connections, ' + five + ' cells seen by 5 or more, max ' + maxCopies + ' copies');
check('every copy of one cell has its own server colour (colour cannot match copies)', multi > 300 && sameColourCopies === 0, sameColourCopies + ' of ' + multi);
/* at most 0.5 %: a piece of a split that moment (its speed from two packets differs a lot between
 * connections) is where the reference and the rule can disagree (none in this slice; in an earlier
 * capture one piece of a 4-way split, radius 50 to 53 at 600 units/s, in 726) */
check('each cell seen by several connections is drawn exactly once', twice <= multi * 0.005 && never === 0, twice + ' drawn twice, ' + never + ' not drawn, of ' + multi);
check('a cell seen by one connection only is never hidden', hiddenAlone <= (groups - multi) * 0.005, hiddenAlone + ' of ' + (groups - multi));
check('the drawn copy does not switch while the same connections see the cell', linked > 200 && switches === 0, switches + ' of ' + linked);
/* (no change at all while every pair of near copies shared its look: that also gave a look to the
 * wrong player, and left the player's other pieces in their own colour) */
/* The drawn colour of a cell changes only once, when its player's two looks meet: two tiles that
 * each showed the player in a colour of its own until one of its pieces is seen by both (that
 * piece's copies, and the player's other pieces on the tile whose look gives way, take the one
 * look). On this capture exactly two: "Russia HUILO" whose copies on tiles 7 and 13 first meet
 * (another set of copies), and a nameless piece on tile 7 alone (the same copies) whose sibling
 * there met tile 1's copy (before the fix it stayed in its own colour beside that sibling: the
 * player in two colours). Never back, never twice. */
const twiceChanged = [...changedCells.values()].filter((n) => n > 1).length;
check('the drawn colour of a cell never turns back and changes at most once', colourLinked > 200 && turnedBack === 0 && twiceChanged === 0,
    turnedBack + ' back, ' + twiceChanged + ' twice, of ' + colourLinked);
check('the drawn colour changes only when the player\'s looks meet: 2 on this capture (1 with the same copies)', colourChanges <= 2 && sameCopiesChanges <= 1,
    colourChanges + ' (' + (colourChanges - namelessChanges) + ' named, ' + namelessChanges + ' nameless, ' + sameCopiesChanges + ' with the same copies) of ' + colourLinked);

/* GP-10 (handoff 2026-11-30): Full Map spectate with sockets held up: the main socket's world updates
 * 2 s behind (its view is not the primary one then) and the tile that draws the most shared cells
 * 600 ms behind the other tiles (a seam where two tiles' packets come apart). A cell a tile in step
 * sees is drawn by that tile's copy, each cell once, the drawn copy kept while the same connections
 * see it. */
{
    const tally = (frames: GtFrame[], slow: number) => {
        const r = { multi: 0, twice: 0, never: 0, alone: 0, aloneHidden: 0, withSlow: 0, bySlow: 0, linked: 0, switches: 0, by: new Map<number, number>() };
        let prevRep: Map<number, { sig: string; rep: number | null }> | null = null;
        for (const f of frames) {
            const now = new Map<number, { sig: string; rep: number | null }>();
            for (const g of truth(f)) {
                const d = g.filter((c) => c.drawn), sig = g.map((c) => c.id).sort((a, b) => a - b).join(',');
                if (g.length > 1) {
                    r.multi++;
                    if (d.length > 1) r.twice++;
                    if (!d.length) r.never++;
                    if (d.length) r.by.set(d[0].spectator, (r.by.get(d[0].spectator) || 0) + 1);
                    if (g.some((c) => c.spectator === slow) && g.some((c) => c.spectator !== slow && c.spectator !== 0)) { r.withSlow++; if (d.length && d[0].spectator === slow) r.bySlow++; }
                } else { r.alone++; if (!d.length) r.aloneHidden++; }
                for (const c of g) now.set(c.id, { sig, rep: d.length ? d[0].id : null });
                const p = prevRep && g.map((c) => prevRep!.get(c.id)).find(Boolean);
                if (p && p.sig === sig && p.rep && d.length) { r.linked++; if (p.rep !== d[0].id) r.switches++; }
            }
            prevRep = now;
        }
        return r;
    };
    const a0 = tally(gtFrames, -1), slow = [...a0.by.entries()].filter(([n]) => n > 0).sort((x, y) => y[1] - x[1])[0][0];
    const a = tally(gtFrames, slow), b = tally(replayLive((n) => (n === 0 ? 2000 : n === slow ? 600 : 0)).gtFrames, slow);
    check('GP-10 tile ' + slow + ' 600 ms behind the other tiles, the main socket 2 s: a cell another tile sees is drawn by that one (' + b.bySlow + ' of ' + b.withSlow +
        ' by tile ' + slow + ', in step ' + a.bySlow + '), each cell once (' + b.twice + ' twice, ' + b.never + ' never, of ' + b.multi + '), the drawn copy kept (' + b.switches + ' switches of ' + b.linked + ')',
    a.bySlow > 50 && b.bySlow === 0 && b.twice <= b.multi * 0.005 && b.never === 0 && b.switches === 0 && b.linked > 200);
    /* a cell only the slow tile has, well inside another tile's fresh view, is not drawn (that tile
     * would have it: the frozen copy of a cell that moved on or went); the capture's views are the
     * boxes of each connection's cells (no server view was recorded) and its copies are not frozen, so
     * this only counts them */
    console.log('info GP-10 cells seen by one connection: ' + a.aloneHidden + ' of ' + a.alone + ' hidden in step, ' + b.aloneHidden + ' of ' + b.alone + ' with tile ' + slow + ' behind');
}

/* The shared colour cache (_lmMbLooks, real _lmMbLookSet / lmMbLookOf): at its cap of 4096 keys
 * it was cleared whole, and a live player's look, stamped on the cell as stored, was never stored
 * again (its copies' split pieces lost the shared colour); a server name that came after the first
 * store was never stored under the name either. */
{
    vm.runInContext('lmMbLooksReset()', ctx);
    ctx._live = [];
    vm.runInContext('for (var p = 0; p < 20; p++) _live.push({ spectator: 3, _lmGen: 1, _lmRawColor: "#1122" + (10 + p), _lmSrvName: "p" + p, color: "#4455" + (10 + p), _lmMbLookT: 10 });' +
        /* 5000 other looks, one per frame, while the 20 live ones are stored each frame (lmMbShareLook) */
        'for (var i = 0; i < 5000; i++) { _lmMbLookSet({ spectator: 4, _lmGen: 1, _lmRawColor: "#a" + i, _lmSrvName: "o" + i, color: "#b" + i, _lmMbLookT: 11 }); for (var q = 0; q < 20; q++) _lmMbLookSet(_live[q]); }', ctx);
    const kept = vm.runInContext('_live.filter(function (c, p) { var e = lmMbLookOf(3, 1, "#1122" + (10 + p), "p" + p); return e && e.c === c.color; }).length', ctx) as number;
    const size = vm.runInContext('_lmMbLooks.size', ctx) as number;
    check('colour cache past 4096 keys: the 20 live players keep their shared colour, the map stays capped', kept === 20 && size <= 4096, kept + ' of 20, size ' + size);
    const oldest = vm.runInContext('!!lmMbLookOf(4, 1, "#a0", "o0")', ctx);
    check('colour cache past 4096 keys: the oldest unused look is the one dropped', !oldest);
    /* a live player's look (its piece in the world, not matched, so not stored again) is not the
     * one dropped at the cap: 5000 other keys later its split pieces still find it */
    vm.runInContext('lmMbLooksReset(); var _W = { id: 99001, spectator: 3, _lmGen: 1, _lmRawColor: "#77aa00", _lmSrvName: "W", color: "#77aa00", _lmMbLookT: 3 };' +
        'window.legendmod.indexedCells[_W.id] = _W; var _wE = _lmMbLookSet(_W);' +
        'for (var i = 0; i < 5000; i++) _lmMbLookSet({ spectator: 4, _lmGen: 1, _lmRawColor: "#d" + i, _lmSrvName: "w" + i, color: "#e" + i, _lmMbLookT: 12 });', ctx);
    const wKept = vm.runInContext('lmMbLookOf(3, 1, "#77aa00", "W") === _wE && _wE.l[0] === _W', ctx), wSize = vm.runInContext('_lmMbLooks.size', ctx) as number;
    vm.runInContext('delete window.legendmod.indexedCells[_W.id]', ctx);
    check('colour cache past 4096 keys: a live player\'s look not stored again is kept, the map stays capped', wKept && wSize <= 4096, wKept + ', size ' + wSize);
    /* a look only read (a player stored once, whose new pieces read it) stays; a pair stored
     * every frame is not stored again whenever another look is dropped (no global churn) */
    vm.runInContext('lmMbLooksReset(); var _P = { spectator: 7, _lmGen: 1, _lmRawColor: "#aa0000", _lmSrvName: "P", color: "#00ff00", _lmMbLookT: 5 }; _lmMbLookSet(_P);' +
        'var _Q = { spectator: 8, _lmGen: 1, _lmRawColor: "#bb0000", _lmSrvName: "Q", color: "#0000ff", _lmMbLookT: 6 }; _lmMbLookSet(_Q);' +
        'var _qSets = 0, _set = _lmMbLooks.set; _lmMbLooks.set = function (k, v) { if (k === "8.1|#bb0000|Q") _qSets++; return _set.call(this, k, v); };' +
        'for (var i = 0; i < 4100; i++) { _lmMbLookSet({ spectator: 2, _lmGen: 1, _lmRawColor: "#c" + i, _lmSrvName: "n" + i, color: "#123456", _lmMbLookT: i });' +
        ' _lmMbLookSet(_Q); if (i % 1000 === 999) lmMbLookOf(7, 1, "#aa0000", "P"); } delete _lmMbLooks.set;', ctx);
    check('colour cache: a live look that is only read survives 4100 new keys', !!vm.runInContext('lmMbLookOf(7, 1, "#aa0000", "P")', ctx));
    const qSets = vm.runInContext('_qSets', ctx) as number;
    check('colour cache: a pair stored every frame is stored again only when its own look is dropped (' + qSets + ' of 4100 frames)', qSets <= 1 && !!vm.runInContext('lmMbLookOf(8, 1, "#bb0000", "Q")', ctx), qSets);
    vm.runInContext('var _late = { spectator: 5, _lmGen: 1, _lmRawColor: "#010203", _lmSrvName: null, color: "#0a0b0c", _lmMbLookT: 20 };' +
        '_lmMbLookSet(_late); _late._lmSrvName = "carol"; _lmMbLookSet(_late);', ctx);
    check('colour cache: a server name that arrives later is stored under the name', !!vm.runInContext('lmMbLookOf(5, 1, "#010203", "carol")', ctx));
    vm.runInContext('_lmMbLookSet({ spectator: 6, _lmGen: 1, _lmRawColor: "#111111", _lmSrvName: "same", color: "#aa0000", _lmMbLookT: 30 });' +
        '_lmMbLookSet({ spectator: 6, _lmGen: 1, _lmRawColor: "#222222", _lmSrvName: "same", color: "#00aa00", _lmMbLookT: 31 });', ctx);
    const a = vm.runInContext('lmMbLookOf(6, 1, "#111111", "same")', ctx) as { c: string } | null;
    const b = vm.runInContext('lmMbLookOf(6, 1, "#222222", "same")', ctx) as { c: string } | null;
    check('colour cache: two players of one name with other server colours keep their own looks', !!a && !!b && a.c === '#aa0000' && b.c === '#00aa00');
    vm.runInContext('lmMbLooksReset(); _lmMbLookSet(_live[0])', ctx);
    check('colour cache: a cell stored before a reset is stored again after it', !!vm.runInContext('lmMbLookOf(3, 1, "#112210", "p0")', ctx));
    /* two looks for one key: the older one (first shown) is kept, in whatever order they come;
     * it was the last one stored, so a new split piece took whichever came last */
    const order = (first: { color: string; _lmMbLookT: number }, second: { color: string; _lmMbLookT: number }): string | null => {
        vm.runInContext('lmMbLooksReset()', ctx);
        const k = { spectator: 6, _lmGen: 1, _lmRawColor: '#ee00ee', _lmSrvName: 'Two' };
        ctx._a = Object.assign({}, k, first);
        ctx._b = Object.assign({}, k, second);
        vm.runInContext('_lmMbLookSet(_a); _lmMbLookSet(_b);', ctx);
        const e = vm.runInContext('lmMbLookOf(6, 1, "#ee00ee", "Two")', ctx) as { c: string } | null;
        return e ? e.c : null;
    };
    const blue = { color: '#0000ee', _lmMbLookT: 5 }, green = { color: '#00ee00', _lmMbLookT: 7 }, red = { color: '#ee0000', _lmMbLookT: 5 };
    const r1 = order(blue, green), r2 = order(green, blue), r3 = order(blue, red), r4 = order(red, blue);
    check('colour cache: of two looks for one player the older is kept, in either order', r1 === '#0000ee' && r2 === '#0000ee', [r1, r2].join(' '));
    check('colour cache: two looks of the same age give the same result in either order', r3 === r4 && !!r3, [r3, r4].join(' '));
}

/* The look is shared only between copies that are proven to be one cell: the same server name
 * (both have one), sizes within 2 % and each in both connections' fresh server views (else the
 * connection that does not see it would see it). Two enemies at the edge between two tiles' views
 * matched as "copies": one took the other's colour for good, and its next split piece too. */
{
    const T = 4294967296;
    /* a fresh view of each connection: [x0, y0, x1, y1] by number (0: the main socket) */
    const views = (c: TwinContext, v: Record<number, number[]>) => {
        const L = c.window.legendmod, now = Date.now();
        if (v[0]) Object.assign(L, { srvViewMinX: v[0][0], srvViewMinY: v[0][1], srvViewMaxX: v[0][2], srvViewMaxY: v[0][3], _lmLastWorldUpdate: now });
        c.window.spects.forEach((sp) => {
            const r = v[sp.number];
            sp.time = now;
            sp._lmCoverageOk = () => true;
            sp._lmServerViewDisplay = (out) => { if (!r) return null; out[0] = r[0]; out[1] = r[1]; out[2] = r[2]; out[3] = r[3]; return out; };
        });
    };
    const mk = (L: TwinLm, id: number, sp: number, x: number, size: number, raw: string, name: string): TwinCell => {
        const o: TwinCell = {
            id, spectator: sp, x, y: 1000, targetX: x, targetY: 1000, size, targetSize: size,
            color: raw, _lmRawColor: raw, _lmGen: 1, _lmSrvName: name, updateTime: L.time, isFood: false, removed: false, invisible: false,
            isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false
        };
        L.cells.push(o);
        return o;
    };
    interface PairResult {
        X: TwinCell;
        Xs: TwinCell;
        Y: TwinCell;
        e: string | null;
        hid: boolean;
    }
    const pair = (name: string, dist: number, sizeY: number, v: Record<number, number[]>, mainX?: boolean): PairResult => {
        const c = fresh(2), L = c.window.legendmod;
        L.time = 1000;
        views(c, v);
        const X = mk(L, mainX ? 11 : T + 11, mainX ? 0 : 1, 1000, 32, '#ee00ee', name), Xs = mk(L, mainX ? 12 : T + 12, mainX ? 0 : 1, 3000, 32, '#ee00ee', name);
        const Y = mk(L, 2 * T + 99, 2, 1000 + dist, sizeY, '#00ee00', name);
        X._lmMbLookT = Xs._lmMbLookT = 500;
        Y._lmMbLookT = 100;
        L.time += 16; c._frame();
        const e = vm.runInContext('lmMbLookOf(' + (mainX ? 0 : 1) + ', 1, "#ee00ee", ' + JSON.stringify(name || '') + ')', c) as { c: string } | null;
        return { X, Xs, Y, e: e ? e.c : null, hid: Y.invisible || X.invisible };
    };
    const all = [-1e5, -1e5, 1e5, 1e5];
    const kept = (r: PairResult) => r.X.color === '#ee00ee' && r.Xs.color === '#ee00ee' && r.e !== '#00ee00';
    let r = pair('', 30, 32, { 0: all, 1: [0, 0, 1010, 2000], 2: [1020, 0, 4000, 2000] });
    check('two nameless enemies 30 apart at the edge between two tiles\' views: neither takes the other\'s colour', kept(r), [r.hid, r.X.color, r.e].join(' '));
    /* a nameless cell seen by two tiles, in both views: one cell (each tile would see the other's
     * copy), so the copies share the look (a nameless player drawn by another tile showed that
     * tile's colour) */
    r = pair('', 3, 32, { 0: all, 1: all, 2: all });
    check('one nameless cell seen by two tiles (same size, in both views): the copies share the older look', r.hid && r.X.color === '#00ee00' && r.Y.color === '#00ee00', [r.hid, r.X.color, r.Y.color].join(' '));
    /* two distinct cells 30 apart, both seen by both tiles in full views (named alike, or
     * nameless): each copy shares with its own cell's copy, no look goes to the other cell */
    for (const name of ['bob', '']) {
        const c = fresh(2), L = c.window.legendmod;
        L.time = 1000;
        views(c, { 0: all, 1: all, 2: all });
        const X1 = mk(L, T + 1, 1, 1000, 32, '#aa0000', name), Y1 = mk(L, T + 2, 1, 1030, 32, '#bb0000', name);
        const X2 = mk(L, 2 * T + 1, 2, 1000, 32, '#cc0000', name), Y2 = mk(L, 2 * T + 2, 2, 1030, 32, '#dd0000', name);
        X1._lmMbLookT = Y1._lmMbLookT = 500;
        X2._lmMbLookT = 100;
        Y2._lmMbLookT = 200;
        for (let f = 0; f < 3; f++) { L.time += 16; views(c, { 0: all, 1: all, 2: all }); c._frame(); }
        check('two distinct cells 30 apart in both full views (' + (name ? 'one nick' : 'nameless') + '): each keeps its own look',
            X1.color === '#cc0000' && X2.color === '#cc0000' && Y1.color === '#dd0000' && Y2.color === '#dd0000', [X1.color, X2.color, Y1.color, Y2.color].join(' '));
    }
    r = pair('bob', 30, 32, { 0: all, 1: [0, 0, 1010, 2000], 2: [1020, 0, 4000, 2000] });
    check('two enemies of one nick at the edge between two tiles\' views: no colour taken', kept(r), [r.hid, r.X.color, r.e].join(' '));
    r = pair('agar', 20, 34, { 0: all, 1: all, 2: all }, true);
    check('main and tile cells of one nick 6 % apart in size: no colour taken', kept(r), [r.hid, r.X.color, r.e].join(' '));
    r = pair('bob', 3, 32, { 0: all, 1: all, 2: all });
    check('one cell seen by two tiles (same name and size, in both views): the copies share the older look', r.hid && r.X.color === '#00ee00' && r.Y.color === '#00ee00', [r.hid, r.X.color, r.Y.color].join(' '));
    /* a teammate's team look on the main connection, an older plain look on a tile: both copies
     * and both connections end on the team look (each was set and reset in the same call) */
    {
        const c = fresh(2), L = c.window.legendmod;
        L.time = 50;
        views(c, { 0: all, 1: all, 2: all });
        const M = mk(L, 21, 0, 1000, 40, '#111111', 'Tea'), Tc = mk(L, T + 21, 1, 1002, 40, '#222222', 'Tea'), Ts = mk(L, T + 22, 1, 3000, 40, '#222222', 'Tea');
        c._M = M; c._T = Tc; c._S = Ts;
        vm.runInContext('lmMbApplyLook(_T, lmMbLookPut(1, 1, "#222222", "Tea", "#222222", false)); lmMbApplyLook(_S, lmMbLookPut(1, 1, "#222222", "Tea", "#222222", false));', c);
        L.time = 900;
        vm.runInContext('lmMbApplyLook(_M, lmMbLookPut(0, 1, "#111111", "Tea", "#3366ff", true));', c);
        const seen: string[] = [];
        for (let f = 0; f < 3; f++) { L.time += 16; views(c, { 0: all, 1: all, 2: all }); c._frame(); seen.push(M.color + '/' + Tc.color + '/' + Ts.color); }
        check('a team look on one connection and an older plain look on another: both end on the team look, the tile\'s other piece too', seen.every((s) => s === '#3366ff/#3366ff/#3366ff'), seen.join(' '));
    }
}
/* The raw-colour and nick keys are moved to the young end when read (they were never stored
 * again, so the cap dropped them first) */
{
    const c = fresh(2);
    vm.runInContext('lmMbLooksReset(); lmMbNickOwns(3, 1, "#aa0000", "Nick"); lmMbRawNote(3, 1, "#bb0000", "Raw", null, false);' +
        'for (var i = 0; i < 5000; i++) { _lmMbLookSet({ spectator: 4, _lmGen: 1, _lmRawColor: "#c" + i, _lmSrvName: "o" + i, color: "#123456", _lmMbLookT: 1 });' +
        ' if (i % 500 === 0) { lmMbNickOwns(3, 1, "#aa0000", "Nick"); lmMbRawName(3, 1, "#bb0000"); } }', c);
    check('colour cache: raw-colour and nick keys in use survive 5000 new looks', vm.runInContext('_lmMbLooks.has("3.1#Nick") && _lmMbLooks.has("3.1|#bb0000")', c));
    /* a known piece's next record reuses its look's key strings only for the same parts: another
     * connection, socket, server colour or name gets the key of its own parts */
    const run = (withCell: boolean): string => vm.runInContext('lmMbLooksReset(); var _p = { color: "#111111" }, _c = ' + withCell + ' ? _p : null;' +
        'lmMbApplyLook(_p, lmMbLookPut(5, 2, "#aa0000", "Kim", "#111111", false)); lmMbNickOwns(5, 2, "#aa0000", "Kim", _c); var _o = [];' +
        '[[5, 2, "#aa0000", "Kim"], [6, 2, "#aa0000", "Kim"], [5, 3, "#aa0000", "Kim"], [5, 2, "#ab0000", "Kim"], [5, 2, "#aa0000", "Kip"], [5, 2, "#aa0000", "Kim"]].forEach(function (a) {' +
        ' _o.push(lmMbLookPut(a[0], a[1], a[2], a[3], "#222222", false, _c).k + "/" + lmMbNickOwns(a[0], a[1], a[2], a[3], _c)); });' +
        '_o.concat(Array.from(_lmMbLooks.keys())).join(" ")', c) as string;
    const keys = run(true), plain = run(false);
    check('colour cache: a known piece reuses its look and nick key strings only for the same parts (the same keys, results and order as without it)',
        keys === plain && keys.indexOf('6.2|#aa0000|Kim/true 5.3|#aa0000|Kim/true 5.2|#ab0000|Kim/true 5.2|#aa0000|Kip/true') > 0, keys === plain ? 'same' : keys + ' | ' + plain);
}

/* ---------- the result does not depend on the order of LM.cells ---------- */
function fresh(n?: number): vm.Context & TwinContext {
    const sp: TwinSpect[] = [];
    for (let k = 1; k <= (n || 15); k++) sp.push({ number: k, staticX: 0 });
    const c = globalContext({ window: { legendmod: { cells: [], indexedCells: {}, time: 0 } as TwinLm, spects: sp }, Number, Math, Map, Float64Array, Int32Array, Array }) as unknown as vm.Context & TwinContext;
    vm.runInContext(code + '\n' + loop, c);
    return c;
}
/* hidden copies behind a copy that is hidden too (then the cell may be drawn by no connection) */
const chains = (cs: TwinCell[]) => cs.filter((c) => !c.removed && c.invisible && c._lmMbTwin && c._lmMbTwin.invisible).length;
const stateOf = (cs: TwinCell[]) => cs.map((c) => 'S' + c.spectator + ':' + (c.invisible ? 'H>' + (c._lmMbTwin ? 'S' + c._lmMbTwin.spectator : '-') : 'D')).join(' ');
{
    /* sources 1, 2, 3 see one named cell (radius 50) at x 0, 7 and 14: 1-2 and 2-3 are in
     * tolerance (8), 1-3 is not; in list order 2 could hide behind 1 and 3 behind the hidden 2 */
    const perms = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
    const seen = new Set<string>();
    let bad = 0;
    for (const p of perms) {
        const c = fresh(3), L = c.window.legendmod, cs: Record<number, TwinCell> = {};
        for (const s of p) {
            cs[s] = {
                id: s * 4294967296 + 1, spectator: s, x: [0, 0, 7, 14][s], y: 0, size: 50, targetSize: 50, color: '#3f3', _lmRawColor: '#3f3',
                isFood: false, removed: false, invisible: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _lmSrvName: 'X'
            };
            L.cells.push(cs[s]);
        }
        for (let f = 0; f < 3; f++) {
            L.time += 16; c._frame();
            const all = [cs[1], cs[2], cs[3]];
            seen.add(stateOf(all));
            if (chains(all) || all.some((x) => x.invisible && (!x._lmMbTwin || x._lmMbTwin.invisible))) bad++;
        }
    }
    check('one cell 0 / 7 / 14 on 3 sources: the same result in all 6 list orders and 3 frames, no hidden copy behind a hidden one',
        seen.size === 1 && bad === 0, [...seen].join(' | ') + ', bad ' + bad);
}
{
    /* the live slice again with LM.cells reversed and shuffled every frame */
    const rng = (seed: number) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
    const replay = (mode: string, seed: number) => {
        const c = fresh(15), L = c.window.legendmod, ob = new Map<number, TwinCell>(), rnd = rng(seed), out: { ids: string; chains: number }[] = [];
        for (const [ft, rows] of fix.frames) {
            const seen = new Set<TwinCell>();
            for (let o = 0; o < rows.length; o += NF) {
                const conn = rows[o], key = rows[o + 1], fl = rows[o + 7];
                let x = ob.get(key);
                if (!x || x.removed) {
                    const raw = S[rows[o + 5]];
                    x = {
                        id: key, spectator: conn, color: raw, _lmRawColor: raw, isFood: false, removed: false, invisible: false,
                        isVirus: !!(fl & 4), isEjected: !!(fl & 8), isPlayerCell: !!(fl & 16), isPlayerCellMulti: !!(fl & 32)
                    };
                    ob.set(key, x); L.cells.push(x);
                }
                const nick = rows[o + 6] >= 0 ? S[rows[o + 6]] : null;
                if (nick) x._lmSrvName = nick;
                x.x = x.targetX = rows[o + 2]; x.y = x.targetY = rows[o + 3];
                x.size = x.targetSize = rows[o + 4]; x.updateTime = T0 + rows[o + 8];
                x._lmVX = rows[o + 9] / 1000; x._lmVY = rows[o + 10] / 1000;
                seen.add(x);
            }
            for (const x of ob.values()) if (!x.removed && !seen.has(x)) x.removed = true;
            if (mode === 'rev') L.cells.reverse();
            if (mode === 'shuf') for (let i = L.cells.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = L.cells[i]; L.cells[i] = L.cells[j]; L.cells[j] = t; }
            L.time = T0 + ft; c._frame();
            const liveC = L.cells.filter((x) => !x.removed);
            out.push({ ids: liveC.filter((x) => !x.invisible).map((x) => x.id).sort((a, b) => a - b).join(','), chains: chains(liveC) });
        }
        return out;
    };
    const base = replay('nat', 1);
    let differ = 0, ch = base.reduce((a, r) => a + r.chains, 0);
    for (const [m, s] of [['rev', 1], ['shuf', 1], ['shuf', 2], ['shuf', 3]] as const) {
        const r = replay(m, s);
        differ += r.filter((x, i) => x.ids !== base[i].ids).length;
        ch += r.reduce((a, x) => a + x.chains, 0);
    }
    check('live slice in reversed and shuffled list orders: the same copies drawn every frame', differ === 0, differ + ' frames differ');
    check('live slice: no hidden copy behind a hidden copy, in any order', ch === 0, ch);
}

/* ---------- connections whose transform is not verified ---------- */
const feedMap = (c: TwinContext, m: Record<number, boolean>) => c.window.spects.forEach((s) => { s._lmFeedOk = () => m[s.number] !== false; });
const mkc = (L: TwinLm, id: number, sp: number, x: number, size: number, extra?: Partial<TwinCell>): TwinCell => {
    const o: TwinCell = Object.assign({
        id, spectator: sp, x, y: 1000, size, targetSize: size, color: '#3f3', _lmRawColor: '#3f3',
        isFood: false, removed: false, invisible: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false
    }, extra || {});
    L.cells.push(o);
    return o;
};
{
    /* unit 2 PROVISIONAL: its own cell "U" (mirrored, at a wrong place) lands on other players' unnamed cells */
    const c = fresh(3), L = c.window.legendmod;
    feedMap(c, { 2: false });
    const own = mkc(L, 2 * 4294967296 + 1, 2, 1000, 80, { isPlayerCellMulti: true, _lmSrvName: 'U' });
    const v3 = mkc(L, 3 * 4294967296 + 5, 3, 1003, 80);
    const m0 = mkc(L, 77, 0, 1002, 80);
    for (let f = 0; f < 2; f++) { L.time += 16; c._frame(); }
    check('unverified unit: its own cell stays drawn and hides no unnamed cell of a verified connection',
        !own.invisible && !m0.invisible && v3.invisible && v3._lmMbTwin === m0, stateOf([own, v3, m0]));
}
for (const order of [[3, 2], [2, 3]]) {
    /* a kept link to a copy whose connection turns CONFLICTED this frame */
    const c = fresh(3), L = c.window.legendmod, fm: Record<number, boolean> = {}, cs: Record<number, TwinCell> = {};
    feedMap(c, fm);
    for (const s of order) cs[s] = mkc(L, s * 4294967296 + 1, s, 500 + (s === 3 ? 2 : 0), 60, { _lmSrvName: 'P' });
    L.time += 16; c._frame();
    const before = stateOf([cs[2], cs[3]]);
    fm[2] = false;
    L.time += 16; c._frame();
    check('kept link to a copy of a connection that turns CONFLICTED (list order ' + order + '): the verified copy drawn alone',
        before === 'S2:D S3:H>S2' && cs[2].invisible && !cs[3].invisible && !cs[3]._lmMbTwin, before + ' -> ' + stateOf([cs[2], cs[3]]));
}
{
    const c = fresh(3), L = c.window.legendmod;
    const feeds = vm.runInContext('lmSrcFeeds', c) as (sp: unknown) => boolean;
    const mbFeeds = vm.runInContext('_lmMbFeeds', c) as (cell: { spectator: number }) => boolean;
    const a = mkc(L, 1 * 4294967296 + 1, 1, 0, 60), b = mkc(L, 3 * 4294967296 + 1, 3, 2, 60);
    c.window.spects.splice(0, 1); /* connection 1 gone from window.spects, its cell still listed */
    L.time += 16; c._frame();
    check('a connection that is not there does not feed; a spect.js without _lmFeedOk (older copy) does',
        feeds(null) === false && feeds({}) === true && mbFeeds({ spectator: 9 }) === false && mbFeeds({ spectator: 0 }) === true);
    check('a cell of a connection gone from window.spects: not drawn, the verified copy drawn', a.invisible && !b.invisible && !b._lmMbTwin, stateOf([a, b]));
}

/* CC-17 (split-cell colour recheck, 2026-11-30): two players P and Q of one nick and size, 10
 * apart; the main socket (0) sees P0 and Q0, a tile (1) sees P1 and Q1 12 off on its first packet
 * (within the copies' position error, 10.7 at 90 %): P1 and Q0 were paired, and Q's look on the
 * main socket became P's for good, also once they were 500 apart (an enemy on a unit's own cell:
 * the profile colour). A colour goes over only when no other copy of either connection could be
 * the match too (_lmMbShareClear); a pair proven one cell still shares at once. */
{
    const world = (n: number) => {
        const c = fresh(n), L = c.window.legendmod, objs = new Map<string, TwinCell>();
        let t = 100000, id = 1;
        /* spec: key -> [connection, x, server colour, name, radius]; own: key -> profile colour */
        const frame = (spec: Record<string, [number, number, string, string, number?]>, own?: Record<string, string>) => {
            t += 40;
            L.time = t;
            const seen = new Set<TwinCell>(), wall = Date.now();
            for (const [k, s] of Object.entries(spec)) {
                let o = objs.get(k);
                if (!o) {
                    o = {
                        id: id++, spectator: s[0], color: s[2], _lmRawColor: s[2], isFood: false, removed: false, invisible: false, isVirus: false, isEjected: false,
                        isPlayerCell: false, isPlayerCellMulti: false
                    };
                    objs.set(k, o);
                    L.cells.push(o);
                    c._c = o;
                    vm.runInContext('lmMbApplyLook(_c, lmMbLookPut(' + s[0] + ', 0, _c._lmRawColor, ' + JSON.stringify(s[3] || '') + ', _c.color, false))', c);
                }
                if (own && own[k] && !o.isPlayerCellMulti) {
                    c._c = o;
                    vm.runInContext('lmMbLookLeave(_c)', c);
                    o.isPlayerCellMulti = true;
                    o.color = own[k];
                }
                o._lmSrvName = s[3] || undefined;
                o.x = o.targetX = s[1];
                o.y = o.targetY = 1000;
                o.size = o.targetSize = s[4] || 100;
                o.updateTime = t;
                o._lmVX = o._lmVY = 0;
                seen.add(o);
            }
            for (const o of objs.values()) if (!o.removed && !seen.has(o)) o.removed = true;
            L.cells = L.cells.filter((o) => !o.removed);
            Object.assign(L, { srvViewMinX: -5000, srvViewMinY: -5000, srvViewMaxX: 7000, srvViewMaxY: 7000, _lmLastWorldUpdate: wall });
            for (const sp of c.window.spects) {
                sp.time = wall;
                sp._lmCoverageOk = () => true;
                sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -5000; out[2] = out[3] = 7000; return out; };
                sp._lmWorldStamp = () => wall;
            }
            c._frame();
        };
        return { frame, col: (k: string) => objs.get(k)!.color };
    };
    /* P, Q sep apart (Q of radius rq), the tile off by d; first: the tile's first frame */
    const pq = (nick: string, sep: number, d: number, r: number, rq?: number, onlyP?: boolean): Record<string, [number, number, string, string, number?]> => {
        const s: Record<string, [number, number, string, string, number?]> = {
            P0: [0, 1000, '#ff0000', nick, r],
            Q0: [0, 1000 + sep, '#00ff00', nick, rq || r],
            P1: [1, 1000 + d, '#0000ff', nick, r]
        };
        if (!onlyP) s.Q1 = [1, 1000 + sep + d, '#ffff00', nick, rq || r];
        return s;
    };
    const bad: string[] = [];
    type Cc17Case = [string, string, number, number, number?, number?, boolean?];
    const cc17Cases: Cc17Case[] = [
        ['one nick', 'bob', 10, 12],
        ['nameless', '', 10, 12],
        ['Q 1.5 % smaller', 'bob', 10, 12, 100, 98.5],
        ['radius 300, 30 apart, 32 off', 'bob', 30, 32, 300],
        ['the tile sees only P first, nearer Q0', 'bob', 10, 9, 100, 0, true]
    ];
    for (const [what, nick, sep, d, r, rq, onlyP] of cc17Cases) {
        const w = world(1);
        w.frame(pq(nick, sep, d, r || 100, rq, onlyP));
        for (let i = 0; i < 5; i++) w.frame(pq(nick, 500, 0, r || 100, rq));
        const k = ['P0', 'Q0', 'P1', 'Q1'].map(w.col);
        if (!(k[0] === k[2] && k[1] === k[3] && k[0] !== k[1])) bad.push(what + ': ' + k.join(' '));
    }
    check('CC-17: two players of one nick and size overlapping, a tile\'s first packet off by the position error: no look goes to the other player', !bad.length, bad.join(' | '));
    /* an enemy of the unit's nick on its own cell (unit 1, profile #aa00aa), the tile 12 off */
    {
        const w = world(2);
        const u = (d: number, q: number): Record<string, [number, number, string, string, number?]> => {
            const s: Record<string, [number, number, string, string, number?]> = { U0: [0, 1000, '#ff0000', 'bob'], U1: [1, 1000 + d, '#0000ff', 'bob'] };
            if (q) { s.Q0 = [0, q, '#00ff00', 'bob']; s.Q1 = [1, q + d, '#ffff00', 'bob']; }
            return s;
        };
        w.frame(u(12, 0));
        w.frame(u(12, 1010), { U1: '#aa00aa' });
        for (let i = 0; i < 4; i++) w.frame(u(0, 1500), { U1: '#aa00aa' });
        const k = ['U0', 'Q0', 'U1', 'Q1'].map(w.col);
        check('CC-17: an enemy of the unit\'s nick stacked on its own cell takes no profile colour; the main copy of the own cell does', k[1] !== '#aa00aa' && k[1] === k[3] && k[0] === '#aa00aa', k.join(' '));
    }
    /* controls: one player seen by both shares at once; P and Q apart each share with their own */
    {
        const w = world(1);
        w.frame({ P0: [0, 1000, '#ff0000', 'bob'], P1: [1, 1003, '#0000ff', 'bob'] });
        const one = [w.col('P0'), w.col('P1')];
        const v = world(1);
        for (let i = 0; i < 2; i++) v.frame(pq('bob', 500, 0, 100));
        const k = ['P0', 'Q0', 'P1', 'Q1'].map(v.col);
        check('CC-17: controls: one player seen by two connections shares its look in the first frame; two apart each share with their own copy',
            one[0] === one[1] && k[0] === k[2] && k[1] === k[3] && k[0] !== k[1], one.concat(k).join(' '));
    }
}

/* MB-H3: the view a shared look is proven in (_lmMbFreshView, _lmMbSameCell) is fresh by the receive
 * time of its last world update (_lmWorldStamp, as the ghost coverage), not its handle time (time):
 * a tile update handled now from a lagging queue was received long ago */
{
    const now = Date.now(), view = (out: number[]) => { out[0] = 0; out[1] = 0; out[2] = 1000; out[3] = 1000; return out; };
    const sp = (recv: number): TwinSpect => ({ number: 1, staticX: 0, time: now, _lmCoverageOk: () => true, _lmServerViewDisplay: view, _lmWorldStamp: () => recv });
    const old = ctx._lmMbFreshView(sp(now - 1500), now, [0, 0, 0, 0]), freshV = ctx._lmMbFreshView(sp(now - 50), now, [0, 0, 0, 0]);
    check('MB-H3 a queued tile update handled now but received 1.5 s ago: no fresh view; received 50 ms ago: fresh', old === null && !!freshV, String(old) + ' / ' + String(freshV));
}

/* #112 comprehensive Full Map reconciliation tests (FM-PATCH-01 .. FM-PATCH-04) */
const _lmObsVelStart = src.indexOf('function lmObsVelocity(');
const _lmObsVelCode = src.slice(_lmObsVelStart, src.indexOf('\n}\n', _lmObsVelStart) + 3);
if (_lmObsVelStart < 0) throw new Error('lmObsVelocity not found in ogario.v4.js');

/* FM-C01-B: live-look directory protection and monotonic group-key serial across [4, 4096] */
interface C01BResult {
    directoryBefore: boolean;
    liveBefore: boolean;
    same: boolean;
    colourA: string;
    colourB: string;
    distinctKey: boolean;
    bounded: boolean;
    listed: boolean;
}
for (const cap of [4, 4096]) {
    for (const mode of ['far', 'near', 'forceDirectoryLoss'] as const) {
        const c = fresh(2);
        const r = vm.runInContext(`(() => {
            LM_MB_LOOKS_MAX = ${cap};
            LM_MB_LOOKS_OVER = ${cap === 4 ? 2 : 512};
            lmMbLooksReset();
            const LM = window.legendmod;
            LM.indexedCells = {};
            LM.time = 100;
            function make(id, x, y, colour) {
                const o = { id, spectator: 1, _lmGen: 1, x, y, targetX: x, targetY: y, size: 30, targetSize: 30,
                    color: colour, _lmRawColor: '#112233', removed: false, isFood: false, isVirus: false,
                    isEjected: false, isPlayerCell: false, isPlayerCellMulti: false };
                LM.indexedCells[id] = o;
                const e = lmMbLookPut(1, 1, '#112233', '', colour, false, o, x, y, 30);
                lmMbApplyLook(o, e);
                return { o, e };
            }
            const A = make(1, 0, 0, '#111111');
            const bk = _lmMbLookKey(1, 1, '#112233', '') + '\\x02';
            for (let n = 0; n < LM_MB_LOOKS_MAX + 20; n++) {
                LM.time++;
                _lmMbLookAt('churn' + n, '#666666', LM.time, false, '');
            }
            const directoryBefore = _lmMbLooks.has(bk);
            const liveBefore = _lmMbLooks.get(A.e.k) === A.e;
            const mode = ${JSON.stringify(mode)};
            if (mode === 'forceDirectoryLoss') _lmMbLooks.delete(bk);
            LM.time++;
            const x = mode === 'near' ? 20 : 5000;
            const B = make(2, x, x, '#112233');
            return {
                directoryBefore, liveBefore, same: A.e === B.e, colourA: A.o.color, colourB: B.o.color,
                distinctKey: A.e.k !== (B.e && B.e.k),
                bounded: _lmMbLooks.size <= LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER,
                listed: !!(_lmMbLooks.get(bk) && _lmMbLooks.get(bk).g && _lmMbLooks.get(bk).g.includes(A.e))
            };
        })()`, c) as C01BResult;
        const near = mode === 'near';
        check('FM-C01-B cache ' + cap + ' / ' + mode,
            r.directoryBefore && r.liveBefore && r.bounded && r.colourA === '#111111' &&
            (near ? r.same && r.colourB === '#111111' && r.listed : !r.same && r.distinctKey && r.colourB === '#112233') &&
            (mode === 'forceDirectoryLoss' || r.listed), JSON.stringify(r));
    }
}

/* FM-C01-B extra directory cases (FM-PATCH-01): every key live at the soft and hard cap, a pending
 * empty directory at the cap, several groups under one raw colour, reused source numbers and new
 * generations, forced and named looks unchanged, and 15-source directory churn (bounded, timed) */
const c01bPrelude = (cap: number, over: number): string => `
    LM_MB_LOOKS_MAX = ${cap};
    LM_MB_LOOKS_OVER = ${over};
    lmMbLooksReset();
    var LM = window.legendmod, _ch = 0;
    LM.indexedCells = {};
    LM.time = 100;
    function make(id, src, gen, raw, name, x, y, colour, auth) {
        var o = { id: id, spectator: src, _lmGen: gen, x: x, y: y, targetX: x, targetY: y, size: 30, targetSize: 30,
            color: colour, _lmRawColor: raw, _lmSrvName: name || undefined, removed: false, isFood: false, isVirus: false,
            isEjected: false, isPlayerCell: false, isPlayerCellMulti: false };
        LM.indexedCells[id] = o;
        var e = lmMbLookPut(src, gen, raw, name, colour, !!auth, o, x, y, 30);
        lmMbApplyLook(o, e);
        return { o: o, e: e };
    }
    function gone(p) { p.o.removed = true; lmMbLookLeave(p.o); delete LM.indexedCells[p.o.id]; }
    function churn(n) { for (var i = 0; i < n; i++) { LM.time++; _lmMbLookAt('churn' + (_ch++), '#666666', LM.time, false, ''); } }
    function dirOf(src, gen, raw) { return _lmMbLooks.get(_lmMbLookKey(src, gen, raw, '') + '\x02'); }
`;
for (const [cap, over] of [[4, 2], [4096, 512]]) {
    const c = fresh(2);
    const r = vm.runInContext('(() => {' + c01bPrelude(cap, over) + `
        var live = [], i;
        for (i = 0; i < LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER; i++) live.push(make(i + 1, 1, 1, '#000001', 'p' + i, i * 10, 0, '#000001'));
        var named = make(900001, 1, 1, '#000001', 'late', 0, 9000, '#000002');
        var nameless = make(900002, 1, 1, '#000003', '', 0, 9500, '#000003');
        return {
            size: _lmMbLooks.size, bound: LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER,
            kept: live.every(function (p) { return p.e && _lmMbLooks.get(p.e.k) === p.e && p.o.color === '#000001'; }),
            namedNull: named.e === null && named.o.color === '#000002', namelessNull: nameless.e === null && nameless.o.color === '#000003'
        };
    })()`, c) as { size: number; bound: number; kept: boolean; namedNull: boolean; namelessNull: boolean };
    check('FM-C01-B-T every key live at the soft/hard cap ' + cap + '+' + over + ': bounded, no look lost, a new look declines (null, parser colour)',
        r.size === r.bound && r.kept && r.namedNull && r.namelessNull, JSON.stringify(r));
}
{
    const c = fresh(2);
    const r = vm.runInContext('(() => {' + c01bPrelude(4, 2) + `
        var a = make(1, 1, 1, '#000001', 'a', 0, 0, '#000001'), b = make(2, 1, 1, '#000002', 'b', 100, 0, '#000002'), d = make(3, 1, 1, '#000004', 'd', 200, 0, '#000004');
        var n = make(4, 1, 1, '#112233', '', 5000, 0, '#112233'), dir = dirOf(1, 1, '#112233');
        var pinned = !!n.e && !!dir && dir.g.indexOf(n.e) >= 0 && _lmMbLooks.get(n.e.k) === n.e && _lmMbLooks.size <= 6;
        /* five live keys: the next directory takes the last place below the hard cap, its first group finds none */
        var m = make(6, 1, 1, '#445566', '', 6000, 0, '#445566'), dir2 = dirOf(1, 1, '#445566');
        return { pinned: pinned, size: _lmMbLooks.size, others: [a, b, d, n].every(function (p) { return _lmMbLooks.get(p.e.k) === p.e; }),
            declined: m.e === null && m.o.color === '#445566', emptyDir: !!dir2 && dir2.g.length === 0 };
    })()`, c) as { pinned: boolean; size: number; others: boolean; declined: boolean; emptyDir: boolean };
    check('FM-C01-B-T pending empty directory at the cap: pinned while its first group is made; at the hard cap the group declines cleanly',
        r.pinned && r.others && r.declined && r.emptyDir && r.size <= 6, JSON.stringify(r));
}
{
    const c = fresh(2);
    const r = vm.runInContext('(() => {' + c01bPrelude(4096, 512) + `
        var near = make(1, 1, 1, '#112233', '', 0, 0, '#111111'), far = make(2, 1, 1, '#112233', '', 5000, 5000, '#222222');
        var sib = make(3, 1, 1, '#112233', '', 20, 20, '#112233');
        var two = !!near.e && !!far.e && near.e !== far.e && sib.e === near.e && sib.o.color === '#111111' && far.o.color === '#222222';
        gone(far);
        churn(LM_MB_LOOKS_MAX + 20);
        var dir = dirOf(1, 1, '#112233');
        var oneLive = !!dir && _lmMbLooks.get(near.e.k) === near.e && _lmMbLooks.get(far.e.k) !== far.e;
        gone(sib);
        churn(LM_MB_LOOKS_MAX + 20);
        var lastPiece = !!dirOf(1, 1, '#112233') && _lmMbLooks.get(near.e.k) === near.e;
        gone(near);
        churn(LM_MB_LOOKS_MAX + 20);
        return { two: two, oneLive: oneLive, lastPiece: lastPiece, deadGone: !dirOf(1, 1, '#112233') && _lmMbLooks.get(near.e.k) !== near.e,
            bounded: _lmMbLooks.size <= LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER };
    })()`, c) as Record<string, boolean>;
    check('FM-C01-B-T several groups under one raw colour (near/far): the live one and its directory kept to the last piece, dead ones evicted',
        r.two && r.oneLive && r.lastPiece && r.deadGone && r.bounded, JSON.stringify(r));
}
{
    const c = fresh(2);
    const r = vm.runInContext('(() => {' + c01bPrelude(4096, 512) + `
        var keys = [], own = true, first = null, prev = 0;
        for (var round = 0; round < 3; round++) {
            for (var gen = 1; gen <= 4; gen++) {
                if (prev) lmMbLooksDropSrc(1, prev);
                var col = '#0' + round + gen + '000';
                var p = make(round * 10 + gen, 1, gen, '#112233', '', 0, 0, col);
                if (!first) first = p;
                if (!p.e || p.o.color !== col) own = false;
                keys.push(p.e && p.e.k);
                prev = gen;
            }
        }
        return { distinct: new Set(keys).size === keys.length, own: own, n: keys.length, firstGone: _lmMbLooks.get(first.e.k) !== first.e };
    })()`, c) as { distinct: boolean; own: boolean; n: number; firstGone: boolean };
    check('FM-C01-B-T one source number reused over new generations (dropped and made again 3 times): no key aliases, each piece keeps its own colour',
        r.distinct && r.own && r.n === 12 && r.firstGone, JSON.stringify(r));
}
{
    const c = fresh(2);
    const r = vm.runInContext('(() => {' + c01bPrelude(4096, 512) + `
        var p1 = make(1, 1, 1, '#445566', 'Bob', 0, 0, '#445566'), p2 = make(2, 1, 1, '#445566', 'Bob', 3000, 0, '#445566');
        var shared = p1.e === p2.e;
        var f = lmMbLookPut(1, 1, '#445566', 'Bob', '#ff0000', true, p1.o, 0, 0, 30);
        lmMbApplyLook(p1.o, f);
        var forced = f === p1.e && p1.o.color === '#ff0000' && p2.o.color === '#ff0000';
        var later = lmMbLookPut(1, 1, '#445566', 'Bob', '#00ff00', false, p2.o, 3000, 0, 30);
        lmMbApplyLook(p2.o, later);
        var held = later === p1.e && p1.e.c === '#ff0000' && p2.o.color === '#ff0000';
        var other = make(3, 1, 1, '#445566', 'Ann', 0, 500, '#445566');
        return { shared: shared, forced: forced, held: held, apart: other.e !== p1.e && other.o.color === '#445566' };
    })()`, c) as Record<string, boolean>;
    check('FM-C01-B-T named propagation and a forced team/profile colour unchanged (shared by name, forced spread, not undone, another name apart)',
        r.shared && r.forced && r.held && r.apart, JSON.stringify(r));
}
{
    const c = fresh(2);
    const t0 = process.hrtime.bigint();
    const r = vm.runInContext('(() => {' + c01bPrelude(4096, 512) + `
        var seed = 7, rnd = function () { return (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; };
        var live = [], id = 0, maxSize = 0, made = 0, declined = 0, lost = 0;
        for (var round = 0; round < 120; round++) {
            for (var s = 1; s <= 15; s++) {
                for (var k = 0; k < 4; k++) {
                    var raw = '#' + (100000 + ((rnd() * 40) | 0));
                    var p = make(++id, s, 1, raw, '', (rnd() * 14000) | 0, (rnd() * 14000) | 0, raw);
                    made++;
                    if (p.e) live.push(p); else declined++;
                }
            }
            for (var j = live.length - 1; j >= 0; j--) if (rnd() < 0.35) { gone(live[j]); live[j] = live[live.length - 1]; live.pop(); }
            LM.time += 40;
            if (_lmMbLooks.size > maxSize) maxSize = _lmMbLooks.size;
        }
        for (var q = 0; q < live.length; q++) {
            var e = live[q].o._lmMbLookE, d = dirOf(live[q].o.spectator, 1, live[q].o._lmRawColor);
            if (!e || _lmMbLooks.get(e.k) !== e || !d || d.g.indexOf(e) < 0) lost++;
        }
        return { made: made, declined: declined, live: live.length, lost: lost, maxSize: maxSize, bound: LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER };
    })()`, c) as { made: number; declined: number; live: number; lost: number; maxSize: number; bound: number };
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    check('FM-C01-B-T 15-source directory churn (' + r.made + ' nameless pieces, ' + r.live + ' live at the end): bounded (max ' + r.maxSize + ' <= ' + r.bound + '), no live look or directory listing lost',
        r.maxSize <= r.bound && r.lost === 0 && r.declined === 0 && r.live > 0, JSON.stringify(r));
    console.log('info FM-C01-B-T 15-source directory churn: ' + r.made + ' pieces in ' + ms.toFixed(1) + ' ms, max ' + r.maxSize + ' keys');
}

/* FM-C02-A: ambiguous and removed canonical carry guard */
for (const [ambA, ambB, removedA, removedB] of [
    [true, false, false, false], [false, true, false, false],
    [false, false, true, false], [false, false, false, true],
    [false, false, false, false]
]) {
    const c = fresh(2);
    c._fmFlags = { ambA, ambB, removedA, removedB };
    const ids = vm.runInContext(`(() => {
        const f = _fmFlags;
        const a = { _lmCanonId: 10, _lmMbSticky: _lmMbFrame, _lmMbAmb: f.ambA, removed: f.removedA };
        const b = { _lmCanonId: 20, _lmMbSticky: _lmMbFrame - 1, _lmMbAmb: f.ambB, removed: f.removedB };
        _lmCanonCarry(b, a);
        return [a._lmCanonId, b._lmCanonId];
    })()`, c) as [number, number];
    const invalid = ambA || ambB || removedA || removedB;
    check('FM-C02-A canonical transfer ' + JSON.stringify(c._fmFlags), ids[0] === 10 && ids[1] === (invalid ? 20 : 10), ids.join('/'));
}

/* FM-C04-B: same-ms packet revision invalidates active ease displacement */
interface C04BResult { immediate: number; base: number; drawn: number; target: number; easing: number; expected: number; }
for (const mode of ['same', 'later', 'none'] as const) {
    const c = fresh(2);
    vm.runInContext(_lmObsVelCode, c);
    c._fmMode = mode;
    const r = vm.runInContext(`(() => {
        const LM = window.legendmod;
        LM.time = 1000;
        const prev = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : undefined;
        globalThis.defaultmapsettings = Object.assign({}, prev || {}, { animation: 120, suckAnimation: false });
        function mkCell(x, source) {
            return { x, y: 0, startX: x, startY: 0, targetX: x, targetY: 0, size: 40, startSize: 40, targetSize: 40,
                spectator: source, updateTime: 1000, _lmVX: 0, _lmVY: 0, removed: false, isFood: false, isPlayerCell: false, isPlayerCellMulti: false };
        }
        const from = mkCell(10, 1), to = mkCell(0, 2);
        lmMbHandoff(from, to);
        const immediate = to.x;
        if (_fmMode !== 'none') {
            const at = _fmMode === 'same' ? 1000 : 1001;
            lmObsVelocity(to, 20, 0, at);
            to.startX = to.x; to.startY = to.y; to.startSize = to.size; to.targetX = 20; to.updateTime = at;
        }
        const now = 1030, fraction = Math.min(1, (now - to.updateTime) / 120);
        to.x = to.startX + (to.targetX - to.startX) * fraction;
        const base = to.x;
        _lmMbEase.on(now);
        return { immediate, base, drawn: to.x, target: to.targetX, easing: _lmMbEase.n, expected: _fmMode === 'none' ? 7.5 : base };
    })()`, c) as C04BResult;
    check('FM-C04-B packet revision ' + mode,
        r.immediate === 10 && Math.abs(r.drawn - r.expected) < 1e-9 &&
        r.target === (mode === 'none' ? 0 : 20) && r.easing === (mode === 'none' ? 1 : 0), JSON.stringify(r));
}

/* FM-C04-B extra (FM-PATCH-02): the hand-over easing with the real Cell.moveCell (cut from the
 * cell model) instead of a simulated interpolation, and the real lmObsVelocity at each packet:
 * same-ms / later / no packet, x and y and size together, a same-ms size change, an active ease with
 * a same-ms packet and another hand-over before the next frame, two hand-overs in one frame,
 * animation 0 / default / 60, "Suck animation" on, a stale record not reprojected, and the ease
 * never changes packet targets or velocity */
const _mvStart = src.indexOf('this.moveCell = function (');
const _mvEnd = src.indexOf('this._lmDropRemoved = function', _mvStart);
if (_mvStart < 0 || _mvEnd < 0) throw new Error('Cell.moveCell not found in ogario.v4.js');
const _moveCellCode = src.slice(_mvStart + 'this.moveCell = '.length, _mvEnd).trim().replace(/;$/, '');
interface C04BxResult { [k: string]: number | boolean | string }
const c04bx = (body: string, anim: number, suck: boolean): C04BxResult => {
    const c = fresh(3);
    vm.runInContext(_lmObsVelCode + '\nvar _DEATH_SLOWMO_ANIM = 600;\nvar _fmMove = (function (LM) { return ' + _moveCellCode + '; })(window.legendmod);', c);
    return vm.runInContext(`(() => {
        const LM = window.legendmod;
        LM.time = 1000;
        globalThis.defaultmapsettings = Object.assign({}, typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : {}, { animation: ${anim}, suckAnimation: ${suck} });
        function mk(x, y, size, source) {
            return { x, y, startX: x, startY: y, targetX: x, targetY: y, size, startSize: size, targetSize: size, spectator: source,
                updateTime: 1000, time: 1000, _lmVX: 0.01, _lmVY: -0.02, _lmVelocityAt: 0, removed: false, isFood: false, isPlayerCell: false, isPlayerCellMulti: false };
        }
        function packet(c, x, y, size, at) {
            lmObsVelocity(c, x, y, at);
            c.startX = c.x; c.startY = c.y; c.startSize = c.size; c.targetX = x; c.targetY = y; c.targetSize = size; c.updateTime = at;
        }
        let mutated = false;
        function frame(t, cells) {
            LM.time = t;
            for (const c of cells) _fmMove.call(c);
            const before = cells.map((c) => [c.targetX, c.targetY, c.targetSize, c._lmVX, c._lmVY, c.updateTime].join());
            _lmMbEase.on(t);
            cells.forEach((c, i) => { if ([c.targetX, c.targetY, c.targetSize, c._lmVX, c._lmVY, c.updateTime].join() !== before[i]) mutated = true; });
        }
        const r = (() => { ${body} })();
        r.mutated = mutated;
        r.easing = _lmMbEase.n;
        return r;
    })()`, c) as C04BxResult;
};
const near = (a: unknown, b: number): boolean => typeof a === 'number' && Math.abs(a - b) < 1e-9;
for (const mode of ['same', 'later', 'none'] as const) {
    const r = c04bx(`const a = mk(10, 0, 40, 1), b = mk(0, 0, 40, 2);
        const ok = lmMbHandoff(a, b);
        ${mode === 'none' ? '' : 'packet(b, 20, 0, 40, ' + (mode === 'same' ? 1000 : 1001) + ');'}
        frame(1030, [b]);
        return { ok, x: b.x, target: b.targetX };`, 120, false);
    const want = mode === 'none' ? 7.5 : mode === 'same' ? 12.5 : 10 + 10 * 29 / 120;
    check('FM-C04-B moveCell ' + mode + ': drawn ' + want.toFixed(3) + ', ' + (mode === 'none' ? 'one ease' : 'the ease ended by the packet'),
        r.ok === true && near(r.x, want) && r.easing === (mode === 'none' ? 1 : 0) && !r.mutated, JSON.stringify(r));
}
{
    const r = c04bx(`const a = mk(10, 6, 44, 1), b = mk(0, 0, 40, 2);
        lmMbHandoff(a, b);
        const at = [b.x, b.y, b.size];
        frame(1030, [b]);
        const eased = [b.x, b.y, b.size];
        packet(b, 20, 10, 50, 1030);
        frame(1060, [b]);
        return { at: at.join(), eased: eased.join(), x: b.x, y: b.y, size: b.size };`, 120, false);
    check('FM-C04-B x, y and size together, then a packet with a new size: eased (7.5, 4.5, 43), then from there to the packet with no second ease',
        r.at === '10,6,44' && r.eased === '7.5,4.5,43' && near(r.x, 7.5 + 12.5 * 0.25) && near(r.y, 4.5 + 5.5 * 0.25) && near(r.size, 43 + 7 * 0.25) && r.easing === 0 && !r.mutated, JSON.stringify(r));
}
{
    const r = c04bx(`const a = mk(10, 0, 44, 1), b = mk(0, 0, 40, 2);
        lmMbHandoff(a, b);
        packet(b, 0, 0, 48, 1000);
        frame(1030, [b]);
        return { x: b.x, size: b.size };`, 120, false);
    check('FM-C04-B same-ms size change: the packet starts from the drawn size, the old size gap is not added again',
        near(r.x, 7.5) && near(r.size, 44 + 4 * 0.25) && r.easing === 0 && !r.mutated, JSON.stringify(r));
}
{
    const r = c04bx(`const a = mk(10, 0, 40, 1), b = mk(0, 0, 40, 2), c = mk(14, 0, 40, 3);
        lmMbHandoff(a, b);
        packet(b, 20, 0, 40, 1000);
        const second = lmMbHandoff(c, b);
        frame(1030, [b]);
        return { second, x: b.x, rec: _lmMbEase.at[0].x };`, 120, false);
    check('FM-C04-B active ease + same-ms packet + another hand-over before the next frame: only the new gap eases (12.5 + 4 x 0.75)',
        r.second === true && near(r.x, 12.5 + 3) && r.easing === 1 && near(r.rec, 4) && !r.mutated, JSON.stringify(r));
}
{
    const r = c04bx(`const a = mk(10, 0, 40, 1), b = mk(0, 0, 40, 2), c = mk(500, 0, 40, 1), d = mk(494, 0, 40, 3);
        lmMbHandoff(a, b); lmMbHandoff(c, d);
        frame(1030, [b, d]);
        return { b: b.x, d: d.x };`, 120, false);
    check('FM-C04-B two hand-overs in one frame: each eased by its own record', near(r.b, 7.5) && near(r.d, 494 + 4.5) && r.easing === 2 && !r.mutated, JSON.stringify(r));
}
for (const [anim, want] of [[0, 7.5], [120, 7.5], [60, 5]] as const) {
    const r = c04bx(`const a = mk(10, 0, 40, 1), b = mk(0, 0, 40, 2);
        lmMbHandoff(a, b);
        frame(1030, [b]);
        return { x: b.x };`, anim, false);
    check('FM-C04-B animation ' + anim + (anim ? '' : ' (default 120)') + ': drawn ' + want, near(r.x, want) && r.easing === 1 && !r.mutated, JSON.stringify(r));
}
{
    const r = c04bx(`const a = mk(10, 0, 44, 1), b = mk(0, 0, 40, 2);
        lmMbHandoff(a, b);
        const at = b.size;
        frame(1030, [b]);
        return { at, x: b.x, size: b.size, s: _lmMbEase.at[0].s };`, 120, true);
    check('FM-C04-B "Suck animation" on: the drawn size taken once, moveCell eases it (no size record), the place eased',
        r.at === 44 && r.s === 0 && near(r.x, 7.5) && near(r.size, 44 - 4 * 30 / 800) && !r.mutated, JSON.stringify(r));
}
for (const stale of [false, true]) {
    const r = c04bx(`const a = mk(10, 0, 40, 1), b = mk(0, 0, 40, 2);
        lmMbHandoff(a, b);
        ${stale ? 'packet(b, 20, 0, 40, 1001);' : ''}
        _lmMbEase.reproject(-1, 1, function () { return true; });
        return { rec: _lmMbEase.at[0].x };`, 120, false);
    check('FM-C04-B reprojection: ' + (stale ? 'a record a packet ended is not reprojected' : 'an active record flips with its source'),
        near(r.rec, stale ? 10 : -10), JSON.stringify(r));
}

/* FM-C03-B & FM-C04-C: ordinary competitor exclusion & stalled-source bounded promotion */
interface PhysicalSnap {
    aId: number | undefined; bId: number | undefined; ax: number; bx: number; target: number;
    aHidden: boolean; bHidden: boolean; linked: boolean; proof: number | undefined; easing: number; visible: number;
}
function fmPhysicalFixture(mode: string, loss: boolean): { first: PhysicalSnap; second?: PhysicalSnap } {
    const c = fresh(2);
    const LM = c.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
    const wall = Date.now(), stamps = [0, wall, wall], valid = [false, true, true];
    for (const sp of c.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number; _lmXfRev?: number }>) {
        const s = sp.number;
        sp.player = false;
        sp.connectionGeneration = 1;
        sp._lmFeedOk = () => valid[s];
        sp._lmWorldStamp = () => stamps[s];
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; };
    }
    c.defaultmapsettings = Object.assign({}, (c.defaultmapsettings as Record<string, unknown>) || {}, { animation: 120, suckAnimation: false });
    function mk(s: number, raw: number, x: number): TwinCell & { _lmMbPhysicalF?: number; _lmCanonId?: number; accID?: number; startX?: number; startY?: number; startSize?: number; _cellsIdx?: number } {
        const id = s * 4294967296 + raw;
        const o = {
            id, spectator: s, _lmSrc: s, _lmGen: 1, _lmRawId: raw, x, y: 0, startX: x, startY: 0, targetX: x, targetY: 0,
            size: 40, startSize: 40, targetSize: 40, updateTime: 1000, _lmVX: 0, _lmVY: 0, _lmSrvName: 'same',
            color: '#112233', _lmRawColor: '#112233', removed: false, invisible: false, isFood: false, isVirus: false,
            isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
        };
        LM.cells.push(o);
        LM.indexedCells[id] = o;
        return o;
    }
    const a = mk(1, 1, 0), b = mk(2, 7, 3);
    a._lmCanonId = 10; b._lmCanonId = 20;
    if (mode === 'competitorA' || mode === 'priorRival') mk(1, 2, 7);
    if (mode === 'competitorB') mk(2, 8, 7);
    if (mode === 'farA') mk(1, 2, 50);
    if (mode === 'farB') mk(2, 8, 50);
    if (mode === 'differentAccount') { a.accID = b.accID = 1; mk(1, 2, 7).accID = 2; }
    if (mode === 'noView') c.window.spects[0]._lmCoverageOk = () => false;
    if (mode === 'sameLook') {
        const sibling = mk(1, 2, 7);
        c._fmA = a; c._fmSibling = sibling;
        vm.runInContext('var _fmE = lmMbLookPut(1, 1, "#112233", "same", "#112233", false, _fmA, 0, 0, 40); lmMbApplyLook(_fmA, _fmE); lmMbApplyLook(_fmSibling, _fmE);', c);
    }
    vm.runInContext('lmMbFrameHide()', c);
    const snap = (): PhysicalSnap => ({
        aId: a._lmCanonId, bId: b._lmCanonId, ax: a.x!, bx: b.x!, target: b.targetX!,
        aHidden: !!a.invisible, bHidden: !!b.invisible, linked: b._lmMbTwin === a,
        proof: b._lmMbPhysicalF, easing: vm.runInContext('_lmMbEase.n', c) as number,
        visible: LM.cells.filter(o => !o.invisible).length
    });
    const first = snap();
    if (!loss) return { first };
    LM.time = 1016;
    if (mode !== 'stable' && mode !== 'invalid') stamps[1] = wall - 2000;
    if (mode === 'invalid') valid[1] = false;
    if (mode === 'generation') (c.window.spects[0] as { connectionGeneration?: number }).connectionGeneration = 2;
    if (mode === 'transformChanged') (c.window.spects[0] as { _lmXfRev?: number })._lmXfRev = 99;
    if (mode === 'newRival') mk(2, 8, 7);
    if (mode === 'account') { a.accID = 1; b.accID = 2; }
    if (mode === 'largeGap') b.x = 30;
    if (mode === 'noDestView') c.window.spects[1]._lmCoverageOk = () => false;
    vm.runInContext('lmMbFrameHide()', c);
    return { first, second: snap() };
}
for (const mode of ['none', 'competitorA', 'competitorB', 'farA', 'farB', 'differentAccount', 'noView', 'sameLook']) {
    const { first: r } = fmPhysicalFixture(mode, false);
    const refuse = ['competitorA', 'competitorB', 'noView', 'sameLook'].includes(mode);
    const count = ['none', 'noView'].includes(mode) ? 1 : 2;
    check('FM-C03-B physical transfer ' + mode,
        r.aId === 10 && r.bId === (refuse ? 20 : 10) && r.bHidden && r.linked && r.visible === count, JSON.stringify(r));
}
for (const mode of ['stall', 'invalid', 'stable', 'generation', 'transformChanged', 'newRival', 'priorRival', 'account', 'largeGap', 'noDestView']) {
    const { first: p, second: r } = fmPhysicalFixture(mode, true);
    const expectedX = mode === 'stall' ? 0 : mode === 'largeGap' ? 30 : 3;
    check('FM-C04-C source loss ' + mode,
        !p.aHidden && p.bHidden && p.linked && p.aId === 10 && p.bId === (mode === 'priorRival' ? 20 : 10) &&
        r!.target === 3 && r!.bx === expectedX && r!.easing === (mode === 'stall' ? 1 : 0) &&
        (mode === 'stable' ? !r!.aHidden && r!.bHidden && r!.linked : r!.aHidden && !r!.bHidden && !r!.linked),
        JSON.stringify({ first: p, second: r }));
}

/* FM-C04-C durable proof (#112 FM-PATCH-04 sec. 5): a pair proven some frames before its drawn copy's
 * source stalls (the proof age: 1, 2, 10, 100 frames of a stable pair, no rematch, nothing new to
 * prove) and several hidden copies behind the drawn one (3 tiles, one successor drawn). Labelled
 * truth: every copy is the one cell. Measured on the code before the durable record (only a proof
 * of the frame before promoted: of these 8, 1f/1c eased, the 7 others jumped). Refusals: the display
 * transform of the successor's tile changed at the stall, its socket replaced, a sibling of the
 * same look and account near the drawn copy at the stall, the successor ambiguous, a gap in the link
 * that can no longer be proven when it is back. Eased: a transform change or a gap between the
 * proof and the stall, proven again once after it (the same pair, present places and rivals). */
interface DurableSnap { eased: number; x: number[]; drawn: number[]; gaps: number; handoffs: number; refused: number; refusedAll: number }
function fmDurableFixture(mode: string, age: number, copies: number): DurableSnap {
    const n = 1 + copies;
    const c = fresh(n + 1);
    const LM = c.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
    const counts: Record<string, number> = {};
    (c.window as unknown as { lmCounters: unknown }).lmCounters = { inc(k: string, d?: number) { counts[k] = (counts[k] || 0) + (d || 1); } };
    const wall = Date.now(), stamps: number[] = [], valid: boolean[] = [];
    for (let s = 0; s <= n + 1; s++) { stamps.push(wall); valid.push(true); }
    for (const sp of c.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number; _lmXfRev?: number }>) {
        const s = sp.number;
        sp.player = false;
        sp.connectionGeneration = 1;
        sp._lmFeedOk = () => valid[s];
        sp._lmWorldStamp = () => stamps[s];
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; };
    }
    c.defaultmapsettings = Object.assign({}, (c.defaultmapsettings as Record<string, unknown>) || {}, { animation: 120, suckAnimation: false });
    type DCell = TwinCell & { _lmCanonId?: number; accID?: number; startX?: number; startY?: number; startSize?: number; _cellsIdx?: number; _lmMbAmb?: boolean };
    const mk = (s: number, raw: number, x: number): DCell => {
        const id = s * 4294967296 + raw;
        const o: DCell = {
            id, spectator: s, _lmGen: 1, x, y: 0, startX: x, startY: 0, targetX: x, targetY: 0,
            size: 40, startSize: 40, targetSize: 40, updateTime: 1000, _lmVX: 0, _lmVY: 0, _lmSrvName: 'same',
            color: '#112233', _lmRawColor: '#112233', removed: false, invisible: false, isFood: false, isVirus: false,
            isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
        };
        LM.cells.push(o);
        LM.indexedCells[id] = o;
        return o;
    };
    /* the drawn copy on tile 1 at 0, the hidden copies on tiles 2.. at 3 (packet phase) */
    const a = mk(1, 1, 0), hid: DCell[] = [];
    a._lmCanonId = 10;
    for (let k = 0; k < copies; k++) { const h = mk(2 + k, 7, 3); h._lmCanonId = 20 + k; hid.push(h); }
    const frame = (): void => { LM.time += 16; vm.runInContext('lmMbFrameHide()', c); };
    vm.runInContext('lmMbFrameHide()', c);
    for (let f = 1; f < age; f++) {
        if (mode === 'transformBetween' && f === Math.floor(age / 2)) (c.window.spects[1] as { _lmXfRev?: number })._lmXfRev = 99;
        if ((mode === 'gap' || mode === 'gapUnproven') && f === Math.floor(age / 2)) valid[2] = false;
        if ((mode === 'gap' || mode === 'gapUnproven') && f === Math.floor(age / 2) + 1) {
            valid[2] = true;
            /* (unproven: a sibling of tile 1 is near the pair when the link comes back) */
            if (mode === 'gapUnproven') mk(1, 2, 7);
        }
        frame();
    }
    /* the stall of tile 1 (the drawn copy's source), seen by the next hide step */
    stamps[1] = wall - 2000;
    if (mode === 'generation') (c.window.spects[1] as { connectionGeneration?: number }).connectionGeneration = 2;
    if (mode === 'transform') (c.window.spects[1] as { _lmXfRev?: number })._lmXfRev = 99;
    if (mode === 'sibling') mk(2, 8, 7);
    if (mode === 'amb') hid[0]._lmMbAmb = true;
    /* (wide: the successor drawn far from its packet's place, still in its interpolation; twoDrawn: the copies apart, both drawn) */
    if (mode === 'wide') hid[0].x = 30;
    if (mode === 'twoDrawn') { hid[1].targetX = hid[1].x = hid[1].startX = -40; hid[1].targetY = hid[1].y = hid[1].startY = 0; }
    const before = { gaps: counts.mbHandoffGaps || 0, handoffs: counts.mbHandoffs || 0, refused: counts.mbTransferRefused || 0 };
    frame();
    return {
        eased: vm.runInContext('_lmMbEase.n', c) as number, x: hid.map((h) => h.x || 0), drawn: hid.map((h) => h.invisible ? 0 : 1),
        gaps: (counts.mbHandoffGaps || 0) - before.gaps, handoffs: (counts.mbHandoffs || 0) - before.handoffs, refused: (counts.mbTransferRefused || 0) - before.refused,
        refusedAll: counts.mbTransferRefused || 0
    };
}
{
    const rows: string[] = [];
    for (const age of [1, 2, 10, 100]) {
        for (const copies of [1, 3]) {
            const r = fmDurableFixture('stall', age, copies);
            rows.push(age + 'f/' + copies + 'c:' + (r.eased ? 'eased' : 'jump'));
            const one = r.drawn.reduce((x, y) => x + y, 0) === 1, at = r.x[r.drawn.indexOf(1)];
            check('FM-C04-C durable proof: a pair proven ' + age + ' frame(s) before the stall, ' + copies + ' hidden cop' + (copies > 1 ? 'ies' : 'y') + ': one successor drawn, eased from the drawn place',
                one && r.eased === 1 && at === 0 && r.handoffs === 1, JSON.stringify(r));
        }
    }
    console.log('info FM-C04-C durable proof, stall after a stable pair: ' + rows.join(' '));
    /* FM-C07 T07 (a draw gap the hand-over cannot smooth; an identity not verified at the switch):
     * never an unrecorded snap. A refused promotion of a proven pair is counted (mbTransferRefused),
     * a verified one too wide to ease is counted (mbHandoffGaps); none carries motion */
    for (const mode of ['transform', 'generation', 'sibling', 'amb']) {
        const r = fmDurableFixture(mode, 10, 1);
        check('FM-C04-C durable proof refused: ' + mode + ' (no ease, the successor at its own place); FM-C07 T07: counted as a refused transfer',
            r.eased === 0 && r.x[0] === 3 && r.refused === 1 && r.handoffs === 0, JSON.stringify(r));
    }
    {
        /* (gapUnproven: its record went when the pair could not be proven again; that refusal was counted then) */
        const r = fmDurableFixture('gapUnproven', 10, 1);
        check('FM-C04-C durable proof refused: gapUnproven (no ease, the successor at its own place); FM-C07 T07: the failed proof counted when it failed',
            r.eased === 0 && r.x[0] === 3 && r.handoffs === 0 && r.refusedAll >= 1, JSON.stringify(r));
        const w = fmDurableFixture('wide', 10, 1);
        check('FM-C07 T07 a verified successor too far from the drawn place to ease: the jump is counted (mbHandoffGaps), no ease',
            w.eased === 0 && w.gaps === 1 && w.refused === 0, JSON.stringify(w));
        const t2 = fmDurableFixture('twoDrawn', 10, 2);
        check('FM-C07 T07 two proven copies of a stalled drawn copy both drawn: neither promoted, counted once',
            t2.eased === 0 && t2.refused === 1 && t2.drawn.reduce((x, y) => x + y, 0) === 2, JSON.stringify(t2));
    }
    for (const mode of ['gap', 'transformBetween']) {
        const g = fmDurableFixture(mode, 10, 1);
        check('FM-C04-C durable proof: ' + mode + ' between the proof and the stall, the pair proven again after it: eased', g.eased === 1 && g.x[0] === 0, JSON.stringify(g));
    }
}

/* FM-C07 T04 (#112): nameless pieces, a late name, one name and one server colour on other players,
 * through the parsers' look calls (lmMbLookName, lmMbRawName, lmMbLookPut, lmMbRawNote with nameless
 * split pieces as a private server sends them) and the hide step over two tiles. Labelled truth: A
 * (named "A", x 0) and its split piece (nameless, x 150) on both tiles, whose named piece comes to
 * tile 2 nameless for 3 packets first (a late name); B a nameless player 4000 units away with A's
 * server colour on tile 1; C another player named "A" (x -4000) in other colours. No speculative
 * merge: B and C never take A's look or colour; A's pieces end in one colour that then never
 * changes and never turns back. */
function fmNamelessT04(): { a: string[][]; b: string[]; c: string[]; bLookIsA: number; cLookIsA: number } {
    const c = fresh(2);
    const LM = c.window.legendmod;
    Object.assign(LM, { integrity: false, time: 1000 });
    for (const sp of c.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number }>) {
        sp.player = false;
        sp.connectionGeneration = 1;
        sp._lmFeedOk = () => true;
        sp._lmWorldStamp = () => Date.now();
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; };
    }
    vm.runInContext(`function _fmRec(src, c, isNew, name, raw, x) {
        var known = isNew ? null : c;
        var colName = name || (known ? lmMbLookName(known, src, 1, raw) : '');
        if (!colName) colName = lmMbRawName(src, 1, raw, x, 0, 40);
        var look = lmMbLookPut(src, 1, raw, colName, raw, false, known, x, 0, 40);
        if (look && name) lmMbRawNote(src, 1, raw, name, look, true, x, 0, 40);
        if (look) lmMbApplyLook(c, look);
        if (name) c._lmSrvName = name;
    }`, c);
    type NCell = TwinCell & { _lmServerColor?: string; startX?: number; startY?: number; startSize?: number; _cellsIdx?: number; _lmMbLookE?: unknown; _t: number };
    /* truth: 0 A named, 1 A's split piece, 2 B, 3 C; the server colour of each on tile 1 / 2 */
    const X = [0, 150, 4000, -4000];
    const RAW = [['#a10000', '#a20000'], ['#a10000', '#a20000'], ['#a10000', '#b20000'], ['#c10000', '#c20000']];
    const copies: NCell[] = [];
    const out = { a: [[], []] as string[][], b: [] as string[], c: [] as string[], bLookIsA: 0, cLookIsA: 0 };
    for (let f = 0; f < 24; f++) {
        LM.time += 16;
        for (let s = 1; s <= 2; s++) {
            for (let t = 0; t < 4; t++) {
                const key = s * 10 + t;
                let o = copies.find((x) => x.id === s * 4294967296 + key);
                const isNew = !o;
                if (!o) {
                    o = {
                        id: s * 4294967296 + key, _t: t, spectator: s, _lmGen: 1, x: X[t], y: 0, startX: X[t], startY: 0, targetX: X[t], targetY: 0, size: 40, startSize: 40, targetSize: 40,
                        updateTime: LM.time, _lmVX: 0, _lmVY: 0, color: RAW[t][s - 1], _lmRawColor: RAW[t][s - 1], _lmServerColor: RAW[t][s - 1], removed: false, invisible: false,
                        isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
                    };
                    copies.push(o);
                    LM.cells.push(o);
                    LM.indexedCells[o.id] = o;
                }
                o.updateTime = LM.time;
                const name = t === 0 ? (s === 2 && f < 3 ? '' : 'A') : t === 3 ? 'A' : '';
                c._fmN = o;
                vm.runInContext('_fmRec(' + s + ', _fmN, ' + isNew + ', "' + name + '", "' + RAW[t][s - 1] + '", ' + X[t] + ')', c);
            }
        }
        vm.runInContext('lmMbFrameHide()', c);
        const drawn = copies.filter((o) => !o.invisible);
        const lookA = copies.filter((o) => o._t === 0).map((o) => o._lmMbLookE);
        for (const o of drawn) {
            if (o._t < 2) out.a[o._t].push(o.color);
            else if (o._t === 2) out.b.push(o.color);
            else out.c.push(o.color);
            if (o._t === 2 && lookA.indexOf(o._lmMbLookE) >= 0) out.bLookIsA++;
            if (o._t === 3 && lookA.indexOf(o._lmMbLookE) >= 0) out.cLookIsA++;
        }
    }
    return out;
}
{
    const r = fmNamelessT04();
    const all = r.a[0].concat(r.a[1]), last = all[all.length - 1];
    const tail = r.a[0].slice(8).concat(r.a[1].slice(8));
    const back = r.a.some((h) => h.some((x, i) => i > 0 && x !== h[i - 1] && h.slice(0, i).indexOf(x) >= 0));
    check('FM-C07 T04 nameless pieces and a late name over two tiles: A\'s pieces end in one colour, unchanged after the name came, never back; B (nameless, A\'s server colour on tile 1) and C (also named A) never take A\'s look or colour',
        tail.length > 0 && tail.every((x) => x === last) && !back &&
        r.b.every((x) => x === '#a10000' || x === '#b20000') && r.bLookIsA === 0 &&
        r.c.every((x) => x === '#c10000' || x === '#c20000') && r.cLookIsA === 0, JSON.stringify({ a0: r.a[0].slice(0, 6), a1: r.a[1].slice(0, 6), last, b: [...new Set(r.b)], c: [...new Set(r.c)], bLookIsA: r.bLookIsA, cLookIsA: r.cLookIsA }));
}

/* FM-C07 T09 (#112): a split and an eat across three tiles whose packets lag 0 / 1 / 2 frames
 * (asynchronous sockets), with a late name (tile 3's split piece nameless for two packets) and a late
 * account contradiction (tile 2's copy of the split piece another account from its 4th packet), on
 * agar.io with integrity. Labelled truth: P (named, account 7) splits at frame 10 into two pieces,
 * the new one is eaten at frame 22; Q, another player, 400 units away. Real transitions kept: after
 * every tile has the split both pieces drawn, each once; the eaten piece once gone from the frame
 * is never drawn again; every drawn copy of P in one colour from its first frame; Q never in P's. */
function fmAsyncT09(): { twice: number; never: number; resurrected: number; pColours: string[]; qColours: string[]; firstNew: string; pChanges: number; twiceContra: number } {
    const c = fresh(3);
    const LM = c.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
    for (const sp of c.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number }>) {
        sp.player = false;
        sp.connectionGeneration = 1;
        sp._lmFeedOk = () => true;
        sp._lmWorldStamp = () => Date.now();
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; };
    }
    type ACell = TwinCell & { accID?: number; _lmServerColor?: string; startX?: number; startY?: number; startSize?: number; _cellsIdx?: number; _t: number };
    /* truth per frame: 0 P (the piece that stays), 1 P's split piece (frames 10 .. 21), 2 Q */
    const at = (t: number, f: number): { x: number; r: number } | null =>
        t === 0 ? (f < 10 ? { x: 0, r: 60 } : { x: -60, r: 42 }) : t === 1 ? (f >= 10 && f < 22 ? { x: 60, r: 42 } : null) : { x: 400, r: 50 };
    const raw = (t: number, s: number): string => t === 2 ? '#0000' + (s + 1) + '0' : '#00' + (s + 1) + '000';
    const copies = new Map<string, ACell>();
    const drop = (o: ACell): void => { o.removed = true; LM.cells.splice(LM.cells.indexOf(o), 1); delete LM.indexedCells[o.id]; };
    const res = { twice: 0, never: 0, resurrected: 0, pColours: [] as string[], qColours: [] as string[], firstNew: '', pChanges: 0, twiceContra: 0 };
    let ids = 0, goneNew = false;
    const last = new Map<ACell, string>();
    for (let f = 0; f < 34; f++) {
        LM.time += 16;
        for (let s = 1; s <= 3; s++) {
            const lag = s - 1, tf = f - lag;
            if (tf < 0) continue;
            for (let t = 0; t < 3; t++) {
                const key = s + ':' + t, p = at(t, tf);
                let o = copies.get(key);
                if (!p) { if (o) { drop(o); copies.delete(key); } continue; }
                const isNew = !o;
                if (!o) {
                    const id = s * 4294967296 + (++ids);
                    o = {
                        id, _t: t, spectator: s, _lmGen: 1, x: p.x, y: 0, startX: p.x, startY: 0, targetX: p.x, targetY: 0, size: p.r, startSize: p.r, targetSize: p.r,
                        updateTime: LM.time, _lmVX: 0, _lmVY: 0, color: raw(t, s), _lmRawColor: raw(t, s), _lmServerColor: raw(t, s), removed: false, invisible: false,
                        isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
                    };
                    copies.set(key, o);
                    LM.cells.push(o);
                    LM.indexedCells[id] = o;
                }
                o.startX = o.x || 0; o.startSize = o.size || 0; o.x = o.targetX = p.x; o.size = o.targetSize = p.r; o.updateTime = LM.time;
                const name = t === 2 ? 'Q' : t === 1 && s === 3 && tf < 12 ? '' : 'P';
                if (isNew) {
                    c._fmA = o;
                    vm.runInContext('(function (c) { var nm = "' + name + '" || lmMbRawName(' + s + ', 1, "' + raw(t, s) + '", ' + p.x + ', 0, ' + p.r + '); ' +
                        'var e = lmMbLookPut(' + s + ', 1, "' + raw(t, s) + '", nm, "' + raw(t, s) + '", false, null, ' + p.x + ', 0, ' + p.r + '); ' +
                        'if (e && "' + name + '") lmMbRawNote(' + s + ', 1, "' + raw(t, s) + '", "' + name + '", e, false, ' + p.x + ', 0, ' + p.r + '); if (e) lmMbApplyLook(c, e); })(_fmA)', c);
                }
                if (name) o._lmSrvName = name;
                o.accID = t === 2 ? 8 : t === 1 && s === 2 && tf >= 13 ? 99 : 7;
            }
        }
        vm.runInContext('lmMbFrameHide()', c);
        const drawn = LM.cells.filter((o) => !o.invisible && !o.removed) as ACell[];
        const per = [0, 0, 0];
        for (const o of drawn) {
            per[o._t]++;
            if (o._t < 2) {
                res.pColours.push(o.color);
                if (o._t === 1 && !res.firstNew) res.firstNew = o.color;
                const was = last.get(o);
                if (was !== undefined && was !== o.color) res.pChanges++;
                last.set(o, o.color);
            } else res.qColours.push(o.color);
        }
        /* (stable frames: every tile has the split, the eat not begun; the split piece once tile 2's copy
         * says another account, frame 14 on: drawn twice, not merged, as the account rule wants) */
        if (f >= 12 && f < 22) {
            for (let t = 0; t < 3; t++) {
                if (!per[t]) res.never++;
                else if (per[t] > 1) { if (t === 1 && f >= 14) res.twiceContra++; else res.twice++; }
            }
        }
        if (f >= 22 && !per[1]) goneNew = true;
        else if (goneNew && per[1]) res.resurrected++;
    }
    return res;
}
{
    const r = fmAsyncT09();
    const pSet = [...new Set(r.pColours)], qSet = [...new Set(r.qColours)];
    check('FM-C07 T09 a split and an eat over three asynchronous tiles, a late name and a late account: both pieces drawn once each (the split piece twice, not merged, once a copy says another account), the eaten one never back, P in one colour from the first frame of each piece, Q never in it',
        r.twice === 0 && r.never === 0 && r.resurrected === 0 && r.twiceContra === 8 && pSet.length === 1 && r.pChanges === 0 && r.firstNew === pSet[0] &&
        qSet.every((x) => pSet.indexOf(x) < 0), JSON.stringify({ twice: r.twice, twiceContra: r.twiceContra, never: r.never, resurrected: r.resurrected, pSet, qSet, pChanges: r.pChanges, firstNew: r.firstNew }));
}

/* FM-C02-C: transitive canonical rematch detach and same-source collision repair (13 scenarios) */
interface RematchSnap {
    a: number | undefined; b: number | undefined; c: number | null | undefined; d: number | null | undefined;
    hiddenA: boolean; hiddenB: boolean; hiddenC: boolean | null;
    targetA: number; targetB: number; targetC: number | null; visible: number;
}
function fmCanonicalRematchFixture(mode: string): { first: { a: number | undefined; b: number | undefined; hidden: boolean; link: boolean }; second: RematchSnap; third: RematchSnap; forksCleared: boolean } {
    const ctx = fresh(3);
    const LM = ctx.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
    const wall = Date.now();
    for (const sp of ctx.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number }>) {
        sp.player = false; sp.connectionGeneration = 1;
        sp._lmFeedOk = () => true; sp._lmWorldStamp = () => wall; sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; };
    }
    type RemCell = TwinCell & { _lmSrc?: number; _lmRawId?: number; _lmCanonId?: number | undefined; _cellsIdx?: number; startX?: number; startY?: number; startSize?: number };
    function mk(s: number, raw: number, x: number): RemCell {
        const id = s * 4294967296 + raw;
        const c: RemCell = {
            id, spectator: s, _lmSrc: s, _lmGen: 1, _lmRawId: raw, x, y: 0, startX: x, startY: 0, targetX: x, targetY: 0,
            size: 40, startSize: 40, targetSize: 40, updateTime: 1000, _lmVX: 0, _lmVY: 0, _lmSrvName: 'same',
            color: '#112233', _lmRawColor: '#112233', removed: false, invisible: false, isFood: false, isVirus: false,
            isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
        };
        LM.cells.push(c); LM.indexedCells[id] = c;
        return c;
    }
    const hide = () => { vm.runInContext('lmMbFrameHide()', ctx); };
    const canonical = (c: RemCell) => { ctx._fmCanonicalCell = c; return vm.runInContext('lmCellIdentity(_fmCanonicalCell)', ctx) as number; };
    const a = mk(1, 1, 0), b = mk(2, 7, 3);
    canonical(a); canonical(b); hide();
    const first = { a: a._lmCanonId, b: b._lmCanonId, hidden: !!b.invisible, link: b._lmMbTwin === a };
    LM.time = 1016;
    if (mode !== 'stable') { b.x = b.targetX = b.startX = 100; b.updateTime = LM.time; }
    let c: RemCell | null = null, d: RemCell | null = null;
    if (['sameSource', 'reverse', 'rival', 'threeForks', 'unindexed', 'preCorrupt', 'preCorruptRival', 'newHasID', 'generation', 'oldGone'].includes(mode)) c = mk(1, 2, 100);
    if (mode === 'reverse') LM.cells.reverse();
    if (mode === 'rival' || mode === 'preCorruptRival') mk(2, 8, 105);
    if (['preCorrupt', 'preCorruptRival', 'threeForks'].includes(mode)) c!._lmCanonId = a._lmCanonId;
    if (mode === 'threeForks') { d = mk(1, 3, 200); d._lmCanonId = a._lmCanonId; }
    if (mode === 'newHasID') canonical(c!);
    if (mode === 'unindexed') delete LM.indexedCells[a.id];
    if (mode === 'generation') (ctx.window.spects[0] as { connectionGeneration?: number }).connectionGeneration = 2;
    if (mode === 'oldGone') a.removed = true;
    if (mode === 'thirdSource') c = mk(3, 8, 100);
    const snap = (): RematchSnap => ({
        a: a._lmCanonId, b: b._lmCanonId, c: c ? c._lmCanonId : null, d: d ? d._lmCanonId : null,
        hiddenA: !!a.invisible, hiddenB: !!b.invisible, hiddenC: c ? !!c.invisible : null,
        targetA: a.targetX!, targetB: b.targetX!, targetC: c ? c.targetX! : null,
        visible: LM.cells.filter(o => !o.invisible && !o.removed).length
    });
    hide();
    const second = snap();
    for (const o of LM.cells) if (!o.invisible && !o.removed) canonical(o);
    LM.time += 16;
    hide();
    const forksCleared = vm.runInContext('_lmMbCanonForks.size === 0', ctx) as boolean;
    return { first, second, third: snap(), forksCleared };
}
for (const mode of ['sameSource', 'reverse', 'rival', 'threeForks', 'preCorrupt', 'preCorruptRival', 'newHasID', 'unindexed', 'generation', 'oldGone', 'thirdSource', 'stable', 'none']) {
    const r = fmCanonicalRematchFixture(mode);
    const p = r.first, q = r.second, t = r.third;
    const firstOK = (p.a || 0) > 0 && p.a === p.b && p.hidden && p.link;
    const aStable = q.a === p.a && t.a === p.a;
    let ok = r.forksCleared && firstOK && aStable && q.targetA === 0 && t.targetA === 0 && q.targetB === (mode === 'stable' ? 3 : 100) && t.targetB === q.targetB;
    if (mode === 'sameSource' || mode === 'reverse') {
        ok = ok && q.b === undefined && q.c === undefined && (t.c || 0) > 0 && t.c !== t.a && t.b === t.c && q.visible === 2 && t.visible === 2;
    } else if (mode === 'rival') {
        ok = ok && q.b === undefined && q.c === undefined && (t.c || 0) > 0 && t.c !== t.a && t.b === undefined && q.visible === 3 && t.visible === 3;
    } else if (mode === 'threeForks') {
        ok = ok && new Set([q.a, q.c, q.d]).size === 3 && q.b === q.c && t.b === q.b && t.c === q.c && t.d === q.d;
    } else if (mode === 'preCorrupt') {
        ok = ok && (q.c || 0) > 0 && q.c !== q.a && q.b === q.c && t.b === q.b && t.c === q.c;
    } else if (mode === 'preCorruptRival') {
        ok = ok && (q.c || 0) > 0 && q.c !== q.a && q.b === undefined && t.c === q.c && t.b === undefined;
    } else if (mode === 'newHasID') {
        ok = ok && q.b === q.c && q.c !== q.a && t.c === q.c;
    } else if (mode === 'stable') {
        ok = ok && q.a === q.b && t.a === t.b && q.hiddenB && t.hiddenB && q.visible === 1 && t.visible === 1;
    } else {
        ok = ok && q.b === p.b && t.b === p.b;
    }
    check('FM-C02-C canonical rematch ' + mode, ok, JSON.stringify(r));
}

/* FM-PATCH-04 hardening: an exception inside the same-source repair (a key allocation that throws)
 * leaves no cell in the per-source scratch maps (finally); the next frame repairs normally; the
 * scratch maps stay one per source number over repeated reconnects (numbers are reused) */
{
    const ctx = fresh(3);
    const LM = ctx.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
    const wall = Date.now();
    const sps = ctx.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number }>;
    for (const sp of sps) {
        sp.player = false; sp.connectionGeneration = 1;
        sp._lmFeedOk = () => true; sp._lmWorldStamp = () => wall; sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; };
    }
    type RepCell = TwinCell & { _lmCanonId?: number | undefined; _cellsIdx?: number };
    const mk = (s: number, raw: number, x: number): RepCell => {
        const id = s * 4294967296 + raw;
        const c: RepCell = {
            id, spectator: s, _lmGen: 1, x, y: 0, targetX: x, targetY: 0, size: 40, targetSize: 40, updateTime: 1000, _lmVX: 0, _lmVY: 0,
            _lmSrvName: 'same', color: '#112233', _lmRawColor: '#112233', removed: false, invisible: false, isFood: false, isVirus: false,
            isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
        };
        LM.cells.push(c); LM.indexedCells[id] = c;
        return c;
    };
    const a = mk(1, 1, 0), c = mk(1, 2, 3000);
    a._lmCanonId = c._lmCanonId = 41;
    const scratchEmpty = (): boolean => vm.runInContext('_lmMbCanonBySource.every(function (m) { return !m || m.size === 0; })', ctx) as boolean;
    const orig = vm.runInContext('lmCellIdentity', ctx) as (c: unknown) => number;
    vm.runInContext('lmCellIdentity = function () { throw new Error("allocation failed"); }', ctx);
    let threw = false;
    try { vm.runInContext('lmMbFrameHide()', ctx); } catch (e) { threw = String(e).indexOf('allocation failed') >= 0; }
    const emptyAfterThrow = scratchEmpty();
    (ctx as unknown as Record<string, unknown>).lmCellIdentity = orig;
    LM.time += 16;
    vm.runInContext('lmMbFrameHide()', ctx);
    /* (the fork had already dropped the shared key of the copy it forks: no two drawn cells share one key) */
    const repaired = a._lmCanonId === 41 && c._lmCanonId !== 41 && scratchEmpty();
    for (let gen = 2; gen <= 6; gen++) {
        for (const sp of sps) sp.connectionGeneration = gen;
        for (const o of LM.cells) o._lmGen = gen;
        LM.time += 16;
        vm.runInContext('lmMbFrameHide()', ctx);
    }
    const maps = vm.runInContext('_lmMbCanonBySource.length', ctx) as number;
    check('FM-PATCH-04 repair that throws leaves its scratch maps empty (finally), no shared key afterwards, maps stay one per source number over reconnects',
        threw && emptyAfterThrow && repaired && maps <= sps.length + 1 && scratchEmpty(),
        JSON.stringify({ threw, emptyAfterThrow, repaired, a: a._lmCanonId, c: c._lmCanonId, maps }));
}

/* FM-PATCH-04 hardening (adversarial, labelled truth independent of the matcher): one player of N
 * equal pieces (one name and server colour) that orbit through each other, so pieces approach, cross
 * and separate again and every copy is rematched over and over (A -> B -> C ...), seen by up to 15
 * tiles (and the main socket) whose views overlap, among other single-piece players; each copy is a
 * source's observation of a known physical piece (its truth), its place off by a source's error.
 * Events: a late account contradiction on one copy, the tile that draws the cells (1) stops feeding
 * and comes back, the tile that took over (2) has its socket replaced (its old copies go, new ones
 * come), the main socket stops seeing the area and starts again. Each frame the real hide step, then
 * the canonical consumer (lmCellIdentity of every drawn cell). Checked: no two drawn cells of one
 * source share a key (the repair's guarantee); no key moves to a copy of another physical piece
 * (cross-piece transfer, the first piece that drew a key owns it). Reported: keys shared by drawn
 * copies of different sources (cross-source-only aliases, outside the same-source repair) and the
 * pieces drawn twice or not at all. */
interface AdvResult {
    frames: number; cells: number; sameSourceDup: number; crossPiece: number; crossSourceAlias: number; twice: number; never: number; ms: number; maxMs: number;
    /* looks: frames the player's drawn pieces showed two colours (after the first 15), colour changes of a piece after them, a
     * piece back on a colour it left, another player drawn in a colour none of its sources gave it, the second Q drawn in another's */
    mixed: number; late: number; back: number; unrelated: number; qShared: number;
    /* T06: a piece drawn by one copy whose key changed since the frame before (handed over between copies), and the frames
     * a piece was drawn more than 30 units off its true place */
    idChanges: number; offPlace: number;
    /* T14: index searches (_lmMbNearest) per frame at most and per copy, the look registry's largest size, the durable
     * proof records alive at the end (#112 FM-C07 T14) */
    searchMax: number; searchPerCell: number; looksMax: number; proofs: number;
}
/* looks (#112 FM-C07 T01, T02): each record with its source's server colour as the parsers store it (lmMbLookPut, lmMbApplyLook;
 * the player's pieces a server colour of their own on each source), the hide step's look share; q: two players named Q with one
 * server colour on each source and other accounts, far apart, each seen by its own tiles, one tile seeing both */
function fmAdversarial(o: { pieces: number; tiles: number; players: number; frames: number; main: boolean; seed: number; events: boolean; wide?: boolean; looks?: boolean; q?: boolean }): AdvResult {
    const ctx = fresh(o.tiles);
    const LM = ctx.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
    type AdvSpect = TwinSpect & { player?: boolean; connectionGeneration?: number; _down?: boolean };
    type AdvCell = TwinCell & { _truth: number; _lmCanonId?: number | undefined; _cellsIdx?: number; accID?: number; _lmRawId?: number; startX?: number; startY?: number; startSize?: number };
    const sps = ctx.window.spects as AdvSpect[];
    let s = o.seed;
    const rnd = (): number => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
    /* tiles on a 5 x 3 grid of 4000-unit cells, each view 1.5 cells wide (overlapping); wide: every view covers the whole map */
    const view = (k: number): number[] => {
        if (o.wide) return [-12000, -8000, 12000, 8000];
        const gx = (k - 1) % 5, gy = Math.floor((k - 1) / 5), cx = -8000 + gx * 4000, cy = -4000 + gy * 4000;
        return [cx - 3000, cy - 3000, cx + 3000, cy + 3000];
    };
    for (const sp of sps) {
        sp.player = false; sp.connectionGeneration = 1; sp._down = false;
        const v = view(sp.number);
        sp._lmFeedOk = () => !sp._down; sp._lmWorldStamp = () => Date.now(); sp._lmCoverageOk = () => !sp._down;
        sp._lmServerViewDisplay = (out) => { out[0] = v[0]; out[1] = v[1]; out[2] = v[2]; out[3] = v[3]; return out; };
    }
    if (o.main) Object.assign(LM, { srvViewMinX: -2500, srvViewMinY: -2500, srvViewMaxX: 2500, srvViewMaxY: 2500, _lmLastWorldUpdate: Date.now() });
    /* the physical pieces: 0 .. pieces-1 the one player's (radius 40, orbiting a point), then one piece per other player */
    interface Truth { x: number; y: number; vx: number; vy: number; size: number; name: string; ph: number; r: number }
    const truth: Truth[] = [];
    /* (two rings, the pieces of one ring in turn one way and the other: they meet exactly, twice a turn) */
    for (let i = 0; i < o.pieces; i++) truth.push({ x: 0, y: 0, vx: 0, vy: 0, size: 40, name: 'P', ph: (2 * Math.PI * i) / o.pieces, r: 80 + 60 * (i % 4 < 2 ? 0 : 1) });
    for (let i = 0; i < o.players; i++) {
        truth.push({ x: -11000 + rnd() * 22000, y: -7000 + rnd() * 14000, vx: (rnd() - 0.5) * 0.4, vy: (rnd() - 0.5) * 0.4, size: 40 + rnd() * 200, name: 'N' + i, ph: 0, r: 0 });
    }
    const q0 = truth.length;
    if (o.q) {
        /* Q1 in tile 2's and tile 3's views only, Q2 in tile 1's and tile 2's (tile 2 sees both) */
        truth.push({ x: -2000, y: -4000, vx: 0, vy: 0, size: 90, name: 'Q', ph: 0, r: 0 }, { x: -6000, y: -4000, vx: 0, vy: 0, size: 90, name: 'Q', ph: 0, r: 0 });
    }
    const err: number[] = [];
    for (let k = 0; k <= o.tiles; k++) err.push((rnd() - 0.5) * 8, (rnd() - 0.5) * 8);
    /* the server colour of piece i on source k: the player's one per source, the Q players one per source (the same for both) */
    const hx = (v: number): string => '#' + (v & 0xffffff).toString(16).padStart(6, '0');
    const rawOf = (k: number, i: number): string => i < o.pieces ? hx(0x203040 + k * 0x0b0503) : i >= q0 ? hx(0x902010 + k * 0x000907) : hx(0x406000 + i * 0x010305 + k * 0x000100);
    const rawsOf = (i: number): string[] => { const out: string[] = []; for (let k = 0; k <= o.tiles; k++) out.push(rawOf(k, i)); return out; };
    const hist = new Map<number, string[]>();
    const copies = new Map<string, AdvCell>();
    const raw: number[] = [];
    const sees = (k: number, t: Truth): boolean => {
        if (k === 0) return o.main && t.x > -2500 && t.x < 2500 && t.y > -2500 && t.y < 2500;
        const v = view(k);
        return !sps[k - 1]._down && t.x > v[0] && t.x < v[2] && t.y > v[1] && t.y < v[3];
    };
    const drop = (c: AdvCell): void => {
        c.removed = true;
        const i = LM.cells.indexOf(c);
        if (i >= 0) LM.cells.splice(i, 1);
        delete LM.indexedCells[c.id];
    };
    const owner = new Map<number, number>();
    const r: AdvResult = { frames: o.frames, cells: 0, sameSourceDup: 0, crossPiece: 0, crossSourceAlias: 0, twice: 0, never: 0, ms: 0, maxMs: 0, mixed: 0, late: 0, back: 0, unrelated: 0, qShared: 0, idChanges: 0, offPlace: 0,
        searchMax: 0, searchPerCell: 0, looksMax: 0, proofs: 0 };
    /* (T14: the searches of the hide step counted by wrapping the one search function) */
    vm.runInContext('var _fmSearches = 0, _fmNearest0 = _lmMbNearest; _lmMbNearest = function () { _fmSearches++; return _fmNearest0.apply(null, arguments); };', ctx);
    const lastKey = new Map<number, number>();
    let mainWas = false;
    let t = 1000;
    for (let f = 0; f < o.frames; f++) {
        t += 16;
        LM.time = t;
        /* the one player's pieces orbit (they cross each other), the others move straight */
        for (let i = 0; i < truth.length; i++) {
            const p = truth[i];
            if (i < o.pieces) {
                const a = p.ph + (t - 1000) * 0.002 * (i % 2 ? 1 : -1), nx = 300 + p.r * Math.cos(a), ny = 200 + p.r * Math.sin(a);
                p.vx = (nx - p.x) / 16; p.vy = (ny - p.y) / 16; p.x = nx; p.y = ny;
            } else { p.x += p.vx * 16; p.y += p.vy * 16; }
        }
        if (o.events && f === 30) sps[0]._down = true;
        /* (the main socket stops seeing the area and starts again: its copies go, then come back) */
        const mainView = (on: boolean): void => {
            o.main = on;
            Object.assign(LM, on ? { srvViewMinX: -2500, srvViewMinY: -2500, srvViewMaxX: 2500, srvViewMaxY: 2500, _lmLastWorldUpdate: Date.now() }
                : { srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN, _lmLastWorldUpdate: 0 });
        };
        if (o.events && o.main && f === 40) { mainView(false); mainWas = true; }
        if (o.events && f === 51 && mainWas) mainView(true);
        /* (back with its next packet: tile 1 sends when (f + 1) % 3 is 0) */
        if (o.events && f === 47) sps[0]._down = false;
        if (o.events && f === 60 && sps[1]) {
            /* tile 2's socket replaced (it drew the cells since tile 1 stopped): its old copies go, the next packets make new ones */
            sps[1].connectionGeneration = 2;
            for (const [key, c] of copies) if (c.spectator === 2) { drop(c); copies.delete(key); }
        }
        /* a packet of every source each 48 ms, the sources out of phase (copies of different ages) */
        {
            for (let k = 0; k <= o.tiles; k++) {
                if ((f + k) % 3) continue;
                for (let i = 0; i < truth.length; i++) {
                    const p = truth[i], key = k + ':' + i;
                    const was = copies.get(key);
                    if (!sees(k, p)) {
                        if (was && !(k > 0 && sps[k - 1]._down)) { drop(was); copies.delete(key); }
                        continue;
                    }
                    const x = p.x + err[2 * k], y = p.y + err[2 * k + 1];
                    let c: AdvCell;
                    if (was) c = was;
                    else {
                        raw[k] = (raw[k] || 0) + 1;
                        const id = k ? k * 4294967296 + raw[k] : raw[k];
                        c = {
                            id, _truth: i, spectator: k, ...(k ? { _lmGen: sps[k - 1].connectionGeneration || 1 } : {}), _lmRawId: raw[k], x, y, startX: x, startY: y, targetX: x, targetY: y,
                            size: p.size, startSize: p.size, targetSize: p.size, updateTime: t, _lmVX: p.vx, _lmVY: p.vy, _lmSrvName: p.name,
                            color: '#2266aa', _lmRawColor: '#2266aa', removed: false, invisible: false, isFood: false, isVirus: false, isEjected: false,
                            isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
                        };
                        copies.set(key, c);
                        LM.cells.push(c);
                        LM.indexedCells[id] = c;
                    }
                    c.startX = c.x = x; c.startY = c.y = y; c.targetX = x; c.targetY = y; c.updateTime = t; c._lmVX = p.vx; c._lmVY = p.vy;
                    if (o.looks) {
                        /* the record's colour as both parsers store it (its server colour; Q: other accounts) */
                        const rc = rawOf(k, i);
                        (c as AdvCell & { _lmServerColor?: string })._lmServerColor = c._lmRawColor = rc;
                        if (!was) c.color = rc;
                        if (i >= q0) c.accID = 501 + (i - q0);
                        ctx._fmLookC = c;
                        vm.runInContext('lmMbApplyLook(_fmLookC, lmMbLookPut(' + k + ', ' + (c._lmGen || 0) + ', "' + rc + '", "' + p.name + '", "' + rc + '", false, _fmLookC, ' + x + ', ' + y + ', ' + p.size + '))', ctx);
                    }
                    /* the late account contradiction: one copy of piece 3 on tile 2 */
                    if (o.events && f >= 20 && i < o.pieces) c.accID = i === 3 && k === 2 ? 99 : 7;
                }
            }
        }
        /* moveCell, each copy at its packet's place (an ease of a hand-over adds to that in the hide step) */
        for (let i = 0; i < LM.cells.length; i++) {
            const c = LM.cells[i] as AdvCell;
            c._cellsIdx = i;
            c.x = c.targetX || 0; c.y = c.targetY || 0;
        }
        vm.runInContext('_fmSearches = 0', ctx);
        const t0 = process.hrtime.bigint();
        vm.runInContext('lmMbFrameHide()', ctx);
        const searches = vm.runInContext('_fmSearches', ctx) as number;
        if (searches > r.searchMax) r.searchMax = searches;
        if (LM.cells.length && searches / LM.cells.length > r.searchPerCell) r.searchPerCell = Math.round((searches / LM.cells.length) * 100) / 100;
        const looks = vm.runInContext('_lmMbLooks.size', ctx) as number;
        if (looks > r.looksMax) r.looksMax = looks;
        const drawn = LM.cells.filter((c) => !c.invisible && !c.removed) as AdvCell[];
        for (const c of drawn) { ctx._fmCanonicalCell = c; vm.runInContext('lmCellIdentity(_fmCanonicalCell)', ctx); }
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        r.ms += ms;
        if (f > 2 && ms > r.maxMs) r.maxMs = ms;
        r.cells = Math.max(r.cells, LM.cells.length);
        /* the checks of this frame */
        const bySrc = new Map<string, AdvCell>(), byKey = new Map<number, AdvCell>(), perPiece = new Map<number, number>();
        for (const c of drawn) {
            perPiece.set(c._truth, (perPiece.get(c._truth) || 0) + 1);
            const k = c._lmCanonId;
            if (!k) continue;
            const sk = c.spectator + ':' + k, o1 = bySrc.get(sk);
            if (o1 && o1 !== c) r.sameSourceDup++;
            bySrc.set(sk, c);
            const o2 = byKey.get(k);
            if (o2 && o2.spectator !== c.spectator) r.crossSourceAlias++;
            byKey.set(k, c);
            const own = owner.get(k);
            if (own === undefined) owner.set(k, c._truth);
            else if (own !== c._truth) r.crossPiece++;
        }
        if (o.looks && f >= 15) {
            const pc = new Set<string>();
            for (const c of drawn) {
                const h = hist.get(c._truth) || [];
                if (!hist.has(c._truth)) hist.set(c._truth, h);
                if (h[h.length - 1] !== c.color) {
                    if (h.length) r.late++;
                    if (h.indexOf(c.color) >= 0) r.back++;
                    h.push(c.color);
                }
                if (c._truth < o.pieces) pc.add(c.color);
                else if (rawsOf(c._truth).indexOf(c.color) < 0 && !(c._truth >= q0)) r.unrelated++;
                /* (a Q player in the server colour of a tile that sees only the other one) */
                if (c._truth >= q0 && c.color === rawOf(c._truth === q0 ? 1 : 3, q0)) r.qShared++;
            }
            if (pc.size > 1) r.mixed++;
        }
        if (f >= 15) {
            for (let i = 0; i < truth.length; i++) {
                if ((perPiece.get(i) || 0) !== 1) { lastKey.delete(i); continue; }
                const c = drawn.find((x) => x._truth === i)!;
                const k0 = lastKey.get(i);
                if (k0 !== undefined && c._lmCanonId !== k0) r.idChanges++;
                if (c._lmCanonId) lastKey.set(i, c._lmCanonId);
                if (Math.abs((c.x || 0) - truth[i].x) > 30 || Math.abs((c.y || 0) - truth[i].y) > 30) r.offPlace++;
            }
        }
        for (let i = 0; i < truth.length; i++) {
            let seen = false;
            for (let k = 0; k <= o.tiles && !seen; k++) { const c = copies.get(k + ':' + i); if (c && !c.removed && !(k > 0 && sps[k - 1]._down)) seen = true; }
            const n = perPiece.get(i) || 0;
            if (n > 1) r.twice++;
            else if (seen && !n) r.never++;
        }
    }
    r.ms = Math.round((r.ms / o.frames) * 1000) / 1000;
    r.maxMs = Math.round(r.maxMs * 1000) / 1000;
    r.proofs = LM.cells.filter((x) => (x as AdvCell & { _lmMbPhysicalEvidence?: unknown })._lmMbPhysicalEvidence).length;
    return r;
}
{
    const a16 = fmAdversarial({ pieces: 16, tiles: 15, players: 0, frames: 90, main: false, seed: 7, events: true, wide: true, looks: true });
    console.log('info FM-PATCH-04 16 pieces x 15 tiles, all views over them, 90 frames: ' + JSON.stringify(a16));
    check('FM-PATCH-04 16 equal pieces crossing, seen by 15 tiles (repeated rematches, a late account contradiction, a tile that stops and comes back, a socket replaced): no two drawn cells of one source share a key, no key moves to another piece',
        a16.sameSourceDup === 0 && a16.crossPiece === 0, JSON.stringify(a16));
    const p180 = fmAdversarial({ pieces: 16, tiles: 15, players: 180, frames: 60, main: true, seed: 11, events: true, looks: true, q: true });
    console.log('info FM-PATCH-04 15-tile profile (16 pieces, 180 other players, tiles on a 5 x 3 grid, main socket): ' + JSON.stringify(p180));
    check('FM-PATCH-04 15-tile profile with 180 players: no two drawn cells of one source share a key, no key moves to another piece',
        p180.sameSourceDup === 0 && p180.crossPiece === 0, JSON.stringify(p180));
    /* FM-C07 T01 (one player, 16 pieces, a server colour of its own on each of 15 tiles): after the
     * first frames every drawn piece of the player in one colour, no piece back on a colour it left;
     * no other player drawn in a colour none of its sources gave it */
    check('FM-C07 T01 16 pieces over 15 tiles with other server colours each: one colour for the drawn pieces of the player, never back on a colour left, no other player recoloured (' +
        a16.late + ' / ' + p180.late + ' later changes)',
    a16.mixed === 0 && a16.back === 0 && a16.unrelated === 0 && p180.mixed === 0 && p180.back === 0 && p180.unrelated === 0, JSON.stringify([a16, p180]));
    /* FM-C07 T06 (tiles that stop and come back, a socket replaced, the main socket stopping and
     * starting again over the area): a piece drawn by one copy keeps its key from frame to frame
     * over the hand-overs between the 15 tiles, and no drawn piece is off its true place */
    check('FM-C07 T06 hand-overs between 15 tiles (a tile stopping and back, a socket replaced): each drawn piece keeps its key and its place; with the main socket stopping and back: its place',
        a16.idChanges === 0 && a16.offPlace === 0 && p180.offPlace === 0, JSON.stringify([a16, p180]));
    console.log('info FM-C07 T06 main socket stopping and back over 180 players: ' + p180.idChanges + ' key change(s) of a drawn piece, ' + p180.twice + ' piece-frame(s) drawn twice');
    /* FM-C07 T02 (two players of one nick with one server colour on each tile and other accounts, a
     * tile that sees both): no copy of one Q drawn in a server colour only the other Q has (#112
     * FM-C01: the new piece of the other account takes a look of its own, _lmMbLookAccount; 45
     * frame-copies before) */
    check('FM-C07 T02 two players named Q with other accounts, one tile seeing both: no Q drawn in the other Q\'s colour',
        p180.qShared === 0, p180.qShared + ' frame-copies of a Q player in a server colour only the other Q has');
    /* FM-C07 T14 (15 tiles, 180 players, 16 pieces over them, the main socket): the hide step's index searches grow with the
     * copies, not with their pairs (an all-pairs pass would be cells^2 / 2, ~65000 here), the look registry stays under its
     * bound (4096 + 512), at most one durable proof per copy; time per frame measured (this machine, Node, the hide step
     * and the identity reads of the drawn cells) */
    console.log('info FM-C07 T14 15 tiles, 180 players: ' + p180.ms + ' ms a frame (max ' + p180.maxMs + '), ' + p180.cells + ' copies, searches max ' +
        p180.searchMax + ' a frame (' + p180.searchPerCell + ' per copy), looks max ' + p180.looksMax + ', proof records ' + p180.proofs);
    check('FM-C07 T14 15 tiles, 180 players: searches linear in the copies (at most 6 per copy a frame, no all-pairs pass), look registry bounded, proof records at most one per copy',
        p180.searchPerCell <= 6 && a16.searchPerCell <= 6 && p180.looksMax <= 4096 + 512 && p180.proofs <= p180.cells && a16.proofs <= a16.cells,
        JSON.stringify({ p180: [p180.searchMax, p180.searchPerCell, p180.looksMax, p180.proofs, p180.cells], a16: [a16.searchMax, a16.searchPerCell, a16.looksMax, a16.proofs, a16.cells] }));
}

/* FM-C01 appearance provenance (#112, labelled truth: two players named Q, other accounts, one
 * server colour on tile 2). Q2 (account 502) on tiles 1 and 2, its looks met (tile 1's, the older,
 * kept); then Q1 (account 501) comes into tile 2's view (and tile 3's), 4000 units from Q2: as the
 * spectator parser does, its first record finds the plain look of that colour and name (Q2's,
 * already in tile 1's colour) and the account comes at the end of the record. modes: far (its own
 * look before it is first drawn), near (in split reach of Q2's piece: no evidence, kept), late (the
 * account comes a packet later: a drawn piece is not recoloured), lateSplit (late, then Q1 splits a
 * piece next to that one: it takes its player's colour there, split), noIntegrity (accounts not
 * compared), team (a team colour look: by name on purpose). converge: one player P, piece A seen by
 * tile 1 only, piece B by tile 2 only (each drawn in its tile's look), then piece C seen by both:
 * the two shown looks meet once (reported once), B or A changes colour once and never back. */
interface ProvSnap { q1: string[]; q2: string[]; counts: Record<string, number>; q1Look: string; q2Look: string; split: string[] }
function fmLookProvenance(mode: string): ProvSnap {
    const c = fresh(3);
    const LM = c.window.legendmod as TwinLm & { integrity?: boolean; serverType?: string };
    Object.assign(LM, { integrity: mode !== 'noIntegrity', serverType: 'agario', time: 1000 });
    const counts: Record<string, number> = {};
    (c.window as unknown as { lmCounters: unknown }).lmCounters = { inc(n: string, k?: number) { counts[n] = (counts[n] || 0) + (k || 1); } };
    const wide = [-10000, -10000, 10000, 10000];
    const views: number[][] = mode === 'converge' ? [[-10000, -10000, 1000, 10000], [-1000, -10000, 10000, 10000], wide] : [wide, wide, wide];
    for (const sp of c.window.spects as Array<TwinSpect & { player?: boolean; connectionGeneration?: number }>) {
        const v = sp.number;
        sp.player = false;
        sp.connectionGeneration = 1;
        sp._lmFeedOk = () => true;
        sp._lmWorldStamp = () => Date.now();
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { const r = views[v - 1]; out[0] = r[0]; out[1] = r[1]; out[2] = r[2]; out[3] = r[3]; return out; };
    }
    type PCell = TwinCell & { accID?: number; _lmServerColor?: string; startX?: number; startY?: number; startSize?: number; _cellsIdx?: number; _lmMbLookE?: { k: string } | null };
    const all: PCell[] = [];
    const mk = (s: number, raw: number, x: number, rc: string, acc: number | undefined, auth: boolean, name = 'Q'): PCell => {
        const id = s * 4294967296 + raw;
        const o: PCell = {
            id, spectator: s, _lmGen: 1, x, y: 0, startX: x, startY: 0, targetX: x, targetY: 0, size: 40, startSize: 40, targetSize: 40,
            updateTime: LM.time, _lmVX: 0, _lmVY: 0, _lmSrvName: name, color: rc, _lmRawColor: rc, _lmServerColor: rc, removed: false, invisible: false,
            isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, _cellsIdx: LM.cells.length
        };
        LM.cells.push(o);
        LM.indexedCells[id] = o;
        all.push(o);
        /* the parser: a new cell's record finds its look with no cell yet, the account is read after it */
        c._fmP = o;
        vm.runInContext('lmMbApplyLook(_fmP, lmMbLookPut(' + s + ', 1, "' + rc + '", "' + name + '", "' + rc + '", ' + auth + ', null, ' + x + ', 0, 40))', c);
        if (acc) o.accID = acc;
        return o;
    };
    const frame = (): void => {
        LM.time += 16;
        for (const o of all) { o.updateTime = LM.time; o.x = o.targetX || 0; }
        vm.runInContext('lmMbFrameHide()', c);
    };
    const drawn = (cs: PCell[]): string[] => cs.filter((o) => !o.invisible).map((o) => o.color);
    const r: ProvSnap = { q1: [], q2: [], counts, q1Look: '', q2Look: '', split: [] };
    if (mode === 'converge') {
        /* q2: the drawn colours of A and B per frame (A then B), q1: of C */
        const a = mk(1, 1, -6000, '#aa0001', 7, false, 'P');
        frame();
        const b = mk(2, 1, 6000, '#bb0002', 7, false, 'P');
        for (let f = 0; f < 6; f++) { frame(); r.q2.push(...drawn([a, b])); }
        const c1 = mk(1, 2, 0, '#aa0001', 7, false, 'P'), c2 = mk(2, 2, 0, '#bb0002', 7, false, 'P');
        for (let f = 0; f < 20; f++) { frame(); r.q2.push(...drawn([a, b])); r.q1.push(...drawn([c1, c2])); }
        return r;
    }
    const q2a = mk(1, 1, -2000, '#aa0001', 502, mode === 'team');
    frame();
    const q2b = mk(2, 1, -2000, '#bb0002', 502, mode === 'team');
    for (let f = 0; f < 6; f++) {
        frame();
        r.q2.push(...drawn([q2a, q2b]));
    }
    const qx = mode === 'near' ? -1850 : 2000;
    const late = mode === 'late' || mode === 'lateSplit';
    const q1b = mk(2, 2, qx, '#bb0002', late ? undefined : 501, false);
    const q1c = mk(3, 1, qx, '#cc0003', 501, false);
    for (let f = 0; f < 20; f++) {
        if (late && f === 1) q1b.accID = 501;
        frame();
        r.q1.push(...drawn([q1b, q1c]));
        r.q2.push(...drawn([q2a, q2b]));
    }
    if (mode === 'lateSplit') {
        const q1s = mk(2, 3, qx + 150, '#bb0002', 501, false);
        for (let f = 0; f < 10; f++) {
            frame();
            r.split.push(...drawn([q1b, q1s]));
        }
    }
    r.q1Look = q1b._lmMbLookE ? q1b._lmMbLookE.k.replace(/[\u0001-\u0003]/g, '~') : '';
    r.q2Look = q2b._lmMbLookE ? q2b._lmMbLookE.k.replace(/[\u0001-\u0003]/g, '~') : '';
    return r;
}
{
    const changes = (a: string[]): number => a.filter((x, i) => i > 0 && x !== a[i - 1]).length;
    const far = fmLookProvenance('far');
    check('FM-C01 provenance far: the new Q of another account on tile 2 has a look of its own before it is drawn, never in Q2\'s colour, one colour from its first frame; Q2 unchanged',
        far.q1.length > 0 && far.q1.indexOf('#aa0001') < 0 && changes(far.q1) === 0 && far.q2.every((x) => x === '#aa0001') &&
        far.counts.mbLookApart === 1 && !far.counts.mbLookKept && !far.counts.mbLookConverged && far.q1Look !== far.q2Look, JSON.stringify(far));
    const near = fmLookProvenance('near');
    check('FM-C01 provenance near: a piece of another account in split reach of the look\'s player stays on it (no evidence which player), reported',
        near.counts.mbLookKept === 1 && !near.counts.mbLookApart && changes(near.q1) === 0 && near.q2.every((x) => x === '#aa0001'), JSON.stringify(near));
    const late = fmLookProvenance('late');
    const lateSplit = fmLookProvenance('lateSplit');
    check('FM-C01 provenance late account then a split: the new piece in reach of a piece of its own account left on the look takes its colour (no second colour of one player)',
        lateSplit.split.length === 20 && lateSplit.split.every((x) => x === lateSplit.split[0]) && lateSplit.counts.mbLookApart === undefined && !lateSplit.counts.mbLookKept, JSON.stringify(lateSplit));
    check('FM-C01 provenance late account: a piece already drawn is not recoloured by its account',
        !late.counts.mbLookApart && changes(late.q1) === 0 && late.q2.every((x) => x === '#aa0001'), JSON.stringify(late));
    const noInt = fmLookProvenance('noIntegrity');
    check('FM-C01 provenance without account comparison (not agar.io integrity): unchanged behaviour, no split',
        !noInt.counts.mbLookApart && !noInt.counts.mbLookKept && noInt.q1Look === noInt.q2Look, JSON.stringify(noInt));
    const team = fmLookProvenance('team');
    check('FM-C01 provenance team colour look: given by name on purpose, not split',
        !team.counts.mbLookApart && team.q1Look === team.q2Look, JSON.stringify(team));
    const conv = fmLookProvenance('converge');
    const bCol = conv.q2.filter((_x, i) => i % 2 === 1);
    check('FM-C01 provenance convergence: two looks of one player shown apart meet once (reported once); B changes colour once to the older look and never back; A and C unchanged',
        conv.counts.mbLookConverged === 1 && changes(bCol) === 1 && bCol[bCol.length - 1] === '#aa0001' && conv.q2.filter((_x, i) => i % 2 === 0).every((x) => x === '#aa0001') &&
        conv.q1.every((x) => x === '#aa0001') && !conv.counts.mbLookApart, JSON.stringify(conv));
}

/* FM-C07 T13 (P1-P6, P1 dead, own / profile / team / Party / Teams, viruses / food / ejected): the
 * multibox scene of lib/mbplayers.js (the main player and 0 to 5 playing units, 4 Full Map tiles,
 * the real hide step and frame), each copy given its player's look as the parsers give it
 * (lmMbLookPut, lmMbApplyLook; a relay team colour by lmMbTeamRecolour, as the main parser in FFA),
 * beside the same scene without looks. The original behaviour is kept: the same copies drawn and
 * the same focus, lives, own cell lists and unit states as without looks (no own control or input
 * change), every entity drawn once by the rule (lib/mbplayers.js audit, also with P1 dead and back),
 * own cells never hidden, recoloured, moved or given a look (#95: the own appearance and packet
 * state not mutated); viruses and ejected mass in their server colour without a look; pellets not
 * touched. Party: a cell the main connection draws keeps its main copy's colour; Teams: its team
 * colour; FFA: a relay team colour on that nick's drawn piece, every other enemy one colour from
 * its first drawn frame, also across the hand-overs when P1 dies and comes back. */
type T13Scene = ReturnType<typeof MB.scene>;
type T13Cell = T13Scene['LM']['cells'][number] & { _lmMbLookE?: unknown; skin?: string };
interface T13Frame {
    drawn: string;
    control: string;
    audit: string;
    colours: Map<number, { colour: string; src: number; raw: string; enemy: boolean }>;
}
function fmT13(K: number, mode: string, looks: boolean): { frames: T13Frame[]; bad: string[]; mate: number } {
    const s = MB.scene({ players: K, fullMap: true });
    const ctx = s.ctx as T13Scene['ctx'] & { _c?: T13Cell };
    const LM = s.LM as T13Scene['LM'] & { gameMode?: string };
    LM.gameMode = mode;
    ctx.application.gameMode = mode;
    vm.runInContext('lmMbLooksReset()', ctx);
    MB.populate(s);
    const mate = s.enemy({ x: 4200, y: 1500, size: 70, name: 'mate', seenBy: s.allSources() });
    const TEAM = ['#ff2020', '#20ff20', '#2020ff'], RELAY = '#c0a000';
    const given = new Set<T13Cell>(), bad: string[] = [], frames: T13Frame[] = [];
    /* own cells as the scene made them: colour, nick, place, size, skin */
    const ownWas = new Map<T13Cell, string>();
    const ownSig = (c: T13Cell): string => [c.color, c.targetNick, c.x, c.y, c.targetX, c.targetY, c.size, c.skin || ''].join('|');
    const give = (): void => {
        for (const c of LM.cells as T13Cell[]) {
            if (given.has(c) || c.removed) continue;
            given.add(c);
            if (c.isPlayerCell || c.isPlayerCellMulti) { ownWas.set(c, ownSig(c)); continue; }
            if (c.isVirus || c.isEjected || c.isFood) continue;
            /* Teams: the server's team colour, the same on every connection */
            if (mode === ':teams') c.color = c._lmRawColor = TEAM[c._ent.key % 3];
            if (!looks) continue;
            ctx._c = c;
            vm.runInContext('lmMbApplyLook(_c, lmMbLookPut(' + c._lmSrc + ', _c._lmGen, _c._lmRawColor, _c._lmSrvName || "", _c.color, false, null, _c.x, _c.y, _c.size))', ctx);
        }
    };
    for (let f = 0; f < 18; f++) {
        if (f === 6) s.kill(1);
        if (f === 12) s.respawn(1);
        give();
        /* (the main parser in FFA: a teammate's colour from the relay, on every piece of that nick) */
        if (f === 4 && mode === ':ffa') vm.runInContext('lmMbTeamRecolour(legendmod.cells, "mate", "' + RELAY + '")', ctx);
        s.step(1);
        const live = (LM.cells as T13Cell[]).filter((c) => c && !c.removed);
        const colours = new Map<number, { colour: string; src: number; raw: string; enemy: boolean }>();
        for (const e of s.ents) {
            if (e.gone || e.kind === 'food') continue;
            const vis = [...e.copies.values()].filter((c) => live.indexOf(c) >= 0 && !c.invisible);
            if (vis.length === 1) colours.set(e.key, { colour: vis[0].color, src: vis[0]._lmSrc, raw: vis[0]._lmRawColor, enemy: e.kind === 'enemy' });
        }
        for (const c of live) {
            if (c.isPlayerCell || c.isPlayerCellMulti) {
                if (ownWas.has(c) && ownWas.get(c) !== ownSig(c)) bad.push('f' + f + ' own cell ' + c.id + ' changed: ' + ownWas.get(c) + ' -> ' + ownSig(c));
                if (c._lmMbLookE) bad.push('f' + f + ' own cell ' + c.id + ' has a look');
            } else if ((c.isVirus || c.isEjected) && (c.color !== c._lmRawColor || c._lmMbLookE)) bad.push('f' + f + ' ' + (c.isVirus ? 'virus' : 'ejected') + ' ' + c.id + ' in ' + c.color + ', server ' + c._lmRawColor);
        }
        for (const c of (LM.food as T13Cell[]).concat(LM.foodMulti as T13Cell[])) if (c.invisible || c._lmMbLookE || c.color !== c._lmRawColor) bad.push('f' + f + ' pellet ' + c.id + ' touched');
        const units = (ctx.spects || []).map((u) => u ? [u.number, u.player, u.active, u._lmUnitState, u.playerCellIDs.join(',')].join(':') : '-');
        frames.push({
            drawn: live.filter((c) => !c.invisible).map((c) => c.id).sort((a, b) => a - b).join(','),
            control: JSON.stringify({ focus: s.focus(), slot: s.focusSlot(), play: LM.play, units, pc: LM.playerCells.map((c) => c.id), pcm: LM.playerCellsMulti.map((c) => c.id) }),
            audit: s.audit().text, colours
        });
    }
    return { frames, bad, mate: mate.key };
}
{
    const MODES = [':ffa', ':party', ':teams'];
    const res: string[] = [];
    let runs = 0, kept = 0, partyMain = 0, sameDrawn = 0, sameControl = 0, auditOk = 0, ownOk = 0, partyOk = 0, teamsOk = 0, relayOk = 0, stableOk = 0;
    for (const mode of MODES) for (let K = 1; K <= MB.MAX_PLAYERS; K++) {
        runs++;
        const off = fmT13(K, mode, false), on = fmT13(K, mode, true), tag = mode + ' P1-P' + K;
        const fd = on.frames.findIndex((fr, i) => fr.drawn !== off.frames[i].drawn), fc = on.frames.findIndex((fr, i) => fr.control !== off.frames[i].control);
        if (fd < 0) sameDrawn++; else res.push(tag + ': drawn copies differ from the run without looks at frame ' + fd);
        if (fc < 0) sameControl++; else res.push(tag + ': focus / lives / own lists differ at frame ' + fc + ': ' + on.frames[fc].control + ' vs ' + off.frames[fc].control);
        const fa = on.frames.findIndex((fr) => fr.audit !== '');
        if (fa < 0) auditOk++; else res.push(tag + ': frame ' + fa + ': ' + on.frames[fa].audit);
        if (!on.bad.length) ownOk++; else res.push(tag + ': ' + on.bad.slice(0, 3).join('; '));
        let party = true, teams = true, relay = true, relaySeen = 0, stable = true;
        on.frames.forEach((fr, i) => {
            for (const [key, v] of fr.colours) {
                /* (an own cell: its own colour, checked above; a virus or ejected mass: the server colour of the copy drawn) */
                if (!v.enemy) continue;
                if (mode === ':party' && v.src === 0) { partyMain++; if (v.colour !== v.raw) party = false; }
                if (mode === ':teams' && ['#ff2020', '#20ff20', '#2020ff'].indexOf(v.colour) < 0) teams = false;
                if (mode === ':ffa' && key === on.mate && i >= 4) { relaySeen++; if (v.colour !== '#c0a000') relay = false; }
                const prev = i > 1 ? on.frames[i - 1].colours.get(key) : undefined;
                if (mode !== ':party' && prev) kept++;
                if (mode !== ':party' && prev && prev.colour !== v.colour && !(key === on.mate && i === 4)) { stable = false; res.push(tag + ': entity ' + key + ' colour ' + prev.colour + ' -> ' + v.colour + ' at frame ' + i); }
            }
        });
        if (party) partyOk++; else res.push(tag + ': a cell drawn by the main connection not in its main copy\'s colour');
        if (teams) teamsOk++; else res.push(tag + ': a cell not in its team colour');
        if (mode !== ':ffa' || (relay && relaySeen > 0)) relayOk++; else res.push(tag + ': the relay team colour not on the drawn piece of that nick');
        if (stable && mode !== ':party') stableOk++;
    }
    check('FM-C07 T13 P1-P6 x FFA / Party / Teams with Full Map tiles: the same copies drawn as without looks, every frame (also P1 dead and back)', sameDrawn === runs, res.join(' | '));
    check('FM-C07 T13: focus, lives, own cell lists and unit states as without looks (no own control or input change)', sameControl === runs, res.join(' | '));
    check('FM-C07 T13: every entity drawn once by the rule, own cells never hidden, masses and pellets as listed (lib/mbplayers.js audit)', auditOk === runs, res.join(' | '));
    check('FM-C07 T13: own cells never recoloured, moved or given a look (#95); viruses and ejected mass in their server colour, no look; pellets not touched', ownOk === runs, res.join(' | '));
    check('FM-C07 T13 Party: another player\'s cell drawn by the main connection in its main copy\'s colour', partyOk === runs && partyMain > 0, partyMain + ' drawn by the main connection; ' + res.join(' | '));
    check('FM-C07 T13 Teams: every other player\'s drawn cell in its team colour', teamsOk === runs, res.join(' | '));
    check('FM-C07 T13 FFA: a relay team colour on the drawn piece of that nick', relayOk === runs, res.join(' | '));
    check('FM-C07 T13 FFA / Teams: each other player one colour from its first drawn frame, across the hand-overs of P1 dying and coming back', stableOk === 2 * MB.MAX_PLAYERS && kept > 1000, kept + ' frame pairs; ' + res.join(' | '));
    console.log('info FM-C07 T13 ' + runs + ' runs (3 modes x 1 to ' + MB.MAX_PLAYERS + ' players, 4 tiles, 18 frames, P1 dead at 6, back at 12)');
}

if (failed) {
    console.log(failed + ' check(s) failed');
    process.exit(1);
}
console.log('all live Full Map twin checks passed');
