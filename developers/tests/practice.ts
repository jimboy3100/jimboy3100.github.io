/* Practice arena: simulation physics, determinism, scoring, personal best storage, and the
 * packets it encodes, read back both by its own reader and by the game's real packet handler
 * (handleMessage + updateCells taken from ogario/ogario.v4.js, run in a vm with stubs), and 20
 * start / stop cycles with Esc counted in a resource ledger (lib/resource-ledger.ts, LC-5).
 * node developers/tests/practice.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import vmGlobal = require('./lib/vm-global'); /* a global without the sandbox interceptor (lib/vm-global.js) */
import i18n = require('./lib/i18n-env');
import mbplayers = require('./lib/mbplayers');
import ledger = require('./lib/resource-ledger');
import sourceAst = require('./lib/source-ast');
const { globalContext } = vmGlobal;
const root = path.join(__dirname, '..', '..');
const simSrc = _lmReadSource(_lmResolvePath('ogario/modules/' + 'practice-sim.js'));
/* the main connection's one exit Practice's start calls (ws-close.js LM._lmLeave, #253 A6-08): the real method,
 * compiled in a test page so its globals (master, application, LMReplayStudio) are that page's */
const leaveSrc = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-close.js'), 'utf8').replace(/\r\n/g, '\n'), 'ws-close.js').members('_lmLeave');
const leaveIn = (page: object): ((this: { closeConnection(): void }, newSession?: boolean) => number) => vm.runInContext('({' + leaveSrc + '})._lmLeave', page as vm.Context);
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + String(info) + ']')); if (!c) fail++; };
const near = (a: number, b: number, e?: number): boolean => Math.abs(a - b) <= (e || 1e-6);

interface SimCell {
    id: number;
    x: number;
    y: number;
    r: number;
    m: number;
    k: number;
    dead?: boolean;
    bx?: number;
    bd?: number;
    mergeAt?: number;
    fed?: number;
    shot?: boolean;
    pellet?: boolean;
    name?: string;
}
interface SimPlayer {
    mx: number;
    my: number;
    name: string;
    human?: boolean;
    cells: SimCell[];
}
interface SimResult {
    ok: boolean;
    score: number;
    reason: string;
    ticks: number;
    rounds: { ok: boolean; score: number }[];
    lines: [string, string | number][];
}
interface SimExState {
    phase: string;
    round: number;
    start?: number;
    cur: { start: number; ejects: number };
    targetP: SimPlayer;
    mate: SimPlayer;
    eaten: number;
    total: number;
    got: number;
    pops: number;
    next: number;
    goals: { x: number; y: number }[];
}
interface SimWorld {
    tick: number;
    half: number;
    virusN: number;
    latTicks: number;
    inQ: unknown[];
    cells: SimCell[];
    players: SimPlayer[];
    ex: SimExState;
    over: boolean;
    result: SimResult;
    samples: number[];
    cfg: PracticeCfg;
}
interface PracticeCfg {
    exercise: string;
    startMass: number;
    bots: number;
    seed: number;
    latency: number;
    name: string;
    color: number[];
    splitMode?: string;
    difficulty?: number;
    rounds?: number;
    duration?: number;
    viruses?: number;
}
interface DecodedUpdate {
    length: number;
    eats: [number, number][];
    cells: { id: number; x: number; y: number; size: number; food: boolean; virus: boolean; ejected: boolean; name?: string }[];
    removes: number[];
}
interface PracticeSimApi {
    K_PLAYER: number;
    K_VIRUS: number;
    K_FOOD: number;
    K_EJECT: number;
    VIRUS_MASS: number;
    TICK_MS: number;
    EX_IDS: string[];
    SPLIT_MODES: string[];
    SPLIT_NEED: Record<string, number>;
    sanitizeConfig(c: Record<string, unknown>): PracticeCfg;
    withDefaults(o: Record<string, unknown>, ex: string): PracticeCfg;
    bestKey(cfg: PracticeCfg): string;
    createWorld(cfg: Record<string, unknown>, opts?: { bare?: boolean }): SimWorld;
    human(w: SimWorld): SimPlayer;
    newPlayer(w: SimWorld, opts: { name: string }): SimPlayer;
    addCell(w: SimWorld, k: number, p: SimPlayer | null, x: number, y: number, m: number): SimCell;
    step(w: SimWorld): void;
    radius(m: number): number;
    splitOnce(w: SimWorld, p: SimPlayer): void;
    mergeTicks(w: SimWorld, m: number): number;
    popPieces(m: number, room: number, min: number): number[];
    ejectOnce(w: SimWorld, p: SimPlayer): number;
    speedOf(r: number): number;
    input(w: SimWorld, cmd: { t: string; x?: number; y?: number; n?: number }): void;
    centre(p: SimPlayer): { x: number; y: number } | null;
    hash(w: SimWorld): string;
    decodeClient(b: ArrayBuffer): { t: string; x?: number; y?: number; n?: number } | null;
    createView(): { known: Map<number, unknown> };
    encodeFrame(w: SimWorld, view: { known: Map<number, unknown> }): ArrayBuffer[];
    decodeUpdate(b: ArrayBuffer): DecodedUpdate | null;
    encodeLeaderboard(w: SimWorld): ArrayBuffer;
    finish(w: SimWorld, reason: string): void;
    scoreSplitRound(r: { ok: boolean; ms?: number; splits?: number; delay?: number }, mode: string): number;
    secs(w: SimWorld): number;
    thinGhost(g: number[]): number[];
    recordRun(store: unknown, key: string, res: { score: number; ok: boolean; ticks: number }, g: number[], t: number, assisted?: boolean): { best: boolean; prev?: number; store: { best: Record<string, { s: number; t: number; g: number[] }>; hist: unknown[] } };
    validateStore(raw: unknown): { best: Record<string, { s: number; t: number; g?: number[] }>; hist: unknown[] };
    ghostAt(g: number[], tick: number): { x: number; y: number; m: number } | null;
}

/* load like a page: only window.LMPracticeSim may appear */
const ctx = globalContext({ Math, JSON, Date, ArrayBuffer, Uint8Array, DataView, Map, Set, Object, Array, Number, String, isFinite, escape, unescape, encodeURIComponent, decodeURIComponent }) as vm.Context & {
    window?: unknown;
    LMPracticeSim?: PracticeSimApi;
    LMi18n?: { setLang(lang: string, opts?: { save?: boolean }): void };
};
ctx.window = ctx;
/* the page's translation runtime (cell names come from the language packs) */
i18n(ctx as unknown as Parameters<typeof i18n>[0]);
const before = new Set(Object.keys(ctx));
vm.runInContext(simSrc, ctx);
const S = ctx.LMPracticeSim!;
const added = Object.keys(ctx).filter(k => !before.has(k));
check('module defines only window.LMPracticeSim', !!S && added.length === 1 && added[0] === 'LMPracticeSim');
check('module loads in Node too (module.exports)', typeof (require(_lmResolvePath('ogario/modules/' + 'practice-sim.js')) as { createWorld?: unknown }).createWorld === 'function');

/* ---------- settings ---------- */
const c0 = S.sanitizeConfig({ exercise: 'nope', startMass: 1e9, bots: -5, seed: 'x', latency: 120.4, name: 'a}b{c\u0001', color: [1, 2, 300] });
check('settings: unknown exercise -> free, numbers clamped and rounded', c0.exercise === 'free' && c0.startMass === 20000 && c0.bots === 0 && c0.seed === 1234 && c0.latency === 120);
check('settings: name without braces/control chars, bad colour replaced', c0.name === 'abc' && c0.color.join() === '80,170,255');
const cs = S.withDefaults({ seed: 77, latency: 80 }, 'split');
check('settings: exercise defaults keep seed and latency', cs.exercise === 'split' && cs.startMass === 1000 && cs.seed === 77 && cs.latency === 80);
check('best key: exercise, seed, latency and the settings it uses', S.bestKey(cs) === 'split|77|80|single|1000|10|2');
/* #146 LM-CONCEPT-PRACTICE-01: a setting the exercise does not use is its default, whatever came (the
 * exercise switched from, a script's start): the same shown settings and best key are the same game */
{
    const R = (c: PracticeCfg): Record<string, unknown> => c as unknown as Record<string, unknown>;
    const fromMerge = S.withDefaults(R(S.withDefaults({ seed: 1234 }, 'merge')), 'path'), fromFree = S.withDefaults(R(S.withDefaults({ seed: 1234 }, 'free')), 'path');
    const sp1 = S.sanitizeConfig({ exercise: 'split', seed: 1, mapSize: 5000, viruses: 0 }), sp2 = S.sanitizeConfig({ exercise: 'split', seed: 1, mapSize: 14000, viruses: 4 });
    check('#146 LM-CONCEPT-PRACTICE-01: hidden settings are the exercise\'s defaults (same key, same merge time, same seeded world)',
        S.bestKey(fromMerge) === S.bestKey(fromFree) && JSON.stringify(fromMerge) === JSON.stringify(fromFree) &&
        S.mergeTicks(S.createWorld(R(fromMerge), { bare: true }), 100) === S.mergeTicks(S.createWorld(R(fromFree), { bare: true }), 100) &&
        S.bestKey(sp1) === S.bestKey(sp2) && S.hash(S.createWorld(R(sp1))) === S.hash(S.createWorld(R(sp2))));
}

/* ---------- physics in an empty world ---------- */
const bare = (extra?: Record<string, unknown>): SimWorld => { const w = S.createWorld(Object.assign({ exercise: 'free', mapSize: 6000, seed: 9 }, extra || {}), { bare: true }); return w; };
{
    const w = bare(), h = S.human(w), bot = S.newPlayer(w, { name: 'B' });
    const a = S.addCell(w, S.K_PLAYER, h, 0, 0, 125), b = S.addCell(w, S.K_PLAYER, bot, 10, 0, 100);
    h.mx = 0; h.my = 0; bot.mx = 10; bot.my = 0;
    S.step(w);
    check('eat rule: 1.25x the mass eats an overlapping cell', b.dead && near(a.m, 225));
    const w2 = bare(), h2 = S.human(w2), bot2 = S.newPlayer(w2, { name: 'B' });
    const a2 = S.addCell(w2, S.K_PLAYER, h2, 0, 0, 124), b2 = S.addCell(w2, S.K_PLAYER, bot2, 10, 0, 100);
    h2.mx = 0; bot2.mx = 10;
    S.step(w2);
    check('eat rule: 1.24x does not eat', !b2.dead && !a2.dead);
    const w3 = bare(), h3 = S.human(w3), bot3 = S.newPlayer(w3, { name: 'B' });
    S.addCell(w3, S.K_PLAYER, h3, 0, 0, 400);
    const r = S.radius(400), rb = S.radius(100);
    const b3 = S.addCell(w3, S.K_PLAYER, bot3, r - rb / 3 + 2, 0, 100);
    h3.mx = 0; bot3.mx = b3.x;
    S.step(w3);
    check('eat rule: the centre must be inside radius - other radius / 3', !b3.dead);
}
{
    const w = bare(), h = S.human(w);
    const c = S.addCell(w, S.K_PLAYER, h, 0, 0, 100);
    h.mx = 5000; h.my = 0;
    S.splitOnce(w, h);
    const n = h.cells[1];
    check('split: halves the mass, launches toward the mouse', h.cells.length === 2 && near(c.m, 50) && near(n.m, 50) && n.bx! > 0.99 && n.bd! > 700);
    check('split: both pieces get the merge timer', c.mergeAt === n.mergeAt && c.mergeAt === w.tick + S.mergeTicks(w, 50));
    for (let i = 0; i < 25; i++) S.step(w);
    check('split: the new piece flew about 800 units', n.x - c.x > 700);
    const w2 = bare(), h2 = S.human(w2);
    S.addCell(w2, S.K_PLAYER, h2, 0, 0, 70);
    h2.mx = 500;
    S.splitOnce(w2, h2); S.splitOnce(w2, h2);
    check('split: needs 36 mass per cell', h2.cells.length === 2);
    const w3 = bare(), h3 = S.human(w3);
    S.addCell(w3, S.K_PLAYER, h3, 0, 0, 20000);
    h3.mx = 500;
    for (let i = 0; i < 6; i++) S.splitOnce(w3, h3);
    check('split: at most 16 cells', h3.cells.length === 16);
}
{
    const w = bare({ mergeSecs: 30 });
    check('merge timer: 30 s + 2.33% of the mass in seconds at the default base', S.mergeTicks(w, 1000) === Math.round((30 + 23.31) * 25));
    const w0 = bare({ mergeSecs: 0 });
    check('merge timer: base 0 merges at once', S.mergeTicks(w0, 5000) === 0);
    const w2 = bare({ mergeSecs: 1 }), h = S.human(w2);
    S.addCell(w2, S.K_PLAYER, h, 0, 0, 200);
    h.mx = 600; h.my = 0;
    S.splitOnce(w2, h);
    const readyAt = h.cells[0].mergeAt!;
    let mergedAt = -1;
    for (let i = 0; i < 200 && mergedAt < 0; i++) { h.mx = h.cells[0].x; h.my = h.cells[0].y; S.step(w2); if (h.cells.length === 1) mergedAt = w2.tick; }
    check('merge: not before the timer, then the pieces join (mass kept)', mergedAt > readyAt && near(h.cells[0].m, 200, 1e-6));
    const w3 = bare({ mergeSecs: 30 }), h3 = S.human(w3);
    S.addCell(w3, S.K_PLAYER, h3, 0, 0, 400);
    h3.mx = 600;
    S.splitOnce(w3, h3);
    for (let i = 0; i < 60; i++) { h3.mx = 0; h3.my = 0; S.step(w3); }
    const [p, q] = h3.cells;
    check('merge: pieces that may not merge yet push apart', h3.cells.length === 2 && Math.hypot(p.x - q.x, p.y - q.y) >= p.r + q.r - 1);
}
{
    const w = bare(), h = S.human(w);
    const c = S.addCell(w, S.K_PLAYER, h, 0, 0, 1000);
    S.addCell(w, S.K_VIRUS, null, 5, 0, S.VIRUS_MASS);
    h.mx = 0; h.my = 0;
    S.step(w);
    const total = h.cells.reduce((s, x) => s + x.m, 0);
    check('virus pop: eats the virus, mass kept, splits into up to 16 cells', near(total, 1100, 1e-6) && h.cells.length === 16 && c.m > 500);
    const pp = S.popPieces(3000, 15, 36), sum = pp.reduce((a, b) => a + b, 0);
    check('virus pop pieces: halving then equal pieces, never more than the mass', pp.length === 15 && sum < 3000 && pp[0] === 750);
    check('virus pop pieces: no room means no pieces', S.popPieces(500, 0, 36).length === 0);
    const w2 = bare(), h2 = S.human(w2);
    S.addCell(w2, S.K_PLAYER, h2, 0, 0, 120);
    const v2 = S.addCell(w2, S.K_VIRUS, null, 5, 0, S.VIRUS_MASS);
    h2.mx = 0;
    S.step(w2);
    check('virus: a cell under 1.25x the virus passes under it', !v2.dead && h2.cells.length === 1);
}
{
    const w = bare(), h = S.human(w);
    const c = S.addCell(w, S.K_PLAYER, h, -600, 0, 2000);
    const v = S.addCell(w, S.K_VIRUS, null, 0, 0, S.VIRUS_MASS);
    w.virusN = 1;
    h.mx = 1000; h.my = 0;
    for (let i = 0; i < 7; i++) { S.ejectOnce(w, h); for (let k = 0; k < 12; k++) { h.mx = c.x; h.my = 0; S.step(w); } h.mx = 1000; }
    const nv = w.cells.filter(x => x.k === S.K_VIRUS && x !== v);
    check('feeding: each feed costs 18 mass', near(c.m, 2000 - 7 * 18, 0.5) || c.m < 2000 - 7 * 18 + 14 * 7);
    check('virus shooting: 7 feeds split off a new virus in the feeding direction', v.m === S.VIRUS_MASS && v.fed === 0 && nv.length === 1 && nv[0].x > 300);
    const w2 = bare(), h2 = S.human(w2);
    S.addCell(w2, S.K_PLAYER, h2, 0, 0, 35);
    check('feeding: needs 36 mass', S.ejectOnce(w2, h2) === 0);
}
{
    check('speed: bigger cells are slower', S.speedOf(S.radius(100)) > S.speedOf(S.radius(1000)) && near(S.speedOf(100), 2.2 * Math.pow(100, -0.439) * 40));
    const w = bare({ latency: 200 }), h = S.human(w);
    S.addCell(w, S.K_PLAYER, h, 0, 0, 100);
    S.input(w, { t: 'move', x: 500, y: 0 });
    S.step(w);
    const x1 = h.cells[0].x;
    for (let i = 0; i < 5; i++) S.step(w);
    check('latency: input waits latency / 40 ms ticks', x1 === 0 && h.cells[0].x > 0 && w.latTicks === 5);
    S.input(w, { t: 'move', x: NaN, y: 1 });
    check('input: bad coordinates are ignored', w.inQ.length === 0);
    /* #146 LM-CONCEPT-PRACTICE-02: a split still delayed by the latency when a drill round puts a new
     * cell in (here the first round) is not carried into that round; the aim is */
    const wd = S.createWorld(S.withDefaults({ seed: 1, latency: 500, rounds: 3, difficulty: 1 }, 'split') as unknown as Record<string, unknown>);
    S.input(wd, { t: 'split', n: 1 });
    S.input(wd, { t: 'move', x: 300, y: 0 });
    for (let i = 0; i < 17; i++) S.step(wd);
    const hd = S.human(wd);
    check('#146 LM-CONCEPT-PRACTICE-02: a split sent before a drill round does not split its new cell; the aim stays',
        wd.ex.round === 1 && wd.ex.phase === 'play' && hd.cells.length === 1 && hd.mx === 300, [wd.ex.round, hd.cells.length, hd.mx]);
}

/* #249: manual Party-physics evidence, independent of the Autoplay policy.
 * These are bare offline worlds, not a model of the live Party server. No packets or rewards.
 * Explicit simulator owner objects distinguish players even when their names are identical. */
{
    const advance = (w: SimWorld, ticks: number): void => { for (let i = 0; i < ticks; i++) S.step(w); };
    const mass = (p: SimPlayer): number => p.cells.filter(c => !c.dead).reduce((a, c) => a + c.m, 0);
    const feed = (gap: number, receiverMass: number) => {
        const w = bare({ mergeSecs: 1 }), a = S.human(w), b = S.newPlayer(w, { name: a.name });
        const original = S.addCell(w, S.K_PLAYER, a, 0, 0, 600);
        S.addCell(w, S.K_PLAYER, b, gap, 0, receiverMass);
        a.mx = gap; a.my = 0; b.mx = gap; b.my = 0;
        S.splitOnce(w, a);
        const thrown = a.cells[1]!, mergeAt = thrown.mergeAt!;
        a.mx = 0; a.my = 0;
        let hit = -1, earlyMerge = false, mergedAt = -1;
        for (let i = 0; i < 200; i++) {
            S.step(w);
            if (hit < 0 && mass(b) > receiverMass) hit = w.tick;
            if (hit < 0 && a.cells.length === 1 && mergedAt < 0) { mergedAt = w.tick; earlyMerge = w.tick <= mergeAt; }
            if (hit >= 0) break;
        }
        return { hit, earlyMerge, mergedAt, mergeAt, thrownDead: !!thrown.dead,
            originalAlive: !original.dead, a: mass(a), b: mass(b), count: a.cells.length, hash: S.hash(w) };
    };
    const good = feed(600, 1000), miss = feed(900, 1000), small = feed(600, 300);
    check('#249 split-feed primitive: exactly one thrown fragment is transferred, original owner survives, team mass conserved',
        good.hit > 0 && good.thrownDead && good.originalAlive && good.count === 1 && near(good.a, 300) && near(good.b, 1300), JSON.stringify(good));
    check('#249 missed or insufficient-mass receiver: no transfer, no premature merge, donor can reconsolidate',
        [miss, small].every(r => r.hit < 0 && r.mergedAt > r.mergeAt && !r.earlyMerge && r.count === 1 && near(r.a, 600)) &&
        near(miss.b, 1000) && near(small.b, 300), JSON.stringify({ miss, small }));

    /* Fixed manual commands; never ask Autoplay to choose a target. Repeat split/remerge and one
     * eject per turn around the roster. Reduced merge base is a fixture choice, not a live rule.
     * Each transfer must reach its intended recipient; per-owner ledger catches misdirected mass. */
    const rounds = (n: number) => {
        const w = bare({ mergeSecs: 1 }), ps: SimPlayer[] = [], points: [number, number][] = [];
        for (let i = 0; i < n; i++) {
            const p = i === 0 ? S.human(w) : S.newPlayer(w, { name: S.human(w).name });
            const r = n === 2 ? 350 : 700, angle = i * 2 * Math.PI / n;
            const x = r * Math.cos(angle), y = r * Math.sin(angle);
            points.push([x, y]); ps.push(p); S.addCell(w, S.K_PLAYER, p, x, y, 800);
            p.mx = x; p.my = y;
        }
        let splits = 0, merges = 0, transfers = 0, bad = 0, early = 0;
        for (let round = 0; round < 3; round++) for (let i = 0; i < n; i++) {
            const p = ps[i]!, q = ps[(i + 1) % n]!, point = points[i]!, before = ps.map(mass);
            p.mx = point[0] * 2; p.my = point[1] * 2; S.splitOnce(w, p);
            if (p.cells.length === 2 && near(mass(p), before[i]!)) splits++;
            const ready = Math.max(...p.cells.map(c => c.mergeAt || 0));
            p.mx = point[0]; p.my = point[1];
            let at = -1;
            for (let j = 0; j < 200; j++) { S.step(w); if (at < 0 && p.cells.length === 1) at = w.tick; }
            if (at > ready && near(mass(p), before[i]!)) merges++;
            else if (at >= 0 && at <= ready) early++;
            if (!q.cells[0] || !p.cells[0]) { bad++; continue; }
            p.mx = q.cells[0].x; p.my = q.cells[0].y;
            const count = S.ejectOnce(w, p);
            p.mx = point[0]; p.my = point[1]; advance(w, 80);
            if (count === 1 && ps.every((v, k) => near(mass(v), before[k]! + (k === i ? -18 : k === (i + 1) % n ? 14 : 0)))) transfers++;
            else bad++;
            if (ps.some(v => v.cells.length !== 1)) bad++;
        }
        return { splits, merges, transfers, bad, early, masses: ps.map(mass), tick: w.tick, hash: S.hash(w),
            loose: w.cells.filter(c => c.k === S.K_EJECT).length };
    };
    for (const n of [2, 6]) {
        const r = rounds(n), replay = rounds(n);
        check('#249 scripted ' + n + '-owner rounds: all split/merge/transfer actions accounted, no unintended owner loss, reproducible',
            r.splits === n * 3 && r.merges === n * 3 && r.transfers === n * 3 && !r.bad && !r.early &&
            r.masses.every(m => near(m, 788)) && r.loose === 0 && JSON.stringify(r) === JSON.stringify(replay), JSON.stringify(r));
    }

    /* The standard merge base must not be silently treated as the short fixture's base. */
    const normal = bare({ mergeSecs: 30 }), human = S.human(normal);
    S.addCell(normal, S.K_PLAYER, human, 0, 0, 600);
    human.mx = 600; human.my = 0; S.splitOnce(normal, human);
    const ready = human.cells[0]!.mergeAt!;
    human.mx = 0; advance(normal, 375);
    check('#249 default merge base: 15 simulated seconds cannot reconsolidate the two 300-mass fragments',
        ready === S.mergeTicks(normal, 300) && ready > normal.tick && human.cells.length === 2 && near(mass(human), 600), JSON.stringify({ ready, tick: normal.tick }));
}

/* ---------- determinism ---------- */
const script = (w: SimWorld, i: number): void => {
    const h = S.centre(S.human(w));
    if (h) S.input(w, { t: 'move', x: Math.round(h.x + Math.cos(i / 40) * 500), y: Math.round(h.y + Math.sin(i / 33) * 500) });
    if (i % 75 === 20) S.input(w, { t: 'split', n: 1 });
    if (i % 9 === 0) S.input(w, { t: 'eject' });
};
const runHashes = (cfg: PracticeCfg, n: number): string => { const w = S.createWorld(cfg as unknown as Record<string, unknown>), out: string[] = []; for (let i = 0; i < n; i++) { script(w, i); S.step(w); if (i % 50 === 0) out.push(S.hash(w)); } return out.join(' '); };
const fcfg = S.withDefaults({ seed: 4242 }, 'free');
check('determinism: same seed and input, same world (400 ticks with bots)', runHashes(fcfg, 400) === runHashes(fcfg, 400));
check('determinism: another seed, another world', runHashes(fcfg, 100) !== runHashes(S.withDefaults({ seed: 4243 }, 'free'), 100));
let allEx = true;
S.EX_IDS.forEach(ex => {
    const cfg = S.withDefaults({ seed: 5 }, ex);
    try { if (runHashes(cfg, 300) !== runHashes(cfg, 300)) { allEx = false; console.log('  not deterministic: ' + ex); } } catch (e) { allEx = false; console.log('  ' + ex + ': ' + (e as Error).stack); }
});
check('determinism: every exercise runs and repeats exactly', allEx);

/* ---------- client packets (what legendmod.send* produce) ---------- */
{
    const mv = new DataView(new ArrayBuffer(13)); mv.setUint8(0, 16); mv.setInt32(1, -1234, true); mv.setInt32(5, 567, true); mv.setUint32(9, 0, true);
    const m = S.decodeClient(mv.buffer);
    check('client: mouse packet', !!m && m.t === 'move' && m.x === -1234 && m.y === 567);
    check('client: split / feed / spawn / macros', S.decodeClient(new Uint8Array([17]).buffer)!.t === 'split' && S.decodeClient(new Uint8Array([21]).buffer)!.t === 'eject' &&
        S.decodeClient(new Uint8Array([0, 65, 0]).buffer)!.t === 'spawn' && S.decodeClient(new Uint8Array([28]).buffer)!.n === 2 && S.decodeClient(new Uint8Array([27]).buffer)!.n === 4);
    check('client: unknown and empty packets are ignored', S.decodeClient(new Uint8Array([99]).buffer) === null && S.decodeClient(new ArrayBuffer(0)) === null);
}

/* ---------- server packets: own reader ---------- */
{
    const w = S.createWorld(S.withDefaults({ seed: 11, bots: 3, viruses: 3 }, 'free') as unknown as Record<string, unknown>);
    const view = S.createView();
    const p1 = S.encodeFrame(w, view);
    const ops = p1.map(b => new Uint8Array(b)[0]);
    check('frame 1: clear, border, own cell, update, leaderboard', ops.join() === '18,64,32,16,49');
    const bd = new DataView(p1[1]);
    check('border: 33 bytes of doubles around 0', p1[1].byteLength === 33 && bd.getFloat64(1, true) === -w.half && bd.getFloat64(25, true) === w.half);
    const own = new DataView(p1[2]).getUint32(1, true);
    check('own cell id is the human cell', own === S.human(w).cells[0].id);
    const u = S.decodeUpdate(p1[3])!;
    check('update: read to the last byte', u && u.length === p1[3].byteLength);
    const byId = new Map(w.cells.map(c => [c.id, c]));
    const okCells = u.cells.every(c => { const s = byId.get(c.id); return s && c.x === Math.round(s.x) && c.y === Math.round(s.y) && c.size === Math.round(s.r) && c.food === (s.k === S.K_FOOD) && c.virus === (s.k === S.K_VIRUS) && c.ejected === (s.k === S.K_EJECT); });
    check('update: every cell matches the world (position, size, food/virus/ejected)', okCells && u.cells.length > 50);
    check('update: food, viruses and named players present', u.cells.some(c => c.food) && u.cells.some(c => c.virus) && u.cells.some(c => c.name === i18n.t('modules.practicesim.bot', [1]) || c.name === i18n.t('modules.practicesim.you')));
    {
        /* the names follow the chosen language */
        ctx.LMi18n!.setLang('el', { save: false });
        const wg = S.createWorld(S.sanitizeConfig({ exercise: 'free', bots: 2, seed: 5 }) as unknown as Record<string, unknown>);
        const names = wg.players.map(p => p.name);
        ctx.LMi18n!.setLang('en', { save: false });
        check('cell names in the chosen language (Greek)', names.includes(i18n.t('modules.practicesim.you', null, 'el')) && names.includes(i18n.t('modules.practicesim.bot', [1], 'el')) && !names.includes(i18n.t('modules.practicesim.you')));
    }
    /* the client's table built from the packets stays equal to the visible world */
    const table = new Map(u.cells.map(c => [c.id, c]));
    let same = true, sawEat = false, sawRemove = false;
    for (let i = 0; i < 300; i++) {
        script(w, i);
        S.step(w);
        S.encodeFrame(w, view).forEach(b => {
            if (new Uint8Array(b)[0] !== 16) return;
            const d = S.decodeUpdate(b);
            if (!d || d.length !== b.byteLength) { same = false; return; }
            d.eats.forEach(e => { sawEat = true; table.delete(e[1]); });
            d.cells.forEach(c => { const t = table.get(c.id); table.set(c.id, Object.assign(t || {}, c)); });
            d.removes.forEach(id => { sawRemove = true; table.delete(id); });
        });
        for (const [id, c] of table) { const s = w.cells.find(x => x.id === id); if (!s || c.x !== Math.round(s.x) || c.size !== Math.round(s.r)) { same = false; break; } }
        if (view.known.size !== table.size) same = false;
    }
    check('updates: 300 ticks of eats, moves and removals keep the client table exact', same && sawEat && sawRemove);
    const lb = new DataView(S.encodeLeaderboard(w));
    check('leaderboard 49: count then {u32 is me, name}', lb.getUint8(0) === 49 && lb.getUint32(1, true) >= 1);
}

/* ---------- server packets: the game's own handler ---------- */
{
    const src = _lmReadSource('ogario/ogario.v4.js');
    const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
    const hm = srcAst.members('LM/handleMessage', 'countPps');
    const uc = srcAst.members('_lmWuLegacy', 'sortCells');
    const se = srcAst.members('_lmSpawnEndsSpectate', 'sendFreeSpectate'); /* the spawn ends spectating */
    if (!hm || !uc) check('game handler found in ogario.v4.js', false);
    else {
        const noop = function () { };
        interface GameCell {
            id: number;
            x: number;
            y: number;
            size: number;
            isVirus?: boolean;
            targetX?: number;
            targetY?: number;
            targetSize?: number;
            targetNick?: string;
            color?: unknown;
            removed?: boolean;
            spectator?: number;
            _removedIdx?: number;
            removeCell(): void;
        }
        interface GameHandler {
            play: boolean;
            playerCells: GameCell[];
            food: GameCell[];
            cells: GameCell[];
            removedCells: GameCell[];
            _spawnTransitGate?: boolean;
            indexedCells: Record<number, GameCell>;
            playerCellIDs: number[];
            cellcolors: unknown;
            removePlayerCell?: boolean;
            handleMessage(dv: DataView): void;
            flushCellsData(): void;
        }
        interface GameGlobal {
            console: { log: () => void; warn: () => void; error: (...a: unknown[]) => void };
            errors: string[];
            deaths?: number;
            Math: Math;
            Date: DateConstructor;
            JSON: JSON;
            Object: ObjectConstructor;
            Array: ArrayConstructor;
            Map: MapConstructor;
            Set: SetConstructor;
            Number: NumberConstructor;
            String: StringConstructor;
            Boolean: BooleanConstructor;
            Uint8Array: Uint8ArrayConstructor;
            DataView: DataViewConstructor;
            ArrayBuffer: ArrayBufferConstructor;
            TextDecoder: typeof TextDecoder;
            RangeError: RangeErrorConstructor;
            Error: ErrorConstructor;
            isFinite: typeof isFinite;
            escape: typeof escape;
            unescape: typeof unescape;
            decodeURIComponent: typeof decodeURIComponent;
            encodeURIComponent: typeof encodeURIComponent;
            parseInt: typeof parseInt;
            parseFloat: typeof parseFloat;
            Infinity: number;
            NaN: number;
            undefined: undefined;
            performance: typeof performance;
            setTimeout: typeof setTimeout;
            clearTimeout: typeof clearTimeout;
            window?: GameGlobal;
            LMEvents?: { _has: () => boolean; emit: () => void; on: () => void; off: () => void };
            defaultmapsettings?: Record<string, unknown>;
            $?: () => { val: () => string };
            application?: Record<string, unknown>;
            drawRender?: Record<string, unknown>;
            userBots?: { startedBots: boolean };
            indexedPush?: (arr: GameCell[], cell: GameCell, idxProp: string) => void;
            ogarbasicassembly?: (this: GameCell, id: number, x: number, y: number, size: number, color: unknown, isFood: boolean, isVirus: boolean) => void;
            __h: GameHandler | null;
            __env?: Record<string, unknown>;
            legendmod?: GameHandler;
            LM?: GameHandler;
        }
        const gObj: Record<string, unknown> = { console: { log: noop, warn: noop, error: (...a: unknown[]) => { (gObj['errors'] as string[]).push(a.join(' ')); } }, errors: [] as string[], Math, Date, JSON, Object, Array, Map, Set, Number, String, Boolean, Uint8Array, DataView, ArrayBuffer, TextDecoder, RangeError, Error, isFinite, escape, unescape, decodeURIComponent, encodeURIComponent, parseInt, parseFloat, Infinity, NaN, undefined, performance, setTimeout, clearTimeout };
        const g = gObj as unknown as GameGlobal;
        g.window = g;
        /* the page always defines LMEvents before the game runs (emit points check _has first) */
        g.LMEvents = { _has: function () { return false; }, emit: noop, on: noop, off: noop };
        g.defaultmapsettings = {};
        g.$ = () => ({ val: () => '' });
        g.application = new Proxy({ teamPlayers: [], customSkinsMap: {}, deaths: 0 } as Record<string, unknown>, { get: (t, k) => k in t ? t[k as string] : (k === 'onPlayerDeath' ? () => { g.deaths = (g.deaths || 0) + 1; } : noop) });
        g.drawRender = new Proxy({}, { get: () => noop });
        g.userBots = { startedBots: false };
        /* the game's own array helpers and pellet pool (cell-index.js, cell-pool.js), taken from the source: a hand-made stand-in missed
           indexedPush, which then fell through to the no-op below and no cell was ever stored */
        const helpers = srcAst.span('quickSwapDelete', 'ogarbasicassembly');
        if (!helpers || !/function indexedPush\s*\(/.test(helpers)) check('array helpers found in ogario.v4.js', false);
        /* the cell object: what updateCells reads and writes, and removeCell as the game does it */
        g.ogarbasicassembly = function (this: GameCell, id: number, x: number, y: number, size: number, color: unknown, isFood: boolean, isVirus: boolean) {
            Object.assign(this, { id, x, y, size, color, isFood, isVirus, targetX: x, targetY: y, targetSize: size, isPlayerCell: false });
            this.removeCell = function (this: GameCell) {
                this.removed = true;
                const L = g.LM!;
                let i = L.cells.indexOf(this); if (i !== -1) L.cells.splice(i, 1);
                i = L.food.indexOf(this); if (i !== -1) L.food.splice(i, 1);
                i = L.playerCells.indexOf(this); if (i !== -1) { L.playerCells.splice(i, 1); L.removePlayerCell = true; }
                delete L.indexedCells[this.id];
            };
        };
        vm.createContext(gObj);
        if (helpers) vm.runInContext(helpers + '\n' + [...helpers.matchAll(/^ +function (\w+)\s*\(/gm)].map(m => 'this.' + m[1] + ' = ' + m[1] + ';').join(' '), gObj);
        /* the byte readers the handler calls (protocols/opcode-readers.js, ARCH-A13) */
        vm.runInContext(sourcePaths.readOpcodeReaders(), gObj);
        /* the packet reader of the opcode 16 world updates (core/world/byte-reader.js) */
        vm.runInContext(sourcePaths.readByteReader(), gObj);
        /* every other name the handler touches (EL effects, HUD hooks) resolves to a no-op */
        g.__h = null;
        g.__env = new Proxy({} as Record<string, unknown>, { has: (_t, k) => typeof k === 'string' && !(k in gObj), get: (t, k) => typeof k === 'string' && k in t ? t[k] : noop }); /* implicit globals of the handler (cell, cellUpdateCells) keep their values */
        /* the world reset the spawn gate's end uses (#266 FX-WORLD-07: world-session.js _lmWorldReset 'spawn-gate') */
        const code = 'with (__env) { __h = ({' + hm + ',\n' + uc + (se ? ',\n' + se : '') + ',\n' + srcAst.members('_lmWorldReset') + '}); }';
        try {
            vm.runInContext(code, gObj);
            const L = g.__h!;
            /* the colour by nick map as the game starts it */
            const ccInit = /\n {8}cellcolors: ([^\n]+),\r?\n/.exec(src);
            const newCellColors = (): unknown => vm.runInContext('(' + (ccInit ? ccInit[1] : 'null') + ')', gObj);
            Object.assign(L, {
                serverType: 'private', connectionIntegrity: false, integrity: false, gameMode: ':ffa', playerNick: 'Me', leaderboard: [], fbOnline: [],
                cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {}, cellcolors: newCellColors(), playerCellsMulti: [],
                vector: [[0, 0]], vnr: 0, play: false, time: 0, mapEvent: {}, decayInfo: {},
                countPps: noop, megaFFAscore: noop, vanillaskins: noop, handleLeaderboard: noop, setMapOffset: noop, _lmOnServerBorder: noop, flushCellsData(this: GameHandler) { this.cells = []; this.food = []; this.playerCells = []; this.indexedCells = {}; },
                rgb2Hex: (r: number, gg: number, b: number) => '#' + [r, gg, b].map(v => (v | 0).toString(16).padStart(2, '0')).join(''), _lmKeepMainSuppressed: () => false
            });
            g.legendmod = g.LM = L;
            const w = S.createWorld(S.withDefaults({ seed: 21, bots: 4, viruses: 3 }, 'free') as unknown as Record<string, unknown>);
            const view = S.createView();
            const feedAll = (): void => S.encodeFrame(w, view).forEach(b => L.handleMessage(new DataView(b)));
            feedAll();
            const vis = (): string => [...view.known.keys()].sort((a, b) => a - b).join();
            const lmIds = (): string => Object.keys(L.indexedCells).map(Number).sort((a, b) => a - b).join();
            check('game handler: own cell from opcode 32 -> playing, one own cell', L.play === true && L.playerCells.length === 1 && L.playerCells[0].id === S.human(w).cells[0].id);
            check('game handler: same cells as the simulation shows', lmIds() === vis() && L.cells.length > 0);
            const foodOk = L.food.length > 0 && L.food.every(c => { const s = w.cells.find(x => x.id === c.id); return s && s.k === S.K_FOOD; });
            const virOk = Object.values(L.indexedCells).filter(c => c.isVirus).every(c => { const found = w.cells.find(x => x.id === c.id); return !!found && found.k === S.K_VIRUS; });
            check('game handler: food read as food, viruses as viruses', foodOk && virOk && Object.values(L.indexedCells).some(c => c.isVirus));
            let same = true;
            for (let i = 0; i < 250 && same; i++) {
                script(w, i);
                S.step(w);
                feedAll();
                if (lmIds() !== vis()) same = false;
                const hc = S.human(w).cells;
                if (hc.length && L.playerCells.length !== hc.length) same = false;
                for (const c of L.cells) { const s = w.cells.find(x => x.id === c.id); if (!s || c.targetX !== Math.round(s.x) || c.targetY !== Math.round(s.y) || c.targetSize !== Math.round(s.r)) { same = false; break; } }
            }
            check('game handler: 250 ticks with splits, feeds and eats stay in step (own cells too)', same);
            /* the drill reset: all own cells replaced by one new cell in one tick is not a death */
            const dw = S.createWorld(S.withDefaults({ seed: 3, rounds: 3 }, 'split') as unknown as Record<string, unknown>), dv = S.createView();
            L.flushCellsData(); L.play = false; L.playerCellIDs = []; g.deaths = 0;
            let rounds = 0;
            for (let i = 0; i < 400; i++) {
                const tc = dw.ex.targetP.cells[0];
                if (tc) S.input(dw, { t: 'move', x: tc.x, y: tc.y });
                if (dw.ex.phase === 'play' && dw.tick - dw.ex.cur.start === 3) S.input(dw, { t: 'split' });
                S.step(dw);
                S.encodeFrame(dw, dv).forEach(b => L.handleMessage(new DataView(b)));
                rounds = dw.ex.round;
            }
            check('game handler: drill rounds reset the player without a death', rounds >= 2 && g.deaths === 0 && (L.play as boolean) === true && L.playerCells.length === S.human(dw).cells.length);
            /* a real death: the last own cell eaten */
            const kw = S.createWorld(S.withDefaults({ seed: 8, bots: 0, viruses: 0 }, 'free') as unknown as Record<string, unknown>), kv = S.createView();
            L.flushCellsData(); L.play = false; L.playerCellIDs = []; g.deaths = 0;
            S.encodeFrame(kw, kv).forEach(b => L.handleMessage(new DataView(b)));
            const hc = S.human(kw).cells[0], big = S.newPlayer(kw, { name: 'Big' });
            S.addCell(kw, S.K_PLAYER, big, hc.x + 5, hc.y, 5000);
            for (let i = 0; i < 3; i++) { S.step(kw); S.encodeFrame(kw, kv).forEach(b => L.handleMessage(new DataView(b))); }
            check('game handler: being eaten ends the game (death once) and the run', g.deaths === 1 && L.play === false && kw.over && kw.result.reason === 'eaten');
            check('game handler: nothing logged as an error', g.errors.length === 0);
            /* players named like members of Object / Array: their cells arrive with the colours
             * the same world gives with ordinary names (the colour map was an Array: "map" got
             * a function as its colour, "length" threw in the cell update) */
            {
                const NICKS = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'at', 'map', 'length'];
                const runNames = (names: string[]) => {
                    const nw = S.createWorld(S.withDefaults({ seed: 5, bots: names.length, viruses: 0 }, 'free') as unknown as Record<string, unknown>), nv = S.createView();
                    const bots = nw.players.filter(p => !p.human).slice(0, names.length);
                    const h = S.human(nw).cells[0];
                    /* all in view, apart */
                    bots.forEach((p, i) => { p.name = names[i]; p.cells.forEach(c => { c.name = p.name; c.x = h.x + 260 * (i - 3.5); c.y = h.y + 420; p.mx = c.x; p.my = c.y; }); });
                    L.flushCellsData(); L.play = false; L.playerCellIDs = []; L.cellcolors = newCellColors(); g.errors.length = 0;
                    const r: { err: string; errors: string[]; cells: Record<number, string> } = { err: '', errors: [], cells: {} };
                    try { for (let i = 0; i < 5; i++) { S.step(nw); S.encodeFrame(nw, nv).forEach(b => L.handleMessage(new DataView(b))); } } catch (e) { r.err = String((e as Error)?.message || e); }
                    r.errors = g.errors.slice();
                    bots.forEach(p => p.cells.filter(c => nv.known.has(c.id)).forEach(c => {
                        const lc = L.indexedCells[c.id];
                        r.cells[c.id] = lc ? lc.targetNick + ' ' + (typeof lc.color === 'string' ? lc.color : typeof lc.color) : 'missing';
                    }));
                    return r;
                };
                const plain = runNames(NICKS.map((_n, i) => 'Player' + i)), odd = runNames(NICKS);
                const bad = Object.keys(plain.cells).map(Number).filter(id => odd.cells[id] !== plain.cells[id].replace(/^Player(\d)/, (_m, i) => NICKS[Number(i)]))
                    .map(id => odd.cells[id] + ' / ' + plain.cells[id]);
                check('game handler: players named "constructor", "__proto__", "map", "length"...: cells with the colours of ordinary names, nothing thrown',
                    !plain.err && !odd.err && !odd.errors.length && Object.keys(plain.cells).length >= NICKS.length && !bad.length, odd.err || odd.errors[0] || bad.join('; '));
                check('  no prototype changed', vm.runInContext('typeof [].map === "function" && [].length === 0 && typeof ({}).toString === "function"', gObj));
            }
            /* the opcode 32 spawn gate drops the fading cells through lmIdxClear: each one's
             * _removedIdx slot is cleared (-1), so a later lmIdxRemove does not trust a stale slot */
            {
                const fade: GameCell = { id: 990001, x: 0, y: 0, size: 40, removeCell: noop }, unitFade: GameCell = { id: 990002, x: 9, y: 9, size: 40, spectator: 1, removeCell: noop };
                const push = g.indexedPush || noop;
                L.removedCells = [];
                push(L.removedCells, fade, '_removedIdx');
                push(L.removedCells, unitFade, '_removedIdx');
                const queued = fade._removedIdx === 0 && unitFade._removedIdx === 1;
                L._spawnTransitGate = true;
                L.handleMessage(new DataView(new Uint8Array([32, 0x99, 0x99, 0x0f, 0]).buffer));
                /* a unit's fade (another connection's) stays with its new slot (#146 LM-B44) */
                check('game handler: the opcode 32 spawn gate drops the main socket\'s fading cells and clears their slots (_removedIdx -1); a unit\'s fade stays (slot 0)',
                    queued && Array.isArray(L.removedCells) && L.removedCells.length === 1 && L.removedCells[0] === unitFade && fade._removedIdx === -1 && unitFade._removedIdx === 0,
                    'queued ' + queued + ', left ' + (L.removedCells && L.removedCells.length) + ', slots ' + fade._removedIdx + '/' + unitFade._removedIdx);
            }
        } catch (e) {
            console.log((e as Error).stack);
            check('game handler runs the practice packets', false);
        }
    }
}

/* ---------- exercises: a scripted good player passes; scoring ---------- */
const play = (cfg: PracticeCfg, brain: (w: SimWorld, i: number) => void, max?: number): SimWorld => { const w = S.createWorld(cfg as unknown as Record<string, unknown>); for (let i = 0; i < (max || 20000) && !w.over; i++) { brain(w, i); S.step(w); } if (!w.over) S.finish(w, 'test'); return w; };
const cfgOf = (ex: string, o: Record<string, unknown>): PracticeCfg => S.sanitizeConfig(Object.assign(S.withDefaults({}, ex), o));
S.SPLIT_MODES.forEach(mode => {
    let st: { at: number; n: number } | null = null;
    const w = play(cfgOf('split', { seed: 3, splitMode: mode, difficulty: 2, rounds: 3 }), (w) => {
        const ex = w.ex, tc = ex.targetP.cells[0];
        if (!tc || ex.phase !== 'play') { st = null; return; }
        S.input(w, { t: 'move', x: tc.x, y: tc.y });
        if (!st) st = { at: w.tick + 3, n: 0 };
        const need = S.SPLIT_NEED[mode], gap = mode === 'pop' ? 4 : 2;
        if (st.n < need && w.tick >= st.at + st.n * gap) { S.input(w, { t: 'split' }); st.n++; }
    });
    check('split drill (' + mode + '): the right splits hit every target with the technique bonus', w.result.ok && w.result.rounds.every(r => r.ok && r.score >= 200 && w.result.lines[2][1] === '3 / 3'));
});
{
    const w = play(cfgOf('split', { seed: 3, splitMode: 'double', difficulty: 2, rounds: 3 }), (w) => { const tc = w.ex.targetP.cells[0]; if (tc) S.input(w, { t: 'move', x: tc.x, y: tc.y }); });
    check('split drill: walking at a running target does not hit it', w.result.rounds.every(r => !r.ok) && !w.result.ok && w.result.score === 0);
    check('split scoring: miss 0, fast right technique 250, wrong count 200 at most', S.scoreSplitRound({ ok: false }, 'single') === 0 && S.scoreSplitRound({ ok: true, ms: 400, splits: 1 }, 'single') === 250 &&
        S.scoreSplitRound({ ok: true, ms: 400, splits: 3 }, 'double') === 200 && S.scoreSplitRound({ ok: true, ms: 400, splits: 2, delay: 160 }, 'pop') === 250 && S.scoreSplitRound({ ok: true, ms: 400, splits: 2, delay: 40 }, 'pop') === 200);
}
{
    const w = play(cfgOf('virus', { seed: 5, difficulty: 1, rounds: 3 }), (w, i) => {
        const ex = w.ex; if (ex.phase !== 'play') return;
        const v = w.cells.find(c => c.k === S.K_VIRUS && !c.shot), t = ex.targetP.cells[0], h = S.centre(S.human(w));
        if (!v || !t || !h) return;
        const dx = t.x - v.x, dy = t.y - v.y, d = Math.hypot(dx, dy);
        S.input(w, { t: 'move', x: h.x + dx / d * 2000, y: h.y + dy / d * 2000 });
        if (i % 3 === 0 && ex.cur.ejects < 9) S.input(w, { t: 'eject' });
    });
    check('virus shooting: 7 feeds aimed at the target pop it', w.result.ok && w.result.lines[0][1] === '3 / 3');
}
{
    const w = play(cfgOf('path', { seed: 5 }), (w) => {
        const h = S.centre(S.human(w)); if (!h) return;
        let best: SimCell | null = null, bd = 1e9; for (const c of w.cells) if (c.pellet) { const d = Math.hypot(c.x - h.x, c.y - h.y); if (d < bd) { bd = d; best = c; } }
        if (best) S.input(w, { t: 'move', x: best.x, y: best.y });
    });
    const idle = play(cfgOf('path', { seed: 5, duration: 10 }), () => { });
    check('precise movement: following the pellets eats them all, close to the line', w.result.ok && w.ex.eaten === w.ex.total && Number(w.result.lines[1][1]) < 30);
    check('precise movement: standing still scores less', idle.result.score < w.result.score && !idle.result.ok);
}
{
    const w = play(cfgOf('merge', { seed: 5 }), (w) => S.input(w, { t: 'move', x: 0, y: 0 }));
    check('merging: pulling the pieces together merges soon after the timer', w.result.ok && S.human(w).cells.length === 1 && w.result.score > 900);
    const f = play(cfgOf('feed', { seed: 5 }), (w, i) => { const t = w.ex.mate.cells[0]; if (t) S.input(w, { t: 'move', x: t.x, y: t.y }); if (i % 2 === 0) S.input(w, { t: 'eject' }); });
    check('feeding: feeding at the teammate delivers the mass (it cannot be eaten)', f.result.ok && f.ex.got > 500 && f.ex.mate.cells.length === 1);
    const d = play(cfgOf('dodge', { seed: 5 }), (w) => { const g = w.ex.goals[w.ex.next]; if (g) S.input(w, { t: 'move', x: g.x, y: g.y }); });
    check('virus avoidance: goals reached in order, pops counted', d.ex.next === 6 && d.ex.pops > 0 && d.result.score === 6 * 150 - d.ex.pops * 100 + Math.round(Math.max(0, d.cfg.duration! - S.secs(d)) * 3) || d.result.score === 0);
    const e = play(cfgOf('escape', { seed: 5, bots: 0, duration: 10 }), () => { });
    check('escape: surviving the time passes', e.result.ok && e.result.reason === 'time');
}

/* ---------- personal bests and ghosts ---------- */
{
    const key = S.bestKey(cfgOf('path', { seed: 5 }));
    const g: number[] = []; for (let i = 0; i < 2000; i++) g.push(i * 4, i, -i, 100 + i);
    const thin = S.thinGhost(g);
    check('ghost: thinned to 600 samples, first and last kept', thin.length === 2400 && thin[0] === 0 && thin[thin.length - 4] === 1999 * 4);
    let r = S.recordRun(null, key, { score: 500, ok: true, ticks: 100 }, g, 1000);
    check('record: first run is the best', r.best && r.store.best[key].s === 500 && r.store.best[key].g.length === 2400);
    r = S.recordRun(r.store, key, { score: 400, ok: false, ticks: 100 }, [], 2000);
    check('record: a lower score keeps the best, history grows', !r.best && r.store.best[key].s === 500 && r.store.hist.length === 2 && r.prev === 500);
    r = S.recordRun(r.store, key, { score: 900, ok: true, ticks: 100 }, [0, 1, 2, 3], 3000);
    check('record: a higher score replaces the best', r.best && r.store.best[key].s === 900 && r.store.best[key].t === 3000);
    const back = S.validateStore(JSON.parse(JSON.stringify(r.store)));
    check('store: survives JSON', back.best[key].s === 900 && back.hist.length === 3);
    const bad = S.validateStore({ v: 1, best: { 'x|y': { s: 1, t: 1 }, [key]: { s: 'a', t: 1 }, 'path|5|0|25|2|60': { s: 5, t: 1, g: [0, 1, 2] }, 'merge|1|0|800|5': { s: 5, t: 1, g: [5, 0, 0, 1, 2, 0, 0, 1] } }, hist: [{ k: key, s: -1, t: 1 }, 'x', { k: key, s: 3, t: 4 }] });
    check('store: bad keys, scores and ghosts are dropped', Object.keys(bad.best).length === 0 && bad.hist.length === 1);
    check('store: wrong version or not an object is empty', Object.keys(S.validateStore({ v: 2, best: { [key]: { s: 1, t: 1 } } }).best).length === 0 && S.validateStore('x').hist.length === 0);
    const many = { v: 1, best: {} as Record<string, { s: number; t: number }>, hist: [] };
    for (let i = 0; i < 40; i++) many.best['free|' + (i + 1) + '|0'] = { s: i, t: i };
    const capped = S.validateStore(many);
    check('store: at most 24 personal bests (newest kept)', Object.keys(capped.best).length === 24 && capped.best['free|40|0'] && !capped.best['free|1|0']);
    const gh = [0, 0, 0, 100, 10, 100, 50, 200];
    const at = S.ghostAt(gh, 5);
    check('ghost: position and mass between samples', !!at && near(at.x, 50) && near(at.y, 25) && near(at.m, 150) && S.ghostAt(gh, 11) === null && S.ghostAt(gh, -1) === null);
    check('ghost: a dead sample shows nothing', S.ghostAt([0, 0, 0, 0, 10, 0, 0, 0], 5) === null);
    /* the recording lasts the whole run (it stopped at 1000 samples = 160 s: the mass graph froze and the ghost ended there) */
    const lw = S.createWorld({ exercise: 'free', bots: 0, viruses: 0, duration: 180, seed: 5 });
    for (let i = 0; i < 20000 && !lw.over; i++) S.step(lw);
    const lastT = lw.samples[lw.samples.length - 4];
    const lg = S.recordRun(null, S.bestKey(lw.cfg), lw.result, lw.samples, 1000).store.best[S.bestKey(lw.cfg)].g;
    check('ghost: a 180 s run is sampled to its end (last sample tick ' + lastT + ')', lastT >= 4400 && lg.length <= 2400 && S.ghostAt(lg, 170000 / S.TICK_MS) !== null);
}

/* ---------- leaving a live game asks first, also when only a multibox unit plays (audit A16) ---------- */
{
    const uiSrc = _lmReadSource(_lmResolvePath('ogario/modules/' + 'practice.js'));
    const nsSrc = _lmReadSource(_lmResolvePath('ogario/modules/utils/' + '_namespace.js'));
    const escSrc = _lmReadSource(_lmResolvePath('ogario/modules/utils/' + 'html-escape.js'));
    /* the shared window owners as the page loads them: ui-kit.js, then modal-chrome.js (LM.ui.windowControl) */
    const kitSrc = _lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'ui-kit.js')) + '\n' + _lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'modal-chrome.js'));
    const toasts: string[] = [];
    interface PracticeLM {
        handleMessage(): void;
        play: boolean;
        socket: { readyState: number; send(b: ArrayBuffer): void } | null;
        ws: string;
        serverType?: string;
        isLegendWorld?: boolean;
        gameMode?: string;
        _lmConnState?: string;
        closeConnection(): void;
        _lmLeave?(newSession?: boolean): number;
        flushCellsData(): void;
    }
    interface PracticeUiApi {
        on: boolean;
        start(opts?: Record<string, unknown>): unknown;
        stop(): void;
        open(): void;
        close(): void;
        restart(): void;
        reloadCfg(): void;
        config(): { exercise: string };
        state(): { exercise: string; paused?: boolean };
    }
    interface PracticeWindow {
        Math: Math;
        JSON: JSON;
        Date: DateConstructor;
        ArrayBuffer: ArrayBufferConstructor;
        Uint8Array: Uint8ArrayConstructor;
        DataView: DataViewConstructor;
        Map: MapConstructor;
        Set: SetConstructor;
        Object: ObjectConstructor;
        Array: ArrayConstructor;
        Number: NumberConstructor;
        String: StringConstructor;
        isFinite: typeof isFinite;
        escape: typeof escape;
        unescape: typeof unescape;
        encodeURIComponent: typeof encodeURIComponent;
        decodeURIComponent: typeof decodeURIComponent;
        console: Console;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
        document: unknown;
        toastr: { info(t: string): void; success(): void; warning(): void; error(): void };
        performance: { now(): number };
        setInterval: () => number;
        clearInterval(): void;
        setTimeout: () => number;
        clearTimeout(): void;
        addEventListener(): void;
        window?: PracticeWindow;
        LM?: { ui: { toast(kind: string, msg: string | null): void } };
        LMPractice?: PracticeUiApi;
        LMPracticeSim?: PracticeSimApi;
        legendmod?: PracticeLM;
        spects?: { number: number; player: boolean; active: boolean }[];
        _isExpandingLandClient?: (lm: PracticeLM) => boolean;
        _lmBotsStop?: (serverChange?: boolean) => void;
        userBots?: { isAlive: boolean };
        LMi18n?: { setLang(lang: string, opts?: { save?: boolean }): void };
    }
    const wObj: Record<string, unknown> = {
        Math, JSON, Date, ArrayBuffer, Uint8Array, DataView, Map, Set, Object, Array, Number, String, isFinite, escape, unescape, encodeURIComponent, decodeURIComponent, console,
        localStorage: { getItem: () => null, setItem() {} },
        document: { getElementById: () => null, createElement: () => ({ style: {}, appendChild() {}, addEventListener() {}, setAttribute() {} }), addEventListener() {}, head: { appendChild() {} }, body: { appendChild() {} }, documentElement: { style: { getPropertyValue: () => '', setProperty() {} }, appendChild() {} } },
        toastr: { info(t: string) { toasts.push(t); }, success() {}, warning() {}, error() {} },
        performance: { now: () => 0 }, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
        addEventListener() {}
    };
    wObj['window'] = wObj;
    vm.createContext(wObj);
    const w = wObj as unknown as PracticeWindow;
    i18n(wObj);
    vm.runInContext(nsSrc + '\n' + escSrc + '\n' + kitSrc + sourcePaths.readWorldSetters() + sourcePaths.readReplaySetters(), wObj);
    vm.runInContext(simSrc, wObj);
    vm.runInContext(uiSrc, wObj);
    w.LM!.ui.toast('info', '<script>&"');
    w.LM!.ui.toast('info', null);
    check('practice toast: uses canonical escapeBasic (& < > only, null keeps "null")', toasts[0] === '&lt;script&gt;&amp;"' && toasts[1] === 'null');
    toasts.length = 0;
    /* who of ours lives: the real rule of mb-players.js (lmMbLiving) */
    mbplayers.living(wObj as unknown as vm.Context);
    const P = w.LMPractice!;
    /* main player dead (spectating the live server), multibox unit 2 alive there */
    w.legendmod = { handleMessage() {}, play: false, socket: { readyState: 1, send() {} }, ws: 'wss://live.example:443', closeConnection() {}, flushCellsData() {}, _lmLeave: leaveIn(wObj) };
    w.spects = [{ number: 2, player: true, active: true }];
    let r: unknown;
    try { r = P.start({}); } catch (e) { r = 'threw: ' + (e as Error).message; }
    check('practice: a live multibox unit asks before leaving (' + String(r) + ')', r === false && toasts.length === 1);
    check('practice: the question comes from the language pack', toasts[0] === i18n.t('modules.practice.leave'));
    try { if (P.on) P.stop(); } catch (e) { }
    toasts.length = 0;
    /* a Full Map tile (player false) with its active flag set is no player of ours */
    w.spects = [{ number: 2, player: true, active: false }, { number: 3, player: false, active: true }];
    w.legendmod.play = false;
    let r2: unknown;
    /* entering with Full Map tiles of the live server open: the live connection is closed and the
     * world flushed as a connection change (flushCellsData() without an argument: it closes every
     * spectator, flushSpecsData), before the session's
     * stand-in URL is set; the session is then local (LM._lmSpecLocal: no spectator opens) */
    const calls: string[] = [];
    w.legendmod.closeConnection = function (this: PracticeLM) { calls.push('close:' + this.ws); };
    w.legendmod.flushCellsData = function (this: PracticeLM, ...a: unknown[]) { calls.push('flush' + a.length + ':' + this.ws); };
    try { r2 = P.start({}); } catch (e) { r2 = 'threw'; }
    check('practice: nobody alive, no question', toasts.length === 0 && r2 !== false);
    check('practice entry: the live connection closed, then the connection flush (no argument: every spectator closes), before the practice URL (' + calls.join() + ')',
        calls[0] === 'close:wss://live.example:443' && calls[1] === 'flush0:wss://live.example:443' && /^lm-practice:/.test(w.legendmod.ws) && P.on === true);
    calls.length = 0;
    try { P.stop(); } catch (e) { calls.push('threw'); }
    check('practice end: the connection flush again (' + calls.join() + ')', calls.some((c) => /^flush0:/.test(c)) && P.on === false);
    /* watching a replay whose recorded player lives: no server is left, so no question; party bots of
     * the live server stop as connect() stops them (else the practice spawn and cursor drive them) */
    toasts.length = 0;
    {
        /* the one replay-connection check (replay-runtime.js lmIsReplayConn) */
        const rt = fs.readFileSync(path.join(root, 'LMexpress/engine/core/replay/replay-runtime.js'), 'utf8').replace(/\r\n/g, '\n');
        const rcA = rt.indexOf('function lmIsReplayConn('), rcB = rt.indexOf('window.lmIsReplayConn = lmIsReplayConn;', rcA);
        if (rcA < 0 || rcB < rcA) throw new Error('replay-runtime.js: lmIsReplayConn not found');
        vm.runInContext(rt.slice(rcA, rcB), wObj);
    }
    const botStops: string[] = [];
    w._lmBotsStop = function (serverChange?: boolean) { botStops.push(String(serverChange)); };
    w.userBots = { isAlive: true };
    w.spects = [];
    w.legendmod = { handleMessage() {}, play: true, socket: { readyState: 1, send() {} }, ws: 'wss://imsolo.pro.replay', _lmConnState: 'replay', closeConnection() {}, flushCellsData() {}, _lmLeave: leaveIn(wObj) };
    let r3: unknown;
    try { r3 = P.start({}); } catch (e) { r3 = 'threw: ' + (e as Error).message; }
    check('practice from a playing replay: starts at once (' + String(r3) + ', ' + toasts.join() + ')', r3 !== false && P.on === true && toasts.indexOf(i18n.t('modules.practice.leave')) === -1);
    check('practice start: party bots stop as on a server change (' + botStops.join() + ')', botStops.join() === 'true' && w.userBots.isAlive === false);
    try { P.stop(); } catch (e) { }
    delete w._lmBotsStop; delete w.userBots;
    /* a live settings import (syncV2ImportBundle) wrote lmPracticeCfg: read again, and the
     * next Start keeps it instead of writing the old settings back */
    const ls: Record<string, string> = {};
    w.localStorage = { getItem: (k: string) => (k in ls ? ls[k] : null), setItem: (k: string, v: string) => { ls[k] = String(v); } };
    /* #269: lmPracticeCfg is a section of the one stored document: the import writes it through the page store */
    const pageW = () => wObj['lmStore'] as { getItem(k: string): string | null; setItem(k: string, v: string): void };
    const putCfg = (v: string) => { pageW().setItem('lmPracticeCfg', v); };
    const cfgNow = (): unknown => JSON.parse(pageW().getItem('lmPracticeCfg') || 'null');
    putCfg(JSON.stringify(Object.assign(S.withDefaults({}, 'split'), { exercise: 'split' })));
    const beforeCfg = P.config().exercise;
    P.reloadCfg();
    try { P.start(); } catch (e) { }
    try { P.stop(); } catch (e) { }
    check('practice: an imported settings change is read again and kept by Start (' + beforeCfg + ' -> ' + P.config().exercise + ')',
        beforeCfg !== 'split' && P.config().exercise === 'split' && (cfgNow() as { exercise: string }).exercise === 'split');
    /* an import during a run: restart() (HUD restart, Play after the run) does not write the run's
     * older settings back over the stored ones, and the next run uses the imported settings
     * (the stub DOM has no HUD: start() throws after the session is made, as in the check above) */
    try { P.start(); } catch (e) { }
    const runEx = P.state().exercise;
    putCfg(JSON.stringify(Object.assign(S.withDefaults({}, 'dodge'), { exercise: 'dodge' })));
    P.reloadCfg();
    try { P.restart(); } catch (e) { }
    const afterImport = [(cfgNow() as { exercise: string }).exercise, P.state().exercise, P.config().exercise];
    /* a restart without an import repeats the run and still leaves the stored settings alone */
    putCfg(JSON.stringify(Object.assign(S.withDefaults({}, 'escape'), { exercise: 'escape' })));
    try { P.restart(); } catch (e) { }
    const again = [(cfgNow() as { exercise: string }).exercise, P.state().exercise];
    try { P.stop(); } catch (e) { }
    check('practice: an import during a run survives the restart, which uses it (' + runEx + ' -> ' + afterImport.join('/') + ', again ' + again.join('/') + ')',
        runEx === 'split' && afterImport.join() === 'dodge,dodge,dodge' && again.join() === 'escape,dodge');
    /* EL2-4: entered from Expanding Land, Practice is no Expanding Land client (its eat FX, death
     * cinematic, shake and 650 ms death UI lock that dropped showMenu); the end restores the mode */
    const tp = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/el-teams.js'), 'utf8').replace(/\r\n/g, '\n');
    const isElA = tp.indexOf('function _isExpandingLandClient('), isElB = tp.indexOf('\n}\n', isElA);
    vm.runInContext(tp.slice(isElA, isElB) + '\n}\nwindow._isExpandingLandClient = _isExpandingLandClient;', wObj);
    Object.assign(w.legendmod, { ws: 'wss://ffa.legendmod.ml:8080', serverType: 'expandingland', isLegendWorld: true, gameMode: ':expandingland', play: false });
    w.spects = [];
    /* the server's counts (the Expanding Land tick rate of opcode 203: the stats HUD shows it on any
     * server) and a join entrance still running: a new connection drops both (_lmConnResetServer) */
    const elLm = w.legendmod as PracticeLM & { serverHz?: number; _elWorldEntrance?: { active: boolean; startTime: number } | null; _lmClearServerCounts?: () => void };
    elLm.serverHz = 25;
    elLm._elWorldEntrance = { active: true, startTime: 0 };
    elLm._lmClearServerCounts = function () { elLm.serverHz = 0; };
    try { P.start(); } catch (e) { }
    const inPractice = [P.on, w.legendmod.gameMode, w._isExpandingLandClient!(w.legendmod)];
    const elLeft = [elLm.serverHz, elLm._elWorldEntrance ? 'entrance' : 'none'];
    try { P.stop(); } catch (e) { }
    delete elLm._lmClearServerCounts;
    check('EL2-4: Practice entered from Expanding Land is no Expanding Land client; the end restores the mode (' + inPractice.join() + ' -> ' + w.legendmod.gameMode + ')',
        isElA > 0 && inPractice.join() === 'true,:ffa,false' && w.legendmod.gameMode === ':expandingland' && P.on === false);
    check('EL2-4: Practice entered from Expanding Land keeps neither its tick rate on the stats HUD nor its running join entrance (' + elLeft.join() + ')',
        elLeft.join() === '0,none');
}

/* ---------- the window open pauses the arena: split and feed keys pressed meanwhile are dropped (they all fired on resume) ---------- */
{
    const uiSrc = _lmReadSource(_lmResolvePath('ogario/modules/' + 'practice.js'));
    const nsSrc = _lmReadSource(_lmResolvePath('ogario/modules/utils/' + '_namespace.js'));
    const escSrc = _lmReadSource(_lmResolvePath('ogario/modules/utils/' + 'html-escape.js'));
    /* the shared window owners as the page loads them: ui-kit.js, then modal-chrome.js (LM.ui.windowControl) */
    const kitSrc = _lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'ui-kit.js')) + '\n' + _lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'modal-chrome.js'));
    interface StubEl {
        style: { setProperty(): void; getPropertyValue: () => string };
        classList: { add(): void; remove(): void; toggle(c?: string, on?: boolean): void; contains: () => boolean };
        dataset: Record<string, string>;
        attrs: Record<string, string>;
        textContent?: string;
        dir?: string;
        appendChild<T>(c: T): T;
        removeChild(): void;
        addEventListener(): void;
        setAttribute(k: string, v: string): void;
        getAttribute(k: string): string | null;
        querySelector: () => null;
        querySelectorAll: () => never[];
        insertBefore(): void;
        focus(): void;
        offsetWidth: number;
        parentNode: { style: Record<string, unknown> };
    }
    const elStub = (): StubEl => ({ style: { setProperty() {}, getPropertyValue: () => '' }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {}, attrs: {}, appendChild<T>(c: T) { return c; }, removeChild() {}, addEventListener() {}, setAttribute(k: string, v: string) { this.attrs[k] = v; }, getAttribute(k: string) { return this.attrs[k] || null; }, querySelector: () => null, querySelectorAll: () => [], insertBefore() {}, focus() {}, offsetWidth: 0, parentNode: { style: {} } });
    /** the body classes practice.js toggles (lm-pr-on while its bar shows) */
    const bodyCls: Record<string, boolean> = {};
    interface PauseWindow {
        Math: Math;
        JSON: JSON;
        Date: DateConstructor;
        ArrayBuffer: ArrayBufferConstructor;
        Uint8Array: Uint8ArrayConstructor;
        DataView: DataViewConstructor;
        Map: MapConstructor;
        Set: SetConstructor;
        Object: ObjectConstructor;
        Array: ArrayConstructor;
        Number: NumberConstructor;
        String: StringConstructor;
        isFinite: typeof isFinite;
        console: Console;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
        document: {
            getElementById: () => null;
            createElement: (t?: string) => StubEl;
            createTextNode: () => StubEl;
            addEventListener(): void;
            head: StubEl;
            body: StubEl;
            documentElement: StubEl;
            activeElement: null;
            querySelector: () => null;
        };
        toastr: { info(): void; success(): void; warning(): void; error(): void };
        performance: { now: () => number };
        setInterval: () => number;
        clearInterval(): void;
        setTimeout: () => number;
        clearTimeout(): void;
        requestAnimationFrame: () => number;
        cancelAnimationFrame(): void;
        addEventListener(): void;
        removeEventListener(): void;
        getComputedStyle: () => { getPropertyValue: () => string };
        window?: PauseWindow;
        LMPractice?: {
            start(o: Record<string, unknown>): void;
            stop(): void;
            open(): void;
            close(): void;
            state(): { paused: boolean };
        };
        LMPracticeSim?: PracticeSimApi;
        legendmod?: { handleMessage(): void; play: boolean; socket: { send(b: ArrayBuffer): void } | null; ws: string; closeConnection(): void; flushCellsData(): void; _lmLeave?(newSession?: boolean): number };
        LMi18n?: { setLang(lang: string, opts?: { save?: boolean }): void };
    }
    /** a fresh fake page for practice.js (the global object of a vm context) */
    const mkWin = (): Record<string, unknown> => ({
        Math, JSON, Date, ArrayBuffer, Uint8Array, DataView, Map, Set, Object, Array, Number, String, isFinite, console,
        /* #212 review: a page storage that keeps what it is given (a finished run reads the stored records again) */
        localStorage: ((ls: Record<string, string>) => ({ getItem: (k: string) => (k in ls ? ls[k] : null), setItem: (k: string, v: string) => { ls[k] = String(v); } }))({}),
        document: { getElementById: () => null, createElement: elStub, createTextNode: () => elStub(), addEventListener() {}, head: elStub(), body: Object.assign(elStub(), { classList: { add() {}, remove() {}, contains: () => false, toggle(c: string, on: boolean) { bodyCls[c] = on; } } }), documentElement: elStub(), activeElement: null, querySelector: () => null },
        toastr: { info() {}, success() {}, warning() {}, error() {} },
        performance: { now: () => 0 }, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
        requestAnimationFrame: () => 1, cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '' })
    });
    const wObj = mkWin();
    wObj['window'] = wObj;
    vm.createContext(wObj);
    const w = wObj as unknown as PauseWindow;
    i18n(wObj);
    vm.runInContext(nsSrc + '\n' + escSrc + '\n' + kitSrc + sourcePaths.readWorldSetters() + sourcePaths.readReplaySetters(), wObj);
    vm.runInContext(simSrc, wObj);
    vm.runInContext(uiSrc, wObj);
    const P = w.LMPractice!, PS = w.LMPracticeSim!;
    const built: StubEl[] = [];
    const origCe = w.document.createElement;
    w.document.createElement = function (t?: string) { const e = origCe(t); built.push(e); return e; };
    w.legendmod = { handleMessage() {}, play: false, socket: null, ws: '', closeConnection() {}, flushCellsData() {}, _lmLeave: leaveIn(wObj) };
    let err = '';
    try { P.start({}); } catch (e) { err = (e as Error).message; }
    const barOn = bodyCls['lm-pr-on'];
    const ins: string[] = [], orig = PS.input;
    PS.input = function (this: unknown, pw: SimWorld, c: { t: string; x?: number; y?: number; n?: number }) { ins.push(c.t); return orig.apply(this, [pw, c]); };
    try { P.open(); } catch (e) { err = err || (e as Error).message; }
    const sock = w.legendmod.socket!, keys = (): void => [17, 21].forEach((op) => sock.send(new Uint8Array([op]).buffer));
    keys();
    const paused = ins.join();
    P.close(); ins.length = 0;
    keys();
    check('practice: split / feed while the window is open are dropped, after it closes they play (' + [err, P.state().paused, paused, ins.join()].join(' | ') + ')',
        !err && paused === '' && ins.join() === 'split,eject');
    try { P.stop(); } catch (e) { }
    check('practice: the body class lm-pr-on while the Practice bar shows (the phone top centre column keys on it), gone after the end (' + barOn + ' -> ' + bodyCls['lm-pr-on'] + ')',
        barOn === true && bodyCls['lm-pr-on'] === false);
    /* shared LocalizedControls: live language switch relabels header/buttons and toggles RTL dir; labels kept across close */
    P.open();
    const dlg = built.find((e) => e.attrs && e.attrs['id'] === 'lm-pr');
    const closeB = built.filter((e) => e.attrs && e.attrs['class'] === 'lm-pr-b' && e.textContent === '\u2715').pop();
    w.LMi18n!.setLang('el', { save: false });
    const elTitle = dlg && dlg.attrs['aria-label'], elClose = closeB && closeB.attrs['title'];
    w.LMi18n!.setLang('ar', { save: false });
    const arDir = dlg && dlg.dir;
    P.close();
    w.LMi18n!.setLang('en', { save: false });
    P.open();
    const enTitle = dlg && dlg.attrs['aria-label'], enDir = dlg && dlg.dir;
    P.close();
    w.document.createElement = origCe;
    check('practice UI: shared LocalizedControls relabels on language change, toggles RTL dir and keeps labels across close',
        elTitle === i18n.t('modules.practice.title', null, 'el') && elClose === i18n.t('modules.practice.close', null, 'el') &&
        arDir === 'rtl' && enTitle === i18n.t('modules.practice.title', null, 'en') && enDir === 'ltr',
        JSON.stringify({ elTitle, wantElTitle: i18n.t('modules.practice.title', null, 'el'), elClose, wantElClose: i18n.t('modules.practice.close', null, 'el'), arDir, enTitle, enDir }));

    /* LC-5: N start / stop cycles, each with the window opened and closed by Esc, in a page whose
     * timers, animation frames, window listeners and sockets are kept in a resource ledger
     * (lib/resource-ledger.ts): after every cycle nothing the module took is left (session timer,
     * hudTimer, overlay painter, Esc keydown listener). The cycles vary the way a session ends: Stop,
     * Back to game, a new connection closing the stand-in socket, a restart first, the window still
     * open when the session ends. */
    {
        const N = 20, LG = ledger.ledger(), C = LG.clock;
        /* drawRender: the game frame the overlay painter registers on (no frame of its own) */
        const dRen: { _lmPracticeOverlayFrame?: (() => void) | null } = {};
        const lObj: Record<string, unknown> = Object.assign(mkWin(), LG.globals(), { performance: { now: () => C.now }, drawRender: dRen });
        lObj['window'] = lObj;
        vm.createContext(lObj);
        i18n(lObj);
        vm.runInContext(nsSrc + '\n' + escSrc + '\n' + kitSrc + sourcePaths.readWorldSetters() + sourcePaths.readReplaySetters(), lObj);
        vm.runInContext(simSrc, lObj);
        vm.runInContext(uiSrc, lObj);
        const LP: { start(o: Record<string, unknown>): void; stop(rejoin?: boolean): void; restart(): void; open(): void; isOpen(): boolean; state(): { on: boolean } } = vm.runInContext('LMPractice', lObj);
        const lm: { handleMessage(): void; play: boolean; socket: { close(): void } | null; ws: string; closeConnection(): void; flushCellsData(): void; _lmLeave(newSession?: boolean): number } =
            { handleMessage() {}, play: false, socket: null, ws: '', closeConnection() {}, flushCellsData() {}, _lmLeave: leaveIn(lObj) };
        lObj['legendmod'] = lm;
        /* Esc as the browser delivers it: to every keydown listener of the window */
        const esc = (): void => {
            for (const f of [...(LG.listeners.m.get('keydown') || [])]) if (typeof f === 'function') f({ key: 'Escape', keyCode: 27, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {}, stopPropagation() {} });
        };
        /* the shared window stylesheet first: its accent observer (ui-kit.js, one for the page's life,
         * made by the first window that opens) is not Practice's */
        vm.runInContext('LM.theme.uiKit()', lObj);
        /* the close route's one key listener (modal-chrome.js, made with the first window on it, for the page's life,
         * #266 FX-UI-19) is not Practice's either: Practice's close key is a place on it */
        vm.runInContext('LM.ui.windowControl({ root: function () { return null; }, close: function () { } }).listen()', lObj);
        const base = LG.snapshot(), leftover: string[] = [], held: string[] = [];
        let errs = '';
        for (let i = 0; i < N; i++) {
            try {
                LP.start({});
                C.advance(250 + 7 * i);
                LG.frames.step(); LG.frames.step();
                if (i % 2) { LP.restart(); C.advance(100); LG.frames.step(); }
                LP.open();
                const inUse = LG.diff(base);
                if (i === 0) held.push(JSON.stringify(inUse));
                if (typeof dRen._lmPracticeOverlayFrame !== 'function') errs += 'cycle ' + i + ': no overlay painter; ';
                C.advance(60);
                esc();
                if (LP.isOpen()) errs += 'cycle ' + i + ': Esc left the window open; ';
                if (i % 4 === 3) LP.open(); /* the session ends with the window open, Esc closes it afterwards */
                if (i % 3 === 0) LP.stop(false);
                else if (i % 3 === 1) LP.stop(true);
                else if (lm.socket) lm.socket.close(); /* a new connection's closeConnection() */
                else errs += 'cycle ' + i + ': no stand-in socket; ';
                if (i % 4 === 3) esc();
                /* given back at once (a frame cancelled, not ending itself at its next run), and still
                 * nothing after a second of timers and frames */
                const now = LG.diff(base);
                C.advance(1000);
                LG.frames.step();
                const d = LG.diff(base);
                if (dRen._lmPracticeOverlayFrame != null) errs += 'cycle ' + i + ': overlay painter left; ';
                if (Object.keys(now).length || Object.keys(d).length || LP.state().on || LP.isOpen()) leftover.push(i + ':' + JSON.stringify(now) + ' ' + JSON.stringify(d) + (LP.state().on ? ' session on' : '') + (LP.isOpen() ? ' window open' : ''));
            } catch (e) { errs += 'cycle ' + i + ': ' + String(e) + '; '; }
        }
        check('practice: ' + N + ' start / stop cycles with Esc leave no timer, frame, overlay painter, listener or socket (in use during a cycle: ' + held.join() + ')',
            !errs && !leftover.length && held[0] === JSON.stringify({ intervals: 2 }),
            errs + leftover.join(' | '));
    }
    /* #142: Practice overlay paints natively via PixiJS FX layer 3 without allocating lm-pr-overlay DOM canvas,
     * removes any stale DOM overlay once PixiJS takes over, and falls back to DOM canvas when _lmPixiCtxFor is null */
    {
        let pxMode = false, domEnsures = 0, domRemoves = 0, pxLayers: number[] = [], pxArcs = 0, pxTexts = 0;
        const domCanvas = {
            width: 0, height: 0,
            parentNode: { removeChild(n: unknown) { if (n === domCanvas) domRemoves++; } },
            getContext() { return { clearRect() {}, save() {}, restore() {}, setTransform() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, fillText() {}, lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '', textBaseline: '' }; }
        };
        const pxCtx = {
            save() {}, restore() {}, setTransform() {}, globalAlpha: 1, globalCompositeOperation: 'source-over',
            setLineDash() {}, lineCap: 'butt', lineJoin: 'miter', lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '', textBaseline: '',
            beginPath() {}, moveTo() {}, lineTo() {}, arc() { pxArcs++; }, fill() {}, stroke() {}, fillText() { pxTexts++; }
        };
        const dRen: { scale: number; camX: number; camY: number; canvasWidth: number; canvasHeight: number; _lmPracticeOverlayFrame?: (() => void) | null; _lmPixiCtxFor(k: number): unknown } = {
            scale: 0.5, camX: 0, camY: 0, canvasWidth: 1600, canvasHeight: 900,
            _lmPixiCtxFor(k: number) { pxLayers.push(k); return pxMode ? pxCtx : null; }
        };
        const baseWin = mkWin();
        const page: Record<string, unknown> = Object.assign(baseWin, {
            drawRender: dRen,
            document: Object.assign(baseWin['document'] as Record<string, unknown>, {
                getElementById(id: string) { return id === 'canvas' ? { getBoundingClientRect: () => ({ width: 1600, height: 900 }) } : null; }
            }),
            legendmod: { handleMessage() {}, play: false, socket: null, ws: '', closeConnection() {}, flushCellsData() {} }
        });
        page['window'] = page;
        vm.createContext(page);
        i18n(page);
        vm.runInContext(nsSrc + '\n' + escSrc + '\n' + kitSrc + sourcePaths.readWorldSetters() + sourcePaths.readReplaySetters(), page);
        const lmPg = page['LM'] as { ui: { ensureOverlayCanvas(_g: unknown, cur: unknown, id: string): unknown; prepareOverlayCanvas(c: typeof domCanvas): unknown } };
        lmPg.ui.ensureOverlayCanvas = (_g: unknown, cur: unknown, id: string) => { if (id === 'lm-pr-overlay') domEnsures++; return cur || domCanvas; };
        lmPg.ui.prepareOverlayCanvas = (c: typeof domCanvas) => c.getContext();
        vm.runInContext(simSrc, page);
        vm.runInContext(uiSrc, page);
        const LP = vm.runInContext('LMPractice', page) as { start(o: Record<string, unknown>): void; stop(): void };
        LP.start({ exercise: 'dodge' });
        dRen._lmPracticeOverlayFrame!();
        const afterDomFallback = domEnsures === 1 && pxArcs === 0;
        pxMode = true;
        dRen._lmPracticeOverlayFrame!();
        const afterPixiNative = domEnsures === 1 && domRemoves === 1 && pxLayers.includes(3) && pxArcs > 0 && pxTexts > 0;
        LP.stop();
        check('practice overlay: native PixiJS FX layer 3 avoids DOM canvas and removes stale fallback (' + JSON.stringify({ domEnsures, domRemoves, pxLayers, pxArcs, pxTexts }) + ')',
            afterDomFallback && afterPixiNative);
    }

    /* #115 P15: an arena per check on a fake clock (performance.now() is clock.T, the session's 15 ms
     * timer runs by hand: tick); the sim calls practice.js makes are wrapped by the checks */
    interface ArenaSock { readyState: number; send(b: ArrayBuffer): void; close(): void }
    interface ArenaLM { handleMessage(dv: DataView): void; play: boolean; socket: ArenaSock | null; ws: string; closeConnection(): void; flushCellsData(): void; _lmLeave(newSession?: boolean): number; playingReplayServer?: string | null; _lmConnState?: string; _lmConnTo?(s: string): void; playerNick?: string }
    interface ArenaApi { on: boolean; start(c: Record<string, unknown>, o?: { confirm?: boolean; keepOpen?: boolean }): boolean; stop(rejoin?: boolean): void; restart(): void; open(): void; close(): void; isOpen(): boolean; state(): { on: boolean; paused?: boolean; errors?: number } }
    const mkArena = (extra?: Record<string, unknown>) => {
        const clock = { T: 1000 };
        const timers: Array<() => void> = [];
        const page: Record<string, unknown> = Object.assign(mkWin(), {
            performance: { now: () => clock.T },
            setInterval: (fn: () => void, ms: number) => { if (ms === 15) timers.push(fn); return 7; }
        }, extra || {});
        page['window'] = page;
        vm.createContext(page);
        i18n(page);
        vm.runInContext(nsSrc + '\n' + escSrc + '\n' + kitSrc + sourcePaths.readWorldSetters() + sourcePaths.readReplaySetters(), page);
        vm.runInContext(simSrc, page);
        vm.runInContext(uiSrc, page);
        const fed: ArrayBuffer[] = [];
        const lm: ArenaLM = { handleMessage(dv: DataView) { fed.push(dv.buffer); }, play: false, socket: null, ws: '', closeConnection() {}, flushCellsData() {}, _lmLeave: leaveIn(page) };
        page['legendmod'] = lm;
        const P: ArenaApi = vm.runInContext('LMPractice', page);
        const PS: PracticeSimApi = vm.runInContext('LMPracticeSim', page);
        const tick = (dt: number): void => { clock.T += dt; const fn = timers[timers.length - 1]; if (fn) fn(); };
        const send = (op: number): void => { if (lm.socket) lm.socket.send(new Uint8Array([op]).buffer); };
        return { page, clock, P, PS, lm, fed, timers, tick, send };
    };

    /* the loop's timing: a 40 ms tick reached exactly, at most 4 steps per wake, more than 200 ms behind
     * dropped (a spike, a hidden tab), and while the window is open an empty frame every 500 ms */
    {
        const A = mkArena();
        let steps = 0, err = '';
        const step0 = A.PS.step;
        A.PS.step = function (this: unknown, sw: SimWorld) { steps++; return step0.apply(this, [sw]); };
        const n = (dt: number): number => { steps = 0; A.tick(dt); return steps; };
        let got: number[] = [], quiet = -1, fedQuiet = -1, idle = -1, fedIdle = -1;
        try {
            A.P.start({}, { confirm: true });
            got = [n(39.5), n(0.5), n(5000), n(39), n(1), n(1000), n(1000), n(1000)];
            A.P.open();
            let at = A.fed.length;
            quiet = n(400); fedQuiet = A.fed.length - at;
            at = A.fed.length;
            idle = n(101); fedIdle = A.fed.length - at;
            A.P.stop(false);
        } catch (e) { err = String(e); }
        check('practice loop timing: 40 ms boundary, 4-step cap, 200 ms discard, hidden tab, idle frame while paused (' + [got.join(), quiet, fedQuiet, idle, fedIdle, err].join(' | ') + ')',
            !err && got.join() === '0,1,4,0,1,4,4,4' && quiet === 0 && fedQuiet === 0 && idle === 0 && fedIdle > 0);
    }

    /* a sim step that always throws: the loop counts it and stops the run after 20 errors (as feed does for
     * packets), teardown giving the connection back */
    {
        const A = mkArena();
        let err = '', ticks = 0, onAt = -1, sockAfter: unknown = 'unset', playAfter = true;
        const step0 = A.PS.step;
        try {
            A.P.start({}, { confirm: true });
            const sockBefore = !!A.lm.socket;
            A.PS.step = function (this: unknown) { throw new Error('boom'); };
            for (; ticks < 40 && A.P.state().on; ticks++) A.tick(40);
            onAt = A.P.state().on ? 1 : 0;
            sockAfter = A.lm.socket; playAfter = A.lm.play;
            check('practice loop: a sim step that always throws stops the run after 21 errors and teardown restores the connection (' + [sockBefore, ticks, onAt, err].join(' | ') + ')',
                sockBefore && ticks === 21 && onAt === 0 && sockAfter === null && !playAfter);
        } catch (e) { err = String(e); check('practice loop: throwing step (' + err + ')', false); }
        A.PS.step = step0;
        try { A.P.stop(false); } catch (e) { }
    }

    /* an empty nick: the session's practice name is the connection's nick only while it runs; a nick
     * there was stays */
    {
        const A = mkArena();
        const seen: string[] = [];
        let err = '';
        try {
            A.lm.playerNick = '';
            A.P.start({}, { confirm: true }); seen.push(String(A.lm.playerNick)); A.P.restart(); seen.push(String(A.lm.playerNick));
            A.P.stop(false); seen.push(JSON.stringify(A.lm.playerNick));
            A.lm.playerNick = 'Me';
            A.P.start({}, { confirm: true }); seen.push(String(A.lm.playerNick));
            A.P.stop(false); seen.push(String(A.lm.playerNick));
        } catch (e) { err = String(e); }
        check('practice: an empty nick gets the practice name only for the session, a nick there was stays (' + [seen.join(' | '), err].join(' | ') + ')',
            !err && !!seen[0] && seen[1] === seen[0] && seen[2] === '""' && seen[3] === 'Me' && seen[4] === 'Me');
    }

    /* a finished run (w.over) takes no move, split or feed; spawn with the window closed starts it again */
    {
        const A = mkArena();
        const worlds: SimWorld[] = [], ins: string[] = [];
        const cw0 = A.PS.createWorld, in0 = A.PS.input;
        A.PS.createWorld = function (this: unknown, c: Record<string, unknown>, o?: { bare?: boolean }) { const nw = cw0.apply(this, [c, o]); worlds.push(nw); return nw; };
        A.PS.input = function (this: unknown, pw: SimWorld, c: { t: string; x?: number; y?: number; n?: number }) { ins.push(c.t); return in0.apply(this, [pw, c]); };
        let err = '', over = '', again = '';
        try {
            A.P.start({}, { confirm: true });
            const w0 = worlds[0];
            if (w0) w0.over = true;
            A.send(17); A.send(21);
            over = ins.join(); ins.length = 0;
            A.send(0);
            A.send(17);
            again = ins.join();
            A.P.stop(false);
        } catch (e) { err = String(e); }
        const w1 = worlds[1];
        check('practice: a finished run drops split / feed, spawn with the window closed starts a new run that takes them (' + [over, worlds.length, again, err].join(' | ') + ')',
            !err && over === '' && worlds.length === 2 && !!w1 && !w1.over && again === 'split');
    }

    /* one result per run: the run's over is recorded once however long the loop keeps waking; a
     * spawn after the window closes starts the next run, whose over is the second record */
    {
        const A = mkArena();
        const N = 5;
        let recs = 0, err = '';
        const step0 = A.PS.step, rr0 = A.PS.recordRun;
        A.PS.step = function (this: unknown, sw: SimWorld) { const r = step0.apply(this, [sw]); if (sw.tick >= N && !sw.over) A.PS.finish(sw, 'time'); return r; };
        A.PS.recordRun = function (this: unknown, st: unknown, key: string, res: { score: number; ok: boolean; ticks: number }, g: number[], t: number) { recs++; return rr0.apply(this, [st, key, res, g, t]); };
        const seen: number[] = [];
        try {
            A.P.start({}, { confirm: true });
            A.tick(160); seen.push(recs);
            A.tick(40); seen.push(recs);
            for (let i = 0; i < 5; i++) A.tick(600);
            seen.push(recs, A.P.isOpen() ? 1 : 0);
            A.P.close();
            A.send(0);
            for (let i = 0; i < 6; i++) A.tick(40);
            seen.push(recs);
            for (let i = 0; i < 5; i++) A.tick(600);
            seen.push(recs);
            A.P.stop(false);
        } catch (e) { err = String(e); }
        check('practice: one record per run (' + seen.join() + (err ? ' | ' + err : '') + ')', !err && seen.join() === '0,1,1,1,2,2');
    }

    /* #129 (owner decision): a run with autoplay on at any time is no personal best (no best, no
     * ghost): its history entry is marked assisted (a: true); the latch is the run's, the next run
     * without autoplay is a personal best again */
    {
        const A = mkArena();
        const N = 5;
        let err = '';
        const step0 = A.PS.step, rr0 = A.PS.recordRun;
        type Rec = ReturnType<PracticeSimApi['recordRun']>;
        const recs: Rec[] = [];
        A.PS.step = function (this: unknown, sw: SimWorld) { const r = step0.apply(this, [sw]); if (sw.tick >= N && !sw.over) A.PS.finish(sw, 'time'); return r; };
        A.PS.recordRun = function (this: unknown, ...a: Parameters<PracticeSimApi['recordRun']>) { const r = rr0.apply(this, a); recs.push(r); return r; };
        const seen: string[] = [];
        const desc = (r: Rec | undefined): string => !r ? 'none' : (r.best ? 'best' : 'nobest') + '/' + Object.keys(r.store.best).length + '/' + JSON.stringify(r.store.hist.map((h) => (h as { a?: boolean }).a === true ? 'a' : 'm'));
        try {
            A.P.start({}, { confirm: true });
            A.page['autoPlay'] = true;
            A.tick(40);
            A.page['autoPlay'] = false;
            A.tick(160); A.tick(40);
            seen.push(desc(recs[0]));
            A.P.close();
            A.send(0);
            for (let i = 0; i < 6; i++) A.tick(40);
            seen.push(desc(recs[1]));
            A.P.stop(false);
        } catch (e) { err = String(e); }
        check('practice: a run with autoplay on for a moment: a history entry marked assisted, no personal best; the next run without it is one (' + seen.join(' ; ') + (err ? ' | ' + err : '') + ')',
            !err && seen.join(' ; ') === 'nobest/0/["a"] ; best/1/["a","m"]');
    }

    /* #212 review (finding 6): a finished run is put over the records stored now (another tab's run stays);
     * when the storage refuses the save, the session copy keeps the run and the next one is put over it */
    {
        /* (#269: lmPracticeStore is a section of the one stored document: another tab's run reaches this tab as a change of
         * the document, its storage event) */
        type PageEv = (ev: { key: string; newValue: string | null; storageArea: unknown }) => void;
        const runTwice = (ls: { getItem(k: string): string | null; setItem(k: string, v: string): void }, between: (page: Record<string, unknown>, evs: PageEv[]) => void): string => {
            const evs: PageEv[] = [];
            const A = mkArena({ localStorage: ls, addEventListener: (t: string, fn: PageEv) => { if (t === 'storage') evs.push(fn); } });
            const N = 5;
            const step0 = A.PS.step, rr0 = A.PS.recordRun;
            const hist: number[] = [];
            A.PS.step = function (this: unknown, sw: SimWorld) { const r = step0.apply(this, [sw]); if (sw.tick >= N && !sw.over) A.PS.finish(sw, 'time'); return r; };
            A.PS.recordRun = function (this: unknown, ...a: Parameters<PracticeSimApi['recordRun']>) { const r = rr0.apply(this, a); hist.push(r.store.hist.length); return r; };
            try {
                A.P.start({}, { confirm: true });
                A.tick(160); A.tick(40);
                A.P.close();
                between(A.page, evs);
                A.send(0);
                for (let i = 0; i < 6; i++) A.tick(40);
                A.P.stop(false);
            } catch (e) { return String(e); }
            return hist.join();
        };
        const kept: Record<string, string> = {};
        const keptLs = { getItem: (k: string) => (k in kept ? kept[k]! : null), setItem: (k: string, v: string) => { kept[k] = v; }, removeItem: (k: string) => { delete kept[k]; } };
        const peer = runTwice(keptLs, (page, evs) => {
            (page['lmStore'] as { flush(): boolean }).flush();
            const doc = JSON.parse(kept['lmStore'] || '{}') as Record<string, unknown>, st = doc['lmPracticeStore'] as { hist: unknown[] } | undefined;
            if (st) { st.hist.push(st.hist[0]); kept['lmStore'] = JSON.stringify(doc); evs.forEach((fn) => fn({ key: 'lmStore', newValue: kept['lmStore']!, storageArea: keptLs })); }
        });
        const full = runTwice({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }, () => {});
        check('#212 review practice: a run is put over the records stored now (another tab\'s run stays: ' + peer + '), a refused save keeps the session copy (' + full + ')',
            peer === '1,3' && full === '1,2');
    }

    /* re-entrancy: a listener inside handleMessage restarts the run on the first packet of a stepping
     * frame. No packet of the old world reaches the client after that (before: the rest of its frame),
     * its errors are not the new run's, and the old run's timer steps nothing any more */
    for (const throws of [false, true]) {
        const A = mkArena();
        const of = new Map<ArrayBuffer, SimWorld>(), worlds: SimWorld[] = [];
        const ef0 = A.PS.encodeFrame, cw0 = A.PS.createWorld, step0 = A.PS.step;
        A.PS.encodeFrame = function (this: unknown, sw: SimWorld, v: { known: Map<number, unknown> }) { const out = ef0.apply(this, [sw, v]); out.forEach((b) => of.set(b, sw)); return out; };
        A.PS.createWorld = function (this: unknown, c: Record<string, unknown>, o?: { bare?: boolean }) { const nw = cw0.apply(this, [c, o]); worlds.push(nw); return nw; };
        let steps = 0, armed = false, restarted = false, oldAfter = 0, frameLen = 0, err = '';
        A.PS.step = function (this: unknown, sw: SimWorld) { steps++; return step0.apply(this, [sw]); };
        A.lm.handleMessage = function (dv: DataView) {
            const sw = of.get(dv.buffer);
            if (restarted && sw === worlds[0]) { oldAfter++; if (throws) throw new Error('old world packet'); }
            if (armed) { armed = false; restarted = true; A.P.restart(); }
        };
        let newFed = 0, staleSteps = -1, errors: unknown = -1;
        try {
            A.P.start({}, { confirm: true });
            armed = true;
            A.tick(40);
            frameLen = [...of.values()].filter((sw) => sw === worlds[0]).length;
            /* the old run's timer wakes once more */
            const stale = A.timers[0];
            steps = 0; A.clock.T += 40;
            if (stale) stale();
            staleSteps = steps;
            A.lm.handleMessage = function (dv: DataView) { if (of.get(dv.buffer) === worlds[1]) newFed++; };
            A.tick(40);
            errors = A.P.state().errors;
        } catch (e) { err = String(e); }
        const on = A.P.on;
        try { A.P.stop(false); } catch (e) { }
        check('practice: a restart inside handleMessage' + (throws ? ' (old packets throw)' : '') + ' feeds no old-world packet after it, the old timer steps nothing, the new run plays with no errors (' +
            [frameLen, oldAfter, staleSteps, newFed, String(errors), on, err].join(' | ') + ')',
            !err && frameLen > 1 && oldAfter === 0 && staleSteps === 0 && newFed > 0 && errors === 0 && on === true && worlds.length === 2);
    }

    /* the stand-in socket sends only while it is the session's and the client's: a socket of an
     * ended run, or one the client replaced without closing it, decodes nothing */
    {
        const A = mkArena();
        const ins: string[] = [], in0 = A.PS.input;
        A.PS.input = function (this: unknown, pw: SimWorld, c: { t: string; x?: number; y?: number; n?: number }) { ins.push(c.t); return in0.apply(this, [pw, c]); };
        const split = (s: ArenaSock | null): void => { if (s) s.send(new Uint8Array([17]).buffer); };
        const got: string[] = [];
        let err = '';
        try {
            A.P.start({}, { confirm: true });
            const s1 = A.lm.socket;
            A.P.restart();
            split(s1); got.push(ins.join() || '-'); ins.length = 0;
            const s2 = A.lm.socket;
            A.lm.socket = { readyState: 1, send() {}, close() {} };
            split(s2); got.push(ins.join() || '-'); ins.length = 0;
            A.lm.socket = s2;
            split(s2); got.push(ins.join() || '-');
            A.P.stop(false);
        } catch (e) { err = String(e); }
        check('practice: a stale or replaced stand-in socket sends nothing, the live one does (' + got.join() + (err ? ' | ' + err : '') + ')', !err && got.join() === '-,-,split');
    }

    /* keepOpen: started from the open window, the run waits paused (the arena shows: one empty
     * frame) and drops split / feed until the window closes; input queued before a pause survives
     * it and plays after its latency */
    {
        const A = mkArena();
        const ins: string[] = [], worlds: SimWorld[] = [];
        const in0 = A.PS.input, cw0 = A.PS.createWorld;
        A.PS.input = function (this: unknown, pw: SimWorld, c: { t: string; x?: number; y?: number; n?: number }) { ins.push(c.t); return in0.apply(this, [pw, c]); };
        A.PS.createWorld = function (this: unknown, c: Record<string, unknown>, o?: { bare?: boolean }) { const nw = cw0.apply(this, [c, o]); worlds.push(nw); return nw; };
        const got: unknown[] = [];
        let err = '';
        try {
            A.P.open();
            A.P.start({}, { keepOpen: true, confirm: true });
            got.push(A.P.state().paused, A.P.isOpen(), A.fed.length > 0);
            A.send(17); A.send(21); got.push(ins.join() || '-'); ins.length = 0;
            A.P.close();
            got.push(A.P.state().paused);
            A.send(17); A.send(21); got.push(ins.join()); ins.length = 0;
            A.P.stop(false);
            A.P.start({ latency: 80 }, { confirm: true });
            const cw = worlds[worlds.length - 1];
            const mv = new DataView(new ArrayBuffer(13)); mv.setUint8(0, 16); mv.setInt32(1, 321, true); mv.setInt32(5, -45, true);
            if (A.lm.socket) A.lm.socket.send(mv.buffer);
            A.P.open(); A.P.close();
            got.push(cw ? cw.inQ.length : -1);
            A.tick(40); A.tick(40); A.tick(40);
            const h = cw ? A.PS.human(cw) : null;
            got.push(cw ? cw.inQ.length : -1, h ? h.mx + '/' + h.my : '-');
            A.P.stop(false);
        } catch (e) { err = String(e); }
        check('practice: keepOpen starts paused behind the open window, closing it resumes; input queued before a pause survives it (' + got.join() + (err ? ' | ' + err : '') + ')',
            !err && got.join() === 'true,true,true,-,false,split,eject,1,0,321/-45');
    }

    /* Replay -> Practice: the first start leaves the replay through the one leave owner
     * (replay-runtime.js lmReplayLeave, also replayfunctions'): Replay Studio's dispose('left') once,
     * at the stand-in URL, replayStop 'left' once, the pause flag and playingReplayServer cleared, a
     * pending replay join dropped (Studio ticket and app request); a restart does none of it again,
     * and Back to game never joins the replay URL */
    {
        const rt = fs.readFileSync(path.join(root, 'LMexpress/engine/core/replay/replay-runtime.js'), 'utf8').replace(/\r\n/g, '\n');
        const evA = rt.indexOf('function _lmEvReplay('), evB = rt.indexOf('window._lmEvReplay = _lmEvReplay;', evA);
        /* Back to game asks the one replay-connection check (lmIsReplayConn) whether the last server is the replay */
        const rcA = rt.indexOf('function lmIsReplayConn('), rcB = rt.indexOf('window.lmIsReplayConn = lmIsReplayConn;', rcA);
        const evSrc = rt.slice(evA, evB) + 'window._lmEvReplay = _lmEvReplay;\n' + rt.slice(rcA, rcB) + 'window.lmIsReplayConn = lmIsReplayConn;\n';
        const res: string[] = [], want: string[] = [];
        for (const sc of [{ name: 'playing', on: true, paused: false, studio: true }, { name: 'paused', on: true, paused: true, studio: true },
            { name: 'stopped', on: false, paused: false, studio: true }, { name: 'no Studio', on: true, paused: true, studio: false }]) {
            const log: string[] = [], evs: string[] = [];
            const A = mkArena({
                LMEvents: { _has: () => true, emit(n: string, d: { reason?: string }) { evs.push(n + ':' + String(d.reason)); } },
                application: { cancelReplayJoin(t?: unknown) { log.push('cancelJoin:' + (t === undefined ? 'any' : 'ticket')); }, gameServerJoin(ws: string) { log.push('join:' + ws); } },
                _lmJoinPrevServer: () => { log.push('prevServer'); return true; }
            });
            let out = '';
            try {
                vm.runInContext(evSrc, A.page);
                const ev: (on: boolean, reason?: string) => void = vm.runInContext('_lmEvReplay', A.page);
                /* the Studio as replaystudio.js: its dispose sends replayStop itself once the connection is no replay */
                if (sc.studio) A.page['LMReplayStudio'] = { lib: {}, dispose(r: string) { log.push('dispose:' + r + '@' + A.lm.ws); if (A.page['_lmEvReplayOn'] && !/replay/.test(A.lm.ws)) ev(false, r); }, rejectPendingJoin() { log.push('reject'); } };
                A.page['_lmEvReplayOn'] = sc.on;
                vm.runInContext('lmSetReplayPaused(' + sc.paused + ')', A.page);
                Object.assign(A.lm, { ws: 'wss://imsolo.pro.replay:2000', playingReplayServer: 'k', _lmConnState: 'replay' });
                A.lm._lmConnTo = (s: string): void => { A.lm._lmConnState = s; };
                A.P.start({}, { confirm: true });
                out = [log.join(), evs.join() || '-', String(A.page['_lmReplayPaused']), String(A.lm.playingReplayServer)].join(' ');
                log.length = 0; evs.length = 0;
                A.P.restart();
                out += ' | restart ' + (log.join() || '-') + ' ' + (evs.join() || '-');
                log.length = 0;
                A.P.stop(true);
                out += ' | back ' + log.join();
            } catch (e) { out += ' threw ' + String(e); }
            res.push(sc.name + ': ' + out);
            want.push(sc.name + ': ' + (sc.studio ? 'reject,' : '') + 'cancelJoin:any' + (sc.studio ? ',dispose:left@lm-practice://local' : '') + ' ' +
                (sc.on ? 'replayStop:left' : '-') + ' false null | restart - - | back prevServer');
        }
        check('practice: Replay -> Practice leaves the replay once (Studio dispose, replayStop left, pause flag, playing replay, pending join), restart repeats nothing, Back never joins the replay URL',
            res.join(' || ') === want.join(' || '), res.join(' || '));
    }

    /* #146 LM-B08: synchronous close/teardown triggered inside flushCellsData / selectPlayer during Practice initialization */
    {
        let midInitErr = '', timerCount = 0;
        const A = mkArena();
        const lm = A.lm as unknown as { flushCellsData(): void; closeConnection?(): void };
        const origFlush = lm.flushCellsData;
        const origSetInterval = A.page['setInterval'];
        A.page['setInterval'] = ((...args: unknown[]) => {
            timerCount++;
            return (origSetInterval as (...a: unknown[]) => number).apply(A.page, args);
        }) as typeof A.page.setInterval;
        let firstFlush = true;
        lm.flushCellsData = function () {
            origFlush.call(lm);
            if (firstFlush) {
                firstFlush = false;
                A.P.stop(false);
            }
        };
        let started = false;
        try { started = A.P.start({}, { confirm: true }); } catch (e) { midInitErr = String(e); }
        check('practice LM-B08: synchronous stop inside flushCellsData during initialization does not throw and leaves no orphaned timer/session',
            !midInitErr && !started && timerCount === 0 && A.P.state().on === false, JSON.stringify({ midInitErr, started, timerCount, state: A.P.state() }));

        /* Re-audit B08: synchronous stop triggered inside lmSetGameMode(':ffa', 'practice start') */
        const B = mkArena();
        (B.lm as { gameMode?: string }).gameMode = ':expandingland';
        let modeErr = '', modeTimers = 0, modeStopFired = false;
        const origMode = (B.page as { lmSetGameMode: (m: string, why: string) => void }).lmSetGameMode;
        const origSetInt2 = B.page['setInterval'];
        B.page['setInterval'] = ((...args: unknown[]) => {
            modeTimers++;
            return (origSetInt2 as (...a: unknown[]) => number).apply(B.page, args);
        }) as typeof B.page.setInterval;
        (B.page as { lmSetGameMode: (m: string, why: string) => void }).lmSetGameMode = function (m: string, why: string) {
            origMode.call(B.page, m, why);
            if (why === 'practice start' && !modeStopFired) {
                modeStopFired = true;
                B.P.stop(false);
            }
        };
        let modeStarted = false;
        try { modeStarted = B.P.start({}, { confirm: true }); } catch (e) { modeErr = String(e); }
        check('practice B08-reentry: synchronous stop inside lmSetGameMode leaves P.on=false, socket=null, and 0 orphan timers',
            !modeErr && !modeStarted && modeTimers === 0 && !B.P.on && B.P.state().on === false && !(B.lm as { socket: unknown }).socket,
            JSON.stringify({ modeErr, modeStarted, modeTimers, on: B.P.on, sock: (B.lm as { socket: unknown }).socket }));

        /* a stop inside a restart's teardown (its flush's listeners): the restart ends there, no new run, the
         * connection's settings back, the menu shown (the stop found no session and was lost: the new run started) */
        const R = mkArena();
        R.P.start({}, { confirm: true });
        const rOnBefore = R.P.state().on === true;
        let rTimers = 0, rFired = false, rErr = '', rMenu = 0;
        const origSetInt3 = R.page['setInterval'];
        R.page['setInterval'] = ((...args: unknown[]) => { rTimers++; return (origSetInt3 as (...a: unknown[]) => number).apply(R.page, args); }) as typeof R.page.setInterval;
        const rApp = (R.page as { application?: { showMenu?: () => void } }).application;
        if (rApp) { const om = rApp.showMenu; rApp.showMenu = function () { rMenu++; if (om) om.call(rApp); }; }
        const rLm = R.lm as unknown as { flushCellsData(): void; socket: unknown; serverType: string };
        const rFlush = rLm.flushCellsData;
        rLm.flushCellsData = function () { rFlush.call(rLm); if (!rFired) { rFired = true; R.P.stop(false); } };
        try { R.P.restart(); } catch (e) { rErr = String(e); }
        check('practice B08-restart: a stop inside a restart\'s teardown ends the restart: no new run, no timer, no stand-in socket, settings back, menu shown',
            rOnBefore && rFired && !rErr && R.P.state().on === false && !R.P.on && rTimers === 0 && !rLm.socket && rLm.serverType !== 'private' && (!rApp || rMenu === 1),
            JSON.stringify({ rOnBefore, rFired, rErr, on: R.P.state().on, rTimers, sock: !!rLm.socket, serverType: rLm.serverType, rMenu, hasApp: !!rApp }));
    }

    /* #146 LM-B68: a listener of the stop's world flush starts a new live connection (generation 2, its own
     * socket and server state): the old session's stop writes nothing over it (play, server type,
     * integrity, game mode, token) and neither shows the menu nor rejoins; a normal stop still restores
     * the previous server and shows the menu */
    {
        type B68Lm = { play: boolean; socket: unknown; ws: string; serverType?: string; integrity?: boolean; connectionIntegrity?: boolean;
            connectionOpened?: boolean; gameMode?: string; _connectSeq?: number; flushCellsData(): void };
        const rows: string[] = [];
        for (const sc of ['normal', 'replaced-menu', 'replaced-rejoin']) {
            const log: string[] = [];
            const A = mkArena({
                application: { showMenu() { log.push('menu'); }, gameServerJoin(ws: string) { log.push('join:' + ws); } },
                _lmJoinPrevServer: () => { log.push('prevServer'); return true; }
            });
            const lm = A.lm as unknown as B68Lm;
            Object.assign(lm, { serverType: 'agario', integrity: true, connectionIntegrity: true, gameMode: ':teams', _connectSeq: 1, ws: 'wss://live.example:443' });
            let out = '';
            try {
                A.P.start({}, { confirm: true });
                if (sc !== 'normal') {
                    const flush0 = lm.flushCellsData;
                    const repl = { readyState: 1, send() { }, close() { } };
                    lm.flushCellsData = function () {
                        flush0.call(lm);
                        Object.assign(lm, { _connectSeq: (lm._connectSeq || 0) + 1, socket: repl, ws: 'wss://garix.example', serverType: 'garix',
                            integrity: false, connectionIntegrity: false, connectionOpened: true, play: true });
                    };
                }
                A.P.stop(sc === 'replaced-rejoin');
                out = [lm.play, lm.serverType, lm.integrity, lm.connectionIntegrity, lm.gameMode, log.join() || '-', A.P.state().on].join(' ');
            } catch (e) { out = 'threw ' + String(e); }
            rows.push(sc + ': ' + out);
        }
        check('practice LM-B68: a connection started from the stop\'s world flush keeps its state, no menu and no rejoin; a normal stop restores and shows the menu',
            rows.join(' || ') === 'normal: false agario true true :teams menu false || replaced-menu: true garix false false :ffa - false || replaced-rejoin: true garix false false :ffa - false',
            rows.join(' || '));
    }
    /* LM-B68 residual: the initial world flush has no stand-in socket to close. */
    {
        for (const stage of ['flush', 'restart-flush', 'selection', 'practice-event']) {
            const log: string[] = [];
            const A = mkArena({ application: { showMenu() { log.push('menu'); }, gameServerJoin() { log.push('join'); } } });
            const lm = A.lm as ArenaLM & { _connectSeq: number; serverType: string; integrity: boolean; connectionOpened: boolean };
            lm._connectSeq = 1;
            const replacement: ArenaSock = { readyState: 1, send() { }, close() { } };
            const rec = ['replacement-recording'];
            let replaced = false;
            const replace = () => {
                if (replaced) return;
                replaced = true;
                Object.assign(lm, {
                    _connectSeq: lm._connectSeq + 1, socket: replacement, ws: 'wss://live.example:443',
                    serverType: 'agario', integrity: true, connectionOpened: true, play: true
                });
                A.page['temporaryRecordedProtocol'] = rec;
                A.page['_lmRecLive'] = true;
            };
            if (stage === 'restart-flush') A.P.start({}, { confirm: true });
            let flushes = 0;
            lm.flushCellsData = () => {
                flushes++;
                if (stage === 'flush' || (stage === 'restart-flush' && flushes === 2)) replace();
            };
            if (stage === 'selection') A.page['lmSetMbUnit'] = replace;
            if (stage === 'practice-event') lm._lmConnTo = (state: string) => { if (state === 'practice') replace(); };
            const before = A.fed.length;
            if (stage === 'restart-flush') A.P.restart();
            else A.P.start({}, { confirm: true });
            A.tick(100);
            check('practice LM-B68 startup ownership: ' + stage,
                replaced && !A.P.on && !A.P.state().on && lm.socket === replacement && lm.ws === 'wss://live.example:443' &&
                lm.play && lm.integrity && lm.serverType === 'agario' && lm.connectionOpened && A.fed.length === before &&
                A.page['temporaryRecordedProtocol'] === rec && A.page['_lmRecLive'] === true && !log.length);
        }
    }
}

/* ---------- #253 RECHECK-253-02: the recorder's set-aside (ws-replay.js lmRecSuspend / lmRecResume) never changes a
 * recording opened meanwhile: with a new slot in place, its slot and its flag both stay (before: the slot stayed but
 * the old hold's flag was written over the new recording's); with none, the held slot and flag come back ---------- */
{
    const ws = _lmReadSource(_lmResolvePath('LMexpress/engine/core/world/ws-replay.js')).replace(/\r\n/g, '\n');
    const at = ws.indexOf('/* lmSetRecLive:');
    const g: Record<string, unknown> = {};
    g['window'] = g;
    vm.createContext(g);
    vm.runInContext(ws.slice(at), g);
    const suspend = g['lmRecSuspend'] as ((why: string) => unknown) | undefined;
    const resume = g['lmRecResume'] as (h: unknown, why: string) => void;
    let replaced = '', restored = '';
    if (suspend) {
        g['temporaryRecordedProtocol'] = null; g['_lmRecLive'] = false;
        const hold = suspend('practice');
        g['temporaryRecordedProtocol'] = 'new-slot'; g['_lmRecLive'] = true;
        resume(hold, 'practice end');
        replaced = g['temporaryRecordedProtocol'] + ',' + g['_lmRecLive'];
        g['temporaryRecordedProtocol'] = 'old-slot'; g['_lmRecLive'] = true;
        const hold2 = suspend('practice');
        const cleared = g['temporaryRecordedProtocol'] === null && g['_lmRecLive'] === false;
        resume(hold2, 'practice end');
        restored = cleared + ',' + g['temporaryRecordedProtocol'] + ',' + g['_lmRecLive'];
    }
    check('#253 RECHECK-253-02: resuming an old recording hold leaves a recording opened meanwhile whole (slot and flag); with none it gives the held one back (' + replaced + ' / ' + restored + ')',
        at >= 0 && replaced === 'new-slot,true' && restored === 'true,old-slot,true');
}

/* ---------- #74 PX-BRIDGE-EXACT-WORK B: the Practice / Replay overlay (ui-kit prepareOverlayCanvas) writes only what differs ---------- */
{
    /* the shared window owners as the page loads them: ui-kit.js, then modal-chrome.js (LM.ui.windowControl) */
    const kitSrc = _lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'ui-kit.js')) + '\n' + _lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'modal-chrome.js'));
    const kw: Record<string, unknown> = {};
    kw['window'] = kw;
    vm.createContext(kw);
    vm.runInContext(kitSrc, kw);
    const prep = (kw['LM'] as { ui: { prepareOverlayCanvas(ov: unknown, r: unknown, dpr: number): unknown } }).ui.prepareOverlayCanvas;
    /** a canvas whose backing size and style setters count their writes; its context records setTransform and clearRect */
    const mk = (w0: number, h0: number, css: Record<string, string>) => {
        let bw = w0, bh = h0;
        const n = { resets: 0, css: 0 }, calls: string[] = [], st: Record<string, string> = Object.assign({}, css);
        const style = {};
        for (const k of ['left', 'top', 'width', 'height']) Object.defineProperty(style, k, { get: () => st[k] || '', set: (v: string) => { st[k] = v; n.css++; } });
        const ctx = { setTransform: (...a: number[]) => calls.push('T' + a.join()), clearRect: (...a: number[]) => calls.push('C' + a.join()) };
        const ov = { get width() { return bw; }, set width(v: number) { bw = v; n.resets++; }, get height() { return bh; }, set height(v: number) { bh = v; n.resets++; }, style, getContext: () => ctx };
        return { ov, n, calls, st, dims: () => bw + 'x' + bh };
    };
    const rect = { left: 10, top: 20, width: 400, height: 300 };
    const steady = { left: '10px', top: '20px', width: '400px', height: '300px' };
    const run = (w0: number, h0: number, css: Record<string, string>, dpr: number): string => {
        const c = mk(w0, h0, css);
        const ctx = prep(c.ov, rect, dpr);
        return [c.dims(), c.n.resets, c.n.css, JSON.stringify(c.st) === JSON.stringify(steady), c.calls.join(';'), ctx === c.ov.getContext()].join(' ');
    };
    const got = [run(800, 600, steady, 2), run(700, 600, steady, 2), run(800, 500, steady, 2), run(1, 1, steady, 2),
        run(800, 600, Object.assign({}, steady, { left: '0px' }), 2), run(400, 300, {}, 1)];
    check('PX-BRIDGE-EXACT-WORK B: prepareOverlayCanvas writes only the backing axis and the CSS values that differ (steady: none; one axis: 1 reset; both: 2; an outside left change: 1 CSS write; a new overlay: all 4), same final size and style, clearRect every frame (' + got.join(' | ') + ')',
        got.join('|') === ['800x600 0 0 true T1,0,0,1,0,0;C0,0,800,600 true', '800x600 1 0 true T1,0,0,1,0,0;C0,0,800,600 true', '800x600 1 0 true T1,0,0,1,0,0;C0,0,800,600 true',
            '800x600 2 0 true T1,0,0,1,0,0;C0,0,800,600 true', '800x600 0 1 true T1,0,0,1,0,0;C0,0,800,600 true', '400x300 0 4 true T1,0,0,1,0,0;C0,0,400,300 true'].join('|'));

    /* #146 LM-B84: ensureOverlayCanvas keeps an overlay beside the game canvas; a detached one (the page's
     * canvas replaced) goes after the new game canvas at its z-index; a steady one is not moved */
    type Node = { parentNode: Node | null; style: Record<string, string>; id?: string; moves?: number; insertAdjacentElement?(w: string, n: Node): Node };
    const parent = (): Node => ({ parentNode: null, style: {} });
    const game = (p: Node, z: string): Node => ({ parentNode: p, style: { zIndex: z }, insertAdjacentElement(_w: string, n: Node) { n.parentNode = p; n.moves = (n.moves || 0) + 1; return n; } });
    kw['getComputedStyle'] = (n: Node) => ({ zIndex: n.style['zIndex'] });
    kw['document'] = { createElement: () => ({ parentNode: null, style: {} }) };
    const ensure = (kw['LM'] as { ui: { ensureOverlayCanvas(g: Node, ov: Node | null, id: string): Node } }).ui.ensureOverlayCanvas;
    const pA = parent(), gA = game(pA, '2');
    const ov = ensure(gA, null, 'lm-test-overlay');
    const again = ensure(gA, ov, 'lm-test-overlay');
    const steadyMoves = ov.moves;
    ov.parentNode = null; /* the game canvas and its overlays were replaced */
    const pB = parent(), gB = game(pB, '9');
    const moved = ensure(gB, ov, 'lm-test-overlay');
    check('#146 LM-B84: ensureOverlayCanvas leaves a placed overlay alone (' + steadyMoves + ' insert) and puts a detached one after the new game canvas at its z-index (' + moved.style['zIndex'] + ')',
        again === ov && steadyMoves === 1 && moved === ov && ov.parentNode === pB && ov.style['zIndex'] === '9' && ov.moves === 2);
    /* #146 RA-19-04: same-parent wrong order (replacement game canvas inserted before sibling) or changed
     * game z-index repairs adjacency and tier while staying idle when nextSibling & tier already match */
    type OrdNode = { parentNode: OrdNode | null; nextSibling: OrdNode | null; style: Record<string, string>; moves: number; insertAdjacentElement?(w: string, n: OrdNode): OrdNode };
    const pSame: OrdNode = { parentNode: null, nextSibling: null, style: {}, moves: 0 };
    const mkOrd = (z: string): OrdNode => {
        const g: OrdNode = {
            parentNode: pSame, nextSibling: null, style: { zIndex: z }, moves: 0,
            insertAdjacentElement(_w: string, n: OrdNode) { n.parentNode = pSame; n.moves++; g.nextSibling = n; return n; }
        };
        return g;
    };
    const ensureOrd = (kw['LM'] as { ui: { ensureOverlayCanvas(g: OrdNode, ov: OrdNode | null, id: string): OrdNode } }).ui.ensureOverlayCanvas;
    const g1 = mkOrd('2');
    const ov2: OrdNode = { parentNode: pSame, nextSibling: null, style: { zIndex: '2' }, moves: 0 };
    g1.nextSibling = ov2;
    const steadyOrd = ensureOrd(g1, ov2, 'lm-ord-ov');
    const g2 = mkOrd('9'); // replacement canvas added into SAME parent pSame, not adjacent to ov2
    const repairedOrder = ensureOrd(g2, ov2, 'lm-ord-ov');
    g2.style['zIndex'] = '12';
    const repairedTier = ensureOrd(g2, ov2, 'lm-ord-ov');
    check('#146 RA-19-04: ensureOverlayCanvas repairs same-parent adjacency and updates changed game z-index cleanly',
        steadyOrd === ov2 && ov2.moves === 1 && repairedOrder === ov2 && g2.nextSibling === ov2 && repairedTier.style['zIndex'] === '12',
        JSON.stringify({ moves: ov2.moves, adj: g2.nextSibling === ov2, z: repairedTier.style['zIndex'] }));
}

console.log(fail ? fail + ' check(s) failed' : 'all practice checks passed');
process.exit(fail ? 1 : 0);
