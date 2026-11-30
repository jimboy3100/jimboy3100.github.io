/* Merge timer checks: the real ogario/mergetimer.js (MergeTimerController, the one owner of the merge
 * timing state) in a fake page, fed the way the parsers feed it (onWorldCommit after an accepted
 * world update, onSplitRequest after a split that went out), with its three readers: the merge
 * rings (drawMergeProgressRings, real code), the merge sound (modules/hudhelpers.js trackMerge, real
 * code) and the seconds under the cells (seconds, and the legacy window.playerCellsId projection).
 * The real send paths (main sendAction / Senpa sendSplit, Spect.sendAction) and the call sites of
 * the accepted updates are checked too.
 * node developers/tests/mergetimer.js [mergetimer.js to test instead] */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm');
const i18n = require('./lib/i18n-env');
const src = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : _lmReadSource(_lmResolvePath('ogario/' + 'mergetimer.js'));
const core = _lmReadSource('ogario/ogario.v4.js');
const spectSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js'));
const hudSrc = _lmReadSource(_lmResolvePath('ogario/modules/' + 'hudhelpers.js'));
let now = 0, fail = 0, intervals = 0;
const check = (n, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']')); if (!c) fail++; };
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;

/* one page: window is the global, as in the browser */
const ctx = {
    console, Math, Number, JSON, Map, Array, String, Date, isFinite, Object, WeakMap,
    performance: { now: () => now },
    setInterval: () => { intervals++; return 1; }, clearInterval: () => { },
    localStorage: { getItem: () => null, setItem: () => { } },
    document: { body: null, getElementById: () => null, createElement: () => ({ style: {} }) },
    toastr: { info: () => { } }
};
ctx.window = ctx;
ctx.legendmod5 = { mergeRings: true, mergeTimer: false, hudMergeSound: false };
ctx.playerCellsId = {};
vm.createContext(ctx);
i18n(ctx);
vm.runInContext(src, ctx);
vm.runInContext(hudSrc, ctx);
const MT = ctx.MergeTimerController, HP = ctx.LMHudHelpers._pure;
const S = ctx.legendmod5;
const LM = ctx.legendmod = { ws: 'wss://live.test', _connectSeq: 1, _lmLife: 1, playerCells: [], indexedCells: {} };

let nextId = 100;
const sizeOf = (m) => Math.sqrt(m * 100);
const mk = (mass, id) => ({ id: id === undefined ? nextId++ : id, size: sizeOf(mass), targetSize: sizeOf(mass), isPlayerCell: true, isInView: () => true, x: 0, y: 0 });
const setMass = (c, m) => { c.size = c.targetSize = sizeOf(m); };
const unit = (n) => ({ number: n, connectionGeneration: 1, _lmLife: 1 });
/* an accepted world update of owner; for the main player its cells are the page's own cells */
const commit = (owner, cells, pop) => {
    if (owner === LM) {
        for (const k of Object.keys(LM.indexedCells)) if (!LM.indexedCells[k].isPlayerCellMulti) delete LM.indexedCells[k];
        for (const c of cells) LM.indexedCells[c.id] = c;
        LM.playerCells = cells;
    }
    MT.onWorldCommit(owner, cells, pop);
};
const tick = (ms) => { now += ms; };
const d200 = MT.duration(200), d100 = MT.duration(100);

check('no polling: loading starts no interval, start / stop kept and do nothing', intervals === 0 && typeof MT.start === 'function' && typeof MT.stop === 'function' && (MT.start(), MT.stop(), intervals === 0));
check('the API: the old members and the observation / read members', ['reset', 'isActive', 'clearCellState', 'cellMass', 'duration', 'updateCell',
    'onSplitRequest', 'onWorldCommit', 'resetOwner', 'remaining', 'progress', 'seconds', 'armSeq', 'kind'].every((k) => typeof MT[k] === 'function'));

/* ── a confirmed split, its cause, and what is not a split ── */
{
    tick(1000);
    const x = mk(200), y = mk(200);
    commit(LM, [x, y]);
    check('baseline: pieces from before the first observed update are unknown (no bogus countdown)', MT.remaining(x) === null && MT.progress(y) === null && MT.seconds(x) === null);

    const p = mk(400);
    commit(LM, [p]);
    tick(40);
    setMass(p, 200);
    const c = mk(200);
    MT.onSplitRequest(LM);
    commit(LM, [p, c]);
    check('split (request went out, new own cell + parent lost mass): both armed, 29 + 8/300 * mass', near(MT.remaining(p), d200) && near(MT.remaining(c), d200) && MT.kind(p) === 'split' && MT.kind(c) === 'split');
    check('  progress 0 at the split, seconds = whole seconds left', near(MT.progress(p), 0) && MT.seconds(c) === Math.ceil(d200));
    const seq1 = MT.armSeq(p);
    tick(10000);
    check('  10 s later: remaining d - 10, progress 10 / d', near(MT.remaining(c), d200 - 10) && near(MT.progress(p), 10 / d200));
    check('  the mass gained since does not move the deadline (one deadline per split)', (setMass(p, 900), commit(LM, [p, c]), near(MT.remaining(p), d200 - 10)));

    /* merge then re-split: back to one cell ends the count, a new split arms a new deadline */
    tick(1000);
    setMass(p, 1100);
    commit(LM, [p]);
    check('merged back to one cell: nothing to merge (null)', MT.remaining(p) === null && MT.remaining(c) === null);
    tick(500);
    setMass(p, 550);
    const c2 = mk(550);
    commit(LM, [p, c2]);
    check('re-split after a merge: armed again from now, a new split number, no request: cause unknown', near(MT.remaining(p), MT.duration(550)) && MT.armSeq(c2) > seq1 && MT.kind(c2) === 'unknown');

    /* a third piece merges into the first: the others keep their deadline */
    tick(100);
    setMass(c2, 275);
    const c3 = mk(275);
    commit(LM, [p, c2, c3]);
    const pEnd = MT.remaining(p);
    tick(100);
    setMass(p, 825);
    commit(LM, [p, c2]);
    check('a piece merged away: its record goes, the others keep theirs', MT.remaining(c3) === null && near(MT.remaining(p), pEnd - 0.1));

    /* failed send: no request, the split is still seen (cause unknown); an old request expires */
    commit(LM, [mk(400, 900)]);
    const q = LM.playerCells[0];
    MT.onSplitRequest(LM);
    tick(3000);
    setMass(q, 200);
    const q2 = mk(200);
    commit(LM, [q, q2]);
    check('a split request older than 2 s is not the cause (expired)', MT.kind(q) === 'unknown');

    /* virus pop: an own cell ate a virus in the update */
    tick(100);
    const v = mk(1000);
    commit(LM, [v]);
    tick(40);
    setMass(v, 300);
    const pops = [mk(100), mk(100), mk(100), mk(100), mk(100), mk(100), mk(100)];
    commit(LM, [v].concat(pops), true);
    check('virus pop: armed, a pop (not a manual split), each piece by its own mass', MT.kind(v) === 'pop' && pops.every((c) => MT.kind(c) === 'pop' && near(MT.remaining(c), d100)) && near(MT.remaining(v), MT.duration(300)));
    MT.onSplitRequest(LM);
    tick(40);
    for (const c of pops) setMass(c, 50);
    const more = pops.map(() => mk(50));
    commit(LM, [v].concat(pops, more));
    check('manual split right after: a split', MT.kind(more[0]) === 'split' && MT.kind(pops[0]) === 'split' && MT.kind(v) === 'pop');

    /* spawn, cells taken over, reappearing: new own cells without a parent's loss arm nothing */
    const lmS = { ws: 'wss://live.test', _connectSeq: 1, _lmLife: 1 };
    commit(lmS, []);
    const a = mk(100); commit(lmS, [a]);
    const b = mk(100); commit(lmS, [a, b]);
    check('a new own cell without a parent that lost mass (spawn, cells taken over): no timer', MT.remaining(a) === null && MT.remaining(b) === null);
    /* a mass loss alone (feeding a small cell) arms nothing, and its wait ends after 2 updates */
    setMass(a, 50); commit(lmS, [a, b]);
    commit(lmS, [a, b]); commit(lmS, [a, b]);
    const z = mk(100); commit(lmS, [a, b, z]);
    check('a mass loss without a new own cell: no timer, not paired 3 updates later', MT.remaining(a) === null && MT.remaining(z) === null);
}

/* ── the own id (32) before or after the cell record (16) ── */
{
    const lm = { ws: 'wss://live.test', _connectSeq: 3, _lmLife: 1 };
    const p = mk(400); commit(lm, [p]);
    tick(40);
    setMass(p, 200);
    commit(lm, [p]); /* 16 first: the new cell is nobody's yet, the parent lost mass */
    check('32 after 16: the loss alone arms nothing yet', MT.remaining(p) === null);
    tick(40);
    const c = mk(200);
    commit(lm, [p, c]); /* 32 came: the cell is own in the next accepted update */
    check('32 after 16: the next update with the new own cell arms both (at that update)', near(MT.remaining(p), d200) && near(MT.remaining(c), d200));
    /* 32 first: the id is pending without a cell, the update brings cell and loss together (above) */
}

/* ── several owners at once: P1 and units P2-P6, apart; ids repeat across them ── */
{
    const owners = [LM, unit(2), unit(3), unit(4), unit(5), unit(6)];
    const cells = owners.map(() => [mk(400, 1)]);
    cells[3].push(mk(200, 2)); /* P4: two pieces from before (unknown) */
    owners.forEach((o, i) => commit(o, cells[i]));
    tick(40);
    for (const i of [0, 2, 5]) { setMass(cells[i][0], 200); cells[i].push(mk(200, 2)); }
    MT.onSplitRequest(owners[2]);
    owners.forEach((o, i) => commit(o, cells[i]));
    const armed = (i) => MT.remaining(cells[i][0]) !== null && MT.remaining(cells[i][1]) !== null;
    check('P1, P3 and P6 split at once: each armed; P2 and P5 with one cell, P4 from before: none', armed(0) && armed(2) && armed(5) && MT.remaining(cells[1][0]) === null && MT.remaining(cells[4][0]) === null && MT.remaining(cells[3][1]) === null);
    check('  the cause is per owner (only P3 sent a split)', MT.kind(cells[2][0]) === 'split' && MT.kind(cells[0][0]) === 'unknown');
    const before = owners.map((o, i) => MT.remaining(cells[i][0]));
    ctx.multiboxPlayerEnabled = 3;
    const swapped = owners.map((o, i) => MT.remaining(cells[i][0]));
    ctx.multiboxPlayerEnabled = 6;
    check('focus swap (P3, then P6): no timer changes', before.join() === swapped.join() && before.join() === owners.map((o, i) => MT.remaining(cells[i][0])).join());
    /* P3 dies and lives again: only P3 starts again; its first update of the new life is no split
     * even when it would look like one against the old life's cells */
    owners[2]._lmLife++;
    setMass(cells[2][0], 100);
    const n3 = [cells[2][0], cells[2][1], mk(100, 3)];
    commit(owners[2], n3);
    check('P3 new life: P3 starts unknown (no split against the old life), P1 and P6 keep theirs', n3.every((c) => MT.remaining(c) === null) && armed(0) && armed(5));
    /* P2 reconnects (new connection generation): its first update is no split against the old one */
    owners[1].connectionGeneration++;
    setMass(cells[1][0], 200);
    const n2 = [cells[1][0], mk(200, 2)];
    commit(owners[1], n2);
    check('P2 reconnect (new connection generation): its cells start unknown', n2.every((c) => MT.remaining(c) === null) && armed(5));
    MT.resetOwner(owners[5]);
    check('resetOwner(P6): P6 only', MT.remaining(cells[5][0]) === null && armed(0));
    MT.reset();
    check('reset() (main death / close): the main player only', MT.remaining(cells[0][0]) === null && MT.remaining(n3[0]) === null);
    ctx.multiboxPlayerEnabled = null;
    LM._lmLife++;
}

/* ── id reuse, pooled cells ── */
{
    const lm = { ws: 'wss://live.test', _connectSeq: 4, _lmLife: 1 };
    const p = mk(400, 7000); commit(lm, [p]);
    tick(40); setMass(p, 200);
    const c = mk(200, 7001); commit(lm, [p, c]);
    const enemy = { id: 7001, size: 50, targetSize: 50 };
    check('another cell object with an armed id: unknown', MT.remaining(enemy) === null && MT.remaining(c) !== null);
    tick(40);
    const c2 = mk(200, 7001); /* the id given again to a new cell in one update */
    commit(lm, [p, c2]);
    check('same id, new cell in one update: the old record goes, the new cell alone is no split', MT.remaining(c) === null && MT.remaining(c2) === null);
    tick(40); setMass(p, 100);
    const c2b = mk(100, 7001); /* again, now with the parent's loss: a new split piece under the old id */
    commit(lm, [p, c2b]);
    check('same id, new cell + a parent that lost mass: the new cell is a split piece', MT.remaining(c2b) !== null && MT.remaining(c2) === null);
    tick(40); setMass(p, 50);
    const c3 = mk(50, 7002); commit(lm, [p, c2b, c3]);
    const armedNow = MT.remaining(c3) !== null;
    c3.id = 7999; /* the armed cell object taken from the pool for another cell, before the next update */
    check('an armed cell object reused under another id: unknown at once', armedNow && MT.remaining(c3) === null && MT.seconds(c3) === null);
    /* a cell another owner took over and split again: dropping the first owner leaves the second's record */
    const lmB = { ws: 'wss://live.test', _connectSeq: 4, _lmLife: 2 };
    commit(lmB, [c2b]); tick(40); setMass(c2b, 50);
    const b2 = mk(50, 7003); commit(lmB, [c2b, b2]);
    MT.resetOwner(lm);
    check('resetOwner of the first owner keeps the record the second owner armed', near(MT.remaining(c2b), MT.duration(50)) && MT.remaining(p) === null);
}

/* ── settings: nothing observed while every merge feature is off; turned on mid-life ── */
{
    const lm = { ws: 'wss://live.test', _connectSeq: 5, _lmLife: 1 };
    const p = mk(400); commit(lm, [p]);
    tick(40); setMass(p, 200);
    const c = mk(200); commit(lm, [p, c]);
    const wasArmed = MT.remaining(c) !== null;
    S.mergeRings = false; S.mergeTimer = false; S.hudMergeSound = false;
    commit(lm, [p, c]);
    check('all merge features off: the state is dropped', wasArmed && MT.remaining(c) === null);
    const ids = Object.keys(ctx.playerCellsId).length;
    const o = { ws: 'wss://live.test', _connectSeq: 6, _lmLife: 1 };
    const a = mk(400); commit(o, [a]);
    MT.onSplitRequest(o);
    tick(40); setMass(a, 200); const b = mk(200); commit(o, [a, b]);
    check('  and a split then is not observed (no state, no table entry)', MT.remaining(a) === null && MT.remaining(b) === null && Object.keys(ctx.playerCellsId).length === ids);
    S.hudMergeSound = true; /* turned on mid-life, with two pieces */
    commit(o, [a, b]);
    check('turned on mid-life: the pieces are unknown (no countdown from now)', MT.remaining(a) === null);
    tick(40); setMass(a, 100); const a2 = mk(100); commit(o, [a, b, a2]);
    check('  the next split counts', near(MT.remaining(a2), d100) && MT.remaining(b) === null);
    S.hudMergeSound = false; S.mergeRings = true;
}

/* ── replay: the recording's time; pause, seek, no time ── */
{
    let rpT = 5000;
    ctx.lmReplayClockMs = (lm) => lm && lm.ws.indexOf('imsolo.pro.replay') !== -1 ? rpT : null;
    const R = { ws: 'wss://imsolo.pro.replay/1', _connectSeq: 9, _lmLife: 1 };
    const p = mk(400); commit(R, [p]);
    rpT += 40; setMass(p, 200);
    const c = mk(200); commit(R, [p, c]);
    check('replay: armed in the recording\'s time', near(MT.remaining(c), d200));
    tick(10000);
    check('  paused (the real clock runs, the recording\'s does not): no change', near(MT.remaining(c), d200) && near(MT.progress(p), 0));
    rpT += 3000;
    check('  playing 3 s: 3 s less', near(MT.remaining(c), d200 - 3));
    const live = MT.armSeq(c);
    /* the recording's time going back with the same cells (a step back): no countdown longer than its merge time */
    rpT -= 4000;
    commit(R, [p, c]);
    check('  time went back: the state is dropped (no countdown past its merge time)', MT.remaining(c) === null);
    rpT += 4000;
    /* seek back: Replay Studio handles the packets again from the start, quietly */
    rpT = 1000; ctx._lmReplayQuiet = true;
    const p2 = mk(400); commit(R, [p2]);
    check('  seek back (time goes back): the old state is gone', MT.remaining(c) === null);
    rpT = 1040; setMass(p2, 200);
    const c2 = mk(200); commit(R, [p2, c2]);
    ctx._lmReplayQuiet = false;
    check('  the rebuilt split: armed in the recording\'s time, no merge sound for it (history)', near(MT.remaining(c2), d200) && MT.armSeq(c2) === 0 && live > 0);
    rpT = null;
    check('  no recording time: unknown', MT.remaining(c2) === null && MT.progress(c2) === null);
    commit(R, [p2, c2]);
    rpT = 2000;
    check('  an update without a time drops the state', MT.remaining(c2) === null);
    delete ctx.lmReplayClockMs;
}

/* ── private servers and Practice: the same path (the controller knows no server) ── */
{
    const priv = { ws: 'ws://127.0.0.1:1', serverType: 'private', _connectSeq: 1, _lmLife: 1 };
    const prac = { ws: 'practice', serverType: 'private', _connectSeq: 1, _lmLife: 1 };
    const res = [priv, prac].map((o) => {
        const p = mk(400); commit(o, [p]); tick(1); MT.onSplitRequest(o);
        setMass(p, 200); const c = mk(200); commit(o, [p, c]);
        return MT.kind(c) + ' ' + MT.remaining(c).toFixed(3);
    });
    check('private server and Practice: armed alike', res[0] === res[1] && res[0] === 'split ' + d200.toFixed(3), res.join());
}

/* ── the three readers at one moment: rings, sound, seconds; the renderer writes nothing ── */
const ringBody = (() => {
    const i = core.indexOf('        drawMergeProgressRings(ctx, playerCells) {');
    return i < 0 ? '' : core.slice(i, core.indexOf('        drawMiscRings() {', i));
})();
{
    const R = vm.runInContext('({' + ringBody + ' _elMapPointA: { x: 0, y: 0 }, getLegendWorldAttachedRenderPoint(x, y, o) { o.x = x; o.y = y; return o; } })', ctx);
    const arcs = [];
    const g = { save() { }, restore() { }, beginPath() { }, arc(x, y, r, s, e) { arcs.push({ r, p: (e - s) / (2 * Math.PI) }); }, stroke() { arcs[arcs.length - 1].col = this.strokeStyle; } };
    const p = mk(400); commit(LM, [p]);
    const owner = { prevCount: 0, beep: false, seq: -1, beepSeq: 0, beepReady: false };
    HP.trackMerge(owner, [p], 1); /* the sound's first look: before the split */
    tick(40); setMass(p, 200);
    const c = mk(200); commit(LM, [p, c]);
    const end = now + d200 * 1000;
    HP.trackMerge(owner, [p, c], 2);
    check('the sound: a newly armed split sets its beep once', owner.beep && owner.beepSeq === MT.armSeq(c) && owner.beepSeq > 0);
    const at = (t) => {
        now = t; arcs.length = 0;
        const snap = JSON.stringify([p, c]), keys = Object.keys(p).join() + Object.keys(c).join();
        R.drawMergeProgressRings(g, [p, c]);
        const wrote = JSON.stringify([p, c]) !== snap || Object.keys(p).join() + Object.keys(c).join() !== keys;
        return { arcs: arcs.slice(), ready: HP.trackMerge(owner, [p, c], 2), sec: [MT.seconds(p), MT.seconds(c)], rem: MT.remaining(p), prog: MT.progress(c), wrote };
    };
    const mid = at(end - (d200 * 1000) / 2), late = at(end - 1), done = at(end);
    check('rings: one ring per piece at the shared progress (radius size + 6)', mid.arcs.length === 2 && near(mid.arcs[0].p, mid.prog) && near(mid.arcs[0].r, p.size + 6) && mid.arcs[0].col === '#ff3333');
    check('half way: ring red, sound not ready, seconds = ceil(remaining)', mid.ready === 0 && mid.sec[0] === Math.ceil(mid.rem) && mid.sec[1] === mid.sec[0]);
    check('1 ms before the deadline: ring green, sound not ready, timer 1', late.arcs.length === 2 && late.arcs[0].col === '#00ff66' && late.ready === 0 && late.sec[0] === 1);
    check('at the deadline: no ring, the sound ready (2 pieces), no seconds: one deadline for all three', done.arcs.length === 0 && done.ready === 2 && owner.beepReady && done.sec[0] === null && done.rem === 0);
    check('the renderer writes nothing on the cells', !mid.wrote && !late.wrote && !done.wrote);
    arcs.length = 0;
    const u1 = mk(200), u2 = mk(200);
    R.drawMergeProgressRings(g, [u1, u2]);
    check('rings: pieces without a seen split get no ring (and no splitTime written)', arcs.length === 0 && !('splitTime' in u1));
    check('rings code: reads MT.remaining / MT.progress, no clock, duration or splitTime of its own', ringBody.indexOf('MT.remaining(cell)') > 0 && ringBody.indexOf('MT.progress(cell)') > 0 &&
        !/splitTime|Date\.now|performance\.now|MT\.duration|cell\.\w+\s*=[^=]/.test(ringBody));
    check('hudhelpers: no timing state of its own (_lmHHEnd / _lmHHDur / _lmHHPm gone)', !/_lmHH(End|Dur|Pm)/.test(hudSrc) && hudSrc.indexOf('MT.remaining(c)') > 0);
    const cm = core.slice(core.indexOf('this.drawMerge = function (context) {'), core.indexOf('this.drawMerge = function (context) {') + 3000);
    const gl = core.slice(core.indexOf('_lmCellMerge(cell, n) {'), core.indexOf('_lmCellMerge(cell, n) {') + 1500);
    check('the seconds under the cells (Canvas2D drawMerge, GL text box) read MergeTimerController.seconds, not mergeTime', /MergeTimerController\.seconds\(this\)/.test(cm) && !/\.mergeTime\b/.test(cm.slice(0, cm.indexOf('drawTxt'))) && /MT\.seconds\(cell\)/.test(gl) && !/mergeTime\b/.test(gl));
}

/* ── the legacy projection (window.playerCellsId) while the seconds timer is on ── */
{
    S.mergeTimer = true;
    LM._lmLife++;
    const unitCell = { id: 900001, mass: 300, isPlayerCell: true, isPlayerCellMulti: true };
    LM.indexedCells[unitCell.id] = unitCell;
    ctx.playerCellsId[unitCell.id] = { historyMass: [300] };
    const p = mk(400); commit(LM, [p]);
    tick(40); setMass(p, 200);
    const c = mk(200); commit(LM, [p, c]);
    const e = ctx.playerCellsId[c.id];
    check('projection: counting, mergeTime = seconds, deadline in the timer\'s time', e && e._mergeState === 'counting' && e.mergeTime === MT.seconds(c) && near(e._mergeDeadline, now + d200 * 1000) && MT.isActive());
    let maxSeen = 0, id = 50000;
    for (let life = 0; life < 30; life++) {
        LM._lmLife++;
        let cells = [mk(400, id++)];
        commit(LM, cells); tick(40);
        for (let s = 0; s < 4; s++) {
            cells.forEach((x) => setMass(x, MT.cellMass(x) / 2));
            cells = cells.flatMap((x) => [x, mk(MT.cellMass(x), id++)]);
            commit(LM, cells); tick(40);
            maxSeen = Math.max(maxSeen, Object.keys(ctx.playerCellsId).length);
        }
        if (life === 0) check('16 split pieces of a life are all counting', cells.length === 16 && cells.every((x) => ctx.playerCellsId[x.id] && ctx.playerCellsId[x.id]._mergeState === 'counting'));
        commit(LM, []);
    }
    check('table never holds more than the live cells (max ' + maxSeen + ')', maxSeen <= 17);
    check('after 30 lives only the multibox unit cell is left', Object.keys(ctx.playerCellsId).length === 1 && !!ctx.playerCellsId[unitCell.id]);
    /* the core's death and close lines call reset: a dead cell's entry goes, the unit's stays */
    const lines = core.split(/\r?\n/).filter((l) => /MergeTimerController\.reset/.test(l)).map((l) => l.trim());
    check('death and close each reset the merge timer (' + lines.length + ' lines)', lines.length === 2);
    for (const line of lines) {
        ctx.playerCellsId[42] = { historyMass: [100], _mergeState: 'counting' };
        vm.runInContext(line, ctx);
        check('core line clears a dead cell: ' + line.slice(0, 50), ctx.playerCellsId[42] === undefined && !!ctx.playerCellsId[unitCell.id]);
    }
    S.mergeTimer = false;
    check('timer off: no projection written (isActive false)', !MT.isActive());
}

/* ── the call sites: accepted updates only, the split sends that went out ── */
{
    const wu = _lmReadSource('LMexpress/engine/core/world/world-cell-updates.js');
    const sites = wu.split(/\r?\n/).map((l, i, a) => /_lmMergeCommit\(/.test(l) && !/_lmMergeCommit\(pop\) \{/.test(l) ? a[i - 1] : null).filter((x) => x !== null);
    check('main: the 3 parsers commit right after an accepted update (_lmLastWorldUpdate), never elsewhere', sites.length === 3 && sites.every((l) => /this\._lmLastWorldUpdate = Date\.now\(\)/.test(l)));
    check('virus pop evidence: an own cell eating a virus in the eat records (main: this update\'s own id set; Spect: its own cell)',
        /if \(victimID\.isVirus && eaterID && this\._playerCellIDSet && this\._playerCellIDSet\.has\(eaterRawID\)\) _lmMtPop = true;/.test(wu) &&
        /if \(victimCell && victimCell\.isVirus && eaterCell && eaterCell\._lmOwner === this\) mtPop = true;/.test(spectSrc));
    check('main: the standard parser commits before the death check', /this\._lmMergeCommit\(_lmMtPop\);\s*\r?\n\s*this\._lmOwnDeathCheck\(\);/.test(wu));
    const u0 = spectSrc.indexOf('    updateCells(view, offset) {'), u1 = spectSrc.indexOf('\n    }\n', u0) > 0 ? spectSrc.indexOf('\n    }\n', u0) : spectSrc.indexOf('\n    }\r\n', u0);
    const up = spectSrc.slice(u0, u1);
    check('Spect.updateCells: commits once, right before its only return true (an accepted update)', (up.match(/onWorldCommit\(/g) || []).length === 1 && (up.match(/return true/g) || []).length === 1 &&
        /onWorldCommit\(this, this\.getOwnPlayerCells\(\), mtPop\);\s*\r?\n\s*return true;/.test(up) && (spectSrc.match(/onWorldCommit\(/g) || []).length === 1);

    /* main sendAction / sendSplit (real code) with a spy MergeTimerController */
    const m0 = core.indexOf('        sendAction(action) {'), m1 = core.indexOf('        sendSpectate() {', m0);
    const s0 = core.indexOf('        sendSplit() {'), s1 = core.indexOf('        // Multi-protocol split macros', s0);
    const calls = [], emits = [], sent = [];
    const sc = { console, Date, ArrayBuffer, DataView, Uint8Array, window: { MergeTimerController: { onSplitRequest: (o) => calls.push(o) }, LMEvents: { _has: () => true, emit: (k, d) => emits.push(k + ':' + calls.length) } } };
    vm.createContext(sc);
    const C = vm.runInContext('({' + core.slice(m0, m1) + core.slice(s0, s1) + '})', sc);
    Object.assign(C, { open: true, ok: true, serverType: 'agar', play: true, playerCells: [],
        isSocketOpen() { return this.open; }, createView: (n) => new DataView(new ArrayBuffer(n)), sendPosition() { },
        sendMessage(v) { sent.push(v.getUint8(0)); return this.ok; }, sendBuffer(v) { sent.push(v.getUint8(0)); return this.ok; },
        socket: { send: (b) => sent.push(new Uint8Array(b.buffer || b)[0]) }, _senpaCanSend() { return this.ok; } });
    const run = (fn) => { calls.length = 0; const r = fn(); return [r, calls.length]; };
    const r17 = run(() => C.sendAction(17)), rFail = run(() => { C.ok = false; const r = C.sendAction(17); C.ok = true; return r; });
    const rShut = run(() => { C.open = false; const r = C.sendAction(17); C.open = true; return r; });
    const rEject = run(() => C.sendAction(21)), rBot = run(() => C.sendAction(22)), r28 = run(() => C.sendAction(28));
    check('main sendAction: true and one split request when 17 went out; false and none when the send failed or the socket is shut',
        r17[0] === true && r17[1] === 1 && rFail[0] === false && rFail[1] === 0 && rShut[0] === false && rShut[1] === 0, [r17, rFail, rShut].join(' '));
    check('  eject (21) and bot split (22): no split request; private double split (28): one', rEject[1] === 0 && rBot[1] === 0 && r28[1] === 1);
    C.serverType = 'garix'; C.garixTabID1 = 5;
    const g17 = run(() => C.sendAction(17)), g21 = run(() => C.sendAction(21)), gFail = run(() => { C.ok = false; const r = C.sendAction(17); C.ok = true; return r; });
    check('  Garix (tabID packet): 17 sent -> request, eject none, failed none', g17[0] === true && g17[1] === 1 && g21[1] === 0 && gFail[0] === false && gFail[1] === 0);
    C.serverType = 'sigmally'; C.sigOpcodeMap = new Array(256).fill(0).map((x, i) => 255 - i);
    sent.length = 0;
    const sg = run(() => C.sendAction(17));
    check('  Sigmally (shuffled opcode): the shuffled byte goes out, one request', sg[0] === true && sg[1] === 1 && sent[0] === 255 - 17);
    C.serverType = 'senpa'; emits.length = 0;
    const sp = run(() => C.sendSplit()), spFail = run(() => { C.ok = false; C.sendSplit(); C.ok = true; });
    check('  Senpa split (opcode 22): one request when it went out, none when it could not; LMEvents split before the send as before',
        sp[1] === 1 && spFail[1] === 0 && emits[0] === 'split:0' && emits.length === 2);
    C.serverType = 'agar'; emits.length = 0;
    run(() => C.sendSplit());
    check('  agar.io sendSplit: the LMEvents split event, then the request (send order kept)', emits.join() === 'split:0' && calls.length === 1);

    /* Spect.sendAction (real code) */
    const a0 = spectSrc.indexOf('    sendAction(action) {'), a1 = spectSrc.indexOf('\n    }', a0) + 6;
    const U = vm.runInContext('({' + spectSrc.slice(a0, a1) + '})', sc);
    Object.assign(U, { open: true, ok: true, isSocketOpen() { return this.open; }, createView: (n) => new DataView(new ArrayBuffer(n)), sendMessage() { return this.ok; } });
    const u17 = run(() => U.sendAction(17)), uFail = run(() => { U.ok = false; const r = U.sendAction(17); U.ok = true; return r; }), u21 = run(() => U.sendAction(21)), u27 = run(() => U.sendAction(27));
    check('Spect.sendAction: true + one request for a split that went out (17, 27), false + none when it did not, none for eject',
        u17[0] === true && u17[1] === 1 && uFail[0] === false && uFail[1] === 0 && u21[1] === 0 && u27[1] === 1 && calls[0] === U);
}

/* one merge countdown or the other: the core's drawPostCellOverlays (real code) draws no merge
 * rings while the seconds timer (mergeTimer) is on */
{
    const i = core.indexOf('        drawPostCellOverlays(fxCtx) {'), j = core.indexOf('        markSplitPrediction(owner) {', i);
    const body = core.slice(i, j).replace(/,\s*\/\*[^]*$/, '').replace(/\},\s*$/, '}');
    let rings = 0;
    const dctx = { window: { ExternalScripts: true }, LM: { play: true, playerCells: [{}, {}], playerCellsMulti: [] }, defaultmapsettings: { cursorTracking: true, mergeRings: true, mergeTimer: false }, spects: null };
    vm.createContext(dctx);
    const R = vm.runInContext('({' + body + '})', dctx);
    R.drawSplitVectorGuide = () => { }; R.markSplitPrediction = () => { }; R.drawMergeProgressRings = () => { rings++; };
    R.drawPostCellOverlays({});
    const withRings = rings;
    rings = 0; dctx.defaultmapsettings.mergeTimer = true;
    R.drawPostCellOverlays({});
    check('merge rings drawn with the merge timer off, none with it on', withRings === 1 && rings === 0);

    /* two multibox units with one cell each, unit 1 selected: the split guide gets only unit 1's
     * cell, the merge rings get each unit's cells apart (the list of every unit's cells made two
     * single cells look split). Each unit's cells come from its own index (getOwnPlayerCells), not
     * from the list of every unit's cells; a Full Map tile (player false) gets no merge rings */
    const fnSrc = (n) => { const i = core.indexOf('function ' + n + '('); return i < 0 ? '' : core.slice(i, core.indexOf('\n}', i) + 2); };
    const own1 = [{ spectator: 1 }], own2 = [{ spectator: 2 }, { spectator: 2, removed: true }];
    const LM2 = { play: false, playerCells: [], playerCellsMulti: own1.concat(own2, [{ spectator: 1, stray: true }]) };
    const d2 = { window: { ExternalScripts: true, multiboxPlayerEnabled: 1, legendmod: LM2 }, LM: LM2, defaultmapsettings: { cursorTracking: true, mergeRings: true, mergeTimer: false },
        spects: [{ number: 1, player: true, getOwnPlayerCells: () => own1 }, { number: 3, player: false, getOwnPlayerCells: () => [{ spectator: 3 }] }, { number: 2, player: true, getOwnPlayerCells: () => own2 }] };
    vm.createContext(d2);
    d2.window.spects = d2.spects;
    vm.runInContext(fnSrc('getActiveSpect') + '\n' + fnSrc('lmUnitCellsInto'), d2);
    const R2 = vm.runInContext('({' + body + '})', d2);
    const guide = [], ringLists = [];
    R2.markSplitPrediction = () => { };
    R2.drawSplitVectorGuide = (c, cells) => { guide.push(cells.map((x) => x.spectator).join('+')); };
    R2.drawMergeProgressRings = (c, cells) => { ringLists.push(cells.map((x) => x.spectator).join('+')); };
    R2.drawPostCellOverlays({});
    check('multibox: the split guide gets the selected unit\'s own cells only', guide.join(',') === '1', guide.join(','));
    check('multibox: merge rings get each unit\'s own cells apart (one cell each: no split)', ringLists.join(',') === '1,2', ringLists.join(','));

    /* Follow Mouse (every player follows the cursor, a split goes to the controlled one): the
     * split guide is the controlled player's only, as without it; the list is reused */
    LM2.playerCells = [{ spectator: 'P1' }, { spectator: 'P1' }];
    const guideFor = (follow, unit) => {
        d2.window.multiboxFollowMouse = follow; d2.window.multiboxPlayerEnabled = unit;
        guide.length = 0; R2.drawPostCellOverlays({}); return guide.join(',');
    };
    check('Follow Mouse, unit 1 controlled: the guide on unit 1\'s cells only', guideFor(true, 1) === '1', guide.join(','));
    const kept = R2._lmOwnCells;
    check('Follow Mouse, unit 2 controlled: the guide on unit 2\'s live cells only', guideFor(true, 2) === '2', guide.join(','));
    check('Follow Mouse: the unit cell list is reused (no allocation per frame)', !!kept && R2._lmOwnCells === kept);
    check('Follow Mouse, P1 controlled: the guide on P1\'s cells only', guideFor(true, null) === 'P1+P1', guide.join(','));
    check('Follow Mouse off, P1 controlled: the guide on P1\'s cells only (unchanged)', guideFor(null, null) === 'P1+P1', guide.join(','));
    check('Follow Mouse off, unit 2 controlled: unit 2\'s cells only (unchanged)', guideFor(null, 2) === '2', guide.join(','));
}

/* the one rule of the merge time (DUP-12), unchanged */
{
    check('merge timer: 29 s + 8/300 s per mass of the size the server sent', Math.abs(MT.duration(MT.cellMass({ size: 10, targetSize: 300 })) - (29 + 8 / 300 * 900)) < 1e-9);
    check('merge duration: 37 s at mass 300, 29 s at mass 0; 45 s at 600, 109 s at 3000', near(MT.duration(300), 37) && near(MT.duration(0), 29) && near(MT.duration(600), 45) && near(MT.duration(3000), 109));
    check('merge mass: targetSize, else the drawn size, else cell.mass', near(MT.cellMass({ size: 100, targetSize: 200, mass: 100 }), 400) && near(MT.cellMass({ size: 100 }), 100) && MT.cellMass({ mass: 70 }) === 70);
}

/* QA-01 differential (DUP-12, 49de81f1a): the old rules' outputs, recorded from 49de81f1a^
 * (fixtures/diff-mergetime.json). The merge sound's rule became the one rule; the rings
 * (30 s + 0.02 s per mass) and the timer's stale cell.mass were corrected on purpose. */
{
    const fx = require('./lib/differential').fixture('diff-mergetime.json');
    const cur = fx.cases.map((c) => MT.duration(MT.cellMass(c.cell)));
    check('differential: merge time = the old merge-sound rule for every recorded cell (' + fx.cases.length + ')', fx.cases.every((c, i) => Math.abs(cur[i] - c.sound) < 1e-9));
    const steady = fx.cases.filter((c) => c.timer !== null && Math.abs(c.cell.mass - Math.pow(c.cell.targetSize || c.cell.size, 2) / 100) < 0.01);
    check('differential: = the old seconds timer where cell.mass matched the server size (' + steady.length + ' cells)', steady.length >= 6 && steady.every((c) => Math.abs(MT.duration(MT.cellMass(c.cell)) - c.timer) < 1e-3));
    const ringDelta = Math.max.apply(null, fx.cases.map((c, i) => Math.abs(cur[i] - c.ring)));
    check('differential: the rings changed on purpose, every recorded cell (up to ' + ringDelta.toFixed(1) + ' s)', fx.cases.every((c, i) => Math.abs(cur[i] - c.ring) > 0.1));
}

console.log(fail ? fail + ' failed' : 'all merge timer checks passed');
process.exit(fail ? 1 : 0);
