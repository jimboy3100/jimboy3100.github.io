'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Legend of Legends (category 01-31 r4, #238 DC-C05: the running attempts are shown after the durable rows, never
 * stored; the checks marked C05, the migration of a revision 3 checkpoint and its refusal of a revision 4 one).
 * Revision 3's checks (#223 reachability; rules unchanged): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-31/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = Readonly<Record<'challenger' | 'splitCaps' | 'recombos' | 'enemy' | 'conqueror' | 'supreme' | 'immortal', number>>;
/* the SDK types are readonly; the fixtures here are edited in place */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface Rank { rank: number | null; listed: number; outside: boolean; fresh: boolean }
interface Cell { id: string; mass: number }
interface FrameOptions {
    combat?: NonNullable<Frame['combat']>; splits?: NonNullable<Frame['splitInteractions']>; births?: number; dt?: number; interval?: number; cont?: boolean;
    spawn?: boolean; skip?: boolean; newStream?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-31', 4, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-31' && desc.revision === 4 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, cells: Cell[] = [], epoch = 0, key = '';
        let rank: Rank = { rank: null, listed: 10, outside: false, fresh: true };
        const local = () => 'life' + life;
        const total = () => cells.reduce((s, c) => s + c.mass, 0);
        function frame({ combat = [], splits = [], births = 0, dt = 500, interval, cont = true, spawn = false, skip = false, newStream = false, repeat = false, mutate = null }: FrameOptions = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const k = JSON.stringify(rank); if (k !== key) { epoch++; key = k; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: cont, spawnConfirmed: spawn,
                world: { mass: total(), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })), intervalMs: interval === undefined ? Math.min(dt, 1000) : interval },
                rank: { owner: rank.rank === null ? null : l, rank: rank.rank, fresh: rank.fresh, population: rank.listed, epoch, listed: rank.fresh ? rank.listed : 0, outside: rank.outside },
                combat, splitInteractions: splits };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        const settle = (complete = true) => boundary('combat-settled', { complete });
        function spawn(mass = 20, confirmed = true) { life++; cells = [{ id: 'c' + (++next), mass }]; rank = { rank: null, listed: 10, outside: false, fresh: true }; return frame({ spawn: confirmed, births: 1 }); }
        function grow(to: number) { cells[0].mass += to - total(); return frame(); }
        function eat(mass: number, i = 0, { keep = false, ...opts }: FrameOptions & { keep?: boolean } = {}) { if (!keep) cells[i].mass += mass; return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: cells[i].id, victimOwner: 'remote' + next, eaterOwner: local(), mass }], ...opts }); }
        function lose(mass: number) { cells[0].mass = Math.max(1, cells[0].mass - mass); return frame({ combat: [{ kind: 'loss', victim: 'o' + (++next), eater: 'x' + next, victimOwner: local(), eaterOwner: 'remote' + next, mass }] }); }
        // Splits the first n cells (all by default): one confirmed split record of the new cells.
        function split(n = cells.length, opts: FrameOptions = {}) {
            const before = cells.length, kids: Cell[] = [];
            for (const c of cells.slice(0, n)) { const h = Math.floor(c.mass / 2); c.mass -= h; kids.push({ id: 'c' + (++next), mass: h }); }
            cells.push(...kids);
            return frame({ births: kids.length, splits: [{ kind: 'split', owner: local(), action: 'a' + next, children: kids.map(k => k.id), beforeMass: total(), beforeCount: before }], ...opts });
        }
        function mergeOne() { const g = cells.pop()!; cells[0].mass += g.mass; return frame({ combat: [{ kind: 'merge', victim: g.id, eater: cells[0].id, victimOwner: local(), eaterOwner: local(), mass: g.mass }] }); }
        function mergeAll() { while (cells.length > 1) mergeOne(); }
        function splitCapture(mass = 200) { split(1); eat(mass, cells.length - 1); hold(30000); return mergeAll(); }
        function setRank(r: number | null, extra: Partial<Rank> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; return frame(); }
        /* r2: the rank of the next frame (a stall's new stream starts with no fresh board) */
        function nextRank(r: number | null, extra: Partial<Rank> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; }
        function hold(ms: number, dt = 1000) { for (let t = 0; t < ms; t += dt) frame({ dt }); }
        function sixteen() { split(); split(); split(); split(); hold(30000); mergeAll(); }
        function die() { cells = []; return frame(); }
        return { m, frame, boundary, settle, spawn, grow, eat, lose, split, mergeOne, mergeAll, splitCapture, setRank, nextRank, hold, sixteen, die, cells: () => cells, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: from a confirmed spawn at 300 or less to 10,000 with 5,000 enemy mass in the life.
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); d.grow(10000); eq('challenger', d.p().challenger, 1); eq('slot 1 complete', d.m.progress(1)[0].done, true);
    d = driver(); d.spawn(); d.grow(10000); for (let i = 0; i < 5; i++) d.eat(1000, 0, { keep: true }); eq('enemy mass after reaching 10,000 also counts', d.p().challenger, 1);
    d = driver(); d.spawn(301); for (let i = 0; i < 5; i++) d.eat(1000); d.grow(10000); eq('spawn above 300', d.p().challenger, 0);
    d = driver(); d.spawn(20, false); for (let i = 0; i < 5; i++) d.eat(1000); d.grow(10000); eq('joined life', d.p().challenger, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 4; i++) d.eat(1000); d.eat(999); d.grow(10000); eq('4,999 enemy mass', d.p().challenger, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); d.grow(9999); eq('9,999 mass', d.p().challenger, 0);

    // Slot 2: 20 split captures, 10 recombinations to one, 30,000 enemy mass, over the day.
    d = driver(); d.spawn(2000); for (let i = 0; i < 10; i++) d.splitCapture(); d.die(); d.spawn(2000); for (let i = 0; i < 10; i++) d.splitCapture(); for (let i = 0; i < 26; i++) d.eat(1000);
    eq('champion', d.m.progress(2).every(o => o.done), true);
    d = driver(); d.spawn(2000); for (let i = 0; i < 19; i++) d.splitCapture(); for (let i = 0; i < 30; i++) d.eat(1000); eq('19 split captures', d.m.progress(2).every(o => o.done), false);
    d = driver(); d.spawn(2000); d.split(1); d.eat(200, 0); eq('the parent cell is no split capture', d.p().splitCaps, 0);
    d = driver(); d.spawn(2000); d.split(1); d.frame({ dt: 2100 }); d.eat(200, 1); eq('after 2 s is no split capture', d.p().splitCaps, 0);
    d = driver(); d.spawn(2000); d.split(1); d.eat(99, 1); eq('99 mass is no split capture', d.p().splitCaps, 0);
    d = driver(); d.spawn(2000); d.split(1); d.eat(200, 1); d.eat(200, 1); eq('one per split', d.p().splitCaps, 1);
    d = driver(); d.spawn(2000); d.split(1); d.hold(30000); d.lose(10); d.mergeOne(); eq('a recombination', d.p().recombos, 1);
    d = driver(); d.spawn(2000); d.split(1); d.hold(30000); d.frame({ combat: [{ kind: 'loss', victim: d.cells()[1].id, eater: 'x', victimOwner: 'life1', eaterOwner: 'r', mass: 1000 }], mutate: x => { x.world!.count = 1; x.world!.cells = x.world!.cells!.slice(0, 1); x.world!.mass = x.world!.cells[0]!.mass; } });
    eq('back to one by a loss is no recombination', d.p().recombos, 0);

    // Slot 3: 50,000 enemy mass and a climb in one life.
    d = driver(); d.spawn(5000); d.setRank(null, { outside: true }); for (let i = 0; i < 50; i++) d.eat(1000); d.setRank(1); eq('conqueror', d.p().conqueror, 1);
    d = driver(); d.spawn(5000); d.setRank(1); d.setRank(null, { outside: true }); d.setRank(2); for (let i = 0; i < 50; i++) d.eat(1000); d.setRank(1); eq('climb after the mass', d.p().conqueror, 1);
    d = driver(); d.spawn(5000); for (let i = 0; i < 50; i++) d.eat(1000); d.setRank(1); eq('no confirmed outside', d.p().conqueror, 0);
    d = driver(); d.spawn(5000); d.setRank(null, { outside: true, listed: 9 }); for (let i = 0; i < 50; i++) d.eat(1000); d.setRank(1); eq('outside of nine rows', d.p().conqueror, 0);
    d = driver(); d.spawn(5000); d.setRank(null, { outside: true }); d.die(); d.spawn(5000); for (let i = 0; i < 50; i++) d.eat(1000); d.setRank(1); eq('outside in an earlier life', d.p().conqueror, 0);
    d = driver(); d.spawn(5000); d.setRank(null, { outside: true }); for (let i = 0; i < 49; i++) d.eat(1000); d.eat(999); d.setRank(1); eq('49,999', d.p().conqueror, 0);

    // Slot 4: two lives with 25,000 mass and five consecutive minutes first.
    function supreme(d: ReturnType<typeof driver>, { mass = 25000, ms = 300000 }: { mass?: number; ms?: number } = {}) { d.spawn(); d.grow(mass); d.setRank(1); d.hold(ms); }
    d = driver(); supreme(d); eq('one supreme life', d.p().supreme, 1); d.hold(300000); eq('once per life', d.p().supreme, 1); supreme(d); eq('two supreme lives', d.p().supreme, 2);
    d = driver(); supreme(d, { ms: 299000 }); eq('299 s', d.p().supreme, 0);
    d = driver(); supreme(d, { mass: 24999 }); eq('24,999 mass', d.p().supreme, 0);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.setRank(2); d.setRank(1); d.hold(200000); eq('second place breaks the hold', d.p().supreme, 0);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.frame({ skip: true }); d.hold(200000); eq('a gap breaks the hold', d.p().supreme, 0);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.setRank(1, { listed: 11 }); d.hold(100500); eq('a population change loses one interval only', d.p().supreme, 1);
    // r2: a stall that the accounting settles complete loses no update: the hold goes on (the stall itself is never credited).
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.frame({ newStream: true, interval: 0 }); d.hold(99000); eq('r2: the stall is not credited', d.p().supreme, 0); d.hold(1000); eq('r2: a settled stall keeps the hold', d.p().supreme, 1);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.frame({ newStream: true, interval: 0, dt: 4000 }); d.hold(100000); eq('r2: a settled stall over 2 s keeps the hold', d.p().supreme, 1);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(false); d.frame({ newStream: true, interval: 0 }); d.hold(100000); eq('r2: an incomplete settlement breaks the hold', d.p().supreme, 0);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.setRank(2); d.setRank(1); d.hold(100000); eq('r2: second place after a stall breaks the hold', d.p().supreme, 0);
    // r2: right after a settled stall the rank is unknown until the next board of the new stream (rank.fresh is per stream).
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.nextRank(null, { fresh: false }); d.frame({ newStream: true, interval: 0 }); d.hold(2000); d.setRank(1); d.hold(99000); eq('r2: the unknown rank after a stall is not credited', d.p().supreme, 0); d.hold(3000); eq('r2: an unknown rank right after a settled stall keeps the hold', d.p().supreme, 1);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.setRank(null, { fresh: false }); d.hold(2000); d.setRank(1); d.hold(110000); eq('r2: a stale rank without a stall still breaks the hold', d.p().supreme, 0);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.nextRank(null, { fresh: false }); d.frame({ newStream: true, interval: 0 }); d.setRank(3); d.setRank(null, { fresh: false }); d.hold(2000); d.setRank(1); d.hold(110000); eq('r2: a fresh rank 3 after a stall ends the wait and the hold', d.p().supreme, 0);

    // Slot 5: the uninterrupted capstone life, confirmed by a complete settlement.
    function immortal(d: ReturnType<typeof driver>, { splits = 20, first = 600000, mass = 30000, enemy = 100000, lost = 0, sixteen = true, gap = false, stalls = 0, after = null }: { splits?: number; first?: number; mass?: number; enemy?: number; lost?: number; sixteen?: boolean; gap?: boolean; stalls?: number; after?: ((x: ReturnType<typeof driver>) => unknown) | null } = {}) {
        d.spawn(); d.grow(4000);
        for (let i = 0; i < splits; i++) { d.splitCapture(); if (i < stalls) { d.settle(); d.frame({ newStream: true, interval: 0, dt: 300 + 700 * i }); if (after) after(d); } }
        if (sixteen) d.sixteen();
        if (gap) d.frame({ skip: true });
        if (lost) d.lose(lost);
        for (let e = splits * 200; e < enemy; e += 1000) d.eat(Math.min(1000, enemy - e), 0, { keep: true });
        d.grow(mass); d.setRank(1); d.hold(first);
    }
    d = driver(); immortal(d); eq('a candidate only', d.p().immortal, 0); d.settle(); eq('immortal legend', d.p().immortal, 1);
    eq('slot 5 complete', d.m.progress(5)[0].done, true);
    d = driver(); immortal(d, { lost: 20000 }); d.settle(); eq('exactly 5:1', d.p().immortal, 1);
    d = driver(); immortal(d, { lost: 20001 }); d.settle(); eq('below 5:1', d.p().immortal, 0);
    d = driver(); immortal(d, { splits: 19 }); d.settle(); eq('19 split captures', d.p().immortal, 0);
    d = driver(); immortal(d, { first: 599000 }); d.settle(); eq('599 s first', d.p().immortal, 0);
    d = driver(); immortal(d, { mass: 29999 }); d.settle(); eq('29,999 mass', d.p().immortal, 0);
    d = driver(); immortal(d, { enemy: 99999 }); d.settle(); eq('99,999 enemy mass', d.p().immortal, 0);
    d = driver(); immortal(d, { sixteen: false }); d.settle(); eq('no 16-to-1 cycle', d.p().immortal, 0);
    d = driver(); immortal(d, { gap: true }); d.settle(); eq('a break in the life', d.p().immortal, 0);
    d = driver(); immortal(d); d.settle(false); eq('incomplete settlement', d.p().immortal, 0);
    // r2: stalls that the accounting settles complete are no break of the uninterrupted life.
    d = driver(); immortal(d, { stalls: 6 }); eq('r2: a candidate only', d.p().immortal, 0); d.settle(); eq('r2: six settled stalls (0.3-3.8 s) are no break', d.p().immortal, 1);
    d = driver(); immortal(d, { stalls: 1, after: x => x.frame({ cont: false }) }); d.settle(); eq('r2: an incomplete update after a settled stall breaks the life', d.p().immortal, 0);
    d = driver(); immortal(d, { stalls: 1, after: x => x.boundary('gap') }); d.settle(); eq('r2: a break without a settlement after a stall breaks the life', d.p().immortal, 0);
    d = driver(); immortal(d, { sixteen: false }); d.split(); d.split(); d.split(); d.split(); d.hold(30000); d.settle(); d.frame({ newStream: true, interval: 0 }); d.mergeAll(); d.setRank(1); d.settle(); eq('r2: a 16-to-1 cycle goes on across a settled stall', d.p().immortal, 1);
    d = driver(); d.spawn(); d.grow(4000); d.split(); d.split(); d.split(); d.split(); d.hold(30000); d.mergeOne(); d.split(1); d.mergeAll(); eq('16 cycle', d.p().recombos, 1);
    d = driver(); immortal(d, { sixteen: false }); d.split(); d.split(); d.split(); d.split(); d.hold(30000); d.mergeOne(); d.mergeOne(); d.split(1); d.mergeAll(); d.setRank(1); d.settle(); eq('a split inside the 16 cycle voids it', d.p().immortal, 0);
    d = driver(); immortal(d, { sixteen: false }); d.split(); d.split(); d.split(); d.split(); d.hold(30000); d.mergeOne(); d.split(1); d.mergeAll(); d.setRank(1); d.settle(); eq('16 cells seen arriving again start a new cycle', d.p().immortal, 1);

    // R31-2: only the update right after the settled boundary continues; an incomplete update (or a seq gap) right after it ends the hold and the life.
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.frame({ cont: false, newStream: true, interval: 0 }); d.hold(100000); eq('R31-2 an incomplete update right after a settled stall breaks the hold', d.p().supreme, 0);
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(200000); d.settle(); d.frame({ skip: true, newStream: true, interval: 0 }); d.hold(100000); eq('R31-2 a sequence gap right after a settled stall breaks the hold', d.p().supreme, 0);
    d = driver(); immortal(d, { stalls: 1, after: x => { x.settle(); x.frame({ cont: false, newStream: true, interval: 0 }); } }); d.settle(); eq('R31-2 an incomplete update right after a settled stall breaks the life', d.p().immortal, 0);
    { const r2 = driver(); r2.spawn(); r2.eat(500); const c2 = r2.m.checkpoint(); const moved = day.create({ ...c2, revision: 2 }).checkpoint();
      eq('R31-2 an r2 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c2.data), true);
      eq('R31-2 an r1 checkpoint starts fresh', JSON.stringify(day.create({ ...c2, revision: 1 }).checkpoint().data) === JSON.stringify(driver().p()), true); }
    // C05: the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => JSON.stringify(x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit));
    const R = (...a: string[]) => JSON.stringify(a);
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) d.eat(1000);
    eq('C05 slot 1: the mass now and the enemy mass of a small-spawn life', rows(d, 1), R('challenger=0/1:count', 'challenger-mass=3020/10000:mass', 'challenger-enemy=3000/5000:mass'));
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'challenger,conqueror,enemy,immortal,recombos,splitCaps,supreme');
    d.die(); d.spawn(301); d.eat(1000); eq('C05 slot 1: a spawn above 300 shows no attempt', rows(d, 1), R('challenger=0/1:count', 'challenger-mass=0/10000:mass', 'challenger-enemy=0/5000:mass'));
    d.die(); d.spawn(); eq('C05 slot 1: a new life restarts the totals', rows(d, 1), R('challenger=0/1:count', 'challenger-mass=20/10000:mass', 'challenger-enemy=0/5000:mass'));
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); d.grow(10000); eq('C05 a completed slot shows only its durable row', rows(d, 1), R('challenger=1/1!:count'));
    d = driver(); d.spawn(2000); d.splitCapture(); eq('C05 slot 2: only the durable running totals', rows(d, 2), R('split-captures=1/20:count', 'recombinations=1/10:count', 'enemy-mass=200/30000:mass'));
    d = driver(); d.spawn(5000); d.setRank(null, { outside: true }); for (let i = 0; i < 10; i++) d.eat(1000);
    eq('C05 slot 3: the life enemy mass and the climb started', rows(d, 3), R('conqueror=0/1:count', 'conqueror-enemy=10000/50000:mass', 'conqueror-climb=1/2:count'));
    d.setRank(2); d.setRank(1); eq('C05 slot 3: the climb reached first', rows(d, 3), R('conqueror=0/1:count', 'conqueror-enemy=10000/50000:mass', 'conqueror-climb=2/2:count'));
    d.die(); d.spawn(5000); eq('C05 slot 3: a new life restarts it', rows(d, 3), R('conqueror=0/1:count', 'conqueror-enemy=0/50000:mass', 'conqueror-climb=0/2:count'));
    d = driver(); d.spawn(5000); d.setRank(null, { outside: true }); for (let i = 0; i < 50; i++) d.eat(1000); d.setRank(1); eq('C05 slot 3 completed: only the durable row', rows(d, 3), R('conqueror=1/1!:count'));
    d = driver(); d.spawn(); d.grow(25000); d.setRank(1); d.hold(120000);
    eq('C05 slot 4: the first-place hold and the peak mass', rows(d, 4), R('supreme=0/2:count', 'supreme-hold=120/300:seconds', 'supreme-peak=25000/25000:mass'));
    d.settle(); d.frame({ newStream: true, interval: 0 }); eq('C05 slot 4: a settled stall keeps the hold', rows(d, 4), R('supreme=0/2:count', 'supreme-hold=120/300:seconds', 'supreme-peak=25000/25000:mass'));
    d.frame({ skip: true }); eq('C05 slot 4: a gap shows the hold restarted', rows(d, 4), R('supreme=0/2:count', 'supreme-hold=0/300:seconds', 'supreme-peak=25000/25000:mass'));
    d = driver(); supreme(d); d.hold(5000); eq('C05 slot 4: a life that already counted shows no attempt', rows(d, 4), R('supreme=1/2:count', 'supreme-hold=0/300:seconds', 'supreme-peak=0/25000:mass'));
    supreme(d); eq('C05 slot 4 completed: only the durable row', rows(d, 4), R('supreme=2/2!:count'));
    d = driver(); d.spawn(); d.grow(4000); for (let i = 0; i < 3; i++) d.splitCapture(); d.setRank(1); d.hold(60000);
    eq('C05 slot 5: seconds first, enemy mass and split captures of the uninterrupted life', rows(d, 5), R('immortal=0/1:count', 'immortal-first=60/600:seconds', 'immortal-enemy=600/100000:mass', 'immortal-splits=3/20:count'));
    d.frame({ skip: true }); eq('C05 slot 5: a break ends the uninterrupted life', rows(d, 5), R('immortal=0/1:count', 'immortal-first=0/600:seconds', 'immortal-enemy=0/100000:mass', 'immortal-splits=0/20:count'));
    d = driver(); immortal(d); d.settle(); eq('C05 slot 5 completed: only the durable row', rows(d, 5), R('immortal=1/1!:count'));
    { const r3c = driver(); r3c.spawn(2000); r3c.splitCapture(); const c3 = r3c.m.checkpoint(); const moved = day.create({ ...c3, revision: 3 }).checkpoint();
      eq('C05 a revision 3 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c3.data) && (c3.data as Progress).splitCaps === 1, true);
      const r3day = await sdk.loadDay('01-31', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
      let refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; }
      eq('C05 revision 3 refuses a revision 4 checkpoint', refused, true); }
    // Reload, faults.
    d = driver(); d.spawn(2000); d.splitCapture(); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored', d.p().splitCaps + ',' + d.p().recombos, '1,1');
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), supreme: 3 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), enemy: 0.5 }, null]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    d = driver(); d.spawn(); let faulted = false; try { d.frame({ mutate: x => { x.splitInteractions = [{ kind: 'mystery' }] as unknown as NonNullable<Frame['splitInteractions']>; /* deliberately unknown */ } }); } catch (e) { faulted = true; } eq('unknown split interaction faults', faulted, true);
    d = driver(); d.spawn(2000); d.splitCapture(); eq('duplicate seq returns 0', d.frame({ repeat: true }), 0); eq('no double credit', d.p().splitCaps, 1);
    console.log('The Legend of Legends (01-31 r4): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
