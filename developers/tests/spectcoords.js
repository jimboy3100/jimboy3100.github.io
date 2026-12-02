/* Spectator / multibox coordinates (ogario/spect.js): the transform contract
 * world = s * k * (raw - C) + d, raw = C + s * (world - d) / k, for every connection
 * (C = exact centre of its full border, k = 14142.1356 / its width or height: agar.io scales
 * every connection per axis). The real spect.js runs in a vm with a small main client.
 * Cases: the 4 orientations with different offsets and scales land on the main client's
 * frame exactly, raw -> drawn -> raw is exact under every Rotate Map state, repeated
 * Rotate Map flips do not drift, live agar.io pellet pairs (a slice of a capture: 7
 * connections, their full borders and orientations) agree to median <= 1.5 / p95 <= 2.5
 * (centre and mirror without the scale: tens of units), the orientation is verified from top
 * players (live lists too; 2 snapshots, ambiguous ones ignored, no 10 s timeout) and the cells
 * placed provisionally are reprojected from their raw values, decode stores
 * _lmSrc/_lmGen/_lmRawId/_lmRawX/_lmRawY, and the food check finds the orientation and
 * verifies (d = 0, also on live food) or corrects d with reprojection; votes need independent
 * evidence (top-player lists 1.5 s apart, other pellets); a CONFLICTED source is not fed to the
 * reconciliation (_lmFeedOk); a PROVISIONAL unit has no place (camera, first spawn and cursor wait),
 * a CONFLICTED one keeps it, its own cell where the main connection has it verifies it in two updates;
 * anchors die with their pellet or socket; live pellet pairs of FFA,
 * Experimental, Party and FFA with Rotate Map agree per mode; ClearAll and later borders keep a
 * connection's transform; "Keep moving" keeps the world direction across a reconnect on a mirrored socket;
 * the calibration evidence (section 11: one entity per pellet, second
 * clusters, d only from verified d, liveness in the cached reference, per-transform snaps, the
 * whole anchor ring); a reversed / NaN border is refused, a camera before the border kept, a unit
 * border before the main one waits for it (applied by LM.addSpect), a tile target waits for the orientation;
 * Rotate Map flips while a connection reconnects (section 13); Rotate Map with units open through the
 * real flip of ogario.v4.js: a connection without its border is not flipped, the cursor, unit centres
 * and a line split target keep their server point, so does the paused main player's hold point (a live
 * teammate target is not flipped), calibration goes on across a flip (section 14). The drawn result
 * (Canvas2D and WebGL frames of every orientation) is checked in the page by probes/zzz-rotate.js.
 * node developers/tests/spectcoords.js [spect.js] [ogario.v4.js] */
'use strict';
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('spect.js'))).replace(/\r\n/g, '\n');
/* the "Inactive players" rule of ogario.v4.js that sendCursor uses (lmMbInactiveMode, lmMbInactiveMoves) */
const v4src = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const v4Fn = (name) => { const i = v4src.indexOf('function ' + name + '('); return i < 0 ? '' : v4src.slice(i, v4src.indexOf('\n}\n', i) + 2); };
const inactiveRule = [v4Fn('lmMbInactiveMoves'), v4Fn('lmMbInactiveMode'), v4Fn('lmApplyMassThresholds')];
if (!inactiveRule[0] || !inactiveRule[1]) { console.log('FAIL lmMbInactiveMoves / lmMbInactiveMode not found in ogario.v4.js'); process.exit(1); }
let failed = 0;
const check = (name, ok, info) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };

const W = 14142.135623730952, STEP = 4294967296;
/* main client on agar.io: full border [l, t, l + w, t + h], cells kept raw, Rotate Map by vnr
 * (setMapOffset / translateX of ogario.v4.js) */
function mainClient(l, t, w, h) {
    w = w || W; h = h || W;
    const right = l + w, bottom = t + h;
    const LM = {
        mapOffsetX: -(l + right) / 2, mapOffsetY: -(t + bottom) / 2, _lmBorderCX: (l + right) / 2, _lmBorderCY: (t + bottom) / 2,
        _lmBorderKX: W / w, _lmBorderKY: W / h, mapMinX: l, mapMaxX: right, mapMinY: t, mapMaxY: bottom,
        vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 0, integrity: true, mapOffsetFixed: true,
        indexedCells: {}, removedCells: [], cells: [], food: [], foodMulti: [], viruses: [], playerCellsMulti: [],
        ghostCells: [], ghostCellsTime: 0, cellcolors: {}, fbOnline: [], gameMode: ':ffa',
        rgb2Hex: () => '#ffffff', vanillaskins() { }
    };
    LM.translateX = (x) => LM.mapMaxX - (x - LM.mapMinX);
    LM.translateY = (y) => LM.mapMaxY - (y - LM.mapMinY);
    /* world -> main raw */
    LM.worldX = (v) => LM._lmBorderCX + v / LM._lmBorderKX;
    LM.worldY = (v) => LM._lmBorderCY + v / LM._lmBorderKY;
    /* the core's world update walk (LM._lmWorldWalk, _lmWuLay): Spect.updateCells walks with it */
    Object.assign(LM, new Function('return ' + require('./lib/differential').worldWalk(v4src))());
    return LM;
}
const mainOf = (b) => mainClient(b[0], b[1], b[2] - b[0], b[3] - b[1]);
function load(LM) {
    function Cell(id, x, y, size, color, isFood, isVirus) {
        Object.assign(this, { id, x, y, size, color, isFood, isVirus, targetX: x, targetY: y, startX: x, startY: y, removed: false });
    }
    /* the per-connection index of ogario.v4.js (lmObsTrack / lmObsOfSource) */
    const obs = new Map();
    Cell.prototype.removeCell = function () { this.removed = true; delete LM.indexedCells[this.id]; LM.removedCells.push(this); if (this._lmObsSet) this._lmObsSet.delete(this); };
    const win = { legendmod: LM, legendmod1: Cell, spects: [] };
    const ctx = {
        window: win, legendmod: LM, console: { log() { }, warn() { }, error: console.error }, Math, Number, Date, Object, Map, Buffer,
        setInterval: () => 0, clearInterval() { }, setTimeout: () => 0, clearTimeout() { },
        defaultmapsettings: {}, defaultSettings: { foodColor: '#5000ff' }, application: { teamPlayers: [] }, profiles: [],
        lmUnitCellId: (id, n) => id + n * STEP,
        /* the per-connection index and the food list of ogario.v4.js (fullmapfood.js tests them) */
        lmObsTrack(c, src) { if (!obs.has(src)) obs.set(src, new Set()); obs.get(src).add(c); c._lmObsSet = obs.get(src); },
        lmObsUntrack(c) { if (c._lmObsSet) c._lmObsSet.delete(c); c._lmObsSet = null; }, lmObsOfSource: (src) => obs.get(src) || null, lmObsVelocity() { }, lmFoodAdd() { }, lmFoodTouch() { }, _lmFoodFeeds: (sp) => sp._lmFeedOk() && !(sp.player === true && sp.active === false), toastr: {}, $: () => ({ val: () => '' })
    };
    vm.createContext(ctx);
    vm.runInContext(inactiveRule.filter(Boolean).join('\n'), ctx);
    vm.runInContext(src + '\n;window.Spect = Spect; window.h = { lmRawToWorld, lmWorldToRaw };', ctx);
    return ctx;
}
/* a connection with the full border b = [minX, minY, maxX, maxY] in its raw frame (no socket) */
function unitB(ctx, b, opts) {
    const sp = Object.create(ctx.window.Spect.prototype);
    Object.assign(sp, { number: (opts && opts.number) || 1, player: !!(opts && opts.player), integrity: true, connectionGeneration: 1, staticX: null, staticY: null, socket: null });
    sp.resetConnectionState();
    sp.setMapOffset(b[0], b[1], b[2], b[3]);
    ctx.window.spects.push(sp);
    return sp;
}
/* the same, centred on (cx, cy), w x h (default 14142.1356) */
const unit = (ctx, cx, cy, opts, w, h) => unitB(ctx, [cx - (w || W) / 2, cy - (h || W) / 2, cx + (w || W) / 2, cy + (h || W) / 2], opts);
/* Actual handover state and step, without bringing unrelated renderer globals into this VM. */
function loadEase(ctx) {
    const a=v4src.indexOf('var _lmMbEase = {'), b=v4src.indexOf('\n};',a);
    if(a<0||b<0)throw Error('missing ease state');
    const constants=['LM_MB_NEW_SPEED','LM_MB_SPEED_MS'].map(n=>v4src.match(new RegExp('var '+n+' = [^;]+;'))[0]);
    vm.runInContext(constants.concat(['_lmMbCellRadius','_lmMbSpeed','_lmMbTwinTol','lmMbHandoff'].map(v4Fn),v4src.slice(a,b+3)).join('\n'),ctx);
}
const ORI = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6);

/* 1. 4 orientations x different offsets and scales: the same world point lands where the main client has it */
{
    let worst = 0, n = 0;
    for (const [l, t, w, h] of [[-7071.067811865476, -7071.067811865476, W, W], [-7324.601462458406, -6192.663946706215, 14189.59613583367, 14102.09574580534], [12345.25, -20000.0678, 14073.66, 14198.5]]) {
        const LM = mainClient(l, t, w, h), ctx = load(LM);
        for (const [cx, cy, uw, uh] of [[0, 0, W, W], [4321.5, -987.25, 14210.66, 14072.41], [-15000.0678118654, 777, 14098.49321956181, 14096.388278921886]]) {
            for (const o of ORI) {
                const sp = unit(ctx, cx, cy, null, uw, uh);
                sp.setOrientation(o[0], o[1]);
                for (const [wx, wy] of [[0, 0], [-6000, 3100], [5432, -7000], [12.5, -0.25], [-W / 2, W / 2]]) {
                    const rx = cx + o[0] * wx * uw / W, ry = cy + o[1] * wy * uh / W;
                    worst = Math.max(worst, Math.abs(sp.getX(rx) - LM.worldX(wx)), Math.abs(sp.getY(ry) - LM.worldY(wy)));
                    n++;
                }
            }
        }
    }
    check('4 orientations x 9 offset / scale pairs (' + n + ' points, border edges too): unit point drawn where the main client has it (exact)', worst < 1e-6, worst);
}

/* 2. raw -> drawn -> raw exact (integer sent), every orientation and Rotate Map state */
{
    const LM = mainClient(-3021.0678118654755, 5000.5, 14189.59613583367, 14102.09574580534), ctx = load(LM);
    let bad = 0, n = 0;
    for (const o of ORI) {
        const sp = unit(ctx, 4321.5, -987.25, null, 14098.49321956181, 14167.784316744233);
        sp.setOrientation(o[0], o[1]);
        sp.fix3x = 0.37; sp.fix3y = -1.5;
        for (let vnr = 0; vnr < 4; vnr++) {
            LM.vnr = vnr;
            for (let i = 0; i < 50; i++) {
                const rx = Math.round(4321.5 + (i * 2654435761 % 14000) - 7000), ry = Math.round(-987.25 + (i * 40503 % 14000) - 7000);
                const back = [sp.convertX(sp.getX(rx)), sp.convertY(sp.getY(ry))];
                if (back[0] !== rx || back[1] !== ry) bad++;
                const w = sp.rawToWorldX(rx);
                if (Math.round(sp.worldToRawX(w)) !== rx || !near(ctx.window.h.lmWorldToRaw(ctx.window.h.lmRawToWorld(rx, 5.5, o[0], 2, 1.0033), 5.5, o[0], 2, 1.0033), rx, 1e-9)) bad++;
                n++;
            }
        }
    }
    LM.vnr = 0;
    check('raw -> drawn -> raw: the same integer for ' + n + ' points (4 orientations x 4 Rotate Map states, scaled, d != 0)', bad === 0, bad);
}

/* 2b. live agar.io: pellets seen by two of 7 connections (main, multibox, in-game spectator,
 *     4 tiles; borders 14092..14189 x 14090..14195, 2 connections mirrored) */
const LIVE = {"b":[[-7324.601462458406,-6192.663946706215,6864.994673375264,7909.431799099125],[-7508.7125469007115,-6418.94555552712,6589.780672661098,7677.442723394766],[-7411.476732876488,-5337.295744360623,6681.170105298836,8830.48857238361],[-9658.720664008262,-7152.786770754233,4520.409398123486,7042.798327811054],[-10999.188012378732,-10526.549327470273,3155.202122358225,3608.2092035359547],[-4933.145741948388,-5555.417645519918,9235.874287408515,8637.512978346187],[-8696.252527297273,-9912.876585124986,5423.601248285704,4178.1009201542565]],"o":[[1,1],[-1,1],[1,1],[1,1],[1,1],[1,1],[-1,-1]],"p":[[0,4580,5336,11,2,4411,6245,11],[0,4196,5539,10,2,4030,6449,10],[0,-6194,6715,10,2,-6288,7631,11],[0,4283,6568,12,2,4116,7483,12],[0,4617,5822,10,2,4448,6733,10],[0,5587,6337,10,2,5412,7250,10],[0,2927,5533,10,2,2770,6443,10],[0,-1889,6667,11,2,-2013,7583,11],[0,1566,6016,11,2,1418,6928,10],[0,2681,5320,10,2,2526,6229,10],[0,-6235,6345,10,2,-6329,7259,10],[0,-429,6319,10,2,-563,7233,10],[0,2490,5626,11,2,2336,6537,10],[0,5997,6176,10,2,5820,7089,10],[0,-3886,6470,10,2,-3996,7384,10],[0,5749,6131,11,2,5573,7044,11],[0,1552,5820,10,2,1404,6732,10],[0,-1554,6119,10,2,-1680,7032,10],[0,3050,4675,10,2,2892,5581,10],[0,-1650,6659,10,2,-1776,7575,10],[0,3753,5562,10,2,3591,6473,10],[0,-5735,6550,10,2,-5833,7465,10],[0,4871,2085,10,2,4700,2979,10],[0,2033,5575,10,2,1882,6485,10],[1,-6881,-879,13,2,6054,229,13],[1,-6731,-1161,11,2,5904,-53,11],[1,-6201,-824,10,2,5374,285,10],[1,2478,3181,10,2,-3301,4311,10],[1,-7099,-858,10,2,6272,251,10],[1,3931,3362,10,2,-4754,4493,10],[1,-6101,-964,10,2,5274,145,10],[1,1603,3210,10,2,-2426,4341,10],[1,-6525,-567,10,2,5698,543,10],[1,2389,3865,10,2,-3212,4998,10],[2,-1281,2283,10,3,-3491,483,10],[2,-2177,2297,10,3,-4392,497,10],[2,-1484,278,10,3,-3695,-1525,10],[2,-2858,1718,10,3,-5077,-83,10],[2,-2693,1390,10,3,-4911,-412,10],[2,1472,2479,10,3,-719,679,10],[2,1942,2317,10,3,-247,516,10],[2,-2458,2138,10,3,-4675,337,10],[2,-2592,2233,10,3,-4809,432,10],[2,-2458,1214,10,3,-4675,-587,10],[2,-1281,2283,10,4,-4842,-2923,10],[2,-2177,2297,10,4,-5742,-2909,10],[2,-1484,278,10,4,-5046,-4923,10],[2,-2858,1718,10,4,-6426,-3487,10],[2,-2693,1390,10,4,-6260,-3814,10],[2,1472,2479,10,4,-2075,-2727,10],[2,1942,2317,10,4,-1604,-2889,10],[2,-2458,2138,10,4,-6024,-3068,10],[2,-2592,2233,10,4,-6158,-2973,10],[2,-2458,1214,10,4,-6024,-3989,10],[2,-1281,2283,10,5,1229,2079,10],[2,-2177,2297,10,5,329,2093,10],[2,-1484,278,10,5,1026,70,10],[2,-2858,1718,10,5,-355,1512,10],[2,-2593,1476,10,5,-89,1270,10],[2,-1814,275,10,5,694,67,11],[2,1632,2312,10,5,4159,2108,10],[2,1078,872,10,5,3602,665,10],[2,2067,1786,10,5,4597,1581,10],[2,-2249,2206,10,5,257,2001,10],[2,-1281,2283,10,6,-717,-3401,10],[2,-2177,2297,10,6,179,-3415,10],[2,-1484,278,10,6,-514,-1407,10],[2,-2858,1718,10,6,861,-2838,10],[2,-2593,1476,10,6,596,-2599,10],[2,-1814,275,10,6,-184,-1404,11],[2,1632,2312,10,6,-3637,-3430,10],[2,1078,872,10,6,-3082,-1998,10],[2,2067,1786,10,6,-4073,-2907,10],[2,-2249,2206,10,6,251,-3324,10],[3,-3491,483,10,4,-4842,-2923,10],[3,-4392,497,10,4,-5742,-2909,10],[3,-3695,-1525,10,4,-5046,-4923,10],[3,-5077,-83,10,4,-6426,-3487,10],[3,-4911,-412,10,4,-6260,-3814,10],[3,-719,679,10,4,-2075,-2727,10],[3,-247,516,10,4,-1604,-2889,10],[3,-4675,337,10,4,-6024,-3068,10],[3,-4809,432,10,4,-6158,-2973,10],[3,-4675,-587,10,4,-6024,-3989,10],[3,-3491,483,10,5,1229,2079,10],[3,-4392,497,10,5,329,2093,10],[3,-3695,-1525,10,5,1026,70,10],[3,-5077,-83,10,5,-355,1512,10],[3,-4811,-325,10,5,-89,1270,10],[3,-4027,-1529,10,5,694,67,11],[3,-559,512,10,5,4159,2108,10],[3,-1117,-930,10,5,3602,665,10],[3,-121,-15,10,5,4597,1581,10],[3,-4464,406,10,5,257,2001,10]],"gb":[[-10618.60661571368,-3716.873940198938,3455.049027662773,10355.53369599476],[-5514.815734792803,-3725.63089476774,8622.029940357948,10472.872574837445]],"go":[[1,-1],[-1,-1]],"g":[[16572,[[-5072,3448,27874],[-4495,795,9508],[487,-121,5921],[-2476,5680,4605],[2638,4487,3918],[-4220,7478,3906],[-890,1040,3674],[-4207,1692,3352],[-2292,2571,2945],[-8614,7951,2606]],16789,[[3055,3499,27823],[2463,847,9508],[-2561,-139,5896],[465,5743,4576],[-4669,4579,3919],[2214,7557,3906],[-1166,1053,3674],[2160,1743,3340],[229,2613,2937],[6632,8064,2613]]],[17580,[[-5081,3412,27659],[-4449,895,9491],[507,-375,5839],[-2593,5623,4524],[2510,4618,3914],[-4315,7411,3906],[-805,937,3674],[-4097,1739,3352],[-2148,2552,2937],[-8734,8038,2613]],17772,[[3062,3460,27609],[2412,945,9491],[-2535,-402,5837],[581,5696,4524],[-4540,4710,3910],[2309,7487,3906],[-1252,948,3666],[2048,1788,3352],[85,2596,2937],[6746,8159,2613]]],[18586,[[-5095,3462,27412],[-4381,981,9480],[535,-626,5770],[-2563,5598,4504],[2380,4748,3905],[-4400,7332,3893],[-719,832,3666],[-3984,1782,3340],[-2004,2538,2937],[-8814,8163,2613]],18763,[[3080,3549,27365],[2343,1032,9480],[-2589,-658,5764],[534,5650,4504],[-4409,4842,3910],[2393,7405,3893],[-1338,843,3666],[1935,1832,3340],[-59,2583,2937],[6828,8284,2613]]]]};
{
    const LM = mainOf(LIVE.b[0]), ctx = load(LM);
    const conns = LIVE.b.map((b, n) => {
        if (!n) return null;
        const sp = unitB(ctx, b, { number: n });
        sp.setOrientation(LIVE.o[n][0], LIVE.o[n][1]);
        return sp;
    });
    const world = (n, x, y) => (n ? [conns[n].rawToWorldX(x), conns[n].rawToWorldY(y)] : [(x - LM._lmBorderCX) * LM._lmBorderKX, (y - LM._lmBorderCY) * LM._lmBorderKY]);
    /* without k (centre and mirror only, the previous contract) */
    const flat = (n, x, y) => { const b = LIVE.b[n], o = LIVE.o[n]; return [o[0] * (x - (b[0] + b[2]) / 2), o[1] * (y - (b[1] + b[3]) / 2)]; };
    const stats = (f) => {
        const d = LIVE.p.map((p) => { const a = f(p[0], p[1], p[2]), b = f(p[4], p[5], p[6]); return Math.hypot(a[0] - b[0], a[1] - b[1]); }).sort((a, b) => a - b);
        return { med: d[d.length >> 1], p95: d[Math.floor(d.length * 0.95)], max: d[d.length - 1] };
    };
    const s = stats(world), f = stats(flat);
    check('live pellet pairs (' + LIVE.p.length + '): median ' + s.med.toFixed(2) + ' <= 1.5, p95 ' + s.p95.toFixed(2) + ' <= 2.5 (max ' + s.max.toFixed(2) + ')', s.med <= 1.5 && s.p95 <= 2.5);
    check('(centre and mirror without the scale: median ' + f.med.toFixed(1) + ', p95 ' + f.p95.toFixed(1) + ')', f.med > 5);
    /* drawn: a unit pellet lands on the main client's copy */
    let worst = 0;
    for (const p of LIVE.p) if (p[0] === 0) worst = Math.max(worst, Math.hypot(conns[p[4]].getX(p[5]) - p[1], conns[p[4]].getY(p[6]) - p[2]));
    check('live: the in-game spectator\'s pellets drawn on the main client\'s copies (worst ' + worst.toFixed(2) + ' <= 4, int rounding)', worst <= 4);
}

/* 3. repeated Rotate Map: flipping the drawn position like _retranslateAllOnFlip never drifts */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const sp = unit(ctx, 4321.5, -987.25);
    sp.setOrientation(-1, 1);
    const raw = [5123, -3333];
    let x = sp.getX(raw[0]), y = sp.getY(raw[1]), vnr = 0, worst = 0;
    for (let k = 0; k < 400; k++) {
        const nv = (k * 7 + 3) % 4, o = LM.vector[vnr], m = LM.vector[nv];
        if (!o[0] !== !m[0]) x = LM.translateX(x);
        if (!o[1] !== !m[1]) y = LM.translateY(y);
        LM.vnr = vnr = nv;
        worst = Math.max(worst, Math.abs(x - sp.getX(raw[0])), Math.abs(y - sp.getY(raw[1])));
        if (sp.convertX(x) !== raw[0] || sp.convertY(y) !== raw[1]) worst = Infinity;
    }
    LM.vnr = 0;
    check('400 Rotate Map changes: drawn position = placement from raw, and it sends the same raw', worst < 1e-6, worst);
}

/* 4. orientation from the top players: 2 clear snapshots, ambiguous ones ignored, no timeout,
 *    cells placed provisionally reprojected from their raw values */
function packet(cells) {
    const b = Buffer.alloc(2 + cells.length * 16 + 6);
    let o = 0;
    b.writeUInt16LE(0, o); o += 2;
    for (const c of cells) {
        b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.size, o + 12); o += 14;
        if (c.food) { b.writeUInt8(128, o++); b.writeUInt8(1, o++); } else b.writeUInt8(0, o++);
    }
    b.writeUInt32LE(0, o); o += 4;
    b.writeUInt16LE(0, o); o += 2;
    return b.slice(0, o);
}
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const S = [-1, 1], cx = 4321.5, cy = -987.25;
    const sp = unit(ctx, cx, cy, { number: 2 });
    sp.time = Date.now();
    const toRaw = (w, a) => Math.round((a ? cy : cx) + S[a] * w);
    /* a cell decoded while the orientation is still provisional (drawn as not mirrored) */
    sp.updateCells(packet([{ id: 77, x: toRaw(-5000, 0), y: toRaw(2000, 1), size: 80 }]), 0);
    const cell = LM.indexedCells[77 + 2 * STEP];
    check('decode stores the observation: _lmSrc, _lmGen, _lmRawId, _lmRawX, _lmRawY',
        cell && cell._lmSrc === 2 && cell._lmGen === 1 && cell._lmRawId === 77 && cell._lmRawX === toRaw(-5000, 0) && cell._lmRawY === toRaw(2000, 1),
        cell && [cell._lmSrc, cell._lmGen, cell._lmRawId, cell._lmRawX, cell._lmRawY].join());
    check('provisional: spectator not trusted (no camera / checks), drawn as not mirrored', sp._lmOri === 'PROVISIONAL' && !sp.transformReady() && near(cell.targetX, LM.worldX(5000) - 0, 2));
    sp._lmOffsetFixedAt = Date.now() - 60000;
    check('no timeout: still unverified after 60 s without data', !sp.transformReady() && sp._lmOri === 'PROVISIONAL');
    const players = [[-5000, 2000, 9000], [4000, -3000, 7000], [2500, 6000, 5000], [-6200, -4100, 3000]];
    /* main and unit top-player lists (the unit's moved by dx; flip: sent as if not mirrored) */
    const snap = (t, list, dx, flip) => {
        LM.ghostCells = list.map((p) => ({ rawX: LM.worldX(p[0]), rawY: LM.worldY(p[1]), mass: p[2] }));
        LM.ghostCellsTime = t;
        sp.ghostCells = list.map((p) => ({ x: toRaw((flip ? -1 : 1) * (p[0] + (dx || 0)), 0), y: toRaw(p[1], 1), mass: p[2] + 30 }));
        sp._lmGhostTime = t + 200;
        sp.detectOrientation();
    };
    /* players on the x centre line fit both x signs: decides nothing */
    snap(1000, [[10, 2000, 9000], [-40, -3000, 7000], [60, 6000, 5000]]);
    snap(2000, [[30, 2100, 9000], [-20, -3100, 7000], [50, 5900, 5000]]);
    check('ambiguous top players (all near the centre line): no decision', sp._lmOri === 'PROVISIONAL' && sp.fixX === 1);
    snap(3000, players, 80);
    check('one clear snapshot: not verified yet', sp._lmOri === 'PROVISIONAL');
    sp.detectOrientation();
    check('the same pair of lists is not counted twice', sp._lmOri === 'PROVISIONAL');
    snap(4000, players, -60);
    check('the next lists 1 s later: not independent, not verified yet', sp._lmOri === 'PROVISIONAL');
    snap(4600, players, 200);
    check('players farther than 60 + 0.5 per ms of the gap: no vote', sp._lmOri === 'PROVISIONAL');
    snap(5000, players, -60);
    check('second clear snapshot 2 s later: verified as mirrored on x', sp._lmOri === 'VERIFIED' && sp.fixX === -1 && sp.fixY === 1 && sp.ghostFixed === true);
    check('the provisional cell reprojected from raw: now where the main client has it',
        near(cell.targetX, LM.worldX(-5000), 1) && near(cell.x, LM.worldX(-5000), 1) && near(cell.targetY, LM.worldY(2000), 1), [cell.x, cell.targetX, LM.worldX(-5000)].join());
    snap(7000, players, 0, true);
    check('verified, then contrary evidence: CONFLICTED, cells kept, not fed to the reconciliation', sp._lmOri === 'CONFLICTED' && sp.fixX === -1 && !sp._lmFeedOk());
    snap(9000, players);
    snap(11000, players);
    check('evidence back for the verified orientation: VERIFIED again', sp._lmOri === 'VERIFIED' && sp.fixX === -1 && sp._lmFeedOk());
    /* two players of one mass in reach of one: that one is ambiguous and not counted */
    const amb = vm.runInContext('lmGhostOrientationCounts', ctx)([{ x: 1000, y: 1000, mass: 5000 }, { x: -3000, y: 2000, mass: 8000 }],
        [{ x: 1000, y: 1000, mass: 5000 }, { x: 1100, y: 1000, mass: 5010 }, { x: -3000, y: 2000, mass: 8000 }], 200, 0.03, true);
    check('distinct matches: a player with two candidates of its mass in reach is not counted', amb[0] === 1, amb.join());
    const mb = unit(ctx, 10, 20, { number: 3, player: true });
    check('multibox unit: no place on this map while provisional (camera, minimap, first spawn, cursor)', mb._lmOri === 'PROVISIONAL' && !mb.transformReady());
    mb.setOrientation(1, 1);
    mb._lmOriSet('CONFLICTED');
    check('multibox unit: keeps its place while CONFLICTED (it was verified on this socket), not fed to the reconciliation', mb.transformReady() && !mb._lmFeedOk());
    sp._lmOriSet('CONFLICTED');
    check('a CONFLICTED spectator is not placed', !sp.transformReady());
}

/* 4b. a unit mirrored on both axes: its own cell, which the main connection has at the mirrored place
 *     (lmMbFrameHide _lmMbOwnPlaces), verifies it within two of its world updates and reprojects it;
 *     its first spawn waits for that (3 s at most) and its cursor holds meanwhile */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const cx = 4321.5, cy = -987.25;
    const mb = unit(ctx, cx, cy, { number: 6, player: true });
    mb.time = Date.now();
    /* raw of world (-5000, 2000) on a socket mirrored on x and y, drawn as not mirrored */
    mb.updateCells(packet([{ id: 55, x: Math.round(cx + 5000), y: Math.round(cy - 2000), size: 120 }]), 0);
    const cell = LM.indexedCells[55 + 6 * STEP];
    check('own cell: provisional, drawn at the place mirrored on both axes', mb._lmOri === 'PROVISIONAL' && near(cell.targetX, LM.worldX(5000), 2) && near(cell.targetY, LM.worldY(-2000), 2),
        [cell.targetX, LM.worldX(5000)].join());
    check('provisional: the first spawn waits (focus, death menu)', mb._lmSpawnHold(1000) === true && mb._lmSpawnHold(3999) === true);
    check('    ... 3 s at most: then it goes on unverified', mb._lmSpawnHold(4000) === false && mb._lmSpawnHold(4001) === true);
    mb._lmSpawnSeenAt = 0;
    /* the cursor: toward the mouse through the guessed transform would steer it the other way */
    const sent = [];
    mb.sendPosition = (x, y) => { sent.push([x, y]); return true; };
    mb.playerX = cell.targetX; mb.playerY = cell.targetY;
    LM.cursorX = cell.targetX + 800; LM.cursorY = cell.targetY - 300;
    mb._lmAimSend();
    check('provisional: the cursor holds the unit on its own centre (its raw place), not the mirrored aim', sent.length === 1 && sent[0][0] === Math.round(cx + 5000) && sent[0][1] === Math.round(cy - 2000), JSON.stringify(sent));
    /* beforecalculation: its first own cell takes the focus only once it is placed */
    let focus = 0;
    ctx.lmSetMbUnit = (n) => { focus = n; };
    mb._lmOwn = [cell];
    mb.beforecalculation();
    check('provisional: its first own cell does not take the focus (beforecalculation)', focus === 0 && !mb.openSecond, focus);
    mb._lmWorldAt = 1000;
    mb._lmOwnCellVote(3);
    mb._lmOwnCellVote(3);
    check('own cell at the mirrored place of the main copy: one vote per world update (the same update twice is one)', mb._lmOri === 'PROVISIONAL' && mb._lmOriStreakN === 1);
    mb._lmWorldAt = 1040;
    mb._lmOwnCellVote(3);
    check('    ... the next update: verified as mirrored on both axes', mb._lmOri === 'VERIFIED' && mb.fixX === -1 && mb.fixY === -1 && mb.transformReady());
    check('    ... the own cell reprojected from raw onto the main copy', near(cell.targetX, LM.worldX(-5000), 1) && near(cell.targetY, LM.worldY(2000), 1) && near(cell.x, LM.worldX(-5000), 1),
        [cell.x, cell.targetX, LM.worldX(-5000)].join());
    /* the centre the cursor loop holds / keeps moving from moved with it: the raw of its own cell,
     * not the mirrored place of the guess (until the next update it sent the guess turned round) */
    check('    ... and the unit\'s centre with it: its hold sends the raw of its own cell under the verified transform',
        near(mb.playerX, cell.x, 1e-6) && near(mb.playerY, cell.y, 1e-6) && mb.convertX(mb.playerX) === Math.round(cx + 5000) && mb.convertY(mb.playerY) === Math.round(cy - 2000),
        [mb.playerX, cell.x, mb.convertX(mb.playerX), Math.round(cx + 5000)].join());
    mb._lmWorldAt = 1080;
    mb._lmOwnCellVote(1);
    check('verified: an own-cell vote changes nothing (no conflict from it)', mb._lmOri === 'VERIFIED' && mb.fixX === -1);
    mb.beforecalculation();
    check('verified: the next update of its own cell takes the focus', focus === 6 && mb.openSecond === true, focus);
    check('verified: the first spawn does not wait', mb._lmSpawnHold(5000) === false);
    sent.length = 0;
    mb._lmAimSend();
    check('verified: the cursor goes to the mouse again', sent.length === 1 && sent[0][0] === mb.convertX(LM.cursorX) && sent[0][0] !== Math.round(cx + 5000) - 800, JSON.stringify(sent));
    /* the main copy at the unit's own place (m 0): its guess is right, verified without a move */
    const ok = unit(ctx, cx, cy, { number: 7, player: true });
    ok._lmWorldAt = 1; ok._lmOwnCellVote(0); ok._lmWorldAt = 2; ok._lmOwnCellVote(0);
    check('own cell where the main copy is: verified as not mirrored', ok._lmOri === 'VERIFIED' && ok.fixX === 1 && ok.fixY === 1);
    /* not verified within 3 s: the spawn goes on, but the timeout is no proof of the orientation,
     * so the focus waits for it (_lmFocusWait) and is not lost for good */
    const late = unit(ctx, cx, cy, { number: 9, player: true });
    late._lmOwn = [cell];
    late.beforecalculation();
    check('provisional for 3 s: still no focus before', focus === 6);
    late._lmSpawnSeenAt -= 3000;
    late.beforecalculation();
    check('    ... then its spawn goes on unverified without the focus (it waits for the orientation)', focus === 6 && late.openSecond === true && late._lmOri === 'PROVISIONAL' &&
        late._lmFocusWait === 1, focus);
    late.beforecalculation();
    check('    ... still provisional on the next update: no focus', focus === 6, focus);
    late._lmWorldAt = 5001; late._lmOwnCellVote(0); late._lmWorldAt = 5002; late._lmOwnCellVote(0);
    late.beforecalculation();
    check('    ... verified later: the focus it was due goes to it then', late.transformReady() && focus === 9 && !late._lmFocusWait, focus + ' ' + late._lmOri);
}

/* 5. shared food: orientation and d, matched by place and size (not by id), with reprojection;
 *    the second run with Rotate Map on (main food drawn flipped, its raw kept in _lmRawX/Y) */
for (const [d, vnr] of [[0, 0], [3, 2]]) {
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
    LM.vnr = vnr;
    const draw = (x, a) => (vnr ? (a ? LM.translateY(x) : LM.translateX(x)) : x);
    const S = [1, -1], cx = -2500.5, cy = 9000;
    const sp = unit(ctx, cx, cy, { number: 4, player: true });
    const pellets = [];
    for (let i = 0; i < 80; i++) pellets.push([-3000 + (i * 7919 % 2000) + (i >= 40 ? 2500 : 0), 1500 + (i * 104729 % 1500), 10 + i % 6]);
    /* main food (its frame) and the unit's food packet; the unit's raw positions carry d */
    LM.food = pellets.map((p) => ({ x: draw(LM.worldX(p[0]), 0), y: draw(LM.worldY(p[1]), 1), targetX: draw(LM.worldX(p[0]), 0), targetY: draw(LM.worldY(p[1]), 1),
        _lmRawX: LM.worldX(p[0]), _lmRawY: LM.worldY(p[1]), size: p[2], targetSize: p[2] }));
    const raws = pellets.map((p, i) => ({ id: 5000 + i, x: Math.round(cx + S[0] * (p[0] - d)), y: Math.round(cy + S[1] * (p[1] - d)), size: p[2], food: true }));
    sp.time = 10000;
    /* the first 40 pellets: one vote; the same pellets checked again are no second confirmation */
    sp.updateCells(packet(raws.slice(0, 40).concat([{ id: 9, x: Math.round(cx + S[0] * (-2000 - d)), y: Math.round(cy + S[1] * (2000 - d)), size: 90 }])), 0);
    const body = LM.indexedCells[9 + 4 * STEP];
    const t0 = sp.time; /* updateCells stamps its packets with Date.now() */
    for (let k = 1; k <= 4; k++) sp._lmCalibrate(t0 + k * 3100);
    check('food (d=' + d + '): 40 shared pellets checked 4 times are one vote, not a verification', sp._lmOri === 'PROVISIONAL' && sp._lmOriStreakN === 1, [sp._lmOri, sp._lmOriStreakN].join());
    /* 40 other shared pellets: the second, independent vote */
    sp.updateCells(packet(raws.slice(40)), 0);
    for (let k = 5; k <= 12; k++) sp._lmCalibrate(t0 + k * 3100);
    check('food (d=' + d + '): orientation verified from 2 x 40 different shared pellets', sp._lmOri === 'VERIFIED' && sp.fixX === 1 && sp.fixY === -1, [sp._lmOri, sp.fixX, sp.fixY, sp._lmFoodCounts].join());
    check('food (d=' + d + '): residual ' + (d ? 'corrected' : 'verified as 0') + ' (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')',
        sp.foodCalibrated && near(sp.fix3x, d, 0.51) && near(sp.fix3y, d, 0.51));
    check('food (d=' + d + '): the unit\'s cells reprojected from raw onto the main frame',
        near(body.targetX, draw(LM.worldX(-2000), 0), 1) && near(body.targetY, draw(LM.worldY(2000), 1), 1) && near(body.x, draw(LM.worldX(-2000), 0), 1),
        [body.x, body.targetX, draw(LM.worldX(-2000), 0)].join());
}
/* 6. food that is not shared (another place): nothing is decided or moved */
{
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
    const sp = unit(ctx, 100, 100, { number: 5 });
    LM.food = [];
    for (let i = 0; i < 40; i++) LM.food.push({ x: 3000 + i * 37, y: 3000 + i * 53, size: 12, targetSize: 12 });
    const raws = [];
    for (let i = 0; i < 40; i++) raws.push({ id: 100 + i, x: -4000 + i * 41, y: -2000 + i * 29, size: 12, food: true });
    sp.time = 20000;
    sp.updateCells(packet(raws), 0);
    const t0 = sp.time;
    for (let k = 1; k <= 8; k++) sp._lmCalibrate(t0 + k * 3100);
    check('no shared food: no orientation decision, no residual', sp._lmOri === 'PROVISIONAL' && sp.fix3x === 0 && sp.fix3y === 0 && !sp.foodCalibrated);
}

/* 7. live agar.io: orientation from real top-player lists (two Full Map tiles of one capture,
 *    one mirrored on x against the other) and from real shared food (multibox unit mirrored on
 *    x against the in-game spectator taken as main), residual verified as 0 */
{
    const LM = mainOf(LIVE.gb[0]), ctx = load(LM);
    const sp = unitB(ctx, LIVE.gb[1], { number: 2 });
    const want = [LIVE.go[0][0] * LIVE.go[1][0], LIVE.go[0][1] * LIVE.go[1][1]];
    for (const g of LIVE.g) {
        LM.ghostCells = g[1].map((q) => ({ rawX: q[0], rawY: q[1], mass: q[2] }));
        LM.ghostCellsTime = g[0];
        sp.ghostCells = g[3].map((q) => ({ x: q[0], y: q[1], mass: q[2] }));
        sp._lmGhostTime = g[2];
        sp.detectOrientation();
    }
    check('live top players: orientation verified as ' + want + ' (scores ' + sp._lmGhostCounts + ')', sp._lmOri === 'VERIFIED' && sp.fixX === want[0] && sp.fixY === want[1]);
}
{
    const LM = mainOf(LIVE.b[2]), ctx = load(LM);
    const sp = unitB(ctx, LIVE.b[1], { number: 3, player: true });
    const pairs = LIVE.p.filter((p) => p[0] === 1 && p[4] === 2);
    LM.food = pairs.map((p) => ({ x: p[5], y: p[6], targetX: p[5], targetY: p[6], _lmRawX: p[5], _lmRawY: p[6], size: p[7], targetSize: p[7] }));
    sp.updateCells(packet(pairs.map((p, i) => ({ id: 300 + i, x: p[1], y: p[2], size: p[3], food: true }))), 0);
    const t0 = sp.time;
    for (let k = 1; k <= 8; k++) sp._lmCalibrate(t0 + k * 3100);
    const want = [LIVE.o[1][0] * LIVE.o[2][0], LIVE.o[1][1] * LIVE.o[2][1]];
    const wantC = (want[0] < 0 ? 1 : 0) + (want[1] < 0 ? 2 : 0);
    check('live shared food (' + pairs.length + ' pellets): one vote for ' + want + ', the same pellets again are no second one',
        sp._lmOri === 'PROVISIONAL' && sp._lmOriStreakC === wantC && sp._lmOriStreakN === 1, [sp._lmOri, sp._lmOriStreakC, sp._lmOriStreakN, sp._lmFoodCounts].join());
    /* a second, independent vote (top players): verified; the residual on the live food is 0 */
    sp._lmOriVote(wantC, 'top players');
    for (let k = 9; k <= 16; k++) sp._lmCalibrate(t0 + k * 3100);
    check('live shared food: orientation ' + want + ' verified, residual verified (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')',
        sp._lmOri === 'VERIFIED' && sp.fixX === want[0] && sp.fixY === want[1] && sp.foodCalibrated && sp.fix3x === 0 && sp.fix3y === 0, [sp._lmOri, sp.fixX, sp.fixY, sp._lmFoodCounts].join());
}

/* 8. food anchors: {sourceId, generation, rawId, rawX, rawY, size, observedAt, alive}; a pellet that is
 *    eaten or leaves the view is no evidence; a closed socket's anchors are gone from the reference;
 *    a unit's own cells come from its own index, not a scan of every cell */
{
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
    const sp = unit(ctx, 0, 0, { number: 6 });
    sp.setOrientation(1, 1);
    const raws = [];
    for (let i = 0; i < 20; i++) raws.push({ id: 700 + i, x: -3000 + i * 97, y: 1200 + i * 31, size: 10 + i % 4, food: true });
    sp.updateCells(packet(raws), 0);
    const A = sp._lmAnchors, a0 = A[0];
    check('anchor record: source, generation, raw id, raw place, size, time, alive',
        A.length === 20 && a0.sourceId === 6 && a0.generation === 1 && a0.rawId === 700 && a0.rawX === -3000 && a0.rawY === 1200 && a0.size === 10 && a0.observedAt > 0 && a0.alive === true,
        JSON.stringify(Object.assign({}, a0, { cell: !!a0.cell })));
    const live = () => A.filter((a) => vm.runInContext('lmAnchorLive', ctx)(a, sp.connectionGeneration)).length;
    for (let i = 0; i < 5; i++) LM.indexedCells[700 + i + 6 * STEP].removeCell();
    check('5 pellets eaten / out of view: their anchors are dead (15 live)', live() === 15, live());
    const ref = vm.runInContext('lmFoodReference', ctx)(Date.now() + 5000);
    check('the reference grid holds the 15 live anchors of the verified unit only', ref.grid.n === 15, ref.grid.n);
    /* 1000 cells of other connections: the unit's own cells come from its index */
    for (let i = 0; i < 1000; i++) LM.indexedCells[90000 + i] = { _lmSrc: 2, spectator: 2, x: 0, y: 0 };
    const seen = []; sp._lmForEachUnitCell((c) => seen.push(c));
    check('own cells only, from the index (15 live), plus those animating their removal (5)', seen.length === 20 && seen.every((c) => c._lmSrc === 6), seen.length);
    sp.connectionGeneration++;
    sp.resetConnectionState();
    check('a closed / new socket: every old anchor dead, the reference rebuilt without them',
        A.every((a) => !a.alive) && vm.runInContext('lmFoodReference', ctx)(Date.now() + 5100).grid.n === 0 && sp._lmAnchors.length === 0);
}

/* 9. live agar.io per mode (developers/tests/lib/fullmap-modes-live.json: FFA, Experimental, Party and
 *    FFA with Rotate Map on, main + 15 Full Map spectators each): pellets seen by two connections land
 *    on one world point (median <= 1.5, p95 <= 2.5, 97 % within 2), each connection with its own
 *    full border, scale and orientation */
{
    const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'fullmap-modes-live.json'), 'utf8'));
    for (const m of M.modes) {
        const P = m.pairs;
        if (!P || P.p.length < 20) { check('live ' + m.label + ': 20 or more pellet pairs', false, P ? P.p.length : 0); continue; }
        const LM = mainOf(P.b[0] || m.main.border), ctx = load(LM), conns = {};
        for (const n in P.b) if (+n) { conns[n] = unitB(ctx, P.b[n], { number: +n }); conns[n].setOrientation(P.o[n][0], P.o[n][1]); }
        const world = (n, x, y) => (+n ? [conns[n].rawToWorldX(x), conns[n].rawToWorldY(y)] : [(x - LM._lmBorderCX) * LM._lmBorderKX, (y - LM._lmBorderCY) * LM._lmBorderKY]);
        const d = P.p.map((p) => { const a = world(p[0], p[1], p[2]), b = world(p[4], p[5], p[6]); return Math.hypot(a[0] - b[0], a[1] - b[1]); }).sort((a, b) => a - b);
        const med = d[d.length >> 1], p95 = d[Math.floor(d.length * 0.95)], in2 = d.filter((v) => v <= 2).length / d.length;
        const ws = Object.values(P.b).map((b) => (b[2] - b[0]).toFixed(0));
        check('live ' + m.label + ' (' + m.gameMode + ', vnr ' + m.vnr + ', ' + d.length + ' pairs, widths ' + Math.min(...ws) + '..' + Math.max(...ws) + '): median ' + med.toFixed(2) + ' <= 1.5, p95 ' + p95.toFixed(2) + ' <= 2.5, ' + (100 * in2).toFixed(1) + ' % within 2',
            med <= 1.5 && p95 <= 2.5 && in2 >= 0.97);
    }
}

/* 10. ClearAll (opcode 18) and the later borders of a connection keep its transform: C, k, mirror and d
 *     stay as the first full border set them (a playing connection also gets ~4250 x 2560 view rects);
 *     only a new socket (resetConnectionState) takes a new border */
{
    const LM = mainClient(-7100, -7000, 14142.1356, 14142.1356), ctx = load(LM);
    ctx.window.buffer = { Buffer };
    ctx.window.lmCellIdx = { filter: (a, k, f) => a.filter(f), remove() { return false; } };
    const sp = unitB(ctx, [-5755.624, -6626.416, 8418.153, 7540.138], { number: 3 });
    sp.setOrientation(-1, 1);
    const xf = () => JSON.stringify([sp.mapOffsetX, sp.mapOffsetY, sp._lmKX, sp._lmKY, sp.fixX, sp.fixY, sp.fix3x, sp.fix3y, sp.mapOffsetFixed]);
    const before = xf(), pt = [sp.rawToWorldX(1234), sp.rawToWorldY(-2345)];
    const border = (l, t, r, b) => { const v = new DataView(new ArrayBuffer(33)); v.setUint8(0, 64); [l, t, r, b].forEach((x, i) => v.setFloat64(1 + 8 * i, x, true)); return v; };
    let err = null;
    try {
        sp.handleMessage(new DataView(new Uint8Array([18]).buffer));
        sp.handleMessage(border(-1200, -800, 3050, 1760));
        sp.handleMessage(border(-7000, -7100, 7189, 7002));
    } catch (e) { err = e.message; }
    check('ClearAll, a view rect and another full border: the transform is unchanged (k ' + sp._lmKX.toFixed(6) + ', ' + sp._lmKY.toFixed(6) + ')',
        !err && xf() === before && sp.rawToWorldX(1234) === pt[0] && sp.rawToWorldY(-2345) === pt[1], err || xf());
    sp.connectionGeneration++;
    sp.resetConnectionState();
    sp.handleMessage(border(-7000, -7100, 7189, 7002));
    check('a new socket takes its own border (k ' + sp._lmKX.toFixed(6) + ')', sp.mapOffsetFixed && near(sp._lmKX, W / 14189) && near(sp.mapOffsetX, -94.5));
}

/* 11. "Keep moving" (sendCursor): the uncontrolled unit keeps the world direction the cursor gave it,
 *     also after its socket dropped and reconnected in the background on a mirrored socket
 *     (the offset was a raw delta of the old socket: +500 became -500) */
{
    const LM = mainClient(-7071.0678, -7071.0678), ctx = load(LM);
    let tick = null;
    ctx.setInterval = (fn) => { tick = fn; return 1; };
    ctx.window.multiboxPlayerEnabled = 0;
    const sp = unitB(ctx, [-7000, -7100, 7142.1356, 7042.1356], { number: 1, player: true });
    sp.setOrientation(1, 1);
    const sent = [];
    sp.sendPosition = (x, y) => { sent.push([x, y]); return true; };
    /* a living unit (the cursor loop runs from its first own cell, active) */
    sp.active = true; sp._lmLife = 1;
    sp._lmOwn = [{ x: LM.worldX(1000), y: LM.worldY(0), size: 100, targetSize: 100, _lmGen: sp.connectionGeneration }];
    sp.calculatePlayerMassAndPosition();
    /* controlled: the cursor 500 right and 300 down of the unit */
    ctx.window.multiboxPlayerEnabled = 1; LM.cursorX = sp.playerX + 500; LM.cursorY = sp.playerY + 300;
    sp.sendCursor(); tick();
    /* the main player takes control back; the unit keeps moving: target - unit centre in world units */
    ctx.window.multiboxPlayerEnabled = 0; ctx.defaultmapsettings.mbInactive = 'move';
    const dir = () => {
        sent.length = 0; tick();
        if (!sent.length) return 'nothing sent';
        return [sp.rawToWorldX(sent[0][0]) - sp.rawToWorldX(sp.convertX(sp.playerX)), sp.rawToWorldY(sent[0][1]) - sp.rawToWorldY(sp.convertY(sp.playerY))].map((v) => Math.round(v)).join(',');
    };
    const a = dir();
    /* the drop and the background respawn: a new socket (mirrored on x), a new life whose first own
     * cell came by opcode 32 (sendCursor at once), before any world update computed its centre */
    const deadAt = [sp.playerX, sp.playerY];
    sp.connectionGeneration++; sp.resetConnectionState(); sp.setMapOffset(-7100, -7000, 7042.1356, 7142.1356); sp.setOrientation(-1, 1);
    sp.active = true; sp._lmLife = 2;
    sp.sendCursor();
    const early = dir();
    /* the next world update: the centre of this life (at world 2000, -1500) */
    sp._lmOwn = [{ x: LM.worldX(2000), y: LM.worldY(-1500), size: 100, targetSize: 100, _lmGen: sp.connectionGeneration }];
    sp.calculatePlayerMassAndPosition();
    const b = dir();
    check('Keep moving: the unit runs toward where the cursor was (world +500, +300)', a === '500,300', a);
    check('Keep moving after a background respawn, before its first world update: nothing is sent (it ran from the place the last life ended, ' +
        deadAt.map(Math.round).join(',') + ')', early === 'nothing sent', early);
    check('Keep moving after a background reconnect on a mirrored socket: the same world direction from the new centre (ran the opposite way)',
        b === '500,300' && near(sp.rawToWorldX(sent[0][0]), 2500, 1) && near(sp.rawToWorldY(sent[0][1]), -1200, 1), b + ' ' + sent[0]);
    /* never controlled (no offset yet), Keep moving: holds at its centre, no NaN target */
    const fresh = unitB(ctx, [-7000, -7100, 7142.1356, 7042.1356], { number: 2, player: true });
    fresh.setOrientation(1, 1);
    const fs2 = [];
    fresh.sendPosition = (x, y) => { fs2.push([x, y]); return true; };
    fresh.active = true; fresh._lmLife = 1;
    fresh._lmOwn = [{ x: LM.worldX(-300), y: LM.worldY(400), size: 100, targetSize: 100, _lmGen: fresh.connectionGeneration }];
    fresh.calculatePlayerMassAndPosition();
    fresh.sendCursor(); tick();
    check('Keep moving, a unit never controlled (no offset yet): holds at its centre (no NaN / 0,0 target)',
        fs2.length === 1 && fs2[0].every(Number.isFinite) && fs2[0][0] === fresh.convertX(fresh.playerX) && fs2[0][1] === fresh.convertY(fresh.playerY), JSON.stringify(fs2));
}

/* 12. a new orientation or offset (_lmReproject): a moving cell's velocity (extrapolated between
 *     packets, lmObsVelocity) follows the linear part of the change: a mirror turns it round, a
 *     shift leaves it. Kept as it was, a cell verified mirrored ran the wrong way until its next
 *     two packets (40 units off after 40 ms at 1000 units/s, 200 at the extrapolation limit). */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const sp = unit(ctx, 4321.5, -987.25, { number: 2 });
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 91, x: 4000, y: -500, size: 80 }]), 0);
    const cell = LM.indexedCells[91 + 2 * STEP];
    cell._lmVX = -0.5; cell._lmVY = 0.25;
    loadEase(ctx);LM.time=sp.time;
    const source={...cell,x:cell.x+12,y:cell.y-7,size:cell.size+3};
    const base={x:cell.targetX,y:cell.targetY};
    ctx.lmMbHandoff(source,cell);
    const E=ctx._lmMbEase, e=E.at[0];
    check('#95 real handoff captured position and size gaps',E.n===1&&near(e.x,12)&&near(e.y,-7)&&near(e.s,3));
    const other={...cell,id:999,spectator:0,_lmSrc:0,_lmGen:1,x:0,y:0,startX:0,startY:0,targetX:0,targetY:0};
    ctx.lmMbHandoff({...other,x:5,y:4},other);
    sp.setOrientation(-1, 1);
    check('#95 source mirror transforms only its easing vector',near(e.x,-12)&&near(e.y,-7)&&near(e.s,3)&&near(E.at[1].x,5)&&near(E.at[1].y,4));
    const rem=e.w/2;cell.x=cell.targetX;cell.y=cell.targetY;cell.size=cell.targetSize;
    E.on(e.t+rem);
    check('#95 next eased frame lands in mirrored place',near(cell.x,cell.targetX-6)&&near(cell.y,cell.targetY-3.5)&&near(cell.size,cell.targetSize+1.5));
    const v1 = [cell._lmVX, cell._lmVY];
    sp.setOrientation(-1, -1);
    const v2 = [cell._lmVX, cell._lmVY];
    check('#95 second axis mirror turns remaining offset',near(e.x,-12)&&near(e.y,7));
    sp._lmApplyTransform(-1, -1, 2.5, 3);
    check('#95 translation preserves relative offset and timing',near(e.x,-12)&&near(e.y,7)&&near(e.s,3)&&near(e.w,rem*2));
    const v3 = [cell._lmVX, cell._lmVY];
    check('mirror in x: velocity x turned round, y kept', near(v1[0], 0.5) && near(v1[1], 0.25), v1.join());
    check('mirror in y as well: velocity y turned round', near(v2[0], 0.5) && near(v2[1], -0.25), v2.join());
    check('offset only (d): velocity unchanged', near(v3[0], 0.5) && near(v3[1], -0.25), v3.join());
}

/* 11. Calibration evidence: one pellet seen by several connections is one reference entity
 *     (never two votes), a second cluster or unverified d is not evidence, a cached reference
 *     never counts a pellet that is gone, residual evidence belongs to one transform, and the
 *     check reaches the whole anchor ring. updateCells runs a throttled check at Date.now():
 *     the checks below run at later times. */
{
    const food = (p, size) => ({ x: p[0], y: p[1], _lmRawX: p[0], _lmRawY: p[1], size: size || 10, targetSize: size || 10 });
    const T = () => Date.now() + 100000;
    /* 11a. one reference pellet seen by two connections is one anchor: two observations near it are
     *      ambiguous (no vote twice); copies up to the quantization reach are one pellet; no arrival order */
    {
        const ctx = load(mainClient(-W / 2, -W / 2)), put = vm.runInContext('lmAnchorPut', ctx), res = vm.runInContext('lmAnchorResiduals', ctx), G = vm.runInContext('lmAnchorGrid', ctx);
        let g = G(); put(g, 0, 0, 10, 1); put(g, 1, 0, 10, 2);
        const r1 = res(g, [{ x: 0, y: 0, size: 10 }, { x: 1, y: 0, size: 10 }], 24, 3);
        check('11a one pellet, 2 copies, 2 observations: at most one match (got ' + r1.length + ')', r1.length <= 1, JSON.stringify(r1));
        g = G(); put(g, 0, 0, 10, 0); put(g, 2.5, 1.5, 10, 1);
        const r2 = res(g, [{ x: 1, y: 1, size: 10 }], 24, 3);
        check('11a copies 2.5 / 1.5 apart (2 x the live per-axis max): one pellet, matched', r2.length === 1, r2.length);
        g = G(); put(g, 0, 0, 10, 1); put(g, 3, 0, 10, 1);
        check('11a two pellets of one connection 3 apart stay two (observation ambiguous)', res(g, [{ x: 0, y: 0, size: 10 }], 24, 3).length === 0);
        const ord = [[{ x: 20, y: 0, size: 10 }, { x: 0, y: 0, size: 10 }], [{ x: 0, y: 0, size: 10 }, { x: 20, y: 0, size: 10 }]].map((o) => {
            const gg = G(); put(gg, 0, 0, 10, 0); return res(gg, o, 24, 3).map((r) => r[0] + ',' + r[1]).join(';');
        });
        check('11a two observations in reach of one pellet: the same result in both orders, no 20-unit residual', ord[0] === ord[1] && ord[0].indexOf('-20') < 0, ord.join(' | '));
        /* the flat grid grows past its first arrays and its hashed buckets keep pellets apart */
        g = G();
        const many = Array.from({ length: 3000 }, (_, i) => ({ x: -7000 + (i % 60) * 233 + 0.5, y: -7000 + Math.floor(i / 60) * 280 + 0.5, size: 10 }));
        many.forEach((p) => put(g, p.x + 1, p.y - 1, 10, 0));
        const rm = res(g, many, 24, 3);
        check('11a 3000 pellets: every observation matched once, residual (1, -1)', g.n === 3000 && rm.length === 3000 && rm.every((r, i) => r[0] === 1 && r[1] === -1 && r[2] === i), g.n + ' / ' + rm.length);
        /* copies are measured against an entity's first record, not any member: one pellet seen by
         * the main socket and 5 units, each copy 3 further along, chained into one entity 15 wide,
         * and two real pellets became one */
        g = G();
        for (let s = 0; s <= 5; s++) put(g, 100 + 3 * s, 100, 10, s, null, s ? { foodCalibrated: true } : null, s ? null : { removed: false });
        let span = 0;
        for (let i = 0; i < 6; i++) if (g.ent[i] === g.ent[0]) span = Math.max(span, g.x[i] - 100);
        check('11a copies on 6 connections 3 apart each: an entity at most LM_ANCHOR_COPY wide (was 15 by chaining)', span <= 4, 'span ' + span);
        g = G();
        put(g, 100, 100, 10, 0, null, null, { removed: false });
        put(g, 103, 100, 10, 1, null, { foodCalibrated: true }, null);
        put(g, 107, 100, 10, 2, null, { foodCalibrated: true }, null);
        const rb = res(g, [{ x: 104, y: 100, size: 10 }], 24, 6, false);
        check('11a pellet P (main 100, unit 1 103) and pellet Q (unit 2 107): an observation at 104 between them is ambiguous (was matched through one entity)', rb.length === 0, JSON.stringify(rb));
    }
    /* 11b. lmRobustOffset: a second cluster of nearly the same support is not one offset */
    {
        const ctx = load(mainClient(-W / 2, -W / 2)), rob = vm.runInContext('lmRobustOffset', ctx);
        const R = (a, n) => Array.from({ length: n }, () => [a[0], a[1], 0]);
        const a = rob(R([0, 0], 5).concat(R([23, 23], 3)));
        check('11b 5 at 0 + 3 at 23: all-match p95 reported (' + a.p95All + '), inlier p95 ' + a.p95, a.inl === 5 && a.p95All >= 23, JSON.stringify(a));
        const b = rob(R([0, 0], 8).concat(R([6, 6], 7)));
        check('11b 8 at 0 + 7 at 6: second cluster reported (alt ' + b.alt + ')', b.alt === 7, JSON.stringify(b));
    }
    /* 11c. d is only taken from verified d: a tile whose orientation is verified but whose d is not
     *      (wrong by 6) does not move another connection's d */
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const bad = unit(ctx, 0, 0, { number: 2 }); bad.setOrientation(1, 1); bad._lmApplyTransform(1, 1, 6, 6);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const P = (i) => [-3000 + i * 150, 1000 + (i % 4) * 150];
        LM.food = Array.from({ length: 7 }, (_, i) => food(P(i)));
        bad.updateCells(packet(Array.from({ length: 9 }, (_, j) => ({ id: 100 + j, x: P(7 + j)[0], y: P(7 + j)[1], size: 10, food: true }))), 0);
        sp.updateCells(packet(Array.from({ length: 16 }, (_, j) => ({ id: 300 + j, x: P(j)[0], y: P(j)[1], size: 10, food: true }))), 0);
        const t0 = T();
        for (let k = 1; k <= 3; k++) sp._lmCalibrate(t0 + k * 3100);
        check('11c 7 pellets shared with main (d 0) + 9 with an unverified-d tile (d 6): d stays 0 (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')', sp.fix3x === 0 && sp.fix3y === 0);
    }
    /* 11d. the cached reference never counts a pellet that is gone */
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const tile = unit(ctx, 0, 0, { number: 2 }); tile.setOrientation(1, 1);
        tile.updateCells(packet(Array.from({ length: 20 }, (_, j) => ({ id: 100 + j, x: -3000 + j * 150, y: 1000, size: 10, food: true }))), 0);
        LM.food = [food([10, 10])];
        const FR = vm.runInContext('lmFoodReference', ctx), res = vm.runInContext('lmAnchorResiduals', ctx), t = T();
        vm.runInContext('lmFoodRefInvalidate', ctx)();
        FR(t);
        for (let j = 0; j < 10; j++) LM.indexedCells[100 + j + 2 * STEP].removeCell();
        LM.food[0].removed = true;
        const r = FR(t + 300);
        const m = res(r.grid, [{ x: -3000, y: 1000, size: 10 }, { x: 10, y: 10, size: 10 }, { x: -1500, y: 1000, size: 10 }], 24, 3);
        check('11d reference cached 300 ms: an eaten tile pellet and a removed main pellet match nothing, a live one does', m.length === 1 && m[0][2] === 2, JSON.stringify(m));
    }
    /* 11e. residual evidence belongs to one transform: a pending snap is dropped by a transform change;
     *      leaving VERIFIED or a new orientation makes d unverified again */
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const pts = Array.from({ length: 12 }, (_, i) => [-3000 + i * 150, 1000 + (i % 3) * 170]);
        LM.food = pts.map((p) => food(p));
        sp.updateCells(packet(pts.map((p, j) => ({ id: 400 + j, x: p[0], y: p[1], size: 10, food: true }))), 0);
        const pend = sp._lmCalibSnaps.length;
        sp._lmApplyTransform(1, 1, 0.9, 0.9);
        const t0 = T();
        sp._lmCalibrate(t0);
        check('11e a snap from before a transform change is not paired with one after it (pending ' + pend + ')', pend === 1 && !sp.foodCalibrated, [sp.foodCalibrated, JSON.stringify(sp._lmCalibSnaps)].join(' '));
        sp._lmCalibrate(t0 + 3100);
        check('11e two snaps of the new transform: d verified from them alone (fix3 ' + sp.fix3x + ', residual within the 1-unit rule)', sp.foodCalibrated && Math.abs(sp.fix3x) <= 1 && Math.abs(sp.fix3y) <= 1);
        sp._lmOriVote(1, 'test');
        check('11e contrary vote: CONFLICTED and d no longer verified', sp._lmOri === 'CONFLICTED' && !sp.foodCalibrated);
    }
    /* 11f. the check reaches every anchor, not only the newest 128: 256 older shared pellets, 128 newest unshared */
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const old = Array.from({ length: 256 }, (_, i) => [-6000 + (i % 32) * 150, -6000 + Math.floor(i / 32) * 150]);
        LM.food = old.map((p) => food(p));
        sp.updateCells(packet(Array.from({ length: 128 }, (_, j) => ({ id: 2000 + j, x: 3000 + (j % 16) * 150, y: 3000 + Math.floor(j / 16) * 150, size: 10, food: true }))), 0);
        sp.updateCells(packet(old.map((p, j) => ({ id: 1000 + j, x: p[0], y: p[1], size: 10, food: true }))), 0);
        sp.updateCells(packet(Array.from({ length: 128 }, (_, j) => ({ id: 3000 + j, x: 4000 + (j % 16) * 150, y: -3000 + Math.floor(j / 16) * 150, size: 10, food: true }))), 0);
        const t0 = T();
        for (let k = 1; k <= 6; k++) sp._lmCalibrate(t0 + k * 3100);
        check('11f shared pellets older than the newest 128: d verified within 6 checks', sp.foodCalibrated, sp._lmCalibSnaps.length);
    }
    /* 11g. d is verified across neighbouring tiles, not only on the main view: a verified
     *      neighbour can verify d (|median| <= 1), only the main food and tiles whose d is verified
     *      can correct it. Live fixture (main + 3 tiles), pellets in 4 packets 1 s apart, simulated
     *      clock: all 3 within a few seconds (were never in 120 s with main / verified-d only) */
    {
        const L = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'fullmap-food-live.json'), 'utf8'));
        const m = L.conns.find((c) => c.n === 0), tiles = L.conns.filter((c) => c.n > 0);
        const LM = mainClient(m.minX, m.minY, m.maxX - m.minX, m.maxY - m.minY), ctx = load(LM);
        LM.food = m.food.map((p) => ({ x: p[0], y: p[1], targetX: p[0], targetY: p[1], _lmRawX: p[0], _lmRawY: p[1], size: p[2], targetSize: p[2] }));
        const sps = tiles.map((c) => { const sp = unitB(ctx, [c.minX, c.minY, c.maxX, c.maxY], { number: c.n }); sp.setOrientation(c.o[0], c.o[1]); return sp; });
        const t0 = T(), at = sps.map(() => -1);
        for (let sec = 0; sec <= 8; sec++) {
            if (sec < 4) tiles.forEach((c, i) => { const q = Math.ceil(c.food.length / 4); sps[i].updateCells(packet(c.food.slice(sec * q, (sec + 1) * q).map((p, j) => ({ id: 10 + sec * q + j, x: p[0], y: p[1], size: p[2], food: true }))), 0); });
            sps.forEach((sp, i) => { sp._lmCalibrate(t0 + sec * 1000); if (sp.foodCalibrated && at[i] < 0) at[i] = sec; });
        }
        check('11g live fixture: the 3 tiles verify d within 8 simulated s (at ' + at.join(', ') + ' s), d 0',
            at.every((s) => s >= 0) && sps.every((sp) => sp.fix3x === 0 && sp.fix3y === 0), at.join(','));
    }
    /* 11h. 3 x 5 tiles (own border, scale and mirror each, views 100 beyond their cell), the main
     *      view (4250 x 2560) in a corner: every tile verifies d within 10 simulated s */
    {
        let seed = 7932; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        const h = W / 2, pel = Array.from({ length: 6000 }, () => [-h + rnd() * W, -h + rnd() * W, 10 + Math.floor(rnd() * 3)]);
        const mw = W + (rnd() - 0.5) * 80, mh = W + (rnd() - 0.5) * 80, mcx = (rnd() - 0.5) * 6000, mcy = (rnd() - 0.5) * 6000;
        const LM = mainClient(mcx - mw / 2, mcy - mh / 2, mw, mh), ctx = load(LM);
        const inV = (p, r) => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
        const mv = [-h + 2200 - 2125, -h + 1400 - 1280, -h + 2200 + 2125, -h + 1400 + 1280];
        LM.food = pel.filter((p) => inV(p, mv)).map((p) => { const rx = Math.round(LM._lmBorderCX + p[0] / LM._lmBorderKX), ry = Math.round(LM._lmBorderCY + p[1] / LM._lmBorderKY);
            return { x: rx, y: ry, targetX: rx, targetY: ry, _lmRawX: rx, _lmRawY: ry, size: p[2], targetSize: p[2] }; });
        const tiles = [], tw = W / 3, th = W / 5;
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
            const w = W + (rnd() - 0.5) * 100, hh = W + (rnd() - 0.5) * 100, cx = (rnd() - 0.5) * 8000, cy = (rnd() - 0.5) * 8000, o = [rnd() < 0.5 ? -1 : 1, rnd() < 0.5 ? -1 : 1];
            const sp = unitB(ctx, [cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2], { number: tiles.length + 1 });
            sp.setOrientation(o[0], o[1]);
            const view = [-h + c * tw - 100, -h + r * th - 100, -h + (c + 1) * tw + 100, -h + (r + 1) * th + 100];
            tiles.push({ sp, mine: pel.filter((p) => inV(p, view)).map((p) => [Math.round(cx + o[0] * p[0] * w / W), Math.round(cy + o[1] * p[1] * hh / W), p[2]]), at: -1 });
        }
        for (const t of tiles) t.sp.updateCells(packet(t.mine.map((p, i) => ({ id: 10 + i, x: p[0], y: p[1], size: p[2], food: true }))), 0);
        const t0 = T();
        for (let sec = 0; sec <= 10; sec++) for (const t of tiles) { t.sp._lmCalibrate(t0 + sec * 1000); if (t.sp.foodCalibrated && t.at < 0) t.at = sec; }
        const done = tiles.filter((t) => t.at >= 0).length;
        check('11h 3 x 5 tiles, main view in a corner: ' + done + ' / 15 verify d within 10 simulated s (latest ' + Math.max(...tiles.map((t) => t.at)) + ' s), d 0',
            done === 15 && tiles.every((t) => t.sp.fix3x === 0 && t.sp.fix3y === 0), tiles.map((t) => t.at).join(','));
        /* GP-09 (gameplay-quality handoff 2026-11-30 section 9): then the 15 s watch, each tile's world
         * updates every 40 ms at its own phase. The tiles verified within the same seconds, so all 15
         * watches came within 30-40 ms every 15 s (9 checks in one frame); each now has its own slot
         * (60 ms apart, all within the reference's 1 s), still once per 15 s */
        const evs = [];
        for (let k = 0; k * 40 < 46000; k++) tiles.forEach((t, i) => evs.push([11000 + k * 40 + ((i * 37) % 40), t]));
        evs.sort((x, y) => x[0] - y[0]);
        const runs = [];
        for (const [dt, t] of evs) { const a0 = t.sp._lmCalibAt; t.sp._lmCalibrate(t0 + dt); if (t.sp._lmCalibAt !== a0) runs.push([dt, t.sp.number]); }
        const late = runs.filter((r) => r[0] >= 16000).sort((x, y) => x[0] - y[0]);
        let close = 0, gapMax = 0, spread = 0;
        for (let i = 1; i < late.length; i++) if (late[i][0] - late[i - 1][0] < 34) close++;
        for (const t of tiles) {
            const mine = late.filter((r) => r[1] === t.sp.number).map((r) => r[0]);
            for (let i = 1; i < mine.length; i++) gapMax = Math.max(gapMax, mine[i] - mine[i - 1]);
        }
        const byRound = new Map();
        for (const r of late) { const k = Math.floor((r[0] - late[0][0] + 500) / 15000); const e = byRound.get(k) || [Infinity, -Infinity]; e[0] = Math.min(e[0], r[0]); e[1] = Math.max(e[1], r[0]); byRound.set(k, e); }
        for (const e of byRound.values()) spread = Math.max(spread, e[1] - e[0]);
        check('11h then the 15 s watch: no two tiles\' checks within two frames (' + close + ' close of ' + late.length + '), each tile every 15 s (longest gap ' + gapMax + ' ms), a round within 1 s (' + spread + ' ms)',
            late.length >= 30 && close === 0 && gapMax > 0 && gapMax <= 15040 && spread < 1000);
    }
    /* 11i. a verified neighbour with a wrong d (6) and no verified d, sharing 40 pellets and
     *      nothing shared with the main view: d is neither verified nor moved */
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const bad = unit(ctx, 0, 0, { number: 2 }); bad.setOrientation(1, 1); bad._lmApplyTransform(1, 1, 6, 6);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const P = (i) => [-3000 + (i % 10) * 150, 1000 + Math.floor(i / 10) * 150];
        LM.food = Array.from({ length: 20 }, (_, i) => food([4000 + i * 150, -4000]));
        bad.updateCells(packet(Array.from({ length: 40 }, (_, j) => ({ id: 100 + j, x: P(j)[0], y: P(j)[1], size: 10, food: true }))), 0);
        sp.updateCells(packet(Array.from({ length: 40 }, (_, j) => ({ id: 300 + j, x: P(j)[0], y: P(j)[1], size: 10, food: true }))), 0);
        const t0 = T();
        for (let k = 1; k <= 4; k++) sp._lmCalibrate(t0 + k * 3100);
        check('11i a wrong-d neighbour (40 shared pellets) neither verifies nor moves d (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')', !sp.foodCalibrated && sp.fix3x === 0 && sp.fix3y === 0);
    }
}

/* 12. border check and camera: a reversed, NaN or empty border is not taken (as the main client's
 *     _lmBorderValid; Math.abs took a reversed one), a camera that came before the border is kept
 *     (it was replaced by the map centre), a unit border before the main one waits for it (it was
 *     fixed from the main fallback frame and its cells stayed thousands of units off), and a Full
 *     Map tile target waits for the orientation (a mirrored PROVISIONAL tile flew to the mirror tile) */
{
    const core = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
    const cut = (text, start) => { const i = text.indexOf(start); if (i < 0) return null; let d = 0; for (let k = text.indexOf('{', i); k < text.length; k++) { if (text[k] === '{') d++; else if (text[k] === '}' && !--d) return text.slice(i, k + 1); } return null; };
    const bare = (ctx, n, extra) => { const sp = Object.create(ctx.window.Spect.prototype); Object.assign(sp, { number: n, player: false, integrity: true, connectionGeneration: 1, staticX: null, staticY: null }, extra || {}); sp.resetConnectionState(); ctx.window.spects.push(sp); return sp; };
    const op17 = (x, y, sc) => { const v = new DataView(new ArrayBuffer(13)); v.setUint8(0, 17); v.setFloat32(1, x, true); v.setFloat32(5, y, true); v.setFloat32(9, sc, true); return v; };
    {
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
        const sp = bare(ctx, 4);
        sp.setMapOffset(100 + W / 2, 200 + W / 2, 100 - W / 2, 200 - W / 2);
        check('a reversed border (min > max) is not taken', !sp.mapOffsetFixed);
        sp.setMapOffset(NaN, 0, W, W); sp.setMapOffset(0, -Infinity, W, W); sp.setMapOffset(0, 0, 0.5, W);
        check('a NaN, infinite or empty border is not taken', !sp.mapOffsetFixed);
        sp.setMapOffset(100 - W / 2, 200 - W / 2, 100 + W / 2, 200 + W / 2);
        check('the ordered full border is taken', sp.mapOffsetFixed && sp.mapMinX < sp.mapMaxX && near(sp.mapOffsetX, -100));
        const c = bare(ctx, 5);
        c.handleMessage(op17(3100, -1300, 0.4));
        c.setMapOffset(100 - W / 2, 200 - W / 2, 100 + W / 2, 200 + W / 2);
        const v = c._lmServerViewWorld();
        check('camera before the border: kept (not the map centre), the view around it', c.viewX === 3100 && c.viewY === -1300 && v && near((v[0] + v[2]) / 2, c.rawToWorldX(3100), 1e-3),
            [c.viewX, c.viewY, v && (v[0] + v[2]) / 2]);
        c.staticX = 0; c.staticY = 0;
        check('  ... so a tile at the map centre is not "arrived" 3354 units away', !c._lmTileArrived());
        const n = bare(ctx, 6);
        n.setMapOffset(100 - W / 2, 200 - W / 2, 100 + W / 2, 200 + W / 2);
        check('no camera yet: the map centre is the start', n.viewX === 100 && n.viewY === 200);
    }
    {
        /* main connected, no border yet (connection flush: centre -7071, no _lmBorder*) */
        const LM = mainClient(-7324.6, -6192.66, 14189.596, 14102.0957);
        const real = { _lmBorderCX: LM._lmBorderCX, _lmBorderCY: LM._lmBorderCY, _lmBorderKX: LM._lmBorderKX, _lmBorderKY: LM._lmBorderKY, mapOffsetX: LM.mapOffsetX, mapOffsetY: LM.mapOffsetY,
            mapMinX: LM.mapMinX, mapMaxX: LM.mapMaxX, mapMinY: LM.mapMinY, mapMaxY: LM.mapMaxY, mapOffsetFixed: true };
        Object.assign(LM, { _lmBorderCX: null, _lmBorderCY: null, _lmBorderKX: null, _lmBorderKY: null, mapOffsetX: -7071, mapOffsetY: -7071, mapMinX: 0, mapMinY: 0, mapMaxX: 14142, mapMaxY: 14142, mapOffsetFixed: false });
        const ctx = load(LM);
        const sp = unitB(ctx, [-7508.71, -6418.95, 6589.78, 7677.44], { number: 1, player: true });
        check('unit border before the main one: kept pending, the unit frame not fixed yet', !sp.mapOffsetFixed && !!sp._lmPendingBorder);
        sp.time = Date.now();
        sp.updateCells(packet([{ id: 1, x: 1000, y: 2000, size: 10, food: true }, { id: 2, x: -500, y: 300, size: 80 }]), 0);
        const food = LM.indexedCells[1 + STEP], body = LM.indexedCells[2 + STEP];
        /* the main border arrives: LM.setMapOffset ends with addSpect, which applies the pending border */
        Object.assign(LM, real);
        ctx.$ = () => ({ val: () => '', show() { return this; }, hide() { return this; } });
        const m = vm.runInContext('({' + cut(core, '        addSpect() {') + ', ' + cut(core, '        _lmSpecEligible() {') + '})', ctx);
        LM._lmSpecEligible = m._lmSpecEligible;
        m.addSpect.call(LM);
        check('main border fixed: the pending unit border is applied', sp.mapOffsetFixed && !sp._lmPendingBorder);
        check('  ... the pellet and the cell that came before it are where the unit frame puts them', !!food && !!body && near(food.targetX, sp.getX(1000), 1e-6) && near(food.targetY, sp.getY(2000), 1e-6) &&
            near(body.targetX, sp.getX(-500), 1e-6), food && [food.targetX - sp.getX(1000), food.targetY - sp.getY(2000)].map((x) => x.toFixed(1)).join());
    }
    {
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
        const cx = 812.5, cy = -433.25;
        const t = bare(ctx, 7, { staticX: -4714, staticY: 5656.8 });
        t.setMapOffset(cx - W / 2, cy - W / 2, cx + W / 2, cy + W / 2);
        check('Full Map tile, orientation PROVISIONAL: no target yet (it went to the unmirrored guess)', t._lmOri === 'PROVISIONAL' && t._lmTileRaw() === null && t._lmTileRaw(t._lmOffsetFixedAt + 4900) === null);
        const late = t._lmTileRaw(t._lmOffsetFixedAt + 5000);
        check('  ... 5 s after the border without a verdict: the guess is sent (food-only verification needs a view)', !!late && near(late[0], Math.round(cx - 4714), 1));
        t.setOrientation(-1, 1);
        const raw = t._lmTileRaw();
        check('  ... VERIFIED mirrored on x: the mirrored raw target', !!raw && raw[0] === Math.round(t.worldToRawX(-4714)) && near(raw[0], cx + 4714, 1) && near(raw[1], cy + 5656.8, 1), raw);
    }
}

/* EL dynamic map: bounds change in raw units, not the physical origin or a saved aim. */
{
    const LM = mainClient(-8000, -8000, 16000, 16000), ctx = load(LM);
    Object.assign(LM, { isLegendWorld: true, serverType: 'expandingland', integrity: false, mapOffsetFixed: false, _lmBorderCX: null, _lmBorderCY: null, _lmBorderKX: null, _lmBorderKY: null, mapOffsetX: 8000, mapOffsetY: 8000 });
    const sp = Object.create(ctx.window.Spect.prototype);
    Object.assign(sp, { number: 1, player: true, integrity: false, connectionGeneration: 1, staticX: null, staticY: null, socket: { readyState: 1, OPEN: 1 } });
    sp.resetConnectionState(); sp._lmServerType = 'expandingland'; sp.connectionOpened = true;
    let spawns = 0, moves = 0; sp._lmSpawn = () => { sp._lmSpawnGen = sp.connectionGeneration; spawns++; return true; }; sp._lmReproject = () => { moves++; };
    const border = (r) => { const v = new DataView(new ArrayBuffer(33)); v.setUint8(0, 64); [-r, -r, r, r].forEach((n, i) => v.setFloat64(1 + 8 * i, n, true)); return v; };
    sp.handleMessage(border(8000));
    check('EL: border before main frame waits, no spawn', !sp.mapOffsetFixed && sp._lmPendingBorder && spawns === 0);
    LM.mapOffsetFixed = true; sp.setMapOffset(...sp._lmPendingBorder);
    const world = sp.rawToWorldX(2000); sp.viewX = 1234; sp.viewY = 5678; sp._lmCamAt = 1;
    check('EL: first border uses shared physical frame, one spawn', sp._lmSameFrame && world === 2000 && spawns === 1 && moves === 1);
    Object.assign(LM, { mapMinX: -16000, mapMaxX: 16000, mapMinY: -16000, mapMaxY: 16000, mapOffsetX: 16000, mapOffsetY: 16000 });
    sp.handleMessage(border(16000));
    check('EL: expansion updates bounds without respawn, reprojection or aim drift', sp.mapSize === 32000 && sp.mapMinX === -16000 && sp.rawToWorldX(2000) === world && sp.worldToRawX(world) === 2000 && spawns === 1 && moves === 1 && sp.viewX === 1234 && sp.viewY === 5678);
    const smaller = border(6000); Object.assign(LM, { mapMinX: -6000, mapMaxX: 6000, mapMinY: -6000, mapMaxY: 6000, mapOffsetX: 6000, mapOffsetY: 6000 });
    const inner = Buffer.concat([Buffer.from([9, 9, 9]), Buffer.from(smaller.buffer)]).subarray(3);
    sp.decompressMessage = () => inner;
    check('EL: decompressed border dispatch accepts a sliced buffer', sp.handleSubmessage(new DataView(new ArrayBuffer(1))) === true);
    check('EL: contraction retains physical aim and updates bounds', sp.mapSize === 12000 && sp.getX(2000) === 2000 && sp.convertX(2000) === 2000 && spawns === 1 && moves === 1);
    LM.vnr = 2;
    check('EL: rotated cursor round trip after resize', sp.getX(2000) === -2000 && sp.convertX(-2000) === 2000 && sp.getY(3000) === -3000 && sp.convertY(-3000) === 3000);
    const bad = border(1000); bad.setFloat64(1, NaN, true); sp.handleMessage(bad);
    check('EL: invalid border does not change last valid bounds', sp.mapSize === 12000 && sp.viewMinX === -6000);
    sp.resetConnectionState();
    check('EL: reconnect discards cached border and protocol', !sp.mapOffsetFixed && sp.viewMinX === undefined && sp._lmServerType === null);
}

/* 13. Rotate Map flips while a connection reconnects: the socket drops, the map flips (every
 *     listed cell moved as _retranslateAllOnFlip moves it, then vnr), the new socket comes with its
 *     own border and orientation (mirrored the other way) and sends the same world point: drawn
 *     where the main client has it under the new flip, sent back as the same raw; a flip back
 *     returns it to the unflipped place exactly, and a second drop with a flip on each side of the
 *     new border lands right again */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const flip = (vnr) => {
        const o = LM.vector[LM.vnr], m = LM.vector[vnr];
        for (const id in LM.indexedCells) {
            const c = LM.indexedCells[id];
            if (!o[0] !== !m[0]) { c.x = LM.translateX(c.x); c.targetX = LM.translateX(c.targetX); }
            if (!o[1] !== !m[1]) { c.y = LM.translateY(c.y); c.targetY = LM.translateY(c.targetY); }
        }
        LM.vnr = vnr;
    };
    const cx = 4321.5, cy = -987.25, wx = -2500, wy = 1800;
    const sp = unit(ctx, cx, cy, { number: 2 });
    sp.setOrientation(1, 1);
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 41, x: Math.round(cx + wx), y: Math.round(cy + wy), size: 80 }]), 0);
    const old = LM.indexedCells[41 + 2 * STEP];
    const placedOld = !!old && near(old.targetX, LM.worldX(wx), 1) && near(old.targetY, LM.worldY(wy), 1);
    /* the drop and the flip while it reconnects (Rotate Map on: x flipped) */
    sp.connectionGeneration++;
    sp.resetConnectionState();
    flip(1);
    const getXDown = sp.getX(1234) === 1234;
    /* the new socket: another border, mirrored on x */
    const ncx = -1500.25, ncy = 2200.75, raw = [Math.round(ncx - wx), Math.round(ncy + wy)];
    sp.setMapOffset(ncx - W / 2, ncy - W / 2, ncx + W / 2, ncy + W / 2);
    sp.setOrientation(-1, 1);
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 41, x: raw[0], y: raw[1], size: 80 }]), 0);
    const nc = LM.indexedCells[41 + 2 * STEP];
    const want = () => [LM.vector[LM.vnr][0] ? LM.translateX(LM.worldX(wx)) : LM.worldX(wx), LM.worldY(wy)];
    let w = want();
    check('Rotate Map flip during a reconnect: the old socket\'s cell was right, the dropped connection draws nothing as placed (no border)', placedOld && getXDown);
    check('  ... the new socket\'s cell lands where the main client has the point under the new flip, and sends the same raw',
        !!nc && nc._lmGen === sp.connectionGeneration && near(nc.targetX, w[0], 1) && near(nc.targetY, w[1], 1) && sp.convertX(nc.targetX) === raw[0] && sp.convertY(nc.targetY) === raw[1],
        nc && [nc.targetX, nc.targetY, w, sp.convertX(nc.targetX), raw[0]].join());
    flip(0);
    check('  ... the flip back: at the unflipped placement from its raw exactly, the same raw', near(nc.targetX, sp.getX(raw[0]), 1e-6) && near(nc.targetY, sp.getY(raw[1]), 1e-6) &&
        near(nc.targetX, LM.worldX(wx), 1) && sp.convertX(nc.targetX) === raw[0], [nc.targetX, sp.getX(raw[0])].join());
    /* a second drop: flipped before the new border and back right after it, before its first cell */
    sp.connectionGeneration++;
    sp.resetConnectionState();
    flip(1);
    sp.setMapOffset(cx - W / 2, cy - W / 2, cx + W / 2, cy + W / 2);
    sp.setOrientation(1, 1);
    flip(0);
    flip(1);
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 42, x: Math.round(cx + wx), y: Math.round(cy + wy), size: 80 }]), 0);
    const c2 = LM.indexedCells[42 + 2 * STEP];
    w = want();
    check('  ... flips on both sides of the next border: the next socket\'s cell lands right too', !!c2 && near(c2.targetX, w[0], 1) && near(c2.targetY, w[1], 1) && sp.convertX(c2.targetX) === Math.round(cx + wx),
        c2 && [c2.targetX, w[0]].join());
    LM.vnr = 0;
}

/* 14. Rotate Map with units and tiles open, through the real _applyAbsoluteVnr /
 *     _retranslateAllOnFlip of ogario.v4.js (argv[3]): a connection whose border is not known yet
 *     holds its cells as they came (getX is the identity until then): they are not flipped, and its
 *     border then places them from raw under the flip of that moment (flipped, the border took the
 *     flipped place for the raw one: drawn across the map); a placed one's cells and the removal fade
 *     of an earlier socket move with the map; what is sent between frames keeps its server point
 *     (each unit's centre for hold / freeze / provisional, the cursor, a line split's locked target);
 *     the food calibration (raw evidence, two snaps) goes on across a flip and its reprojection lands
 *     under the new flip; the earlier socket's fade keeps its drawn place when the new border comes;
 *     the World Spectate pan is flipped with the view (the camera stays on the same place) */
{
    const core = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
    const cut = (start) => { const i = core.indexOf(start); if (i < 0) throw new Error('not found in ogario.v4.js: ' + start); let d = 0; for (let k = core.indexOf('{', i); k < core.length; k++) { if (core[k] === '{') d++; else if (core[k] === '}' && !--d) return core.slice(i, k + 1); } return null; };
    const flipperOf = (ctx) => vm.runInContext('({ deathLocations: [],\n' + ['        _getRotationMatrix(vnr) {', '        _resetRotationVectorTable() {', '        _applyAbsoluteVnr(newVnr) {',
        '        _retranslateAllOnFlip('].map(cut).join(',\n') + '\n})', ctx);
    const bare = (ctx, n, extra) => { const sp = Object.create(ctx.window.Spect.prototype); Object.assign(sp, { number: n, player: false, integrity: true, connectionGeneration: 1, staticX: null, staticY: null }, extra || {}); sp.resetConnectionState(); ctx.window.spects.push(sp); return sp; };
    const W2 = W / 2;
    {
        const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM), F = flipperOf(ctx);
        /* unit 2: placed (verified, mirrored on x); unit 3: its earlier socket placed a cell, then it
         * dropped and the new socket sends cells before its border */
        const c2 = [4321.5, -987.25], c3 = [-1500.25, 2200.75];
        const u2 = bare(ctx, 2, { player: true });
        u2.setMapOffset(c2[0] - W2, c2[1] - W2, c2[0] + W2, c2[1] + W2);
        u2.setOrientation(-1, 1);
        const u3 = bare(ctx, 3, { player: true });
        u3.setMapOffset(c3[0] - W2, c3[1] - W2, c3[0] + W2, c3[1] + W2);
        u3.setOrientation(1, 1);
        u2.time = u3.time = Date.now();
        u2.updateCells(packet([{ id: 21, x: Math.round(c2[0] + 2500), y: Math.round(c2[1] + 1800), size: 80 }]), 0);
        u3.updateCells(packet([{ id: 30, x: Math.round(c3[0] - 700), y: Math.round(c3[1] + 400), size: 70 }]), 0);
        const placed = LM.indexedCells[21 + 2 * STEP], fade = LM.indexedCells[30 + 3 * STEP];
        /* the drop: the old socket's cell plays its removal, the new socket has no border yet */
        u3.connectionGeneration++;
        u3.resetConnectionState();
        u3._lmDropOtherGenerations(u3.connectionGeneration);
        const fadeX = fade.x, fadeY = fade.y;
        const raw = [Math.round(c3[0] + 900), Math.round(c3[1] - 1100)], rawF = [Math.round(c3[0] - 3000), Math.round(c3[1] + 2500)];
        u3.time = Date.now();
        u3.updateCells(packet([{ id: 31, x: raw[0], y: raw[1], size: 90 }, { id: 32, x: rawF[0], y: rawF[1], size: 11, food: true }]), 0);
        const early = LM.indexedCells[31 + 3 * STEP], pellet = LM.indexedCells[32 + 3 * STEP];
        const asCame = !!early && early.x === raw[0] && early.targetX === raw[0] && !!pellet && pellet.x === rawF[0];
        loadEase(ctx);LM.time=placed.updateTime;
        ctx.lmMbHandoff({...placed,x:placed.x+8,y:placed.y+5},placed);
        ctx.lmMbHandoff({...early,x:early.x+6,y:early.y+4},early);
        const E=ctx._lmMbEase, ep=E.at[0], ee=E.at[1];
        /* Restore raw draw position for the existing border fixture; vectors remain active. */
        placed.x=placed.targetX;placed.y=placed.targetY;early.x=early.targetX;early.y=early.targetY;
        check('#95 Rotate Map fixture has active placed and unplaced ease records',E.n===2&&near(ep.x,8)&&near(ep.y,5)&&near(ee.x,6)&&near(ee.y,4));
        F._applyAbsoluteVnr(3);
        check('#95 Rotate Map transforms placed easing only',near(ep.x,8)&&near(ep.y,-5)&&near(ee.x,6)&&near(ee.y,4));
        check('Rotate Map (flip y) with a unit whose new socket has no border yet: its cells stay as they came (not drawn positions, getX the identity)',
            asCame && early.x === raw[0] && early.y === raw[1] && early.startY === raw[1] && pellet.y === rawF[1], early && [early.x, early.y, early.startY, raw].join());
        check('  ... a placed unit\'s cell moved with the map: at its placement from raw under the flip', near(placed.targetX, u2.getX(Math.round(c2[0] + 2500)), 1e-6) &&
            near(placed.y, u2.getY(Math.round(c2[1] + 1800)), 1e-6) && near(placed.y, LM.translateY(LM.worldY(1800)), 1), [placed.y, u2.getY(Math.round(c2[1] + 1800))].join());
        check('  ... the removal fade of its earlier socket (drawn) moved with the map', fade.removed && fade.x === fadeX && near(fade.y, LM.translateY(fadeY), 1e-9), [fade.y, LM.translateY(fadeY)].join());
        const fadeDrawn = [fade.x, fade.y, fade.startX, fade.startY, fade.targetX, fade.targetY].join();
        /* its border comes (mirrored on x): its cells are placed from raw under the flip of now */
        u3.setMapOffset(c3[0] - W2, c3[1] - W2, c3[0] + W2, c3[1] + W2);
        u3.setOrientation(-1, 1);
        const want = [u3.getX(raw[0]), u3.getY(raw[1])], wantF = [u3.getX(rawF[0]), u3.getY(rawF[1])];
        check('  ... then its border: the cell drawn at its placement from raw under the flip (drawn, start and target), the same raw back',
            near(early.x, want[0], 1e-6) && near(early.y, want[1], 1e-6) && near(early.startY, want[1], 1e-6) && near(early.targetY, want[1], 1e-6) &&
            near(early.y, LM.translateY(LM.worldY(-1100)), 1) && u3.convertY(early.y) === raw[1], [early.x, early.y, early.startY, early.targetY, want].join());
        check('  ... and the removal fade of its earlier socket keeps its drawn place (not re-placed as if raw under the new border)',
            [fade.x, fade.y, fade.startX, fade.startY, fade.targetX, fade.targetY].join() === fadeDrawn, [fade.x, fade.y].join() + ' / ' + fadeDrawn);
        check('  ... and its pellet (it never moves by itself: drawn at the mirrored place for good before)', near(pellet.x, wantF[0], 1e-6) && near(pellet.y, wantF[1], 1e-6),
            [pellet.x, pellet.y, wantF].join());
        F._applyAbsoluteVnr(0);
        check('  ... the flip back: every cell at its placement from raw without the flip', near(early.y, u3.getY(raw[1]), 1e-6) && near(placed.y, u2.getY(Math.round(c2[1] + 1800)), 1e-6) &&
            near(pellet.y, u3.getY(rawF[1]), 1e-6) && near(early.y, LM.worldY(-1100), 1));
    }
    {
        const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM), F = flipperOf(ctx);
        const cx = 4321.5, cy = -987.25;
        const u = bare(ctx, 2, { player: true }), p = bare(ctx, 4, { player: true });
        u.setMapOffset(cx - W2, cy - W2, cx + W2, cy + W2);
        u.setOrientation(-1, 1);
        /* a provisional unit holds on its own centre (_lmAimSend) */
        p.setMapOffset(cx - W2, cy - W2, cx + W2, cy + W2);
        u.time = p.time = Date.now();
        u.updateCells(packet([{ id: 5, x: Math.round(cx - 2000), y: Math.round(cy + 1500), size: 120 }]), 0);
        p.updateCells(packet([{ id: 6, x: Math.round(cx + 800), y: Math.round(cy - 600), size: 100 }]), 0);
        const uc = LM.indexedCells[5 + 2 * STEP], pc = LM.indexedCells[6 + 4 * STEP];
        u.calculatePlayerMassAndPosition([uc]);
        p.calculatePlayerMassAndPosition([pc]);
        const sent = [];
        u.sendPosition = p.sendPosition = function (x, y) { sent.push([this.number, x, y]); return true; };
        LM.cursorX = uc.x + 900; LM.cursorY = uc.y - 400;
        LM.lineSplitTarget = { x: Math.round(uc.x - 3000), y: Math.round(uc.y + 2000) };
        const aim = () => { sent.length = 0; ctx.window.multiboxPlayerEnabled = 2; u._lmAimSend(); p._lmAimSend(); return JSON.stringify(sent); };
        const before = aim(), hold = [u.convertX(u.playerX), u.convertY(u.playerY)], line = [u.convertX(LM.lineSplitTarget.x), u.convertY(LM.lineSplitTarget.y)];
        F._applyAbsoluteVnr(2);
        const after = aim();
        check('Rotate Map (flip x and y) before the next frame: the controlled unit\'s cursor and the provisional unit\'s hold send the same raw as before',
            after === before && sent.length === 2 && sent[1][1] === Math.round(cx + 800), before + ' / ' + after);
        check('  ... a frozen / keep-moving unit\'s centre (convertX(playerX), every 40 ms) and a line split\'s locked target: the same raw',
            u.convertX(u.playerX) === hold[0] && u.convertY(u.playerY) === hold[1] && u.convertX(LM.lineSplitTarget.x) === line[0] && u.convertY(LM.lineSplitTarget.y) === line[1],
            [u.convertX(u.playerX), hold[0], u.convertX(LM.lineSplitTarget.x), line[0]].join());
        const px = u.playerX, py = u.playerY;
        u.calculatePlayerMassAndPosition([uc]);
        check('  ... the centre the next frame computes from the moved cells is the one the flip left', near(u.playerX, px, 1e-9) && near(u.playerY, py, 1e-9), [u.playerX, px].join());
        F._applyAbsoluteVnr(0);
        check('  ... and back: the same raw again', aim() === before);
        /* the cursor loop (every 40 ms) of the verified unit (mirrored on x) under every Rotate Map
         * state: controlled with Limit position (also with the cursor resting on the cell: the kept
         * direction), left alone with Keep moving, paused, a running line split, and Keep moving
         * after it: the same raw each time (the offsets are world units, not flipped; the centre,
         * cursor and line split target are flipped once) */
        {
            u.active = true;
            let tu = null;
            const setI = ctx.setInterval;
            ctx.setInterval = (f) => { tu = f; return 1; };
            u.sendCursor();
            ctx.setInterval = setI;
            const one = (prep) => { if (prep) prep(); sent.length = 0; tu(); return JSON.stringify(sent); };
            const everyVnr = (prep) => { const r = []; for (const v of [1, 2, 3, 0]) { F._applyAbsoluteVnr(v); r.push(one(prep)); } return r; };
            const sameAll = (r, b) => r.every((x) => x === b);
            LM.cursorX = uc.x + 900; LM.cursorY = uc.y - 400; LM.lineSplitActive = false;
            ctx.window.multiboxPlayerEnabled = 2; ctx.window.followStraight = true;
            const act = one(), actR = everyVnr();
            check('Rotate Map, controlled unit with Limit position: the same raw in every orientation', sent.length === 1 && sameAll(actR, act), act + ' / ' + actR.join(' '));
            const rest = () => { LM.cursorX = u.playerX; LM.cursorY = u.playerY; };
            const rs = one(rest), rsR = everyVnr(rest);
            check('  ... the cursor resting on the cell: the kept line direction, the same raw in every orientation (it turned to the mirrored direction)',
                rs === act && sameAll(rsR, rs), rs + ' / ' + rsR.join(' '));
            ctx.window.followStraight = false;
            ctx.window.multiboxPlayerEnabled = 0;
            const km = one(), kmR = everyVnr();
            check('  ... left alone, Keep moving: runs on along that line, the same raw in every orientation (no double inversion of the offset)',
                km === act && sameAll(kmR, km), km + ' / ' + kmR.join(' '));
            LM.pause = true;
            const ps = one(), psR = everyVnr();
            check('  ... Pause: holds at its centre (its own raw), the same raw in every orientation',
                ps === JSON.stringify([[2, u.convertX(u.playerX), u.convertY(u.playerY)]]) && sameAll(psR, ps), ps + ' / ' + psR.join(' '));
            LM.pause = false;
            check('  ... after Pause, Keep moving runs on along the same line again', one() === km);
            /* a running line split: the locked cursor is its target (flipped with the map) */
            ctx.window.multiboxPlayerEnabled = 2; ctx.window.followStraight = true; LM.lineSplitActive = true;
            const lock = () => { LM.cursorX = LM.lineSplitTarget.x; LM.cursorY = LM.lineSplitTarget.y; };
            const ls = one(lock), lsR = everyVnr(lock), lsRaw = JSON.stringify([[2, u.convertX(LM.lineSplitTarget.x), u.convertY(LM.lineSplitTarget.y)]]);
            check('  ... a running line split (Limit position on): its locked target, the same raw in every orientation', ls === lsRaw && sameAll(lsR, ls), ls + ' / ' + lsR.join(' ') + ' / ' + lsRaw);
            LM.lineSplitActive = false; ctx.window.followStraight = false;
            ctx.window.multiboxPlayerEnabled = 0;
            const kl = one(), klR = everyVnr();
            check('  ... left alone after it, Keep moving runs on toward the line split target (the aim it sent), in every orientation',
                kl === ls && sameAll(klR, kl), kl + ' / ' + klR.join(' '));
            u.active = false;
        }
        ctx.window.multiboxPlayerEnabled = 0;
        /* Pause: the main player's hold point (targetX/Y, drawn coordinates, set once by
         * resetTargetPosition) is sent every 40 ms as its raw place (sendPosition translates it
         * with the flip of now); a live teammate target is the teammate's position (not flipped) */
        const sentRaw = () => [LM.vector[LM.vnr][0] ? LM.translateX(LM.targetX) : LM.targetX, LM.vector[LM.vnr][1] ? LM.translateY(LM.targetY) : LM.targetY];
        LM.pause = true; LM.targeting = false; LM.targetX = uc.x - 700.5; LM.targetY = uc.y + 300.25;
        const held = sentRaw(), heldAt = [];
        for (const v of [1, 2, 3, 0]) { F._applyAbsoluteVnr(v); heldAt.push(sentRaw()); }
        check('Rotate Map while paused (every orientation): the hold point keeps its raw place (it ran to the mirrored place)',
            heldAt.every((r) => near(r[0], held[0], 1e-9) && near(r[1], held[1], 1e-9)), JSON.stringify(held) + ' / ' + JSON.stringify(heldAt));
        LM.pause = false; LM.targeting = true; LM.targetX = 1234; LM.targetY = -567;
        F._applyAbsoluteVnr(2);
        check('  ... a live teammate target is not flipped (it is the teammate\'s position, set again with each update)', LM.targetX === 1234 && LM.targetY === -567);
        F._applyAbsoluteVnr(0);
        LM.targeting = false;
    }
    {
        /* food calibration across a flip: the residual d = 3 is measured on raw evidence (snap 1),
         * the map flips, the second snap confirms it: d corrected, the cells reprojected under the flip */
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM), F = flipperOf(ctx);
        const S = [-1, 1], cx = -2500, cy = 9000, d = 3;
        const sp = bare(ctx, 4, { player: true });
        sp.setMapOffset(cx - W2, cy - W2, cx + W2, cy + W2);
        sp.setOrientation(S[0], S[1]);
        const pellets = [];
        for (let i = 0; i < 60; i++) pellets.push([-3000 + (i * 7919 % 2500), 1500 + (i * 104729 % 1500), 10 + i % 6]);
        LM.food = pellets.map((q, i) => { const c = { id: 900 + i, x: LM.worldX(q[0]), y: LM.worldY(q[1]), targetX: LM.worldX(q[0]), targetY: LM.worldY(q[1]),
            _lmRawX: LM.worldX(q[0]), _lmRawY: LM.worldY(q[1]), size: q[2], targetSize: q[2], isFood: true }; LM.indexedCells[c.id] = c; return c; });
        const body = [Math.round(cx + S[0] * (-2000 - d)), Math.round(cy + S[1] * (2000 - d))];
        sp.updateCells(packet(pellets.map((q, i) => ({ id: 5000 + i, x: Math.round(cx + S[0] * (q[0] - d)), y: Math.round(cy + S[1] * (q[1] - d)), size: q[2], food: true }))
            .concat([{ id: 9, x: body[0], y: body[1], size: 90 }])), 0);
        /* the world update ran the first check (snap 1) */
        const cell = LM.indexedCells[9 + 4 * STEP], t0 = sp.time;
        const snaps = sp._lmCalibSnaps.length, rev = sp._lmXfRev, early = sp.foodCalibrated || sp.fix3x !== 0;
        F._applyAbsoluteVnr(1);
        const kept = !early && sp._lmCalibSnaps.length === snaps && sp._lmXfRev === rev;
        sp._lmCalibrate(t0 + 3100);
        check('food calibration across a flip: the first snap kept (raw evidence, the same transform), the second confirms it: d corrected (fix3 ' + sp.fix3x.toFixed(2) + ', ' + sp.fix3y.toFixed(2) + ')',
            snaps === 1 && kept && sp.foodCalibrated && near(sp.fix3x, d, 0.51) && near(sp.fix3y, d, 0.51), [snaps, kept, sp.foodCalibrated, sp.fix3x].join());
        check('  ... its cell reprojected onto the main copy under the flip, the same raw back',
            near(cell.targetX, LM.translateX(LM.worldX(-2000)), 1) && near(cell.x, LM.translateX(LM.worldX(-2000)), 1) && near(cell.targetY, LM.worldY(2000), 1) &&
            sp.convertX(cell.targetX) === body[0], [cell.x, cell.targetX, LM.translateX(LM.worldX(-2000))].join());
        LM.vnr = 0;
    }
    {
        /* World Spectate (Legend World / Expanding Land): the pan is an offset from viewX/viewY; the
         * camera point view + pan is flipped with the view, so the spectate view stays on the same place */
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM), F = flipperOf(ctx);
        LM.viewX = 1234.5; LM.viewY = -2345.25; LM._worldSpecPanX = 1800; LM._worldSpecPanY = -650;
        const camAt = () => [LM.viewX + LM._worldSpecPanX, LM.viewY + LM._worldSpecPanY];
        const c0 = camAt();
        F._applyAbsoluteVnr(2);
        const c1 = camAt();
        check('Rotate Map (flip x and y) in World Spectate: the panned camera point is flipped with the view (the same place)',
            near(c1[0], LM.translateX(c0[0]), 1e-9) && near(c1[1], LM.translateY(c0[1]), 1e-9) && LM._worldSpecPanX === -1800 && LM._worldSpecPanY === 650, c1.join() + ' / ' + c0.join());
        F._applyAbsoluteVnr(3);
        const c2 = camAt();
        check('  ... one axis back (x only): only the x pan changes sign, the camera point flipped on x', near(c2[0], c0[0], 1e-9) && near(c2[1], c1[1], 1e-9) && LM._worldSpecPanX === 1800 && LM._worldSpecPanY === 650, c2.join());
        F._applyAbsoluteVnr(0);
        check('  ... and back: the pan and the camera point as before', near(camAt()[0], c0[0], 1e-9) && near(camAt()[1], c0[1], 1e-9) && LM._worldSpecPanX === 1800 && LM._worldSpecPanY === -650);
        LM.vnr = 0;
    }
}

/* 14. Idea 06 (Full Map group renewal, Spect._lmTileGroupNow / _lmSilent), packet evidence through the real
 *     handlers: an empty whole world update (opcode 16 with no cell) is a valid packet, so is a camera (17):
 *     a tile fed so is not silent; a world update that does not parse is no silence either (its own renewal,
 *     _lmBadWorldUpdate); a delay of the grid needs at least half of the counted tiles silent and 3 of them
 *     (or the main socket silent too); a player unit, a tile of another server and a tile with nothing yet
 *     are not counted */
{
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM), S = ctx.window.Spect;
    LM.ws = 'wss://t';
    const op17 = (x, y, sc) => { const v = new DataView(new ArrayBuffer(13)); v.setUint8(0, 17); v.setFloat32(1, x, true); v.setFloat32(5, y, true); v.setFloat32(9, sc, true); return v; };
    const tile = (n, extra) => {
        const sp = Object.create(S.prototype);
        Object.assign(sp, { number: n, player: false, integrity: true, connectionGeneration: 1, staticX: 0, staticY: 0, tile: n });
        sp.resetConnectionState();
        Object.assign(sp, { ws: 'wss://t', socket: { readyState: 1, OPEN: 1, send() { }, close() { this.readyState = 3; } }, _openedAt: 1 }, extra || {});
        ctx.window.spects.push(sp);
        return sp;
    };
    const now = Date.now();
    const t = [1, 2, 3, 4, 5, 6].map((n) => tile(n));
    t.forEach((s) => { s._lmWorldAt = s._lmCamAt = now - 5000; });
    const unitP = tile(7, { player: true, tile: null }), other = tile(8, { ws: 'wss://other' }), none = tile(9);
    unitP._lmWorldAt = other._lmWorldAt = now - 5000;
    const ok16 = t[0].updateCells(packet([]), 0);
    t[1].handleMessage(op17(10, 20, 0.4));
    const bad16 = t[2].updateCells(Buffer.from([0]), 0);
    const n1 = Date.now();
    check('Idea 06: an empty opcode 16 is accepted and stamped, a camera (17) is stamped: neither tile is silent; a cut 16 is rejected and no silence (its own renewal)',
        ok16 === true && t[0]._lmWorldAt >= now && !t[0]._lmSilent(n1) && t[1]._lmCamAt >= now && !t[1]._lmSilent(n1) && bad16 !== true && t[2]._lmBadRun === 1 && !t[2]._lmSilent(n1) &&
        t[3]._lmSilent(n1), [ok16, bad16, t[2]._lmBadRun].join());
    let g = S._lmTileGroupNow(n1);
    check('  ... counted: the 6 tiles of this server with packets (not the player unit, the other server\'s tile, the tile with nothing yet); 3 silent of 6: a delay of the grid',
        g.eligible === 6 && g.silent === 3 && g.correlated === true && g.since === n1 && !none._lmSilent(n1), JSON.stringify(g));
    t[3]._lmCamAt = n1;
    g = S._lmTileGroupNow(n1 + 100);
    check('  ... 2 silent of 6 (main socket served): no longer a delay, the episode goes on while more than one is silent', g.silent === 2 && g.correlated === false && g.since === n1, JSON.stringify(g));
    LM._lmLastWorldUpdate = n1 - 5000;
    g = S._lmTileGroupNow(n1 + 200);
    check('  ... the main socket silent too: 2 of 6 is not half, still no delay', g.silent === 2 && g.correlated === false, JSON.stringify(g));
    t[4]._lmCamAt = n1;
    g = S._lmTileGroupNow(n1 + 300);
    check('  ... one silent left: the episode ends (an isolated stall, renewed as before)', g.silent === 1 && g.since === 0 && g.holdAt === 0, JSON.stringify(g));
    g = S._lmTileGroupNow(n1 + 350);
    check('  ... computed once per tick round (100 ms): the same result within it', g.at === n1 + 300);
    /* OP-R09: the state is of one grid; within the same round a new main connection (same URL) or a new
     * grid epoch is computed again, not the old round returned; then cached again */
    t.slice(0, 4).forEach((s) => { s._lmCamAt = s._lmWorldAt = n1 - 5000; });
    g = S._lmTileGroupNow(n1 + 400);
    const ep0 = g.since;
    LM._connectSeq = (LM._connectSeq || 0) + 1;
    g = S._lmTileGroupNow(n1 + 420);
    const seqOk = g.at === n1 + 420 && g.since === n1 + 420 && g.seq === LM._connectSeq;
    S._lmGridEpoch++;
    g = S._lmTileGroupNow(n1 + 440);
    const gridOk = g.at === n1 + 440 && g.since === n1 + 440 && g.grid === S._lmGridEpoch;
    check('  ... OP-R09 a new main connection, then a new grid, in the round: computed again each time (a new episode), then the round cached',
        ep0 === n1 + 400 && seqOk && gridOk && S._lmTileGroupNow(n1 + 460).at === n1 + 440, JSON.stringify(g));
}

console.log(failed ? 'FAILED ' + failed : 'all spectcoords checks passed');
process.exit(failed ? 1 : 0);
