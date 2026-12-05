/* Merge timer checks: the real ogario/mergetimer.js (MergeTimerController, the one owner of the merge
 * timing state) in a fake page, fed the way the parsers feed it (onWorldCommit after an accepted
 * world update, onSplitRequest after a split that went out), with its three readers: the merge
 * rings (drawMergeProgressRings, real code), the merge sound (modules/hudhelpers.js trackMerge, real
 * code) and the seconds under the cells (seconds, and the legacy window.playerCellsId projection).
 * The real send paths (main sendAction / Senpa sendSplit, Spect.sendAction) and the call sites of
 * the accepted updates are checked too.
 * node developers/tests/mergetimer.js [mergetimer.js to test instead] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import i18n = require('./lib/i18n-env');
import differential = require('./lib/differential');
import senpaWorld = require('./lib/senpa-world');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const src = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : _lmReadSource(_lmResolvePath('ogario/' + 'mergetimer.js'));
const core = _lmReadSource('ogario/ogario.v4.js');
const spectSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js'));
const hudSrc = _lmReadSource(_lmResolvePath('ogario/modules/' + 'hudhelpers.js'));
let now = 0, fail = 0, intervals = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']'));
    if (!c) fail++;
};
const near = (a: number | null | undefined, b: number): boolean => typeof a === 'number' && Math.abs(a - b) < 1e-6;

interface MtCell {
    id: number;
    size: number;
    targetSize?: number;
    mass?: number;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    isInView?: () => boolean;
    x?: number;
    y?: number;
    targetX?: number;
    targetY?: number;
    removed?: boolean;
    _lmOwner?: MtOwner | null;
    removeCell?: () => void;
    spectator?: number | string;
    stray?: boolean;
}
interface MtOwner {
    ws?: string | undefined;
    serverType?: string;
    _connectSeq?: number;
    _lmLife: number;
    _lmProtoEpoch?: number;
    number?: number;
    connectionGeneration?: number;
    playerCells?: MtCell[];
    indexedCells?: Record<number, MtCell>;
}
interface MtControllerApi {
    start(): void;
    stop(): void;
    reset(): void;
    isActive(): boolean;
    clearCellState(): void;
    cellMass(c: Partial<MtCell>): number;
    duration(m: number): number;
    updateCell(): void;
    onSplitRequest(owner: MtOwner): void;
    onWorldCommit(owner: MtOwner, cells: MtCell[], pop?: boolean): void;
    resetOwner(owner: MtOwner): void;
    forgetCell(c: MtCell): void;
    settingsChanged(): void;
    remaining(c: Partial<MtCell>, at?: number): number | null;
    progress(c: Partial<MtCell>): number | null;
    seconds(c: Partial<MtCell>): number | null;
    armSeq(c: Partial<MtCell>): number;
    kind(c: Partial<MtCell>): string | null;
    [key: string]: unknown;
}
interface LegacyTimerEntry {
    historyMass?: number[];
    _mergeState?: string;
    mergeTime?: number | null;
    _mergeDeadline?: number | null;
    lmOtherScript?: string;
}
interface MergeSoundOwner {
    prevCount: number;
    beep: boolean;
    seq: number;
    beepSeq: number;
    beepReady: boolean;
}
interface MtVmContext extends vm.Context {
    window: MtVmContext;
    legendmod5: { mergeRings: boolean; mergeTimer: boolean; hudMergeSound: boolean };
    defaultmapsettings?: { mergeRings: boolean; mergeTimer: boolean; hudMergeSound: boolean };
    playerCellsId: Record<string | number, LegacyTimerEntry>;
    MergeTimerController: MtControllerApi;
    LMHudHelpers: { _pure: { trackMerge(owner: MergeSoundOwner, cells: MtCell[], n: number): number } };
    legendmod?: MtOwner & { playerCells: MtCell[]; indexedCells: Record<number, MtCell> };
    multiboxPlayerEnabled?: number | null;
    lmReplayClockMs?: ((lm: MtOwner | null | undefined) => number | null) | undefined;
    _lmReplayQuiet?: boolean;
    application?: { flushData(): void; _lmOptionUi?(key: string): void; _lmLoadOptSounds?(): void } | undefined;
    _lmRRW?: (() => void) | undefined;
    /* lib-guard.js window._lmHooks (the internal hooks; mergetimer.js listens to settingApplied) */
    _lmHooks?: { emit(name: string, data: unknown): void; has(name: string): boolean };
}

/* one page: window is the global, as in the browser */
const ctx = {
    console, Math, Number, JSON, Map, Array, String, Date, isFinite, Object, WeakMap,
    performance: { now: () => now },
    setInterval: () => { intervals++; return 1; },
    clearInterval: () => { },
    localStorage: { getItem: () => null, setItem: () => { } },
    document: { body: null, getElementById: () => null, createElement: () => ({ style: {} }) },
    toastr: { info: () => { } }
} as unknown as MtVmContext;
ctx.window = ctx;
ctx.legendmod5 = { mergeRings: true, mergeTimer: false, hudMergeSound: false };
/* the page's settings global: the same object as legendmod5 (settings-theme.js) */
ctx.defaultmapsettings = ctx.legendmod5;
ctx.playerCellsId = {};
vm.createContext(ctx);
i18n(ctx as unknown as Parameters<typeof i18n>[0]);
/* the split reach (boot/runtime-globals.js lmPhysicsRules, real code): the launch envelope of a split piece */
{
    const rg = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js'), i = rg.indexOf('var lmPhysicsRules = {');
    vm.runInContext(rg.slice(i, rg.indexOf('};', i) + 2), ctx);
}
/* the internal hooks of the page (lib-guard.js, real code), defined before mergetimer.js as in the page */
{
    const lg = _lmReadSource('LMexpress/engine/core/boot/lib-guard.js');
    vm.runInContext(lg.slice(lg.indexOf('/* _lmHooks:'), lg.indexOf('/* lmStateCell:')), ctx);
}
vm.runInContext(src, ctx);
vm.runInContext(hudSrc, ctx);
const MT = ctx.MergeTimerController, HP = ctx.LMHudHelpers._pure;
const S = ctx.legendmod5;
const LM: NonNullable<MtVmContext['legendmod']> = (ctx.legendmod = {
    ws: 'wss://live.test', _connectSeq: 1, _lmLife: 1, playerCells: [], indexedCells: {}
});

let nextId = 100;
const sizeOf = (m: number): number => Math.sqrt(m * 100);
const mk = (mass: number, id?: number): MtCell => ({
    id: id === undefined ? nextId++ : id,
    size: sizeOf(mass),
    targetSize: sizeOf(mass),
    isPlayerCell: true,
    isInView: () => true,
    x: 0, y: 0, targetX: 0, targetY: 0
});
const setMass = (c: MtCell, m: number): void => { c.size = c.targetSize = sizeOf(m); };
const unit = (n: number): MtOwner => ({ number: n, connectionGeneration: 1, _lmLife: 1 });
/* an accepted world update of owner; for the main player its cells are the page's own cells */
const commit = (owner: MtOwner, cells: MtCell[], pop?: boolean): void => {
    if (owner === LM) {
        for (const k of Object.keys(LM.indexedCells)) {
            if (!LM.indexedCells[Number(k)].isPlayerCellMulti) delete LM.indexedCells[Number(k)];
        }
        for (const c of cells) LM.indexedCells[c.id] = c;
        LM.playerCells = cells;
    }
    MT.onWorldCommit(owner, cells, pop);
};
const tick = (ms: number): void => { now += ms; };
const d200 = MT.duration(200), d100 = MT.duration(100);

check('no polling: loading starts no interval, start / stop kept and do nothing', intervals === 0 && typeof MT.start === 'function' && typeof MT.stop === 'function' && (MT.start(), MT.stop(), intervals === 0));
check('the API: the old members and the observation / read members', (['reset', 'isActive', 'clearCellState', 'cellMass', 'duration', 'updateCell',
    'onSplitRequest', 'onWorldCommit', 'resetOwner', 'remaining', 'progress', 'seconds', 'armSeq', 'kind'] as const).every((k) => typeof MT[k] === 'function'));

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
    const pEnd = MT.remaining(p)!;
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
    check('virus pop: armed, a pop (not a manual split), each piece by its own mass', MT.kind(v) === 'pop' && pops.every((pc) => MT.kind(pc) === 'pop' && near(MT.remaining(pc), d100)) && near(MT.remaining(v), MT.duration(300)));
    MT.onSplitRequest(LM);
    tick(40);
    for (const pc of pops) setMass(pc, 50);
    const more = pops.map(() => mk(50));
    commit(LM, [v].concat(pops, more));
    check('manual split right after: a split', MT.kind(more[0]) === 'split' && MT.kind(pops[0]) === 'split' && MT.kind(v) === 'pop');

    /* spawn, cells taken over, reappearing: new own cells without a parent's loss arm nothing */
    const lmS: MtOwner = { ws: 'wss://live.test', _connectSeq: 1, _lmLife: 1 };
    commit(lmS, []);
    const a = mk(100);
    commit(lmS, [a]);
    const b = mk(100);
    commit(lmS, [a, b]);
    check('a new own cell without a parent that lost mass (spawn, cells taken over): no timer', MT.remaining(a) === null && MT.remaining(b) === null);
    /* a mass loss alone (feeding a small cell) arms nothing, and its wait ends after 2 updates */
    setMass(a, 50);
    commit(lmS, [a, b]);
    commit(lmS, [a, b]);
    commit(lmS, [a, b]);
    const z = mk(100);
    commit(lmS, [a, b, z]);
    check('a mass loss without a new own cell: no timer, not paired 3 updates later', MT.remaining(a) === null && MT.remaining(z) === null);
}

/* ── the own id (32) before or after the cell record (16) ── */
{
    const lm: MtOwner = { ws: 'wss://live.test', _connectSeq: 3, _lmLife: 1 };
    const p = mk(400);
    commit(lm, [p]);
    tick(40);
    setMass(p, 200);
    commit(lm, [p]); /* 16 first: the new cell is nobody's yet, the parent lost mass */
    check('32 after 16: the loss alone arms nothing yet', MT.remaining(p) === null);
    tick(40);
    const c = mk(200);
    commit(lm, [p, c]); /* 32 came: the cell is own in the next accepted update */
    /* timed at the observed loss (40 ms ago), not at the update that brought the own id (OP-R05 deadline policy) */
    check('32 after 16: the next update with the new own cell arms both (timed at the loss)', near(MT.remaining(p), d200 - 0.04) && near(MT.remaining(c), d200 - 0.04));
    /* 32 first: the id is pending without a cell, the update brings cell and loss together (above) */
}

/* ── OP-R05: split evidence. A new own cell arms only with a parent it can have come from: no
 * heavier than the parent's loss, inside its launch envelope (lmPhysicsRules split reach around
 * the parent's server position before the split), and the set's mass adding up. Requests and
 * virus eats only label the cause. ── */
{
    let gen = 100;
    const own = (): MtOwner => ({ ws: 'wss://live.test', _connectSeq: gen++, _lmLife: 1 });
    /* a cell at a server position (targetX / targetY; the drawn x / y, never read, all at 0, 0) */
    const at = (mass: number, x: number, y: number, id?: number): MtCell => Object.assign(mk(mass, id), { targetX: x, targetY: y, x: 0, y: 0 }); /* (drawn: all still at one place) */
    const none = (...cs: MtCell[]): boolean => cs.every((c) => MT.remaining(c) === null && MT.kind(c) === null);

    /* normal: parent and new piece in one update (32 before 16), the piece inside the envelope */
    {
        const o = own(), p = at(400, 1000, 1000);
        commit(o, [p]);
        tick(40);
        MT.onSplitRequest(o);
        setMass(p, 200);
        const c = at(200, 1700, 1000);
        commit(o, [p, c]);
        check('R05 same-update split: parent and piece armed, a split, 29 + 8/300 * mass from this update', near(MT.remaining(p), d200) && near(MT.remaining(c), d200) && MT.kind(c) === 'split' && MT.armSeq(p) === MT.armSeq(c));
    }
    /* loss before its piece (32 after 16): timed at the observed loss, for every reader */
    {
        const o = own(), p = at(400, 0, 0);
        commit(o, [p]);
        tick(40);
        setMass(p, 200);
        commit(o, [p]);
        const lossAt = now;
        tick(40);
        commit(o, [p]);
        tick(40);
        const c = at(200, 800, 0);
        commit(o, [p, c]);
        check('R05 loss first, piece own 2 updates later: both armed, timed at the loss (not at the confirmation)', near(MT.remaining(c), d200 - (now - lossAt) / 1000) && near(MT.remaining(p), MT.remaining(c)!) && near(MT.progress(c), (now - lossAt) / 1000 / d200) && MT.seconds(c) === Math.ceil(d200 - 0.08));
    }
    /* a double split whose own ids both come late: the parent pending again keeps its mass before the first split */
    {
        const o = own(), p = at(800, 0, 0);
        commit(o, [p]);
        tick(40);
        setMass(p, 400);
        commit(o, [p]);
        tick(40);
        setMass(p, 200);
        commit(o, [p]);
        tick(40);
        const c1 = at(400, 700, 0), c2 = at(200, 0, 700);
        commit(o, [p, c1, c2]);
        check('R05 two losses, then both pieces own: one set (800 = 200 + 400 + 200), timed at the latest loss', near(MT.remaining(c2), d200 - 0.04) && near(MT.remaining(c1), MT.duration(400) - 0.04) && near(MT.remaining(p), d200 - 0.04));
    }
    /* piece before its parent's loss: not delivered by the supported protocols (the parent's new
     * size and the new piece are in the same world update; an own id only adopts a cell that
     * update made), so a new own cell without a loss seen stays unknown, also when a loss follows */
    {
        const o = own(), p = at(400, 0, 0, 7100);
        commit(o, [p]);
        tick(40);
        const c = at(200, 300, 0, 7101);
        commit(o, [p, c]);
        tick(40);
        setMass(p, 200);
        commit(o, [p, c]);
        tick(40);
        commit(o, [p, c]);
        check('R05 piece before the parent\'s loss (unsupported order): unknown, no countdown', none(p, c));
    }
    /* false pairing */
    {
        const o = own(), p = at(100, 0, 0), q = at(500, 2000, 0);
        commit(o, [p, q]);
        tick(40);
        setMass(p, 60); /* an eject: lost more than 1/1.4 */
        const u = at(300, 100, 0);
        commit(o, [p, q, u]); /* a cell taken over next to it */
        check('R05 false pairing: an unrelated new cell heavier than the loss: unknown', none(p, u, q));
        const o2 = own(), p2 = at(400, 0, 0);
        commit(o2, [p2]);
        tick(40);
        setMass(p2, 200);
        const far = at(200, 9000, 0);
        commit(o2, [p2, far]); /* mass fits, but across the map */
        check('R05 false pairing: a new cell of the lost mass outside the launch envelope: unknown', none(p2, far));
        const o3 = own(), p3 = at(400, 0, 0);
        commit(o3, [p3]);
        tick(40);
        setMass(p3, 200);
        commit(o3, [p3]);
        tick(1500); /* the stream stalls */
        const late = at(200, 300, 0);
        commit(o3, [p3, late]);
        check('R05 false pairing: a stale loss (1.5 s old, the next update) pairs with no new cell', none(p3, late));
        /* the parent's cell object reused under another id before the new cell came */
        const o4 = own(), p4 = at(400, 0, 0, 7200), k4 = at(300, 0, 500, 7201);
        commit(o4, [p4, k4]);
        tick(40);
        setMass(p4, 200);
        commit(o4, [p4, k4]);
        tick(40);
        p4.id = 7299;
        setMass(p4, 20); /* (now a small cell: with the old loss its mass would add up) */
        const c4 = at(200, 300, 0, 7202);
        commit(o4, [p4, k4, c4]);
        check('R05 false pairing: a pending parent\'s object reused under another id: unknown', none(p4, c4, k4));
        /* the parent's id given to another cell object */
        const o5 = own(), p5 = at(400, 0, 0, 7300), k5 = at(300, 0, 500, 7301);
        commit(o5, [p5, k5]);
        tick(40);
        setMass(p5, 200);
        commit(o5, [p5, k5]);
        tick(40);
        const r5 = at(200, 0, 0, 7300), c5 = at(200, 300, 0, 7302);
        commit(o5, [r5, k5, c5]);
        check('R05 false pairing: a pending parent\'s id now another cell: unknown', none(r5, c5, k5));
    }
    /* several parents at once */
    {
        const o = own(), a = at(400, 0, 0), b = at(800, 10000, 0);
        commit(o, [a, b]);
        tick(40);
        MT.onSplitRequest(o);
        MT.onSplitRequest(o);
        setMass(a, 200);
        setMass(b, 400);
        const ca = at(200, 500, 0), cb = at(400, 10000, 600);
        commit(o, [a, b, ca, cb]);
        check('R05 two parents split at once (one request): each set armed by its own mass, one split number', near(MT.remaining(ca), d200) && near(MT.remaining(b), MT.duration(400)) && near(MT.remaining(cb), MT.duration(400)) &&
            MT.kind(a) === 'split' && MT.kind(cb) === 'split' && MT.armSeq(a) === MT.armSeq(cb));
        tick(40);
        setMass(a, 100);
        const ca2 = at(100, 0, 400);
        commit(o, [a, b, ca, cb, ca2]);
        check('  one request armed both sets: the second request is left for the next split', MT.kind(ca2) === 'split');
        const o2 = own(), x = at(400, 0, 0), y = at(400, 10000, 0);
        commit(o2, [x, y]);
        tick(40);
        setMass(x, 200);
        setMass(y, 200);
        const cx = at(200, 400, 0), cy = at(200, 10000, 400), big = at(150, 10300, 0);
        commit(o2, [x, y, cx, cy, big]);
        check('R05 two parents, one with an unrelated cell in its set: the clean set armed, the other unknown', near(MT.remaining(cx), d200) && near(MT.remaining(x), d200) && none(y, cy, big));
        const o3 = own(), m = at(400, 0, 0), n = at(400, 300, 0);
        commit(o3, [m, n]);
        tick(40);
        setMass(m, 200);
        setMass(n, 200);
        const c1 = at(200, 0, 300), c2 = at(200, 300, 300), extra = at(200, 150, 150);
        commit(o3, [m, n, c1, c2, extra]);
        check('R05 ambiguous: two parents close together and one new cell too many: all of them unknown', none(m, n, c1, c2, extra));
        const o4 = own(), h = at(400, 0, 0), i4 = at(800, 300, 0);
        commit(o4, [h, i4]);
        tick(40);
        setMass(h, 200);
        setMass(i4, 400);
        const h1 = at(300, 0, 300), h2 = at(300, 300, 300);
        commit(o4, [h, i4, h1, h2]); /* the sum fits, each piece heavier than the smaller loss */
        check('R05 pieces that add up only together (each heavier than one parent\'s loss): unknown', none(h, i4, h1, h2));
    }
    /* a merge and a split in one update */
    {
        const o = own(), a = at(400, 0, 0), b = at(100, 3000, 0), c = at(300, 3100, 0);
        commit(o, [a, b, c]);
        tick(40);
        setMass(a, 200);
        setMass(c, 400);
        const d = at(200, 500, 0);
        commit(o, [a, c, d]); /* b merged into c, a split */
        check('R05 a merge elsewhere and a split at once: the split set armed, the merged cell unknown', near(MT.remaining(a), d200) && near(MT.remaining(d), d200) && none(c, b));
        const o2 = own(), e = at(400, 0, 0), f = at(100, 100, 0);
        commit(o2, [e, f]);
        tick(40);
        setMass(e, 300);
        const g = at(200, 500, 0);
        commit(o2, [e, g]); /* f merged into e as it split: e kept more than 1/1.4 */
        check('  a merge into the splitting parent hides its loss: unknown (no parent seen)', none(e, g, f));
    }
    /* virus pops */
    {
        const o = own(), v = at(400, 0, 0), small: MtCell[] = [];
        for (let i = 0; i < 12; i++) small.push(at(40, 20000 + i * 300, 0));
        commit(o, [v].concat(small));
        tick(40);
        setMass(v, 125); /* 400 + a virus of 100 = 4 x 125 */
        const pieces = [at(125, 400, 0), at(125, -400, 0), at(125, 0, 400)]; /* 16 cells: 3 pieces only */
        commit(o, [v].concat(small, pieces), true);
        check('R05 pop limited by the cell count (ate a virus: the set gains its mass): a pop, the other cells unknown', MT.kind(v) === 'pop' && pieces.every((x) => MT.kind(x) === 'pop' && near(MT.remaining(x), MT.duration(125))) && none(...small));
        const o1 = own(), v1 = at(400, 0, 0);
        commit(o1, [v1]);
        tick(40);
        setMass(v1, 125);
        const ps1 = [at(125, 400, 0), at(125, -400, 0), at(125, 0, 400)];
        commit(o1, [v1].concat(ps1), false);
        check('  the same gain without a virus eaten: more than the tolerance, unknown', none(v1, ...ps1));
        const o2 = own(), w = at(1000, 0, 0);
        commit(o2, [w]);
        tick(40);
        setMass(w, 300);
        const ps = [100, 100, 100, 100, 100, 100, 100].map((m, i) => at(m, 300 * Math.cos(i), 300 * Math.sin(i)));
        commit(o2, [w].concat(ps.slice(0, 3)), true); /* part of the pop own in this update */
        tick(40);
        commit(o2, [w].concat(ps), false);
        check('R05 a pop seen in parts (3 pieces, then 4): the set never adds up in one update, unknown', none(w, ...ps));
    }
    /* split requests: label only, one taken per arm, kept when nothing armed */
    {
        const o = own(), p = at(400, 0, 0);
        commit(o, [p]);
        MT.onSplitRequest(o);
        tick(40);
        const u = at(200, 200, 0);
        commit(o, [p, u]); /* a new cell, no loss */
        check('R05 a request and a new cell without a loss: unknown (a request proves no split)', none(p, u));
        tick(40);
        setMass(p, 200);
        const c = at(200, 300, 0);
        commit(o, [p, u, c]);
        check('  the request was not taken by the unarmed update: the split after it is a split', MT.kind(c) === 'split' && MT.kind(p) === 'split' && MT.remaining(u) === null);
        const o2 = own(), q = at(800, 0, 0);
        commit(o2, [q]);
        MT.onSplitRequest(o2);
        MT.onSplitRequest(o2);
        tick(40);
        setMass(q, 400);
        const q1 = at(400, 300, 0);
        commit(o2, [q, q1]);
        tick(40);
        setMass(q, 200);
        setMass(q1, 200);
        const q2 = at(200, 0, 300), q3 = at(200, 300, 300);
        commit(o2, [q, q1, q2, q3]);
        tick(40);
        setMass(q2, 100);
        const q4 = at(100, 0, 500);
        commit(o2, [q, q1, q2, q3, q4]);
        check('R05 a double split (2 requests, 2 updates): both splits; a third split without a request: unknown', MT.kind(q1) === 'split' && MT.kind(q3) === 'split' && MT.kind(q4) === 'unknown');
        const o3 = own(), s = at(400, 0, 0);
        commit(o3, [s]);
        MT.onSplitRequest(o3);
        tick(2500);
        setMass(s, 200);
        const s1 = at(200, 300, 0);
        commit(o3, [s, s1]);
        check('R05 an expired request (sent, the split never came): the next split is unknown', MT.kind(s1) === 'unknown');
    }
    /* ownership */
    {
        const o = own(), p = at(400, 0, 0);
        commit(o, [p]);
        tick(40);
        setMass(p, 200);
        commit(o, [p]); /* its piece never became own (no 32) */
        tick(40);
        commit(o, [p]);
        tick(40);
        commit(o, [p]);
        tick(40);
        const late = at(200, 300, 0);
        commit(o, [p, late]);
        check('R05 a piece whose ownership never came: the parent stays unknown, a cell own later is no split', none(p, late));
        /* a cell moves from P2 to P3 while P3 has an unrelated loss of that mass, far from it */
        const p2 = unit(2), p3 = unit(3);
        p2.connectionGeneration = p3.connectionGeneration = gen++;
        const t2 = at(200, 8000, 0), k2 = at(300, 8000, 500), b3 = at(400, 0, 0);
        commit(p2, [t2, k2]);
        commit(p3, [b3]);
        tick(40);
        setMass(b3, 200);
        commit(p2, [k2]);
        commit(p3, [b3, t2]);
        check('R05 owner switch: the cell taken over is no split piece of the new owner, the old owner arms nothing', none(t2, k2, b3));
    }
    /* replay: a pending loss does not survive a seek back */
    {
        let rpT = 5000;
        ctx.lmReplayClockMs = (lm) => lm && lm.ws!.indexOf('imsolo.pro.replay') !== -1 ? rpT : null;
        const R: MtOwner = { ws: 'wss://imsolo.pro.replay/r05', _connectSeq: gen++, _lmLife: 1 };
        const p = at(400, 0, 0);
        commit(R, [p]);
        rpT += 40;
        setMass(p, 200);
        commit(R, [p]);
        rpT = 1000;
        commit(R, [p]); /* seek back */
        rpT = 1040;
        const c = at(200, 300, 0);
        commit(R, [p, c]);
        check('R05 replay seek back: the pending loss is gone, the new cell after it is unknown', none(p, c));
        delete ctx.lmReplayClockMs;
    }
    /* P1-P6 apart: the same ids and positions on every owner, each owner's evidence its own */
    {
        const os = [1, 2, 3, 4, 5, 6].map((i) => { const u = unit(i); u.connectionGeneration = gen++; return u; });
        const par = os.map(() => at(400, 0, 0, 1));
        os.forEach((o, i) => commit(o, [par[i]]));
        tick(40);
        setMass(par[0], 200);
        commit(os[0], [par[0]]); /* P1: loss, its piece not own yet */
        const p2c = at(200, 300, 0, 2);
        commit(os[1], [par[1], p2c]); /* P2: the same id and place, no loss */
        setMass(par[2], 200);
        const p3c = at(200, 300, 0, 2);
        commit(os[2], [par[2], p3c]); /* P3: a split */
        setMass(par[3], 200);
        const p4c = at(900, 300, 0, 2);
        commit(os[3], [par[3], p4c]); /* P4: no fit */
        commit(os[4], [par[4]]);
        commit(os[5], [par[5]]);
        check('R05 P1-P6: P3 armed; P1 pending, P2 a new cell without its own loss, P4 no fit: unknown', near(MT.remaining(p3c), d200) && none(par[0], p2c, par[1], par[3], p4c, par[4], par[5]));
        tick(40);
        const p1c = at(200, 300, 0, 2);
        commit(os[0], [par[0], p1c]);
        check('  P1\'s piece own now: P1 armed at its loss; P2 and P3 unchanged', near(MT.remaining(p1c), d200 - 0.04) && none(p2c) && near(MT.remaining(p3c), d200 - 0.04));
    }
}

/* ── several owners at once: P1 and units P2-P6, apart; ids repeat across them ── */
{
    const owners: MtOwner[] = [LM, unit(2), unit(3), unit(4), unit(5), unit(6)];
    const cells: MtCell[][] = owners.map(() => [mk(400, 1)]);
    cells[3].push(mk(200, 2)); /* P4: two pieces from before (unknown) */
    owners.forEach((o, i) => commit(o, cells[i]));
    tick(40);
    for (const i of [0, 2, 5]) { setMass(cells[i][0], 200); cells[i].push(mk(200, 2)); }
    MT.onSplitRequest(owners[2]);
    owners.forEach((o, i) => commit(o, cells[i]));
    const armed = (i: number): boolean => MT.remaining(cells[i][0]) !== null && MT.remaining(cells[i][1]) !== null;
    check('P1, P3 and P6 split at once: each armed; P2 and P5 with one cell, P4 from before: none', armed(0) && armed(2) && armed(5) && MT.remaining(cells[1][0]) === null && MT.remaining(cells[4][0]) === null && MT.remaining(cells[3][1]) === null);
    check('  the cause is per owner (only P3 sent a split)', MT.kind(cells[2][0]) === 'split' && MT.kind(cells[0][0]) === 'unknown');
    const before = owners.map((_o, i) => MT.remaining(cells[i][0]));
    ctx.multiboxPlayerEnabled = 3;
    const swapped = owners.map((_o, i) => MT.remaining(cells[i][0]));
    ctx.multiboxPlayerEnabled = 6;
    check('focus swap (P3, then P6): no timer changes', before.join() === swapped.join() && before.join() === owners.map((_o, i) => MT.remaining(cells[i][0])).join());
    /* P3 dies and lives again: only P3 starts again; its first update of the new life is no split
     * even when it would look like one against the old life's cells */
    owners[2]._lmLife++;
    setMass(cells[2][0], 100);
    const n3 = [cells[2][0], cells[2][1], mk(100, 3)];
    commit(owners[2], n3);
    check('P3 new life: P3 starts unknown (no split against the old life), P1 and P6 keep theirs', n3.every((c) => MT.remaining(c) === null) && armed(0) && armed(5));
    /* P2 reconnects (new connection generation): its first update is no split against the old one */
    owners[1].connectionGeneration!++;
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
    const lm: MtOwner = { ws: 'wss://live.test', _connectSeq: 4, _lmLife: 1 };
    const p = mk(400, 7000);
    commit(lm, [p]);
    tick(40);
    setMass(p, 200);
    const c = mk(200, 7001);
    commit(lm, [p, c]);
    const enemy = { id: 7001, size: 50, targetSize: 50 };
    check('another cell object with an armed id: unknown', MT.remaining(enemy) === null && MT.remaining(c) !== null);
    tick(40);
    const c2 = mk(200, 7001); /* the id given again to a new cell in one update */
    commit(lm, [p, c2]);
    check('same id, new cell in one update: the old record goes, the new cell alone is no split', MT.remaining(c) === null && MT.remaining(c2) === null);
    tick(40);
    setMass(p, 100);
    const c2b = mk(100, 7001); /* again, now with the parent's loss: a new split piece under the old id */
    commit(lm, [p, c2b]);
    check('same id, new cell + a parent that lost mass: the new cell is a split piece', MT.remaining(c2b) !== null && MT.remaining(c2) === null);
    tick(40);
    setMass(p, 50);
    const c3 = mk(50, 7002);
    commit(lm, [p, c2b, c3]);
    const armedNow = MT.remaining(c3) !== null;
    c3.id = 7999; /* the armed cell object taken from the pool for another cell, before the next update */
    check('an armed cell object reused under another id: unknown at once', armedNow && MT.remaining(c3) === null && MT.seconds(c3) === null);
    /* a cell another owner took over and split again: dropping the first owner leaves the second's record */
    const lmB: MtOwner = { ws: 'wss://live.test', _connectSeq: 4, _lmLife: 2 };
    commit(lmB, [c2b]);
    tick(40);
    setMass(c2b, 50);
    const b2 = mk(50, 7003);
    commit(lmB, [c2b, b2]);
    MT.resetOwner(lm);
    check('resetOwner of the first owner keeps the record the second owner armed', near(MT.remaining(c2b), MT.duration(50)) && MT.remaining(p) === null);
}

/* ── settings: nothing observed while every merge feature is off; turned on mid-life ── */
{
    const lm: MtOwner = { ws: 'wss://live.test', _connectSeq: 5, _lmLife: 1 };
    const p = mk(400);
    commit(lm, [p]);
    tick(40);
    setMass(p, 200);
    const c = mk(200);
    commit(lm, [p, c]);
    const wasArmed = MT.remaining(c) !== null;
    S.mergeRings = false;
    S.mergeTimer = false;
    S.hudMergeSound = false;
    commit(lm, [p, c]);
    check('all merge features off: the state is dropped', wasArmed && MT.remaining(c) === null);
    const ids = Object.keys(ctx.playerCellsId).length;
    const o: MtOwner = { ws: 'wss://live.test', _connectSeq: 6, _lmLife: 1 };
    const a = mk(400);
    commit(o, [a]);
    MT.onSplitRequest(o);
    tick(40);
    setMass(a, 200);
    const b = mk(200);
    commit(o, [a, b]);
    check('  and a split then is not observed (no state, no table entry)', MT.remaining(a) === null && MT.remaining(b) === null && Object.keys(ctx.playerCellsId).length === ids);
    S.hudMergeSound = true; /* turned on mid-life, with two pieces */
    commit(o, [a, b]);
    check('turned on mid-life: the pieces are unknown (no countdown from now)', MT.remaining(a) === null);
    tick(40);
    setMass(a, 100);
    const a2 = mk(100);
    commit(o, [a, b, a2]);
    check('  the next split counts', near(MT.remaining(a2), d100) && MT.remaining(b) === null);
    S.hudMergeSound = false;
    S.mergeRings = true;
}

/* ── replay: the recording's time; pause, seek, no time ── */
{
    let rpT: number | null = 5000;
    ctx.lmReplayClockMs = (lm) => lm && lm.ws!.indexOf('imsolo.pro.replay') !== -1 ? rpT : null;
    const R: MtOwner = { ws: 'wss://imsolo.pro.replay/1', _connectSeq: 9, _lmLife: 1 };
    const p = mk(400);
    commit(R, [p]);
    rpT += 40;
    setMass(p, 200);
    const c = mk(200);
    commit(R, [p, c]);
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
    rpT = 1000;
    ctx._lmReplayQuiet = true;
    const p2 = mk(400);
    commit(R, [p2]);
    check('  seek back (time goes back): the old state is gone', MT.remaining(c) === null);
    rpT = 1040;
    setMass(p2, 200);
    const c2 = mk(200);
    commit(R, [p2, c2]);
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
    const priv: MtOwner = { ws: 'ws://127.0.0.1:1', serverType: 'private', _connectSeq: 1, _lmLife: 1 };
    const prac: MtOwner = { ws: 'practice', serverType: 'private', _connectSeq: 1, _lmLife: 1 };
    const res = [priv, prac].map((o) => {
        const p = mk(400);
        commit(o, [p]);
        tick(1);
        MT.onSplitRequest(o);
        setMass(p, 200);
        const c = mk(200);
        commit(o, [p, c]);
        return MT.kind(c) + ' ' + MT.remaining(c)!.toFixed(3);
    });
    check('private server and Practice: armed alike', res[0] === res[1] && res[0] === 'split ' + d200.toFixed(3), res.join());
}

/* ── the three readers at one moment: rings, sound, seconds; the renderer writes nothing ── */
const ringBody = (() => {
    const i = core.indexOf('        drawMergeProgressRings(ctx, playerCells) {');
    return i < 0 ? '' : core.slice(i, core.indexOf('        drawMiscRings() {', i));
})();
{
    const R = vm.runInContext('({' + ringBody + ' _elMapPointA: { x: 0, y: 0 }, getLegendWorldAttachedRenderPoint(x, y, o) { o.x = x; o.y = y; return o; } })', ctx) as {
        drawMergeProgressRings(g: unknown, cells: MtCell[]): void;
    };
    const arcs: Array<{ r: number; p: number; col?: string }> = [];
    const g = {
        strokeStyle: '',
        save() { },
        restore() { },
        beginPath() { },
        arc(_x: number, _y: number, r: number, s: number, e: number) { arcs.push({ r, p: (e - s) / (2 * Math.PI) }); },
        stroke() { arcs[arcs.length - 1].col = this.strokeStyle; }
    };
    const p = mk(400);
    commit(LM, [p]);
    const owner: MergeSoundOwner = { prevCount: 0, beep: false, seq: -1, beepSeq: 0, beepReady: false };
    HP.trackMerge(owner, [p], 1); /* the sound's first look: before the split */
    tick(40);
    setMass(p, 200);
    const c = mk(200);
    commit(LM, [p, c]);
    const end = now + d200 * 1000;
    HP.trackMerge(owner, [p, c], 2);
    check('the sound: a newly armed split sets its beep once', owner.beep && owner.beepSeq === MT.armSeq(c) && owner.beepSeq > 0);
    const at = (t: number) => {
        now = t;
        arcs.length = 0;
        const snap = JSON.stringify([p, c]), keys = Object.keys(p).join() + Object.keys(c).join();
        R.drawMergeProgressRings(g, [p, c]);
        const wrote = JSON.stringify([p, c]) !== snap || Object.keys(p).join() + Object.keys(c).join() !== keys;
        return { arcs: arcs.slice(), ready: HP.trackMerge(owner, [p, c], 2), sec: [MT.seconds(p), MT.seconds(c)], rem: MT.remaining(p), prog: MT.progress(c), wrote };
    };
    const mid = at(end - (d200 * 1000) / 2), late = at(end - 1), done = at(end);
    check('rings: one ring per piece at the shared progress (radius size + 6)', mid.arcs.length === 2 && near(mid.arcs[0].p, mid.prog!) && near(mid.arcs[0].r, p.size + 6) && mid.arcs[0].col === '#ff3333');
    check('half way: ring red, sound not ready, seconds = ceil(remaining)', mid.ready === 0 && mid.sec[0] === Math.ceil(mid.rem!) && mid.sec[1] === mid.sec[0]);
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
    /* AF4: drawMerge handles missing CellTimerTrigger without throwing when anti.js is absent */
    const coreNorm = core.replace(/\r\n/g, '\n');
    const dmStart = coreNorm.indexOf('this.drawMerge = function (context) {');
    const dmEnd = coreNorm.indexOf('\n        };', coreNorm.indexOf('drawTxt', dmStart));
    const drawMergeSrc = dmStart >= 0 && dmEnd > dmStart ? coreNorm.slice(dmStart, dmEnd + 11) : '';
    const dmDrawn: Array<[number, number, number]> = [];
    const dmCtx: vm.Context & {
        window?: unknown;
        Cell?: new () => { drawMerge(ctx: { drawImage(img: { t: number }, x: number, y: number, w: number, h: number): void }): void };
    } = {
        ExternalScripts: true,
        defaultmapsettings: { mergeTimer: true },
        defaultSettings: { massColor: '#fff', massFontFamily: 'Ubuntu', massFontWeight: 'bold', massStrokeColor: '#000' },
        playerCellsId: {},
        MergeTimerController: { seconds: () => 12 },
        drawRender: { scale: 1, _glSkinFrame: 1 }
    };
    dmCtx.window = dmCtx;
    vm.runInNewContext('function Cell() { this.mergeCanvas = { setDrawing() {}, setFontSize() {}, setScale() {}, setTxt(v) { this.t = v; }, drawTxt(v) { return { width: 20, height: 10, t: v }; } }; this.size = 100; this.id = 7; this.mass = 250; this.x = 0; this.y = 0; this.margin = 10; this.isPlayerCell = true; this.isVirus = false; this.redrawMerge = true; this.strokeMass = false; this.massStrokeSize = 1; this.massSize = 12; this.scale = 1; ' + drawMergeSrc + ' }\nwindow.Cell = Cell;', dmCtx);
    const dc = new dmCtx.Cell!();
    dc.drawMerge({ drawImage(img, _x, _y, w, h) { dmDrawn.push([img.t, w, h]); } });
    check('AF4: drawMerge skips missing CellTimerTrigger cleanly without ReferenceError', drawMergeSrc.length > 50 && dmDrawn.length === 1 && dmDrawn[0][0] === 12);
}

/* ── the legacy projection (window.playerCellsId) while the seconds timer is on ── */
{
    S.mergeTimer = true;
    LM._lmLife++;
    const unitCell: MtCell = { id: 900001, size: 173, mass: 300, isPlayerCell: true, isPlayerCellMulti: true };
    LM.indexedCells[unitCell.id] = unitCell;
    ctx.playerCellsId[unitCell.id] = { historyMass: [300] };
    const p = mk(400);
    commit(LM, [p]);
    tick(40);
    setMass(p, 200);
    const c = mk(200);
    commit(LM, [p, c]);
    const e = ctx.playerCellsId[c.id];
    check('projection: counting, mergeTime = seconds, deadline in the timer\'s time', e && e._mergeState === 'counting' && e.mergeTime === MT.seconds(c) && near(e._mergeDeadline, now + d200 * 1000) && MT.isActive());
    let maxSeen = 0, id = 50000;
    for (let life = 0; life < 30; life++) {
        LM._lmLife++;
        let cells = [mk(400, id++)];
        commit(LM, cells);
        tick(40);
        for (let s = 0; s < 4; s++) {
            cells.forEach((x) => setMass(x, MT.cellMass(x) / 2));
            cells = cells.flatMap((x) => [x, mk(MT.cellMass(x), id++)]);
            commit(LM, cells);
            tick(40);
            maxSeen = Math.max(maxSeen, Object.keys(ctx.playerCellsId).length);
        }
        if (life === 0) check('16 split pieces of a life are all counting', cells.length === 16 && cells.every((x) => ctx.playerCellsId[x.id] && ctx.playerCellsId[x.id]._mergeState === 'counting'));
        commit(LM, []);
    }
    check('table never holds more than the live cells (max ' + maxSeen + ')', maxSeen <= 17);
    check('after 30 lives only the multibox unit cell is left', Object.keys(ctx.playerCellsId).length === 1 && !!ctx.playerCellsId[unitCell.id]);
    /* the core's lifecycle lines call reset: a dead cell's entry goes, the unit's stays. The main
     * player's death (app-life-events.js), closed socket (ws-client.js), flush (ClearAll, respawn,
     * connection change: world-session.js flushCellsData), ClearOwned (packet-dispatcher.js 20)
     * and replay world reset (replay-runtime.js lmReplayResetWorld) */
    const lines = (core.match(/if\s*\([^)]*MergeTimerController\.reset\b[^)]*\)\s*(?:window\.)?MergeTimerController\.reset\(\);/g) || []).map((l) => l.replace(/\s+/g, ' ').trim());
    const resetFiles = ['core/app/app-life-events.js', 'core/world/ws-lifecycle.js', 'core/world/world-session.js', 'core/world/packet-dispatcher.js', 'core/replay/replay-runtime.js'];
    const resetIn = resetFiles.filter((f) => _lmReadSource('LMexpress/engine/' + f).split(/\r?\n/).some((l) => /MergeTimerController\.reset\(\)/.test(l)));
    check('death, close, flush, ClearOwned and replay reset each reset the merge timer (' + lines.length + ' lines)', lines.length === 5 && resetIn.length === 5, resetIn.join());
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
    /* the Garix / Sigmally and the agar.io parsers: #80 C1 slices of world-cell-updates.js */
    const wu = _lmReadSource('LMexpress/engine/core/world/private-world-updates.js') + '\n' + _lmReadSource('LMexpress/engine/core/world/agar-world-updates.js');
    const sites = wu.split(/\r?\n/).map((l, i, a) => /onWorldCommit\(/.test(l) ? (/if\s*\(window\.MergeTimerController\)\s*$/.test(a[i - 1]) ? a[i - 2] : a[i - 1]) : null).filter((x): x is string => x !== null);
    check('main: the 3 parsers commit right after an accepted update (_lmLastWorldUpdate), never elsewhere', sites.length === 3 && sites.every((l) => /this\._lmLastWorldUpdate = Date\.now\(\)/.test(l)));
    check('virus pop evidence: an own cell eating a virus in the eat records (main: this update\'s own id set; Spect: its own cell)',
        /if \(victimID\.isVirus && eaterID && this\._playerCellIDSet && this\._playerCellIDSet\.has\(eaterRawID\)\)\s+_lmMtPop = true;/.test(wu) &&
        /if \(victimCell && victimCell\.isVirus && eaterCell && eaterCell\._lmOwner === this\)\s+mtPop = true;/.test(spectSrc));
    check('main: the standard parser commits before the death check', /onWorldCommit\(this, this\.playerCells, _lmMtPop\);[^\n]*\n\s*this\._lmOwnDeathCheck\(\);/.test(wu));
    const u0 = spectSrc.indexOf('    updateCells(view, offset) {'), u1 = spectSrc.indexOf('\n    }\n', u0) > 0 ? spectSrc.indexOf('\n    }\n', u0) : spectSrc.indexOf('\n    }\r\n', u0);
    /* spect.js is type checked: a JSDoc cast of a name, /** @type {T} why *\/ (a.b), reads as a.b */
    const up = spectSrc.slice(u0, u1).replace(/\/\*\* @type \{[^}]*\}[^*]*\*\/\s*\(([\w.]+)\)/g, '$1');
    /* OP-R11: between the commit and the return only the known profiling statement (the role
     * timing of the apply, clientProfiler.net.apply) may stand, nothing else (the real handler
     * runs below: one commit after the whole apply, none for a refused update) */
    check('Spect.updateCells: commits once, right before its only return true (an accepted update; only the profiler\'s apply timing between)', (up.match(/onWorldCommit\(/g) || []).length === 1 && (up.match(/return true/g) || []).length === 1 &&
        /onWorldCommit\(this, this\.getOwnPlayerCells\(\), mtPop\);[ \t]*\r?\n(?:[ \t]*if \(tApply >= 0\)\s*window\.clientProfiler\.net\.apply\(this, tApply\);[ \t]*\r?\n)?[ \t]*return true;/.test(up) && (spectSrc.match(/onWorldCommit\(/g) || []).length === 1);

    /* OP-R11 / OP-R04: the real multibox unit packet handler (spect.js updateCells, handleMessage)
     * and own-cell lifecycle with the real cell class (as cellindex.js loads them) and the real
     * controller, its onWorldCommit spied: a whole update commits once, after it is applied; a
     * refused one never; the profiler's apply timing on or off changes nothing */
    {
        interface SpectProtoObj extends MtOwner {
            updateCells(buf: Buffer, off: number): boolean;
            handleMessage(d: DataView): void;
            getOwnPlayerCells(): MtCell[];
            resetConnectionState(): void;
            flushCellsData(): void;
            sendCursor(): void;
            _lmFeedOk(): boolean;
            _lmCellOf: (...args: unknown[]) => unknown;
            _lmOwnDrop(c: MtCell): void;
        }
        interface UnitHarnessCtx extends vm.Context {
            window: UnitHarnessCtx;
            LM: { indexedCells: Record<number, MtCell> };
            Spect: { prototype: SpectProtoObj };
            MergeTimerController: MtControllerApi;
            lmUnitCellId(id: number, n: number): number;
            clientProfiler?: { netOn: boolean; net: { stage(): void; apply(o: unknown): void } } | undefined;
            legendmod5: { mergeRings: boolean; mergeTimer: boolean; hudMergeSound: boolean };
            playerCellsId: Record<string | number, LegacyTimerEntry>;
            C: new (id: number, x: number, y: number, size: number, col: string, f: boolean, v: boolean, p: boolean, p2: boolean, e: boolean) => MtCell;
            pool: MtCell[];
            getPooledCell(id: number, x: number, y: number, size: number, col: string, f: boolean, v: boolean, p: boolean, p2: boolean, e: boolean): MtCell;
        }
        const lf = (s: string): string => s.replace(/\r\n/g, '\n');
        const csrc = lf(core);
        const cut = (from: string, to: string, plus?: boolean): string => {
            const a = csrc.indexOf(from), b = csrc.indexOf(to, a + 1);
            if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + (a < 0 ? from : to));
            return csrc.slice(a, b + (plus ? to.length : 0));
        };
        let hnow = 1000;
        const g = { console: { log() { }, warn() { }, error: console.error }, Date, Math, JSON, Buffer, performance: { now: () => hnow } } as unknown as UnitHarnessCtx;
        g.window = g;
        vm.createContext(g);
        vm.runInContext([
            cut('var LM_UNIT_ID_STEP = ', 'var _lmMbGridTime = -1;'),
            cut('var _lmSrcObs = new Map();', 'var LM_MB_RING_MIN_SCREEN_PX'),
            'var _DEATH_SLOWMO_ANIM = 600;',
            'var defaultmapsettings = { virusesRange: true, animation: 120, shortMass: false, virMassShots: false };',
            'var defaultSettings = { foodColor: "#5000ff" };',
            'var application = { mbSlots: [], selectedOldProfile: 0 }, profiles = [];',
            'function lmMultiboxPositionTwin() { return null; }',
            cut('    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true),
            'window.legendmod1 = ogarbasicassembly;',
            'window.lmCellIdx = typeof lmIdxOf === "function" ? { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter } : undefined;',
            'this.C = ogarbasicassembly; this.pool = ogarCellPool; this.getPooledCell = getPooledCell;',
            'var LM = { cells: [], food: [], viruses: [], foodMulti: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], time: 0,',
            cut('        sortCells() {', '        calculatePlayerMassAndPosition() {'),
            '};',
            'window.legendmod = LM; var legendmod = LM; this.LM = LM;'
        ].join('\n'), g);
        /* the core's world update walk: Spect.updateCells walks with it */
        Object.assign(g.LM, vm.runInContext(differential.worldWalk(csrc), g) as object);
        /* the byte readers spect.js calls (protocols/opcode-readers.js, ARCH-A13) */
        vm.runInContext(sourcePaths.readOpcodeReaders(), g);
        /* lib-guard.js's writers spect.js calls (lmSetFreeSpectate: flushCellsData ends free spectate) */
        vm.runInContext(sourcePaths.readStateTable(), g);
        vm.runInContext(lf(spectSrc) + '\nthis.Spect = Spect;', g);
        /* the split reach (lmPhysicsRules, real code) the controller's split sets are checked against
         * (OP-R05: a new piece inside its parent's launch envelope) */
        {
            const rg = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js'), i = rg.indexOf('var lmPhysicsRules = {');
            vm.runInContext(rg.slice(i, rg.indexOf('};', i) + 2), g);
        }
        g.legendmod5 = { mergeRings: true, mergeTimer: false, hudMergeSound: false };
        g.playerCellsId = {};
        vm.runInContext(src, g);
        const M = g.MergeTimerController, L = g.LM;
        /* the unit packet body: eats, records (id, x, y, size, flags), 0, removes (cellindex.js) */
        const packet = (eats: Array<[number, number]>, cells: Array<{ id: number; x: number; y: number; size: number; virus?: boolean }>, removes: number[]): Buffer => {
            const b = Buffer.alloc(4 + eats.length * 8 + cells.length * 16 + 4 + 2 + removes.length * 4);
            let o = 0;
            b.writeUInt16LE(eats.length, o); o += 2;
            for (const [a, v] of eats) { b.writeUInt32LE(a, o); b.writeUInt32LE(v, o + 4); o += 8; }
            for (const c of cells) {
                b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.size, o + 12); o += 14;
                b.writeUInt8(c.virus ? 1 : 0, o++);
            }
            b.writeUInt32LE(0, o); o += 4;
            b.writeUInt16LE(removes.length, o); o += 2;
            for (const id of removes) { b.writeUInt32LE(id, o); o += 4; }
            return b.slice(0, o);
        };
        const mkU = (n: number): SpectProtoObj => {
            const u = Object.create(g.Spect.prototype) as SpectProtoObj;
            Object.assign(u, { number: n, player: true, integrity: true, foodCalibrated: true, nick: 'U' + n, time: 0, connectionGeneration: 70 + n });
            u.resetConnectionState();
            u.sendCursor = function () { };
            u._lmFeedOk = function () { return true; };
            return u;
        };
        const op = (sp: SpectProtoObj, code: number, id?: number): void => {
            const d = new DataView(new ArrayBuffer(id === undefined ? 1 : 5));
            d.setUint8(0, code);
            if (id !== undefined) d.setUint32(1, id, true);
            sp.handleMessage(d);
        };
        const cellOf = (sp: SpectProtoObj, id: number): MtCell => L.indexedCells[g.lmUnitCellId(id, sp.number!)];
        /* the spy: each commit with the state of the world at that moment */
        const log: Array<{ o: MtOwner; cells: MtCell[]; pop?: boolean | undefined; at: { added?: boolean; removed?: boolean } | null }> = [];
        let probe: () => { added?: boolean; removed?: boolean } | null = () => null;
        const realCommit = M.onWorldCommit;
        M.onWorldCommit = function (this: unknown, o: MtOwner, cells: MtCell[], pop?: boolean) {
            log.push({ o, cells, pop, at: probe() });
            return realCommit.apply(this, arguments as unknown as [MtOwner, MtCell[], boolean?]);
        };
        const upd = (sp: SpectProtoObj, eats: Array<[number, number]>, recs: Array<{ id: number; x: number; y: number; size: number; virus?: boolean }>, removes: number[]): boolean =>
            sp.updateCells(packet(eats, recs, removes), 0);
        const unknownG = (c: MtCell): boolean => M.remaining(c) === null && M.progress(c) === null && M.seconds(c) === null && M.armSeq(c) === 0 && M.kind(c) === null;
        let rid = 3000;
        /* a unit splits through its real packets: a parent of mass 400, then it and a new own piece
         * of about 200 each (opcode 32 first) */
        const split = (sp: SpectProtoObj): [MtCell, MtCell, number, number] => {
            const a = rid++, b = rid++;
            op(sp, 32, a); upd(sp, [], [{ id: a, x: 100, y: 100, size: 200 }], []);
            hnow += 40;
            op(sp, 32, b); upd(sp, [], [{ id: a, x: 100, y: 100, size: 141 }, { id: b, x: 300, y: 100, size: 141 }], []);
            return [cellOf(sp, a), cellOf(sp, b), a, b];
        };

        const u = mkU(2);
        const n0 = log.length;
        const [pa, ch, , chRaw] = split(u);
        check('OP-R11 real unit handler: one commit per accepted update, owner and its own cells (the unit\'s own list)',
            log.length - n0 === 2 && log[n0].o === u && log[n0 + 1].cells === u.getOwnPlayerCells() && log[n0 + 1].cells.length === 2 && log[n0 + 1].pop === false);
        check('  the split through the real packets is armed: 29 + 8/300 * mass of the size sent', !!pa && !!ch && near(M.remaining(ch), M.duration(M.cellMass(ch))) && near(M.remaining(pa), M.duration(141 * 141 / 100)));

        /* a whole update: a new record and a remove; the commit comes after both (no commit while
         * the eats are read: _lmCellOf runs in the eat section) */
        const tmp = rid++;
        upd(u, [], [{ id: tmp, x: 900, y: 900, size: 40 }], []);
        let midParse = -1;
        const realCellOf = u._lmCellOf;
        u._lmCellOf = function (this: unknown) { if (midParse < 0) midParse = log.length; return realCellOf.apply(this, arguments as unknown as []); };
        const newRec = rid++;
        probe = () => ({ added: !!cellOf(u, newRec), removed: !cellOf(u, tmp) });
        const n1 = log.length;
        const ok1 = upd(u, [[rid + 50, rid + 51]], [{ id: newRec, x: 800, y: 800, size: 40 }], [tmp]);
        check('OP-R11 a valid packet: true, exactly one commit, after the whole apply (its record stored and its remove done), none mid-parse',
            ok1 === true && log.length - n1 === 1 && !!log[n1].at?.added && !!log[n1].at?.removed && midParse === n1, JSON.stringify([ok1, log.length - n1, log[n1] && log[n1].at, midParse, n1]));
        u._lmCellOf = realCellOf;
        probe = () => null;
        const n2 = log.length;
        const whole = packet([], [{ id: rid++, x: 5, y: 5, size: 40 }], []);
        const r1 = u.updateCells(whole.slice(0, whole.length - 3), 0);
        const r2 = u.updateCells(packet([], [{ id: rid++, x: 5, y: 5, size: 40 }], []).slice(0, 9), 0);
        check('OP-R11 a refused packet (cut short in the records, in the removes): false, no commit', r1 === false && r2 === false && log.length === n2);
        check('  and the countdown of the accepted split is unchanged', near(M.remaining(ch), M.duration(M.cellMass(ch))));

        /* the profiler's apply timing on: still one commit, and the apply timing after it */
        const order: string[] = [];
        g.clientProfiler = { netOn: true, net: { stage() { }, apply(o) { order.push('apply:' + (o === u)); } } };
        const n3 = log.length;
        probe = () => { order.push('commit'); return null; };
        upd(u, [], [{ id: rid++, x: 700, y: 700, size: 40 }], []);
        const onOk = log.length - n3 === 1 && order.join() === 'commit,apply:true';
        order.length = 0;
        g.clientProfiler = { netOn: false, net: { stage() { order.push('stage'); }, apply() { order.push('apply'); } } };
        upd(u, [], [{ id: rid++, x: 700, y: 700, size: 40 }], []);
        delete g.clientProfiler;
        upd(u, [], [{ id: rid++, x: 700, y: 700, size: 40 }], []);
        check('OP-R11 profiler on: one commit, then its apply timing; off (or absent): one commit each, no timing', onOk && log.length - n3 === 3 && order.join() === 'commit,commit', order.join());
        probe = () => null;

        /* a virus eaten by an own piece in the update: the commit's pop */
        const vir = rid++;
        upd(u, [], [{ id: vir, x: 150, y: 100, size: 100, virus: true }], []);
        const n4 = log.length;
        upd(u, [[chRaw, vir]], [], []);
        check('OP-R11 an own piece eats a virus: the commit says pop', log.length - n4 === 1 && log[n4].pop === true && log[n0 + 1].pop === false);

        /* OP-R04 with the real unit: lifecycle boundaries before the next accepted update */
        const v = mkU(6);
        const [vp, vc] = split(v);
        const vRem = (): string => [M.remaining(vp, 50000), M.remaining(vc, 50000)].join(); /* (its deadline: at one fixed time) */
        const vBefore = vRem();
        const [p2, c2] = split(u);
        const armedNow = M.remaining(c2) !== null && M.remaining(p2) !== null;
        c2.removeCell!();
        check('OP-R04 a unit piece removed (removeCell -> _lmOwnDrop): unknown at once; its sibling and the other unit keep theirs', armedNow && unknownG(c2) && M.remaining(p2) !== null && vRem() === vBefore);
        p2._lmOwner = v;
        check('OP-R04 a unit piece now another unit\'s: unknown under either', unknownG(p2));
        p2._lmOwner = u;
        /* given up (_lmOwnDrop, not removed) and owned again (opcode 32) before the next update: the
         * same object under the same id is a new own cell, not the old countdown */
        const [p2b, c2b, , c2bRaw] = split(u);
        const armed2b = M.remaining(c2b) !== null;
        u._lmOwnDrop(c2b);
        op(u, 32, c2bRaw);
        check('OP-R04 a unit piece given up and owned again before the next update (same object, same id): unknown, its sibling keeps its countdown',
            armed2b && c2b._lmOwner === u && !c2b.removed && unknownG(c2b) && M.remaining(p2b) !== null);
        const [p3, c3] = split(u);
        const armed3 = M.remaining(c3) !== null;
        op(u, 20);
        check('OP-R04 ClearOwned (opcode 20, _lmOwnClear): the unit\'s pieces unknown at once, the other unit unchanged', armed3 && unknownG(p3) && unknownG(c3) && vRem() === vBefore);
        /* the same cells owned again after the ClearOwned, with a new piece and a parent smaller
         * than before it: the first update after the reset is a baseline, no split across it */
        const y = mkU(3), ya = rid++, yb = rid++;
        op(y, 32, ya); upd(y, [], [{ id: ya, x: 100, y: 100, size: 200 }], []);
        op(y, 20);
        op(y, 32, ya); op(y, 32, yb); hnow += 40;
        upd(y, [], [{ id: ya, x: 100, y: 100, size: 141 }, { id: yb, x: 300, y: 100, size: 141 }], []);
        check('  owned again after it: the first update is a baseline (no split paired across the ClearOwned)', cellOf(y, ya)._lmOwner === y && cellOf(y, yb)._lmOwner === y && unknownG(cellOf(y, ya)) && unknownG(cellOf(y, yb)));
        const [p4, c4] = split(u);
        const armed4 = M.remaining(c4) !== null;
        u.resetConnectionState();
        check('OP-R04 resetConnectionState: unknown at once (no accepted update needed), the other unit unchanged', armed4 && unknownG(p4) && unknownG(c4) && vRem() === vBefore);
        const w = mkU(4);
        const [p5, c5] = split(w);
        const armed5 = M.remaining(c5) !== null;
        w.flushCellsData();
        check('OP-R04 flushCellsData: unknown at once, the other unit unchanged', armed5 && unknownG(p5) && unknownG(c5) && vRem() === vBefore);
        const x = mkU(5);
        const [p6, c6] = split(x);
        const armed6 = M.remaining(c6) !== null;
        x._lmLife++;
        check('OP-R04 a unit\'s new life: unknown at once', armed6 && unknownG(p6) && unknownG(c6) && vRem() === vBefore);
        const [p7, c7] = split(x);
        const armed7 = M.remaining(c7) !== null;
        x.connectionGeneration!++;
        check('OP-R04 a unit\'s new connection generation: unknown at once', armed7 && unknownG(p7) && unknownG(c7) && vRem() === vBefore);

        /* the main player's cell object reused from the pool under the same id */
        Object.assign(L, { ws: 'wss://live.test', _connectSeq: 1, _lmLife: 1 });
        const mp = new g.C(81001, 0, 0, 200, '#f00', false, false, true, false, false);
        M.onWorldCommit(L as unknown as MtOwner, [mp]);
        hnow += 40;
        mp.targetSize = mp.size = 141;
        const mc = new g.C(81002, 300, 0, 141, '#f00', false, false, true, false, false);
        M.onWorldCommit(L as unknown as MtOwner, [mp, mc]);
        const mArmed = M.remaining(mc) !== null && M.remaining(mp) !== null;
        mc.removeCell!();
        const goneOk = unknownG(mc);
        g.pool.push(mc);
        const again = g.getPooledCell(81002, 300, 0, 141, '#f00', false, false, true, false, false);
        check('OP-R04 a main own cell removed, then its object reused from the pool under the same id: unknown (not the old countdown)',
            mArmed && goneOk && again === mc && !mc.removed && mc.id === 81002 && unknownG(mc) && M.remaining(mp) !== null);
        M.onWorldCommit = realCommit;
    }

    /* main sendAction / sendSplit (real code) with a spy MergeTimerController */
    const m0 = core.indexOf('        sendAction(action) {'), m1 = core.indexOf('        sendSpectate() {', m0);
    const s0 = core.indexOf('        sendSplit() {'), s1 = core.indexOf('        // Multi-protocol split macros', s0);
    const calls: unknown[] = [];
    const emits: string[] = [];
    const sent: number[] = [];
    const sc = { console, Date, ArrayBuffer, DataView, Uint8Array, window: { MergeTimerController: { onSplitRequest: (o: unknown) => calls.push(o) }, LMEvents: { _has: () => true, emit: (k: string) => emits.push(k + ':' + calls.length) } } };
    vm.createContext(sc);
    const C = vm.runInContext('({' + core.slice(m0, m1) + core.slice(s0, s1) + '})', sc) as {
        sendAction(a: number): boolean;
        sendSplit(): void;
        open: boolean;
        ok: boolean;
        serverType: string;
        garixTabID1?: number;
        sigOpcodeMap?: number[];
    };
    Object.assign(C, {
        open: true, ok: true, serverType: 'agar', play: true, playerCells: [],
        isSocketOpen(this: { open: boolean }) { return this.open; },
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendPosition() { },
        sendMessage(this: { ok: boolean }, v: DataView) { sent.push(v.getUint8(0)); return this.ok; },
        sendBuffer(this: { ok: boolean }, v: DataView) { sent.push(v.getUint8(0)); return this.ok; },
        socket: { send: (b: ArrayBuffer | ArrayLike<number> | { buffer: ArrayBuffer }) => sent.push(new Uint8Array(b instanceof ArrayBuffer ? b : 'buffer' in b ? b.buffer : b)[0]) },
        _senpaCanSend(this: { ok: boolean }) { return this.ok; }
    });
    const run = (fn: () => unknown): [unknown, number] => { calls.length = 0; const r = fn(); return [r, calls.length]; };
    const r17 = run(() => C.sendAction(17)), rFail = run(() => { C.ok = false; const r = C.sendAction(17); C.ok = true; return r; });
    const rShut = run(() => { C.open = false; const r = C.sendAction(17); C.open = true; return r; });
    const rEject = run(() => C.sendAction(21)), rBot = run(() => C.sendAction(22)), r28 = run(() => C.sendAction(28));
    check('main sendAction: true and one split request when 17 went out; false and none when the send failed or the socket is shut',
        r17[0] === true && r17[1] === 1 && rFail[0] === false && rFail[1] === 0 && rShut[0] === false && rShut[1] === 0, [r17, rFail, rShut].join(' '));
    check('  eject (21) and bot split (22): no split request; private double split (28): one', rEject[1] === 0 && rBot[1] === 0 && r28[1] === 1);
    C.serverType = 'garix';
    C.garixTabID1 = 5;
    const g17 = run(() => C.sendAction(17)), g21 = run(() => C.sendAction(21)), gFail = run(() => { C.ok = false; const r = C.sendAction(17); C.ok = true; return r; });
    check('  Garix (tabID packet): 17 sent -> request, eject none, failed none', g17[0] === true && g17[1] === 1 && g21[1] === 0 && gFail[0] === false && gFail[1] === 0);
    C.serverType = 'sigmally';
    C.sigOpcodeMap = new Array(256).fill(0).map((_x, i) => 255 - i);
    sent.length = 0;
    const sg = run(() => C.sendAction(17));
    check('  Sigmally (shuffled opcode): the shuffled byte goes out, one request', sg[0] === true && sg[1] === 1 && sent[0] === 255 - 17);
    C.serverType = 'senpa';
    emits.length = 0;
    const sp = run(() => C.sendSplit()), spFail = run(() => { C.ok = false; C.sendSplit(); C.ok = true; });
    check('  Senpa split (opcode 22): one request when it went out, none when it could not; LMEvents split before the send as before',
        sp[1] === 1 && spFail[1] === 0 && emits[0] === 'split:0' && emits.length === 2);
    C.serverType = 'agar';
    emits.length = 0;
    run(() => C.sendSplit());
    check('  agar.io sendSplit: the LMEvents split event, then the request (send order kept)', emits.join() === 'split:0' && calls.length === 1);

    /* Spect.sendAction (real code) */
    const a0 = spectSrc.indexOf('    sendAction(action) {'), a1 = spectSrc.indexOf('\n    }', a0) + 6;
    const U = vm.runInContext('({' + spectSrc.slice(a0, a1) + '})', sc) as {
        sendAction(a: number): boolean;
        open: boolean;
        ok: boolean;
    };
    Object.assign(U, {
        open: true, ok: true,
        isSocketOpen(this: { open: boolean }) { return this.open; },
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendMessage(this: { ok: boolean }) { return this.ok; }
    });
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
    const R = vm.runInContext('({' + body + '})', dctx) as {
        drawPostCellOverlays(c: object): void;
        drawSplitVectorGuide: () => void;
        markSplitPrediction: () => void;
        drawMergeProgressRings: () => void;
    };
    R.drawSplitVectorGuide = () => { };
    R.markSplitPrediction = () => { };
    R.drawMergeProgressRings = () => { rings++; };
    R.drawPostCellOverlays({});
    const withRings = rings;
    rings = 0;
    dctx.defaultmapsettings.mergeTimer = true;
    R.drawPostCellOverlays({});
    check('merge rings drawn with the merge timer off, none with it on', withRings === 1 && rings === 0);
    /* OVL-02: not a part of Cursor tracking (off by default): drawn with it off too */
    rings = 0;
    dctx.defaultmapsettings.mergeTimer = false;
    dctx.defaultmapsettings.cursorTracking = false;
    R.drawPostCellOverlays({});
    const noTracking = rings;
    rings = 0;
    dctx.defaultmapsettings.mergeRings = false;
    R.drawPostCellOverlays({});
    check('merge rings drawn with Cursor tracking off (the default), none with the Merge rings setting off', noTracking === 1 && rings === 0, noTracking + '/' + rings);
    dctx.defaultmapsettings.cursorTracking = true;
    dctx.defaultmapsettings.mergeRings = true;

    /* two multibox units with one cell each, unit 1 selected: the split guide gets only unit 1's
     * cell, the merge rings get each unit's cells apart (the list of every unit's cells made two
     * single cells look split). Each unit's cells come from its own index (getOwnPlayerCells), not
     * from the list of every unit's cells; a Full Map tile (player false) gets no merge rings */
    const fnSrc = (n: string): string => { const idx = core.indexOf('function ' + n + '('); return idx < 0 ? '' : core.slice(idx, core.indexOf('\n}', idx) + 2); };
    const own1: Partial<MtCell>[] = [{ spectator: 1 }], own2: Partial<MtCell>[] = [{ spectator: 2 }, { spectator: 2, removed: true }];
    const LM2: { play: boolean; playerCells: Partial<MtCell>[]; playerCellsMulti: Partial<MtCell>[] } = {
        play: false,
        playerCells: [],
        playerCellsMulti: own1.concat(own2, [{ spectator: 1, stray: true }])
    };
    const d2: vm.Context & {
        window: { ExternalScripts: boolean; multiboxPlayerEnabled: number | null; legendmod: typeof LM2; multiboxFollowMouse?: boolean | null; spects?: unknown };
    } = {
        window: { ExternalScripts: true, multiboxPlayerEnabled: 1, legendmod: LM2 },
        LM: LM2,
        defaultmapsettings: { cursorTracking: true, mergeRings: true, mergeTimer: false },
        spects: [{ number: 1, player: true, getOwnPlayerCells: () => own1 }, { number: 3, player: false, getOwnPlayerCells: () => [{ spectator: 3 }] }, { number: 2, player: true, getOwnPlayerCells: () => own2 }]
    };
    vm.createContext(d2);
    d2.window.spects = d2.spects;
    vm.runInContext(fnSrc('getActiveSpect') + '\n' + fnSrc('lmUnitCellsInto'), d2);
    const R2 = vm.runInContext('({' + body + '})', d2) as {
        drawPostCellOverlays(c: object): void;
        markSplitPrediction: () => void;
        drawSplitVectorGuide: (c: unknown, cells: Array<{ spectator: number | string }>) => void;
        drawMergeProgressRings: (c: unknown, cells: Array<{ spectator: number | string }>) => void;
        _lmOwnCells?: unknown;
    };
    const guide: string[] = [], ringLists: string[] = [];
    R2.markSplitPrediction = () => { };
    R2.drawSplitVectorGuide = (_c, cells) => { guide.push(cells.map((x) => x.spectator).join('+')); };
    R2.drawMergeProgressRings = (_c, cells) => { ringLists.push(cells.map((x) => x.spectator).join('+')); };
    R2.drawPostCellOverlays({});
    check('multibox: the split guide gets the selected unit\'s own cells only', guide.join(',') === '1', guide.join(','));
    check('multibox: merge rings get each unit\'s own cells apart (one cell each: no split)', ringLists.join(',') === '1,2', ringLists.join(','));

    /* Follow Mouse (every player follows the cursor, a split goes to the controlled one): the
     * split guide is the controlled player's only, as without it; the list is reused */
    LM2.playerCells = [{ spectator: 'P1' }, { spectator: 'P1' }];
    const guideFor = (follow: boolean | null, unitNo: number | null): string => {
        d2.window.multiboxFollowMouse = follow;
        d2.window.multiboxPlayerEnabled = unitNo;
        guide.length = 0;
        R2.drawPostCellOverlays({});
        return guide.join(',');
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
    const fx = differential.fixture('diff-mergetime.json') as {
        cases: Array<{ cell: { size: number; targetSize?: number; mass: number }; sound: number; timer: number | null; ring: number }>;
    };
    const cur = fx.cases.map((c) => MT.duration(MT.cellMass(c.cell)));
    check('differential: merge time = the old merge-sound rule for every recorded cell (' + fx.cases.length + ')', fx.cases.every((c, i) => Math.abs(cur[i] - c.sound) < 1e-9));
    const steady = fx.cases.filter((c) => c.timer !== null && Math.abs(c.cell.mass - Math.pow(c.cell.targetSize || c.cell.size, 2) / 100) < 0.01);
    check('differential: = the old seconds timer where cell.mass matched the server size (' + steady.length + ' cells)', steady.length >= 6 && steady.every((c) => Math.abs(MT.duration(MT.cellMass(c.cell)) - c.timer!) < 1e-3));
    const ringDelta = Math.max.apply(null, fx.cases.map((c, i) => Math.abs(cur[i] - c.ring)));
    check('differential: the rings changed on purpose, every recorded cell (up to ' + ringDelta.toFixed(1) + ' s)', fx.cases.every((c, i) => Math.abs(cur[i] - c.ring) > 0.1));
}

/* ── OP-R04: every reader checks the record on each read, before the next accepted update ── */
{
    const unknown = (c: MtCell): boolean => MT.remaining(c) === null && MT.progress(c) === null && MT.seconds(c) === null && MT.armSeq(c) === 0 && MT.kind(c) === null;
    const known = (c: MtCell): boolean => MT.remaining(c) !== null && MT.progress(c) !== null && MT.armSeq(c) > 0 && MT.kind(c) !== null;
    let seq = 200;
    /* an owner (a new one unless given) with a confirmed split: [owner, parent, child] */
    const armedSplit = (owner?: MtOwner): [MtOwner, MtCell, MtCell] => {
        const o = owner || { ws: 'wss://live.test', _connectSeq: seq++, _lmLife: 1 };
        const p = mk(400);
        commit(o, [p]);
        tick(40);
        setMass(p, 200);
        const c = mk(200);
        MT.onSplitRequest(o);
        commit(o, [p, c]);
        return [o, p, c];
    };
    {
        const [, p, c] = armedSplit();
        check('a normal split: 34.333 s for mass 200 (29 + 8/300 * 200); the five readers agree', near(MT.remaining(c), 29 + 8 / 300 * 200) && near(MT.remaining(c), 34.333333333333336) &&
            near(MT.remaining(p), MT.remaining(c)!) && MT.seconds(c) === 35 && near(MT.progress(c), 0) && MT.armSeq(c) === MT.armSeq(p) && MT.armSeq(c) > 0 && MT.kind(c) === 'split');
    }
    const changes: Array<[string, (o: MtOwner) => void, (() => MtOwner)?]> = [
        ['the connection generation changed (main: _connectSeq)', (o) => { o._connectSeq!++; }],
        ['the life changed (a death, a new life)', (o) => { o._lmLife++; }],
        ['the time domain changed (live -> replay)', (o) => { o.ws = 'wss://imsolo.pro.replay/9'; }],
        ['the replay world was reset (_lmProtoEpoch)', (o) => { o._lmProtoEpoch = (o._lmProtoEpoch || 0) + 1; }],
        ['resetOwner', (o) => { MT.resetOwner(o); }],
        ['a unit\'s connection generation changed (connectionGeneration)', (o) => { o.connectionGeneration!++; }, () => unit(7)]
    ];
    for (const [name, change, make] of changes) {
        const [o, p, c] = armedSplit(make ? make() : undefined);
        const was = known(p) && known(c);
        change(o);
        check('OP-R04 ' + name + ', no update since: every reader unknown at once', was && unknown(p) && unknown(c));
    }
    {
        const [, p, c] = armedSplit();
        c.removed = true;
        check('OP-R04 a removed cell: unknown at once; its sibling keeps its countdown', unknown(c) && known(p));
        p.isPlayerCell = false;
        check('OP-R04 an own cell given up (ClearOwned: isPlayerCell false): unknown at once', unknown(p));
    }
    {
        const [o, p, c] = armedSplit(unit(8));
        const other = unit(9);
        c._lmOwner = other;
        p._lmOwner = o;
        check('OP-R04 a unit\'s piece taken by another unit (_lmOwner): unknown; the piece still the unit\'s keeps its countdown', unknown(c) && known(p));
        p._lmOwner = null;
        check('  a unit\'s piece dropped (_lmOwnDrop: _lmOwner null): unknown', unknown(p));
        const [, mp, mc] = armedSplit();
        mc._lmOwner = other;
        check('  a main player\'s piece carrying a unit: unknown; the main pieces (no unit) keep theirs', unknown(mc) && known(mp));
    }
    {
        /* the same object, the same id, reused for a new cell before the next update: the cell pool's
         * reset (cell-model.js) forgets its record; dropped from the owner, the others stay */
        const [o, p, c] = armedSplit();
        c.removed = true;
        c.removed = false;
        const revived = known(c);
        MT.forgetCell(c);
        check('OP-R04 forgetCell (a pooled own cell reused under the same id): unknown, the sibling keeps its countdown', revived && unknown(c) && known(p));
        tick(40);
        setMass(p, 100);
        const c2 = mk(100);
        commit(o, [p, c, c2]);
        check('  the owner goes on (the next split counts)', near(MT.remaining(c2), d100) && unknown(c));
    }
    {
        /* OP-R12: forgetCell drops all merge evidence of the cell's incarnation, also of a cell with
         * no record: its pending loss and its place in the prior snapshot (the same object and id
         * seen again is new); its siblings and other owners keep theirs */
        const o: MtOwner = { ws: 'wss://live.test', _connectSeq: seq++, _lmLife: 1 };
        const p = mk(400);
        commit(o, [p]);
        tick(40);
        setMass(p, 200);
        commit(o, [p]);
        MT.forgetCell(p);
        tick(40);
        const c = mk(200);
        commit(o, [p, c]);
        check('OP-R12 a pending parent (no record) forgotten, then the same object and id with a new cell: both unknown', unknown(p) && unknown(c), MT.remaining(p) + ',' + MT.remaining(c));
        tick(40);
        setMass(p, 100);
        const c2 = mk(100);
        commit(o, [p, c, c2]);
        check('  a genuine split after it arms (timed at its own loss)', near(MT.remaining(p), d100) && near(MT.remaining(c2), d100) && unknown(c));
    }
    {
        /* the pending loss alone: the forgotten parent back as a small new cell next to a piece
         * that would add up with its old loss (400 = 200 kept + 20 + 200) */
        const o: MtOwner = { ws: 'wss://live.test', _connectSeq: seq++, _lmLife: 1 };
        const p = mk(400);
        commit(o, [p]);
        tick(40);
        setMass(p, 200);
        commit(o, [p]);
        MT.forgetCell(p);
        tick(40);
        setMass(p, 20);
        const c = mk(200);
        commit(o, [p, c]);
        check('OP-R12 a forgotten pending parent is no parent of a later piece', unknown(p) && unknown(c), MT.remaining(p) + ',' + MT.remaining(c));
    }
    {
        /* the prior snapshot alone: a pooled cell reused under the same id between two updates */
        const o: MtOwner = { ws: 'wss://live.test', _connectSeq: seq++, _lmLife: 1 };
        const p = mk(400);
        commit(o, [p]);
        MT.forgetCell(p);
        tick(40);
        setMass(p, 200);
        const c = mk(200);
        commit(o, [p, c]);
        check('OP-R12 pooled reuse (same object, same id) after forgetCell: no prior mass, nothing armed', unknown(p) && unknown(c), MT.remaining(p) + ',' + MT.remaining(c));
        tick(40);
        setMass(p, 100);
        const c2 = mk(100);
        commit(o, [p, c, c2]);
        check('  the next split of the reused cell counts', near(MT.remaining(p), d100) && near(MT.remaining(c2), d100) && unknown(c));
    }
    {
        /* forgetCell of an armed cell still drops its record; the sibling keeps it */
        const [, p, c] = armedSplit();
        MT.forgetCell(c);
        check('OP-R12 forgetCell of an armed cell: unknown, the sibling keeps its countdown', unknown(c) && known(p) && near(MT.remaining(p), d200));
    }
    {
        /* a pending parent dropped (a unit's _lmOwnDrop: eaten) among pending and armed siblings,
         * with another owner pending */
        const [o, p, c] = armedSplit();
        const o2: MtOwner = { ws: 'wss://live.test', _connectSeq: seq++, _lmLife: 1 };
        const q = mk(400);
        commit(o2, [q]);
        const [, r1, r2] = armedSplit();
        const T0 = now, others = (): string => [MT.remaining(r1, T0), MT.remaining(r2, T0), MT.armSeq(r1), MT.armSeq(r2)].join();
        const before = others();
        tick(40);
        setMass(p, 100);
        setMass(c, 100);
        commit(o, [p, c]);
        setMass(q, 200);
        commit(o2, [q]);
        const lossAt = now;
        MT.forgetCell(p);
        check('OP-R12 a pending parent forgotten: its armed sibling keeps its countdown', unknown(p) && known(c));
        tick(40);
        const c3 = mk(100);
        commit(o, [c, c3]);
        check('  the pending loss of the sibling is kept: it and its new piece arm at that loss; the forgotten one stays unknown',
            near(MT.remaining(c), d100 - (now - lossAt) / 1000) && near(MT.remaining(c3), MT.remaining(c)!) && unknown(p));
        const q2 = mk(200);
        commit(o2, [q, q2]);
        check('  the pending loss and armed cells of other owners unaffected', near(MT.remaining(q2), d200 - (now - lossAt) / 1000) && near(MT.remaining(q), MT.remaining(q2)!) && before === others());
    }
    {
        /* settings: all off, then on, with no world update between */
        const [o, p, c] = armedSplit();
        S.mergeRings = false;
        S.mergeTimer = false;
        S.hudMergeSound = false;
        const offNow = unknown(p) && unknown(c);
        MT.settingsChanged();
        S.mergeRings = true;
        MT.settingsChanged();
        check('OP-R04 every merge feature off, before any update: every reader unknown at once', offNow);
        check('OP-R04 off, then on again (Settings) with no world update between: the old split stays unknown', unknown(p) && unknown(c));
        tick(40);
        commit(o, [p, c]);
        check('  the next update is a baseline: still unknown (no countdown guessed)', unknown(p) && unknown(c));
        tick(40);
        setMass(p, 100);
        const c2 = mk(100);
        commit(o, [p, c, c2]);
        check('  and the next split counts', near(MT.remaining(c2), d100));
        const [, q, r] = armedSplit();
        S.mergeTimer = true;
        S.mergeRings = false;
        MT.settingsChanged();
        check('OP-R04 rings -> seconds timer (a merge feature stays on): the countdown is kept', known(q) && known(r));
        S.mergeTimer = false;
        S.mergeRings = true;
        MT.settingsChanged();
        check('  and back', known(r));
        /* the Settings path: app-menu.js setSettings sends settingApplied (window._lmHooks) after its
         * switch and this file reacts to the three merge settings itself (EVT-9): the other countdown
         * off, the merge sound loaded, then settingsChanged; the same value again does nothing */
        const menu = _lmReadSource('LMexpress/engine/core/app/app-menu.js').replace(/\r\n/g, '\n');
        const ss = menu.slice(menu.indexOf('        setSettings(id, checked) {'), menu.indexOf('/* a setting with a slider (addSliderBox)'));
        const ssCode = ss.replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
        check('  Settings (setSettings): no merge setting of its own any more, settingApplied sent after the switch',
            !/mergeTimer|mergeRings|hudMergeSound|MergeTimerController/.test(ssCode) &&
            /\n {16}\}\s*var _lmHk = window\._lmHooks;\s*if \(_lmHk && isSettingKey\(id\) && _lmHk\.has\('settingApplied'\)\)\s*_lmHk\.emit\('settingApplied', \{ key: id, value: checked, previous: _lmSetWas, same: _lmSame \}\);\s*$/.test(ssCode));
        const H = ctx._lmHooks;
        if (!H) throw new Error('lib-guard.js did not make window._lmHooks');
        const ui: string[] = [];
        let sounds = 0;
        const appWas = ctx.application;
        ctx.application = { flushData() { }, _lmOptionUi(k: string) { ui.push(k); }, _lmLoadOptSounds() { sounds++; } };
        const applied = (key: string, value: unknown, previous: unknown): void => {
            Reflect.set(S, key, value);
            H.emit('settingApplied', { key, value, previous, same: value === previous });
        };
        check('  this file listens to settingApplied (lib-guard.js _lmHooks)', H.has('settingApplied'));
        S.mergeTimer = false; S.mergeRings = true; S.hudMergeSound = false;
        applied('mergeTimer', true, false);
        const onT = [S.mergeTimer, S.mergeRings].join() + ' ' + ui.join();
        applied('mergeRings', true, false);
        const onR = [S.mergeTimer, S.mergeRings].join() + ' ' + ui.join();
        check('  settingApplied: the seconds timer on turns the rings off, the rings on turn the timer off (their switches follow)',
            onT === 'true,false mergeRings' && onR === 'false,true mergeRings,mergeTimer', onT + ' / ' + onR);
        ui.length = 0;
        S.mergeTimer = true; S.mergeRings = true;
        H.emit('settingApplied', { key: 'mergeTimer', value: true, previous: true, same: true });
        H.emit('settingApplied', { key: 'hudMergeSound', value: false, previous: false, same: true });
        check('  settingApplied with the same value again: nothing', S.mergeRings === true && ui.length === 0 && sounds === 0);
        S.mergeTimer = false;
        applied('hudMergeSound', true, false);
        const snd = sounds;
        applied('hudMergeSound', false, true);
        check('  settingApplied: the merge sound turned on loads its sound once, off loads nothing', snd === 1 && sounds === 1);
        const [, pS, cS] = armedSplit();
        S.mergeRings = false;
        const offAll = unknown(pS) && unknown(cS);
        H.emit('settingApplied', { key: 'mergeRings', value: false, previous: true, same: false });
        applied('mergeRings', true, false);
        check('  settingApplied: every merge feature off and on again ends the tracking (settingsChanged): the old split stays unknown',
            offAll && unknown(pS) && unknown(cS));
        H.emit('settingApplied', { key: 'showGrid', value: true, previous: false, same: false });
        check('  settingApplied of another setting: nothing', [S.mergeTimer, S.mergeRings].join() === 'false,true' && sounds === 1 && ui.length === 0);
        ctx.application = appWas;
        S.mergeTimer = false; S.mergeRings = true; S.hudMergeSound = false;
        MT.settingsChanged();
    }
    {
        /* the legacy projection: disabled or reset, it stops counting; the entry and other scripts' fields stay */
        S.mergeTimer = true;
        S.mergeRings = false;
        MT.settingsChanged();
        LM._lmLife++;
        const [, p, c] = armedSplit(LM);
        const e = ctx.playerCellsId[c.id];
        e.lmOtherScript = 'kept';
        const counting = !!e && e._mergeState === 'counting' && e.mergeTime === Math.ceil(d200);
        S.mergeTimer = false;
        S.mergeRings = true;
        MT.settingsChanged();
        check('OP-R04 seconds timer off (Settings): the projection stops counting at once; the entry and other fields stay',
            counting && e._mergeState === 'idle' && e.mergeTime === null && e._mergeDeadline === null && ctx.playerCellsId[c.id] === e && e.lmOtherScript === 'kept' && Array.isArray(e.historyMass));
        check('  the rings (still on) keep the countdown', known(c) && known(p));
        S.mergeTimer = true;
        S.mergeRings = false;
        MT.settingsChanged();
        commit(LM, [p, c]);
        const again = e._mergeState === 'counting';
        MT.reset();
        check('OP-R04 reset (main death, ClearAll, replay reset): unknown, the live cells\' entries stop counting, other fields stay', again && unknown(c) && e._mergeState === 'idle' && e.mergeTime === null && e.lmOtherScript === 'kept');
        S.mergeTimer = false;
        S.mergeRings = true;
        MT.settingsChanged();
    }
    {
        /* P1 and P6 keep their countdowns while another owner resets in every way */
        LM._lmLife++;
        const [, p1, c1] = armedSplit(LM);
        const [, p6, c6] = armedSplit(unit(6));
        const [o2, p2] = armedSplit(unit(2));
        const at = (): string => [MT.remaining(p1), MT.remaining(c1), MT.remaining(p6), MT.remaining(c6), MT.armSeq(c1), MT.armSeq(c6)].join();
        const before = at();
        MT.resetOwner(o2);
        o2.connectionGeneration!++;
        o2._lmLife++;
        o2._lmProtoEpoch = 3;
        commit(o2, [p2]);
        check('OP-R04 P2 resets (resetOwner, generation, life, epoch, an update): P1 and P6 unchanged', before === at() && MT.remaining(c1) !== null && MT.remaining(c6) !== null);
        ctx.multiboxPlayerEnabled = 6;
        check('  a focus switch: unchanged', before === at());
        ctx.multiboxPlayerEnabled = null;
    }
    {
        /* the sound: a split made obsolete before its deadline never beeps */
        const run = (obsolete: (o: MtOwner) => void): boolean => {
            const o = unit(8);
            const p = mk(400);
            commit(o, [p]);
            const so: MergeSoundOwner = { prevCount: 0, beep: false, seq: -1, beepSeq: 0, beepReady: false };
            HP.trackMerge(so, [p], 1);
            tick(40);
            setMass(p, 200);
            const c = mk(200);
            commit(o, [p, c]);
            HP.trackMerge(so, [p, c], 2);
            const set = so.beep && so.beepSeq > 0;
            obsolete(o);
            tick(d200 * 1000 + 10);
            const ready = HP.trackMerge(so, [p, c], 2);
            /* hudhelpers mergeFrame beeps on beep && ready >= 2 && beepReady */
            return set && so.beep && ready >= 2 && so.beepReady;
        };
        const beeps = run(() => { });
        check('the sound: a valid split beeps at its deadline; one made obsolete (new life, reset, all off) never does',
            beeps && !run((o) => { o._lmLife++; }) && !run((o) => { MT.resetOwner(o); }) && !run(() => { S.mergeRings = false; MT.settingsChanged(); S.mergeRings = true; MT.settingsChanged(); }));
    }
    {
        /* replay: pause, a seek to the same time, the real lmReplayResetWorld */
        const rr = _lmReadSource('LMexpress/engine/core/replay/replay-runtime.js').replace(/\r\n/g, '\n');
        const f0 = rr.indexOf('function lmReplayResetWorld() {'), f1 = rr.indexOf('\n}\n', f0) + 2;
        let rpT = 8000;
        ctx.lmReplayClockMs = (lm) => lm && typeof lm.ws === 'string' && lm.ws.indexOf('imsolo.pro.replay') !== -1 ? rpT : null;
        ctx.application = { flushData() { } };
        vm.runInContext(rr.slice(f0, f1) + '\nthis._lmRRW = lmReplayResetWorld;', ctx);
        /* the world reset it calls (world-session.js _lmWorldReset, scope 'replay': raises _lmProtoEpoch) */
        const ws0 = _lmReadSource('LMexpress/engine/core/world/world-session.js').replace(/\r\n/g, '\n');
        const w0 = ws0.indexOf('        _lmWorldReset(scope, why) {\n'), w1 = ws0.indexOf('        _lmMbStop() {', w0);
        Object.assign(LM, vm.runInContext('({' + ws0.slice(w0, w1).replace(/,\s*$/, '') + '})', ctx));
        const ws = LM.ws;
        LM.ws = 'wss://imsolo.pro.replay/2';
        LM._lmLife++;
        const p = mk(400);
        commit(LM, [p]);
        rpT += 40;
        setMass(p, 200);
        const c = mk(200);
        commit(LM, [p, c]);
        const armedR = near(MT.remaining(c), d200);
        tick(5000);
        check('replay: armed in the recording\'s time; paused (the real clock runs): no change', armedR && near(MT.remaining(c), d200) && near(MT.progress(p), 0));
        /* Replay Studio's seek, also to the same time: the world reset first, then the packets again (quietly) */
        ctx._lmRRW!();
        check('OP-R04 lmReplayResetWorld (a seek, also to the same time), before any packet: every reader unknown at once', unknown(p) && unknown(c) && (LM._lmProtoEpoch || 0) > 0);
        ctx._lmReplayQuiet = true;
        rpT = 8000;
        setMass(p, 400);
        commit(LM, [p]);
        const mid = unknown(p);
        rpT = 8040;
        setMass(p, 200);
        commit(LM, [p, c]);
        ctx._lmReplayQuiet = false;
        check('  the packets again up to the same time: rebuilt from them (the same deadline), no merge sound for it (history)', mid && near(MT.remaining(c), d200) && MT.armSeq(c) === 0);
        rpT = 8040;
        commit(LM, [p, c]);
        check('  a seek to the same time without a reset keeps the rebuilt state (t not back)', near(MT.remaining(c), d200));
        LM.ws = ws;
        LM._lmLife++;
        delete ctx.lmReplayClockMs;
        delete ctx.application;
        delete ctx._lmRRW;
    }
}

/* ── Senpa: the real world update handler (ws-client.js case 20) commits its accepted updates ──
 * The Senpa handlers of the core in the Senpa world of privatepackets.js (lib/senpa-world.js), with
 * the real controller and split reach in that page and its onWorldCommit spied: a whole packet commits
 * once with the main client's own cells; a refused (cut) one never; only own cells are timed; an own
 * cell eating a virus in the packet is a pop. Player 1 is ours (client 7), player 2 someone else's. */
{
    const { makeWorld, world } = senpaWorld;
    const rg = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js'), ri = rg.indexOf('var lmPhysicsRules = {');
    const lf = core.replace(/\r\n/g, '\n');
    const senpa = () => {
        const w = makeWorld(lf), a = w.app;
        const c = w.ctx as typeof w.ctx & {
            performance?: { now(): number };
            legendmod5?: { mergeRings: boolean; mergeTimer: boolean; hudMergeSound: boolean };
            playerCellsId?: Record<string, unknown>;
            MergeTimerController?: MtControllerApi;
            clearTimeout?: (id: number) => void;
        };
        const log: Array<{ o: unknown; n: number; own: boolean; pop: boolean | undefined }> = [];
        (a as Record<string, unknown>).vector = c.legendmod.vector;
        (a as Record<string, unknown>).vnr = c.legendmod.vnr;
        (c as Record<string, unknown>).legendmod = a; /* the Senpa connection is the main client */
        c.performance = { now: () => c.clock };
        c.legendmod5 = { mergeRings: true, mergeTimer: false, hudMergeSound: false };
        c.playerCellsId = {};
        vm.runInContext(rg.slice(ri, rg.indexOf('};', ri) + 2), c);
        vm.runInContext(src, c);
        const M = c.MergeTimerController!, real = M.onWorldCommit;
        M.onWorldCommit = function (this: unknown, o: MtOwner, cells: MtCell[] | null, pop?: boolean) {
            log.push({ o, n: cells ? cells.length : -1, own: cells === a.playerCells, pop });
            return real.apply(this, arguments as unknown as [MtOwner, MtCell[], boolean?]);
        };
        a._senpaMyClientID = 7;
        a._senpaPlayers = { 1: { clientID: 7 }, 2: { clientID: 8 } };
        const feed = (spec: Partial<Parameters<typeof world>[0]>, cutBytes?: number): void => {
            const b = world(Object.assign({ eat: [], add: [], move: [], rem: [] }, spec)).bytes;
            c.clock += 40;
            try { a.onMessage({ data: new Uint8Array(cutBytes ? b.slice(0, b.length - cutBytes) : b).buffer }); } catch (_e) { }
        };
        return { a, c, M, log, feed, cell: (id: number) => a.indexedCells[id] as MtCell | undefined };
    };
    const own = (id: number, x: number, y: number, mass: number) => ({ id, x, y, size: Math.round(Math.sqrt(mass * 100)), type: 0, pid: 1, color: 0xff0000 });

    /* a split: the parent of mass 400 loses half, a new own piece of the other half 200 away */
    {
        const s = senpa();
        s.feed({ add: [own(201, 1000, 1000, 400), { id: 300, x: 5000, y: 5000, size: 100, type: 1 }] });
        const spawned = s.log.length === 1 && s.log[0].o === s.a && s.log[0].own && s.log[0].n === 1 && s.log[0].pop === false;
        s.M.onSplitRequest(s.a as unknown as MtOwner);
        s.feed({ add: [own(202, 1200, 1000, 200)], move: [[201, 1000, 1000, 141]] });
        const p = s.cell(201), ch = s.cell(202), m = 141 * 141 / 100;
        check('Senpa (real case 20): an accepted update commits once with the own cells (the spawn, then the split)', spawned && s.log.length === 2 && s.log[1].own && s.log[1].n === 2 && s.log[1].pop === false, JSON.stringify(s.log.map((l) => [l.n, l.own, l.pop])));
        check('  the split arms both pieces at 29 + 8/300 * mass, a split', !!p && !!ch && near(s.M.remaining(p), 29 + 8 / 300 * m) && near(s.M.remaining(ch), 29 + 8 / 300 * m) && s.M.kind(p) === 'split' && s.M.kind(ch) === 'split', [p ? s.M.remaining(p) : null, ch ? s.M.remaining(ch) : null, ch ? s.M.kind(ch) : null].join());
        s.c.clock += 1000;
        const left = s.M.remaining(ch!)!;
        /* the same split once more, cut short in its removals and in its added record: refused (40 ms each) */
        const n = s.log.length;
        s.feed({ add: [own(203, 1000, 1200, 100)], move: [[201, 1000, 1000, 100]], rem: [300] }, 2);
        s.feed({ add: [own(204, 1000, 1200, 100)], move: [[201, 1000, 1000, 100]] }, 21);
        check('Senpa: a refused (cut) packet commits nothing, arms nothing, the split\'s countdown goes on', s.log.length === n && !s.cell(203) && !s.cell(204) && !!s.cell(300) && near(s.M.remaining(ch!), left - 0.08) && near(left, 29 + 8 / 300 * m - 1), JSON.stringify([s.log.length - n, !!s.cell(203), !!s.cell(204), !!s.cell(300), s.M.remaining(ch!), left, 29 + 8 / 300 * m - 1]));
    }
    /* the main connection's watchdog (ws-client _lmConnWatch, armed when the socket opened): the first Senpa
     * data ends it, and that case 20 is walked, applied and committed as without it */
    {
        const s = senpa(), cleared: number[] = [];
        s.a._lmConnWatchTimer = 99;
        s.c.clearTimeout = (id: number) => cleared.push(id);
        s.feed({ add: [own(221, 1000, 1000, 400)] });
        check('Senpa: the first data ends the connection watchdog (cleared once); its case 20 applied and committed as before',
            cleared.join() === '99' && s.a._lmConnWatchTimer === null && s.log.length === 1 && s.log[0].own && s.log[0].n === 1 && s.log[0].pop === false && !!s.cell(221) && !!s.cell(221)!.isPlayerCell,
            JSON.stringify([cleared, s.a._lmConnWatchTimer, s.log.map((l) => [l.n, l.own, l.pop])]));
    }
    /* a new cell of another player where our cell lost mass: not ours, nothing armed */
    {
        const s = senpa();
        s.feed({ add: [own(211, 1000, 1000, 400)] });
        s.M.onSplitRequest(s.a as unknown as MtOwner);
        s.feed({ add: [{ id: 212, x: 1200, y: 1000, size: 141, type: 0, pid: 2, color: 0x0000ff }], move: [[211, 1000, 1000, 141]] });
        check('Senpa: a non-own new cell (balanced mass, in reach) arms nothing', s.log.length === 2 && s.log[1].n === 1 && !!s.cell(212) && !s.cell(212)!.isPlayerCell && s.M.remaining(s.cell(211)!) === null && s.M.remaining(s.cell(212)!) === null);
    }
    /* a virus eaten in the packet: by our cell a pop, by another player's cell not */
    {
        const s = senpa();
        s.feed({
            add: [own(221, 1000, 1000, 1000), { id: 222, x: 1100, y: 1000, size: 100, type: 1 },
                { id: 223, x: 4000, y: 4000, size: 300, type: 0, pid: 2, color: 0x0000ff }, { id: 224, x: 4100, y: 4000, size: 100, type: 1 }]
        });
        s.feed({ eat: [[223, 224]] });
        const other = s.log.length === 2 && s.log[1].pop === false;
        s.feed({ eat: [[221, 222]], add: [own(225, 1300, 1000, 200), own(226, 1000, 1300, 200)], move: [[221, 1000, 1000, 245]] });
        const v = s.cell(221)!;
        check('Senpa: an own cell eating a virus is a pop (the commit\'s pop, the pieces labelled pop); another player\'s is not', other && s.log.length === 3 && s.log[2].pop === true &&
            s.M.kind(v) === 'pop' && s.M.kind(s.cell(225)!) === 'pop' && near(s.M.remaining(s.cell(225)!), 29 + 8 / 300 * (141 * 141 / 100)), JSON.stringify([other, s.log.map((l) => l.pop), s.M.kind(v)]));
    }
}

/* engine/anti.js celltimer (the merge timer's mass beat hint, real code): each tick finds your
 * biggest / smallest cell from fresh objects; it set .mass = 0 / 25000 on the cells it kept from
 * the tick before, which are live player cells */
{
    const antiSrc = _lmReadSource('LMexpress/engine/anti.js');
    const big = { id: 1, mass: 400 }, small = { id: 2, mass: 30 };
    const a: vm.Context & {
        window?: unknown;
        celltimer?: () => void;
        mybiggercell?: typeof big;
        mysmallercell?: typeof small;
    } = {
        console, Math, Number,
        setInterval: () => 1, clearInterval: () => { },
        setTimeout: () => 1, clearTimeout: () => { },
        legendmod5: { mergeTimer: true },
        legendmod: { playerCells: [big, small] },
        legendmod2: { fps: 0 },
        playerCellsId: {}
    };
    a.window = a;
    vm.createContext(a);
    vm.runInContext(antiSrc, a);
    a.celltimer!();
    a.celltimer!();
    a.celltimer!();
    check('anti.js celltimer: your cells keep their mass over ticks; biggest / smallest found', big.mass === 400 && small.mass === 30 && a.mybiggercell === big && a.mysmallercell === small, JSON.stringify([big.mass, small.mass]));
}

console.log(fail ? fail + ' failed' : 'all merge timer checks passed');
process.exit(fail ? 1 : 0);
