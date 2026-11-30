/* Merge timer checks: the real ogario/mergetimer.js in a fake page. Its table of own cells
 * (window.playerCellsId) keeps only cells that are still in the world, and the core's death
 * and connection close lines reset it.
 * node developers/tests/mergetimer.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..', '..');
const src = _lmReadSource(_lmResolvePath('ogario/' + 'mergetimer.js'));
const core = _lmReadSource('ogario/ogario.v4.js');
let tick = null, now = 0, fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const win = { playerCellsId: [], legendmod: { playerCells: [], indexedCells: {} }, legendmod5: { mergeTimer: true } };
const ctx = { window: win, performance: { now: () => now }, setInterval: f => { tick = f; return 1; }, clearInterval: () => {}, Number, Math, Object, console };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const LM = win.legendmod;
const setOwn = cells => {
    for (const k of Object.keys(LM.indexedCells)) if (LM.indexedCells[k].isPlayerCell && !LM.indexedCells[k].isPlayerCellMulti) delete LM.indexedCells[k];
    for (const c of cells) { c.isPlayerCell = true; LM.indexedCells[c.id] = c; }
    LM.playerCells = cells;
};
const step = () => { now += 100; tick(); };
const entries = () => Object.keys(win.playerCellsId).length;

/* a multibox unit's own cell (drawn by drawMerge, not in LM.playerCells) stays tracked */
const unitCell = { id: 900001, mass: 300, isPlayerCell: true, isPlayerCellMulti: true };
LM.indexedCells[unitCell.id] = unitCell;
win.playerCellsId[unitCell.id] = { historyMass: [300] };

let id = 1000, maxSeen = 0, liveCounting = true;
for (let life = 0; life < 100; life++) {
    let cells = [{ id: id++, mass: 400 }];
    setOwn(cells); step();
    for (let s = 0; s < 4; s++) {
        cells = cells.flatMap(c => [{ id: c.id, mass: c.mass / 2 }, { id: id++, mass: c.mass / 2 }]);
        setOwn(cells); step();
        maxSeen = Math.max(maxSeen, entries());
    }
    if (life === 0) liveCounting = cells.every(c => win.playerCellsId[c.id] && win.playerCellsId[c.id]._mergeState === 'counting');
    setOwn([]); step();
}
check('16 split pieces of a life are all counting', liveCounting);
check('table never holds more than the live cells (max ' + maxSeen + ')', maxSeen <= 17);
check('after 100 lives only the multibox unit cell is left (' + entries() + ')', entries() === 1 && !!win.playerCellsId[unitCell.id]);
check('an entry of the first life is gone', win.playerCellsId[1000] === undefined);

/* an enemy cell that gets an id of an earlier own cell does not inherit its merge state */
setOwn([{ id: 5, mass: 200 }, { id: 6, mass: 200 }]);
win.playerCellsId[5] = { historyMass: [200], _mergeState: 'counting', mergeTime: 20 };
win.playerCellsId[6] = { historyMass: [200] };
setOwn([]);
LM.indexedCells[5] = { id: 5, mass: 200, isPlayerCell: false };
step();
check('own cell id reused by an enemy cell is dropped', win.playerCellsId[5] === undefined);
delete LM.indexedCells[5];

/* the core's death and close lines call the timer's reset (it used to call a function that
 * did not exist); run those exact lines with merge timers off, where the timer does not tick */
const lines = core.split(/\r?\n/).filter(l => /MergeTimerController\.reset/.test(l)).map(l => l.trim());
check('death and close each reset the merge timer (' + lines.length + ' lines)', lines.length === 2);
win.legendmod5.mergeTimer = false;
for (const line of lines) {
    win.playerCellsId[42] = { historyMass: [100], _mergeState: 'counting' };
    vm.runInContext(line, ctx);
    check('core line clears a dead cell: ' + line.slice(0, 50), win.playerCellsId[42] === undefined && !!win.playerCellsId[unitCell.id]);
}

/* reset forgets the last cell count: a respawn into 2 cells is not taken as a split of the old life */
win.legendmod5.mergeTimer = true;
setOwn([{ id: 70, mass: 100 }, { id: 71, mass: 100 }]); step();
setOwn([{ id: 70, mass: 100 }, { id: 71, mass: 100 }, { id: 72, mass: 100 }]);
win.MergeTimerController.reset();
setOwn([{ id: 80, mass: 100 }, { id: 81, mass: 100 }, { id: 82, mass: 100 }, { id: 83, mass: 100 }]); step();
check('first tick after reset arms no timer', !win.playerCellsId[80] || win.playerCellsId[80]._mergeState !== 'counting');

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

/* DUP-12: one merge time for every countdown: the merge rings use the timer's rule and mass */
{
    const i = core.indexOf('        drawMergeProgressRings(ctx, playerCells) {'), body = core.slice(i, core.indexOf('        drawMiscRings() {', i));
    check('merge rings: the duration and mass of the merge timer (they had 30 s + 0.02 s per mass)', i > 0 && body.indexOf('MT.duration(MT.cellMass(cell))') > 0 && body.indexOf('mass * 0.02') < 0);
    const MT = win.MergeTimerController;
    check('merge timer: 29 s + 8/300 s per mass of the size the server sent', Math.abs(MT.duration(MT.cellMass({ size: 10, targetSize: 300 })) - (29 + 8 / 300 * 900)) < 1e-9);
    /* (moved from hudhelpers.js, DUP-16) */
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    check('merge duration: 37 s at mass 300, 29 s at mass 0', near(MT.duration(300), 37) && near(MT.duration(0), 29));
    check('merge mass: targetSize, else the drawn size, else cell.mass', near(MT.cellMass({ size: 100, targetSize: 200, mass: 100 }), 400) && near(MT.cellMass({ size: 100 }), 100) && MT.cellMass({ mass: 70 }) === 70);
}

/* lifecycle: with LMEvents the 100 ms tick runs only while Merge timer is on (it ran and returned
 * at once on every tick while off); a spawn checks again (stored settings load without an event) */
{
    const L = {}, timers = new Set();
    let n = 0;
    const w = { playerCellsId: {}, legendmod: { playerCells: [], indexedCells: {} }, legendmod5: { mergeTimer: false },
        LMEvents: { on(k, f) { (L[k] = L[k] || []).push(f); } } };
    const c = { window: w, performance: { now: () => 0 }, setInterval: () => { const id = ++n; timers.add(id); return id; }, clearInterval: id => { timers.delete(id); }, Number, Math, Object, console };
    vm.createContext(c);
    vm.runInContext(src, c);
    const emit = (k, d) => (L[k] || []).forEach(f => f(d));
    const off0 = timers.size === 0;
    w.legendmod5.mergeTimer = true; emit('settingsChange', { key: 'mergeTimer', value: true });
    const on1 = timers.size === 1 && w.MergeTimerController.isActive();
    emit('settingsChange', { key: 'mergeTimer', value: true }); emit('spawn', {});
    const still1 = timers.size === 1;
    w.legendmod5.mergeTimer = false; emit('settingsChange', { key: 'mergeTimer', value: false });
    const off2 = timers.size === 0 && !w.MergeTimerController.isActive();
    w.legendmod5.mergeTimer = true; emit('spawn', {});
    const spawnOn = timers.size === 1;
    check('merge timer: no tick while off, one interval while on, stopped when turned off, a spawn starts it when the loaded setting is on', off0 && on1 && still1 && off2 && spawnOn, [off0, on1, still1, off2, spawnOn].join());
}

/* QA-01 differential (DUP-12, 49de81f1a): the old rules' outputs, recorded from 49de81f1a^
 * (fixtures/diff-mergetime.json). The merge sound's rule became the one rule; the rings
 * (30 s + 0.02 s per mass) and the timer's stale cell.mass were corrected on purpose. */
{
    const fx = require('./lib/differential').fixture('diff-mergetime.json');
    const MT = win.MergeTimerController;
    const cur = fx.cases.map((c) => MT.duration(MT.cellMass(c.cell)));
    check('differential: merge time = the old merge-sound rule for every recorded cell (' + fx.cases.length + ')', fx.cases.every((c, i) => Math.abs(cur[i] - c.sound) < 1e-9));
    const steady = fx.cases.filter((c) => c.timer !== null && Math.abs(c.cell.mass - Math.pow(c.cell.targetSize || c.cell.size, 2) / 100) < 0.01);
    check('differential: = the old seconds timer where cell.mass matched the server size (' + steady.length + ' cells)', steady.length >= 6 && steady.every((c) => Math.abs(MT.duration(MT.cellMass(c.cell)) - c.timer) < 1e-3));
    const ringDelta = Math.max.apply(null, fx.cases.map((c, i) => Math.abs(cur[i] - c.ring)));
    check('differential: the rings changed on purpose, every recorded cell (up to ' + ringDelta.toFixed(1) + ' s)', fx.cases.every((c, i) => Math.abs(cur[i] - c.ring) > 0.1));
}

console.log(fail ? fail + ' failed' : 'all merge timer checks passed');
process.exit(fail ? 1 : 0);
