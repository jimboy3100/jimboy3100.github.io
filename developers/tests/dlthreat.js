/* Dying Light's threat level, judged by the real compareCells of ogario/ogario.v4.js in its own
 * pass over the cells while LMDyingLight asks for it (lmDlSync, needsThreatData): nothing while
 * nobody asks (no other setting on: the pass does not even run), 2 for a player that can split
 * onto one of the own cells within its split reach, 1 for a bigger one near, 0 far or smaller; no
 * own cell of any unit, hidden copy, food or ejected mass counts; the selected multibox unit's
 * cells are the reference; not playing = not valid. node developers/tests/dlthreat.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
let fail = 0;
const check = (n, c, d) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || d === undefined ? '' : ' (' + d + ')')); if (!c) fail++; };
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found: ' + a); return src.slice(i, j); };

let T = 1000;
const ctx = vm.createContext({ Math, Number, Infinity,
    defaultmapsettings: { dominationRate: 4 / 3, dominatedRate: 3 / 4 },
    defaultSettings: {} });
ctx.window = ctx;
ctx.performance = { now: () => T };
/* (from the declaration of _lmDl and _lmDlApi on: the JSDoc type of _lmDlApi sits between them) */
vm.runInContext(cut('var _lmDl = false, ', '/* The cells that may get the Dying Light skin') +
    /* the motion helpers next to lmObsVelocity (LM_THR_HORIZON, lmClosestApproach, lmObsMotionConf) */
    cut('/* Motion-aware threat (lmDlThreatLevel', 'var LM_FOOD_BUCKET') +
    cut('function lmUnitCellsInto(', '\n}\n') + '\n}\n' +
    'var _cmp = ({\n' + cut('        compareCells() {', '        setCellOppColor(isPlayer, mass) {') + '});', ctx);
let asked = false;
ctx.LMDyingLight = { isEnabled: () => true, needsThreatData: () => asked };
const units = {};
ctx.getActiveSpect = (n) => units[n] || null;
const L = ctx.legendmod = ctx.LM = Object.assign(ctx._cmp, { play: true, selectBiggestCell: false, camMinX: -1e5, camMinY: -1e5, camMaxX: 1e5, camMaxY: 1e5 });
/* own cell: mass 100 (size 100) at 0,0 */
const own = { x: 0, y: 0, size: 100 };
L.playerCells = [own];
L.playerMinMass = L.playerMaxMass = 100;
const cell = (mass, x, o) => Object.assign({ x, y: 0, size: Math.sqrt(mass * 100), isPlayerCell: false }, o || {});
const snap = () => ctx.lmDlThreat();
/* one frame dt ms after the last (the level is judged about 4 times a second: 250 ms apart by default) */
const frame = (cells, dt) => { T += dt === undefined ? 250 : dt; L.cells = cells; ctx.lmDlSync(); L.compareCells(); return snap(); };

/* nobody asks: no pass (no setting is on), no snapshot */
let s = frame([cell(400, 500)]);
check('not asked: no level, not valid, no other work', s.valid === false && s.level === 0 && !L.biggerSTECellsCache);
asked = true;
/* mass 400 = 4x: can split onto the 100 cell; its size 200, reach 200 + 760 from the own edge */
s = frame([cell(400, 100 + 900)]);
check('asked: a split-eater within its reach is level 2', s.valid === true && s.level === 2 && s.unit === 0 && s.t === T, JSON.stringify(s));
s = frame([cell(400, 100 + 1000)]);
check('the same just out of its split reach, within twice it: level 1', s.level === 1, s.level);
s = frame([cell(400, 100 + 2000)]);
check('far away: level 0', s.level === 0 && s.valid, s.level);
/* the reach is from the own cell's edge (compared squared): exactly at it counts, just past it not */
s = frame([cell(400, 100 + 200 + 760)]);
check('exactly at the split reach: 2', s.level === 2, s.level);
s = frame([cell(400, 100 + 200 + 761)]);
check('just past it: 1', s.level === 1, s.level);
s = frame([cell(150, 100 + Math.sqrt(15000) + 1520)]);
check('exactly at the near reach: 1', s.level === 1, s.level);
s = frame([cell(150, 100 + Math.sqrt(15000) + 1521)]);
check('just past it: 0', s.level === 0, s.level);
/* sampled about 4 times a second, not every frame */
s = frame([cell(400, 500)]);
const t0 = s.t;
s = frame([cell(400, 100 + 2000)], 16);
check('a frame 16 ms later keeps the last judgement (no pass for the threat)', s.level === 2 && s.t === t0, JSON.stringify(s));
s = frame([cell(400, 100 + 2000)], 200);
check('...also 216 ms later', s.level === 2 && s.t === t0, JSON.stringify(s));
s = frame([cell(400, 100 + 2000)], 34);
check('250 ms later it is judged again', s.level === 0 && s.t === T, JSON.stringify(s));
let calls = 0;
const realLevel = ctx.lmDlThreatLevel;
ctx.lmDlThreatLevel = function () { calls++; return realLevel.apply(this, arguments); };
const crowd = [];
for (let i = 0; i < 50; i++) crowd.push(cell(400, 3000 + i * 10));
frame(crowd);
const one = calls;
for (let i = 0; i < 14; i++) frame(crowd, 16);
check('60 frames a second for 224 ms: the cells judged once, not every frame', one === 50 && calls === 50, one + ' / ' + calls);
ctx.lmDlThreatLevel = realLevel;
/* the reference mass with every opponent indicator off: playerMinMass / playerMaxMass are not
 * kept up then (0 here); the own cells give it */
L.playerMinMass = L.playerMaxMass = 0;
s = frame([cell(400, 500)]);
check('indicators off (cached mass 0): still valid, judged from the own cells', s.valid === true && s.level === 2, JSON.stringify(s));
L.playerMinMass = L.playerMaxMass = 5000;
s = frame([cell(400, 500)]);
check('...a stale cached mass from an older life changes nothing', s.valid === true && s.level === 2, JSON.stringify(s));
L.playerMinMass = L.playerMaxMass = 100;
/* 16x: double split reach 2 x 400 + 760 */
s = frame([cell(1600, 100 + 1500)]);
check('a double split reach (16x) counts', s.level === 2, s.level);
/* only bigger (1.5x): never split, near = 1 */
s = frame([cell(150, 300)]);
check('bigger but cannot split: near is 1, not 2', s.level === 1, s.level);
s = frame([cell(90, 200), cell(50, 150)]);
check('smaller players: 0', s.level === 0, s.level);
s = frame([cell(400, 500, { isPlayerCell: true }), cell(400, 500, { isPlayerCellMulti: true }), cell(400, 500, { _lmMbPosDup: true }),
    cell(400, 500, { isEjected: true }), cell(400, 500, { isFood: true }), cell(400, 500, { isVirus: true }), cell(400, 500, { invisible: true })]);
check('own cells of any unit, hidden copies, ejected mass, food and viruses: no threat', s.level === 0, s.level);
/* an unverified unit's own cell is hidden and the main connection's copy drawn for it (lmMbFrameHide,
 * _lmOwnProxy): our own unit, no threat; nor a ring of the opponent indicators */
ctx.defaultmapsettings.splitRange = true;
const unitOwn = { x: 500, y: 0, size: 200, spectator: 2, isPlayerCellMulti: true, invisible: true };
s = frame([cell(400, 500, { _lmOwnProxy: unitOwn })]);
check('the main copy drawn for an unverified unit own cell (_lmOwnProxy): no threat, no opponent ring', s.level === 0 &&
    [L.biggerSTEDCellsCache, L.biggerSTECellsCache, L.biggerCellsCache].every((a) => a.length === 0), s.level);
s = frame([cell(400, 500)]);
check('...the same cell without the mark is a threat and gets its ring', s.level === 2 &&
    [L.biggerSTEDCellsCache, L.biggerSTECellsCache, L.biggerCellsCache].reduce((n, a) => n + a.length, 0) === 1, s.level);
ctx.defaultmapsettings.splitRange = false;
/* several own cells: the smallest one decides what can eat it */
L.playerCells = [own, { x: 5000, y: 0, size: 50 }];
s = frame([cell(100, 5000 + 50 + 500)]);
check('a split-eater of the small own cell (4x of 25) near it: 2', s.level === 2, s.level);
L.playerCells = [own];
/* the selected multibox unit's cells are the reference, its number in the snapshot */
units[3] = { playerMinMass: 100, playerMaxMass: 100 };
ctx.multiboxPlayerEnabled = 3;
L.playerCellsMulti = [{ x: 10000, y: 0, size: 100, spectator: 3 }];
ctx.multiboxPlayerEnabled = 0; frame([cell(400, 500)]); ctx.multiboxPlayerEnabled = 3;
s = frame([cell(400, 500), cell(400, 10000 + 100 + 500)], 16);
check('a selected unit: judged by its own cells at once (not 250 ms later)', s.level === 2 && s.unit === 3 && s.t === T, JSON.stringify(s));
s = frame([cell(400, 500)]);
check('...a danger to the main player only is not its threat', s.level === 0 && s.unit === 3, JSON.stringify(s));
ctx.multiboxPlayerEnabled = 0;
L.play = false;
s = frame([cell(400, 500)]);
check('not playing (menu, spectating, dead): not valid', s.valid === false && s.level === 0);
L.play = true;
frame([cell(400, 500)]);
asked = false;
s = frame([cell(400, 500)]);
check('no longer asked: not valid at once', s.valid === false && s.level === 0);

/* ---- Idea 05, motion-aware threat: the observed speeds (lmObsVelocity's _lmVX / _lmVY, the packets'
 * clock updateTime) of an opponent and of the own piece followed LM_THR_HORIZON ms (closest
 * approach); only ever more urgent, and the rings stay where the cells are drawn ---- */
{
    const H = ctx.LM_THR_HORIZON;
    check('motion: horizon 120 ms (3 server ticks, the 99 % packet age), inside the 0-250 ms research range', H === 120, H);
    /* the level before the motion (lmDlThreatLevel as it was) */
    const staticLevel = (c, size, own, dom) => {
        let lvl = 0;
        for (const o of own) {
            if (!o || o.removed || !(o.size > 0)) continue;
            const r = size / (~~(o.size * o.size * 0.01) || 1);
            if (r < dom) continue;
            const d2 = (c.x - o.x) ** 2 + (c.y - o.y) ** 2;
            let e;
            if (r >= dom * 2) { e = c.size + 760 + o.size; if (d2 <= e * e) return 2; if (r >= dom * 4) { e += c.size; if (d2 <= e * e) return 2; } }
            if (!lvl) { e = c.size + 1520 + o.size; if (d2 <= e * e) lvl = 1; }
        }
        return lvl;
    };
    const NOW = 5e6;
    L.time = NOW;
    ctx.multiboxPlayerEnabled = 0;
    L.play = true;
    asked = true;
    const dom = 4 / 3;
    /* own: mass 100 (size 100) at 0,0, standing, its speed known */
    const me = (o) => Object.assign({ x: 0, y: 0, size: 100, _lmVX: 0, _lmVY: 0, updateTime: NOW - 10, targetSize: 100, startSize: 100 }, o || {});
    L.playerCells = [me()];
    /* a 4x player (size 200): its split reach from the own centre 200 + 760 + 100 = 1060 */
    const mv = (x, vx, o) => cell(400, x, Object.assign({ _lmVX: vx, _lmVY: 0, updateTime: NOW - 20, targetSize: 200, startSize: 200 }, o || {}));
    const rec = () => L.biggerSTECellsCache[0];
    const ringFrame = (cells) => { ctx.defaultmapsettings.oppRings = true; return frame(cells); };

    /* the helper itself: the spec's numbers */
    const ca = ctx.lmClosestApproach;
    check('lmClosestApproach: 850 away closing at 0.5 u/ms for 150 ms is 775 away', Math.abs(Math.sqrt(ca(850, 0, -0.5, 0, 150)) - 775) < 1e-9);
    check('lmClosestApproach: moving away or standing keeps the distance now (time 0 counts)', ca(850, 0, 0.5, 0, 150) === 850 * 850 && ca(850, 0, 0, 0, 150) === 850 * 850);
    check('lmClosestApproach: passing by gives the closest point, not the end', Math.abs(ca(-300, 400, 10, 0, 120) - 160000) < 1e-6);

    /* stationary parity: no speed, zero speed or horizon 0 give the old level and no motion trust, in
     * the snapshot and in every ring record (seeded random scenes) */
    let rs = 12345;
    const rnd = () => ((rs = (rs * 1103515245 + 12345) >>> 0) / 4294967296);
    let bad = 0, n = 0;
    for (let k = 0; k < 400; k++) {
        const own = [];
        for (let i = 0, m = 1 + (k % 5); i < m; i++) own.push(me({ x: rnd() * 3000 - 1500, y: rnd() * 3000 - 1500, size: 30 + rnd() * 300, _lmVX: k % 2 ? 0 : undefined, _lmVY: k % 2 ? 0 : undefined }));
        const cells = [];
        for (let i = 0; i < 6; i++) {
            const mass = 20 + rnd() * 6000, sz = Math.sqrt(mass * 100);
            cells.push(cell(mass, rnd() * 6000 - 3000, { y: rnd() * 6000 - 3000, _lmVX: k % 3 ? 0 : undefined, _lmVY: 0, updateTime: NOW - 5, targetSize: sz, startSize: sz }));
        }
        L.playerCells = own;
        for (const c of cells) {
            const size = ~~(c.size * c.size * 0.01);
            for (const h of [0, H]) {
                n++;
                const got = ctx.lmDlThreatLevel(c, size, own, dom, h, NOW);
                if (got !== staticLevel(c, size, own, dom) || ctx._lmThrConf !== 0) bad++;
            }
        }
        const s2 = ringFrame(cells);
        let want = 0;
        for (const c of cells) want = Math.max(want, staticLevel(c, ~~(c.size * c.size * 0.01), own, dom));
        const recs = [].concat(L.biggerSTEDCellsCache, L.biggerSTECellsCache, L.biggerCellsCache, L.smallerCellsCache, L.STECellsCache, L.STEDCellsCache, L.SSCellsCache);
        if (s2.level !== want || recs.some((r) => r.motionConfidence !== 0)) bad++;
    }
    check('stationary parity: unknown or zero speed = the old level, no motion trust (' + n + ' calls, 400 frames)', bad === 0, bad);
    L.playerCells = [me()];

    /* approaching and moving away */
    s = ringFrame([mv(1100, 0)]);
    check('standing just outside the split reach: 1, no motion', s.level === 1 && rec().threatLevel === 1 && rec().motionConfidence === 0, JSON.stringify(s));
    s = ringFrame([mv(1100, -0.5)]);
    check('approaching at 0.5 u/ms (60 nearer in 120 ms) into the reach: 2, the trust of the older sample (20 ms: 0.92)',
        s.level === 2 && rec().threatLevel === 2 && Math.abs(rec().motionConfidence - 0.92) < 1e-9, JSON.stringify(rec()));
    check('...its ring record stays where the cell is drawn (no predicted place)', rec().x === 1100 && rec().y === 0 && rec().size === 200);
    s = ringFrame([mv(1100, -0.1)]);
    check('approaching too slowly to reach it within 120 ms (12 units): 1, no motion', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    s = ringFrame([mv(1000, -0.1)]);
    check('inside the reach closing in slowly (12 units, under 24: noise): 2, no motion trust', s.level === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
    /* the near level too: a 1.5x player (size 122.5, near reach 1742.5) closing in from 1770 */
    const mv15 = (x, vx) => cell(150, x, { _lmVX: vx, _lmVY: 0, updateTime: NOW - 20, targetSize: Math.sqrt(15000), startSize: Math.sqrt(15000) });
    s = ringFrame([mv15(1770, 0)]);
    check('a bigger player standing just outside the near reach: 0', s.level === 0, s.level);
    s = ringFrame([mv15(1770, -0.5)]);
    check('...closing in at 0.5 u/ms: 1 (near), no split-reach trust', s.level === 1 && L.biggerCellsCache[0].threatLevel === 1 && L.biggerCellsCache[0].motionConfidence === 0, JSON.stringify(L.biggerCellsCache[0]));
    s = ringFrame([mv(1000, 0.5)]);
    check('inside the reach and moving away: still 2 (never marked safe), no motion trust', s.level === 2 && rec().threatLevel === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
    s = ringFrame([mv(1100, 0.5)]);
    check('outside it and moving away: 1 as standing', s.level === 1 && rec().motionConfidence === 0);
    s = ringFrame([mv(1000, -0.5)]);
    check('inside it and closing in: 2 with motion trust (a stronger ring)', s.level === 2 && rec().motionConfidence > 0.9);
    /* the own piece's speed counts (relative motion) */
    L.playerCells = [me({ _lmVX: -0.5 })];
    s = ringFrame([mv(1100, -0.5)]);
    check('chasing at the same speed (relative speed 0): 1, no motion', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    L.playerCells = [me({ _lmVX: 0.4 })];
    s = ringFrame([mv(1100, 0)]);
    check('the own piece running into a standing player: 2 with motion', s.level === 2 && rec().motionConfidence > 0, JSON.stringify(rec()));
    L.playerCells = [me()];

    /* unknown, stale or untrusted speeds: the static classification */
    const bads = {
        'no speed yet (one packet; a copy of another connection or socket generation is a new cell object)': { _lmVX: undefined, _lmVY: undefined },
        'NaN speed': { _lmVX: NaN }, 'infinite speed': { _lmVX: -Infinity }, 'speed not a number': { _lmVX: '-0.5' },
        'no packet time': { updateTime: undefined }, 'stale (a tile that stopped, 400 ms)': { updateTime: NOW - 400 },
        'at the trust limit (250 ms)': { updateTime: NOW - 250 }, 'from another clock (400 ms ahead)': { updateTime: NOW + 400 },
        'faster than its size moves (a split launch, 2 u/ms)': { _lmVX: -2 },
        'a size jump in its last packet (split or virus: 150 -> 200)': { startSize: 150 }, 'no target size': { targetSize: undefined }
    };
    for (const k of Object.keys(bads)) {
        s = ringFrame([mv(1100, -0.5, bads[k])]);
        check('untrusted, ' + k + ': static 1, no motion', s.level === 1 && rec().threatLevel === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    }
    for (const [k, o] of [['own piece just split (no speed yet)', { _lmVX: undefined }], ['own piece launched (3 u/ms)', { _lmVX: 3 }], ['own piece stale', { updateTime: NOW - 300 }]]) {
        L.playerCells = [me(o)];
        s = ringFrame([mv(1100, -0.5)]);
        check('untrusted, ' + k + ': static 1, no motion', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    }
    L.playerCells = [me()];
    /* a huge player (radius 2500: its limit 0.211 u/ms, double split reach 5860) at 0.22 u/ms: no speed of a cell that size */
    const huge = (x, vx) => cell(62500, x, { _lmVX: vx, _lmVY: 0, updateTime: NOW - 20, targetSize: 2500, startSize: 2500 });
    s = ringFrame([huge(5880, -0.22)]);
    check('untrusted, a huge player faster than its size moves (0.22 u/ms at radius 2500): static 0, no motion', s.level === 0 && L.biggerSTEDCellsCache[0].motionConfidence === 0, JSON.stringify(L.biggerSTEDCellsCache[0]));
    s = ringFrame([huge(5880, -0.205)]);
    check('...at 0.205 u/ms it moves so: 2 with motion', s.level === 2 && L.biggerSTEDCellsCache[0].motionConfidence > 0, JSON.stringify(L.biggerSTEDCellsCache[0]));
    /* the own pieces' trust is worked out once per list and frame time: the next frame sees a change */
    const keep = [me()];
    L.playerCells = keep;
    s = ringFrame([mv(1100, -0.5)]);
    keep[0].updateTime = NOW - 300;
    L.time = NOW + 16;
    s = ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    check('the same own list a frame later with its piece\'s sample gone stale: static 1 (the trust not kept from the last frame)', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    /* (a longer list of untrusted pieces first: the kept slot 1 is 0) */
    L.playerCells = [me({ _lmVX: undefined }), me({ _lmVX: undefined })];
    ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    L.playerCells = keep;
    ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    keep.push(me({ y: 1 }));
    s = ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    check('...a piece added to that list in the same frame time counts (2 pieces: one trusted)', s.level === 2 && rec().motionConfidence > 0, JSON.stringify(rec()));
    L.time = NOW;
    L.playerCells = [me()];
    s = ringFrame([mv(1100, -0.5, { updateTime: NOW - 200 })]);
    check('an older but valid sample (200 ms): motion with low trust (0.2)', s.level === 2 && Math.abs(rec().motionConfidence - 0.2) < 1e-9, JSON.stringify(rec()));

    /* Rotate Map turns positions and speeds together (app-ppv7.js, spect.js _lmReproject): the same verdict */
    const turn = (o, ax) => {
        const c = Object.assign({}, o);
        if (ax === 'x') { c.x = -c.x; c._lmVX = -c._lmVX; } else { [c.x, c.y] = [c.y, c.x]; [c._lmVX, c._lmVY] = [c._lmVY, c._lmVX]; }
        return c;
    };
    ringFrame([mv(1100, -0.5)]);
    const r0 = Object.assign({}, rec());
    for (const ax of ['x', 'xy']) {
        L.playerCells = [turn(me(), ax)];
        s = ringFrame([turn(mv(1100, -0.5), ax)]);
        check('Rotate Map (' + ax + ' turned): the same level and motion trust', s.level === 2 && rec().threatLevel === r0.threatLevel && rec().motionConfidence === r0.motionConfidence, JSON.stringify(rec()));
    }
    L.playerCells = [me()];

    /* own units, their drawn proxies, hidden copies, ejected mass, food: never a threat, moving or not */
    const unitOwn2 = { x: 1100, y: 0, size: 200, spectator: 2, isPlayerCellMulti: true, invisible: true };
    s = ringFrame([mv(1100, -0.5, { isPlayerCellMulti: true }), mv(1100, -0.5, { _lmOwnProxy: unitOwn2 }), mv(1100, -0.5, { _lmMbPosDup: true }),
        mv(1100, -0.5, { isEjected: true }), mv(1100, -0.5, { isFood: true }), mv(1100, -0.5, { removed: true }), mv(1100, -0.5, { isPlayerCell: true })]);
    const recs = [].concat(L.biggerSTEDCellsCache, L.biggerSTECellsCache, L.biggerCellsCache);
    check('own units, drawn proxies, hidden copies, ejected, food, removed and own cells approaching: 0, no record with a threat',
        s.level === 0 && recs.every((r) => r.threatLevel === 0 && r.motionConfidence === 0), s.level + ' ' + JSON.stringify(recs));

    /* focus swap: the selected unit's pieces are the reference, their speeds too */
    units[3] = { playerMinMass: 100, playerMaxMass: 100 };
    L.playerCellsMulti = [me({ x: 10000, spectator: 3 })];
    ctx.multiboxPlayerEnabled = 3;
    s = ringFrame([mv(10000 + 1100, -0.5)]);
    check('focus on unit 3: a player closing in on its piece is 2 with motion', s.level === 2 && s.unit === 3 && rec().motionConfidence > 0, JSON.stringify(s));
    ctx.multiboxPlayerEnabled = 0;
    s = ringFrame([mv(10000 + 1100, -0.5)]);
    check('focus back on the main player (far away): 0, no motion', s.level === 0 && s.unit === 0 && rec().motionConfidence === 0, JSON.stringify(s));
    L.playerCellsMulti = [];

    /* rings only (Dying Light not asking): the records get it, the snapshot is not touched */
    asked = false;
    frame([mv(1100, -0.5)]);
    const snap0 = JSON.stringify(ctx.lmDlThreat());
    s = ringFrame([mv(1100, -0.5)]);
    check('opponent rings without Dying Light: the record has the motion, no snapshot', rec().threatLevel === 2 && rec().motionConfidence > 0 && JSON.stringify(s) === snap0, JSON.stringify(s));
    let lv0 = 0;
    const realLv0 = ctx.lmDlThreatLevel;
    ctx.lmDlThreatLevel = function () { lv0++; return realLv0.apply(this, arguments); };
    ringFrame([mv(1000, 0, { _lmVX: undefined, _lmVY: undefined })]);
    check('...a player without a speed yet is not judged for the rings (its record 0, the ring as before)', lv0 === 0 && rec().threatLevel === 0 && rec().motionConfidence === 0, lv0 + ' ' + JSON.stringify(rec()));
    /* bounded: a crowd of 250 moving players near, rings only: 192 judged in a frame, the rest keep their rings */
    const crowd2 = [];
    for (let i = 0; i < 250; i++) crowd2.push(mv(1100 + i * 0.1, -0.5));
    lv0 = 0;
    ringFrame(crowd2);
    check('rings only, 250 moving players near: 192 judged a frame (bounded work), the others 0', lv0 === 192 &&
        L.biggerSTECellsCache.filter((r) => r.motionConfidence > 0).length === 192 && L.biggerSTECellsCache.filter((r) => r.threatLevel === 0).length === 58, lv0);
    ctx.lmDlThreatLevel = realLv0;
    ringFrame([mv(1100, 0)]);
    check('a pooled record reused by a standing player: no motion left from the last frame', rec().threatLevel === 1 && rec().motionConfidence === 0);
    /* nothing judged while neither asks (opponent colours only) */
    ctx.defaultmapsettings.oppRings = false; ctx.defaultmapsettings.oppColors = true;
    let lv = 0;
    const realLv = ctx.lmDlThreatLevel;
    ctx.lmDlThreatLevel = function () { lv++; return realLv.apply(this, arguments); };
    frame([mv(1100, -0.5), mv(500, -0.5)]);
    check('opponent colours only: no threat judged (no extra work)', lv === 0, lv);
    /* rings on, Dying Light not asking: only the players that get a "bigger" ring are judged (the
     * biggest own cell the reference: a 4x of the small piece is "smaller" here) */
    ctx.defaultmapsettings.oppColors = false; ctx.defaultmapsettings.oppRings = true;
    L.selectBiggestCell = true; L.playerMaxMass = 1000;
    L.playerCells = [me(), me({ x: 5000, size: Math.sqrt(100000) })];
    lv = 0;
    frame([mv(1100, -0.5)]);
    check('rings only: a player in a smaller ring category is not judged', lv === 0 && L.smallerCellsCache.length + L.SSCellsCache.length === 1 && L.smallerCellsCache.concat(L.SSCellsCache)[0].motionConfidence === 0, lv);
    L.selectBiggestCell = false; L.playerMaxMass = 100; L.playerCells = [me()];
    ctx.defaultmapsettings.oppRings = false;
    ctx.lmDlThreatLevel = realLv;
    ctx.defaultmapsettings.oppColors = false;

    /* bounded work: the closest approach only for pairs the speeds can bring into reach (cheap distance test first) */
    let ap = 0;
    const realCa = ctx.lmClosestApproach;
    ctx.lmClosestApproach = function () { ap++; return realCa.apply(this, arguments); };
    const far = [];
    for (let i = 0; i < 60; i++) far.push(mv(4000 + i * 50, -0.5));
    L.playerCells = [me(), me({ x: -3000 }), me({ y: 2500 })];
    ringFrame(far);
    check('60 approaching players far away, 3 own pieces: no closest approach computed', ap === 0, ap);
    ringFrame([mv(1100, -0.5), mv(5000, -0.5)]);
    check('...one near: computed for its own pieces in reach only', ap === 1, ap);
    ctx.lmClosestApproach = realCa;
    L.playerCells = [me()];

    /* the pooled records: one shape in every growth path (256 per list, grown past it, triple split) */
    ctx.defaultmapsettings.tripleSplitRange = true;
    const many = [];
    /* (standing players without a speed yet: not judged for the rings, not counted in the bound) */
    for (let i = 0; i < 300; i++) many.push(mv(3000 + i, 0, { _lmVX: undefined }));
    const big = Math.sqrt(150000);
    /* 15x (size 387, its double split reach 1634 from the own centre) closing in at 0.4 u/ms from 1670 */
    many.push(cell(1500, 1670, { _lmVX: -0.4, _lmVY: 0, updateTime: NOW - 20, targetSize: big, startSize: big }));
    ringFrame(many);
    const keys = (r) => Object.keys(r).join();
    const shape = 'x,y,targetX,targetY,size,threatLevel,motionConfidence';
    const lists = [L.biggerSTECellsCache, L.biggerSTEDCellsCache, L.biggerTSTECellsCache];
    check('pooled records: one shape everywhere (256 made at once, grown past them, triple split)',
        L.biggerSTECellsCache.length === 300 && L.biggerTSTECellsCache.length === 1 && lists.every((a) => a.every((r) => keys(r) === shape)),
        lists.map((a) => a.length + ':' + (a[0] && keys(a[0]))).join(' | '));
    const pools = ['biggerSTEDCellsCache', 'biggerSTECellsCache', 'biggerCellsCache', 'smallerCellsCache', 'STECellsCache', 'STEDCellsCache', 'SSCellsCache', 'biggerTSTECellsCache'];
    check('pooled records: every pool object, also the ones not written yet, made in that shape',
        pools.every((k) => (L[k]._pool || []).every((r) => keys(r) === shape)) && L.biggerCellsCache._pool.length >= 256, pools.map((k) => (L[k]._pool || []).length).join());
    const tr = L.biggerTSTECellsCache[0];
    check('triple split record: the threat and motion of its cell', tr.threatLevel === 2 && tr.motionConfidence > 0, JSON.stringify(tr));
    ctx.defaultmapsettings.tripleSplitRange = false;
    ctx.defaultmapsettings.oppRings = false;
}

if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
console.log('all Dying Light threat checks passed');
