'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Perfect Game (category 01-28 r4, #238 DC-C05: the running clean run and clean life are shown after the durable
 * rows, never stored; the checks marked C05, the migration of a revision 3 checkpoint and its refusal of a revision 4
 * one). Revision 3's checks (#223 reachability; rules unchanged): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-28/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = Readonly<Record<'start' | 'flawless' | 'control' | 'unblemished' | 'legend', number>>;
/* the SDK types are readonly; the fixtures here are edited in place */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface Rank { rank: number | null; listed: number; outside: boolean; fresh: boolean }
interface Cell { id: string; mass: number }
type SplitRecord = TrophyKitMutable<Extract<TrophySplitInteraction, { kind: 'split' }>>;
interface FrameOptions {
    combat?: NonNullable<Frame['combat']>; splits?: NonNullable<Frame['splitInteractions']>; births?: number; dt?: number; interval?: number; cont?: boolean;
    spawn?: boolean; skip?: boolean; newStream?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-28', 4, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-28' && desc.revision === 4 && desc.trials.length === 5 &&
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
        function loss(kind: 'loss' | 'unknown-loss' = 'loss') { const v = cells[cells.length - 1]; const lost = Math.floor(v.mass / 4); v.mass -= lost; return frame({ combat: [{ kind, victim: 'o' + (++next), eater: 'x' + next, victimOwner: local(), eaterOwner: kind === 'loss' ? 'remote' + next : null, mass: lost }] }); }
        // Splits the first cell into two: a confirmed split record with the new cell.
        function split(opts: FrameOptions = {}) {
            const c = cells[0], h = Math.floor(c.mass / 2), child = { id: 'c' + (++next), mass: h }; c.mass -= h; const before = cells.length; cells.push(child);
            return frame({ births: 1, splits: [{ kind: 'split', owner: local(), action: 'a' + next, children: [child.id], beforeMass: total(), beforeCount: before }], ...opts });
        }
        function mergeAll(opts: FrameOptions = {}) {
            const gone = cells.splice(1), combat: NonNullable<Frame['combat']> = gone.map(g => { cells[0].mass += g.mass; return { kind: 'merge', victim: g.id, eater: cells[0].id, victimOwner: local(), eaterOwner: local(), mass: g.mass }; });
            return frame({ combat, ...opts });
        }
        // One split capture: split, then the new cell eats an enemy cell in the next update.
        function splitCapture(mass = 200) { split(); return eat(mass, cells.length - 1); }
        function setRank(r: number, extra: Partial<Rank> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; }
        function hold(ms: number, dt = 1000) { for (let t = 0; t < ms; t += dt) frame({ dt }); }
        return { m, frame, boundary, settle, spawn, grow, eat, loss, split, mergeAll, splitCapture, setRank, hold, cells: () => cells, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Settlement: candidates become progress only at a complete combat-settled boundary of the same stream.
    d = driver(); d.spawn(); d.grow(3000); eq('clean start is a candidate only', d.p().start, 0); d.settle(); eq('clean start after settlement', d.p().start, 1);
    eq('slot 1 complete', d.m.progress(1)[0].done, true);
    d = driver(); d.spawn(); d.grow(3000); d.settle(false); eq('incomplete settlement', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(3000); d.boundary('gap'); d.settle(); eq('a gap before the settlement drops the candidate', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(3000); d.boundary('reset'); eq('reset drops it', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(3000); d.frame({ newStream: true }); d.settle(); eq('settlement of another stream', d.p().start, 0);
    // Slot 1.
    d = driver(); d.spawn(); d.grow(2999); d.settle(); eq('2,999 near miss', d.p().start, 0);
    d = driver(); d.spawn(301); d.grow(3000); d.settle(); eq('a spawn above 300', d.p().start, 0);
    d = driver(); d.spawn(20, false); d.grow(3000); d.settle(); eq('a joined life', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(1000); d.loss(); d.grow(3000); d.settle(); eq('a loss before 3,000', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(1000); d.loss('unknown-loss'); d.grow(3000); d.settle(); eq('an unknown loss before 3,000', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(3000); d.loss(); d.settle(); eq('a loss after 3,000 keeps the candidate', d.p().start, 1);
    d = driver(); d.spawn(); d.grow(1000); d.frame({ skip: true }); d.grow(3000); d.settle(); eq('a gap ends the clean life', d.p().start, 0);
    // r2: a stall that the accounting settles complete loses no update: the clean life and the clean run go on.
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ newStream: true, interval: 0 }); d.grow(3000); eq('r2: a candidate only', d.p().start, 0); d.settle(); eq('r2: a settled stall keeps the clean life', d.p().start, 1);
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ newStream: true, interval: 0, dt: 5000 }); d.grow(3000); d.settle(); eq('r2: a settled stall over 2 s keeps the clean life', d.p().start, 1);
    d = driver(); d.spawn(); d.grow(1000); d.settle(false); d.frame({ newStream: true, interval: 0 }); d.grow(3000); d.settle(); eq('r2: an incomplete settlement ends the clean life', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ newStream: true, interval: 0 }); d.frame({ cont: false }); d.grow(3000); d.settle(); eq('r2: an incomplete update after a stall ends the clean life', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ newStream: true, interval: 0 }); d.loss(); d.grow(3000); d.settle(); eq('r2: a loss after a stall ends the clean life', d.p().start, 0);

    // Slot 2: 25 enemy cells of 100+ in a row.
    d = driver(); d.spawn(1000); for (let i = 0; i < 25; i++) d.eat(100); d.settle(); eq('flawless 25', d.p().flawless, 1);
    d = driver(); d.spawn(1000); for (let i = 0; i < 24; i++) d.eat(100); d.eat(99); d.settle(); eq('99 mass does not count', d.p().flawless, 0);
    d = driver(); d.spawn(1000); for (let i = 0; i < 24; i++) d.eat(100); d.loss(); d.eat(100); d.settle(); eq('a loss resets the streak', d.p().flawless, 0);
    d = driver(); d.spawn(1000); for (let i = 0; i < 24; i++) d.eat(100); d.loss(); for (let i = 0; i < 25; i++) d.eat(100); d.settle(); eq('a new streak after the loss', d.p().flawless, 1);
    d = driver(); d.spawn(1000); for (let i = 0; i < 12; i++) d.eat(100); d.frame({ dt: 2500 }); for (let i = 0; i < 13; i++) d.eat(100); d.settle(); eq('a time gap resets the streak', d.p().flawless, 0);
    d = driver(); d.spawn(1000); for (let i = 0; i < 12; i++) d.eat(100); d.settle(); d.frame({ newStream: true, interval: 0 }); for (let i = 0; i < 13; i++) d.eat(100); d.settle(); eq('r2: a settled stall keeps the streak', d.p().flawless, 1);

    // Slot 3: five split captures and five recombinations to one in one clean run.
    function control(d: ReturnType<typeof driver>, n = 5) { d.spawn(2000); for (let i = 0; i < n; i++) { d.splitCapture(); d.hold(30000); d.mergeAll(); } }
    d = driver(); control(d); d.settle(); eq('perfect control', d.p().control, 1);
    d = driver(); control(d, 4); d.settle(); eq('four of each', d.p().control, 0);
    d = driver(); control(d, 2); d.loss(); control(d, 3); d.settle(); eq('a loss splits the runs', d.p().control, 0);
    d = driver(); d.spawn(2000); for (let i = 0; i < 5; i++) { d.split(); d.eat(200, 0); d.hold(30000); d.mergeAll(); } d.settle(); eq('captures by the parent cell are no split captures', d.p().control, 0);
    d = driver(); d.spawn(2000); for (let i = 0; i < 5; i++) { d.split(); d.frame({ dt: 2000 }); d.eat(200, d.cells().length - 1); d.hold(30000); d.mergeAll(); } d.settle(); eq('a capture after 2 s is no split capture', d.p().control, 0);
    d = driver(); d.spawn(2000); for (let i = 0; i < 5; i++) { d.split({ mutate: x => { x.combat = [{ kind: 'enemy', victim: 'q' + i, eater: (x.splitInteractions![0] as SplitRecord).children[0]!, victimOwner: 'remote-q' + i, eaterOwner: x.localLife, mass: 200 }]; } }); d.hold(30000); d.mergeAll(); } d.settle(); eq('a capture in the split update is no split capture', d.p().control, 0);
    d = driver(); d.spawn(2000); for (let i = 0; i < 5; i++) { d.split(); if (i < 3) { d.eat(200, 1); d.eat(200, 1); } d.hold(30000); d.mergeAll(); } d.settle(); eq('one capture per split (three splits, six child captures)', d.p().control, 0);
    d = driver(); control(d, 4); d.splitCapture(); d.hold(30000); d.mergeAll({ births: 1 }); d.settle(); eq('a merge update with a birth is no recombination', d.p().control, 0);

    // Slot 4: 20,000 enemy mass and a fresh Top 3 in one clean run.
    d = driver(); d.spawn(5000); for (let i = 0; i < 20; i++) d.eat(1000); d.setRank(3); d.frame(); d.settle(); eq('unblemished', d.p().unblemished, 1);
    d = driver(); d.spawn(5000); d.setRank(2); d.frame(); d.setRank(5); for (let i = 0; i < 20; i++) d.eat(1000); d.settle(); eq('Top 3 earlier in the run counts', d.p().unblemished, 1);
    d = driver(); d.spawn(5000); for (let i = 0; i < 19; i++) d.eat(1000); d.eat(999); d.setRank(3); d.frame(); d.settle(); eq('19,999 near miss', d.p().unblemished, 0);
    d = driver(); d.spawn(5000); for (let i = 0; i < 20; i++) d.eat(1000); d.setRank(4); d.frame(); d.settle(); eq('rank 4', d.p().unblemished, 0);
    d = driver(); d.spawn(5000); for (let i = 0; i < 10; i++) d.eat(1000); d.loss(); for (let i = 0; i < 10; i++) d.eat(1000); d.setRank(3); d.frame(); d.settle(); eq('a loss restarts the run', d.p().unblemished, 0);

    // Slot 5: the perfect life.
    function legend(d: ReturnType<typeof driver>, { firstMs = 300000, mass = 25000, splits = 10, enemy = 30000, stalls = 0, incomplete = false }: { firstMs?: number; mass?: number; splits?: number; enemy?: number; stalls?: number; incomplete?: boolean } = {}) {
        d.spawn(); for (let i = 0; i < splits; i++) { d.splitCapture(); d.hold(30000); d.mergeAll(); if (i < stalls) { d.settle(); d.frame({ newStream: true, interval: 0, dt: 300 + 400 * i }); } if (incomplete && i === 4) { d.settle(false); d.frame({ newStream: true, interval: 0 }); } }
        const done = splits * 200; for (let e = done; e < enemy; e += 1000) d.eat(Math.min(1000, enemy - e), 0, { keep: true }); d.grow(mass); d.setRank(1); d.frame(); d.hold(firstMs);
    }
    d = driver(); legend(d); eq('perfect legend is a candidate', d.p().legend, 0); d.settle(); eq('perfect legend', d.p().legend, 1);
    d = driver(); legend(d, { firstMs: 299000 }); d.settle(); eq('299 s first', d.p().legend, 0);
    d = driver(); legend(d, { mass: 24999 }); d.settle(); eq('24,999 peak', d.p().legend, 0);
    d = driver(); legend(d, { splits: 9 }); d.settle(); eq('nine split captures', d.p().legend, 0);
    d = driver(); legend(d, { enemy: 29999 }); d.settle(); eq('29,999 enemy mass', d.p().legend, 0);
    d = driver(); d.spawn(); d.grow(1000); d.loss(); d.grow(20); legend(d); d.settle(); eq('a fresh life after the loss is new', d.p().legend, 1);
    d = driver(); legend(d, { stalls: 8 }); eq('r2: perfect legend with eight settled stalls is a candidate', d.p().legend, 0); d.settle(); eq('r2: perfect legend across eight settled stalls', d.p().legend, 1);
    d = driver(); legend(d, { stalls: 3, incomplete: true }); d.settle(); eq('r2: a break settled incomplete in the life', d.p().legend, 0);

    // R28-2: only the update right after the settled boundary continues; an incomplete update (or a seq gap) right after it ends the clean life and run.
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ cont: false, newStream: true, interval: 0 }); d.grow(3000); d.settle(); eq('R28-2 an incomplete update right after a settled stall ends the clean life', d.p().start, 0);
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ skip: true, newStream: true, interval: 0 }); d.grow(3000); d.settle(); eq('R28-2 a sequence gap right after a settled stall ends the clean life', d.p().start, 0);
    d = driver(); d.spawn(1000); for (let i = 0; i < 12; i++) d.eat(100); d.settle(); d.frame({ cont: false, newStream: true, interval: 0 }); for (let i = 0; i < 13; i++) d.eat(100); d.settle(); eq('R28-2 an incomplete update right after a settled stall ends the streak', d.p().flawless, 0);
    d = driver(); d.spawn(); d.grow(1000); d.settle(); d.frame({ newStream: true, interval: 0 }); d.grow(3000); d.settle(); eq('R28-2 the update right after the settled boundary continues the clean life', d.p().start, 1);
    { const r2 = driver(); r2.spawn(); r2.eat(500); const c2 = r2.m.checkpoint(); const moved = day.create({ ...c2, revision: 2 }).checkpoint();
      eq('R28-2 an r2 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c2.data), true);
      eq('R28-2 an r1 checkpoint starts fresh', JSON.stringify(day.create({ ...c2, revision: 1 }).checkpoint().data) === JSON.stringify(driver().p()), true); }
    // C05: the running clean run and clean life after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => JSON.stringify(x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit));
    const R = (...a: string[]) => JSON.stringify(a);
    d = driver(); d.spawn(); d.grow(1500); eq('C05 slot 1: the clean life peak mass', rows(d, 1), R('start=0/1:count', 'start-peak=1500/3000:mass'));
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'control,flawless,legend,start,unblemished');
    d.loss(); eq('C05 slot 1: a loss shows the clean life ended', rows(d, 1), R('start=0/1:count', 'start-peak=0/3000:mass'));
    d = driver(); d.spawn(20, false); d.grow(1500); eq('C05 slot 1: a joined life is no clean life', rows(d, 1), R('start=0/1:count', 'start-peak=0/3000:mass'));
    d = driver(); d.spawn(); d.grow(3000); d.settle(); eq('C05 a completed slot shows only its durable row', rows(d, 1), R('start=1/1!:count'));
    d = driver(); d.spawn(1000); for (let i = 0; i < 10; i++) d.eat(100); eq('C05 slot 2: the clean run captures', rows(d, 2), R('flawless=0/1:count', 'flawless-run=10/25:count'));
    d.settle(); d.frame({ newStream: true, interval: 0 }); eq('C05 slot 2: a settled stall keeps the run', rows(d, 2), R('flawless=0/1:count', 'flawless-run=10/25:count'));
    d.frame({ dt: 2500 }); eq('C05 slot 2: a time gap shows the run restarted', rows(d, 2), R('flawless=0/1:count', 'flawless-run=0/25:count'));
    d = driver(); d.spawn(2000); for (let i = 0; i < 2; i++) { d.splitCapture(); d.hold(30000); d.mergeAll(); }
    eq('C05 slot 3: split captures and recombinations of the clean run', rows(d, 3), R('control=0/1:count', 'control-splits=2/5:count', 'control-merges=2/5:count'));
    d.loss(); eq('C05 slot 3: a loss shows the run restarted', rows(d, 3), R('control=0/1:count', 'control-splits=0/5:count', 'control-merges=0/5:count'));
    d = driver(); d.spawn(5000); for (let i = 0; i < 5; i++) d.eat(1000); d.setRank(3); d.frame(); d.setRank(5); d.frame();
    eq('C05 slot 4: enemy mass and the Top 3 of the clean run', rows(d, 4), R('unblemished=0/1:count', 'unblemished-enemy=5000/20000:mass', 'unblemished-top3=1/1:count'));
    d.frame({ dt: 2500 }); eq('C05 slot 4: a time gap shows the run restarted', rows(d, 4), R('unblemished=0/1:count', 'unblemished-enemy=0/20000:mass', 'unblemished-top3=0/1:count'));
    d = driver(); d.spawn(); for (let i = 0; i < 2; i++) { d.splitCapture(); d.hold(30000); d.mergeAll(); } for (let i = 0; i < 3; i++) d.eat(1000, 0, { keep: true }); d.setRank(1); d.frame(); d.hold(45000);
    eq('C05 slot 5: enemy mass, split captures and seconds first of the clean life', rows(d, 5), R('legend=0/1:count', 'legend-enemy=3400/30000:mass', 'legend-splits=2/10:count', 'legend-first=45/300:seconds'));
    d.frame({ dt: 2500 }); eq('C05 slot 5: a time gap shows the clean life ended', rows(d, 5), R('legend=0/1:count', 'legend-enemy=0/30000:mass', 'legend-splits=0/10:count', 'legend-first=0/300:seconds'));
    d = driver(); legend(d); d.settle(); eq('C05 slot 5 completed: only the durable row', rows(d, 5), R('legend=1/1!:count'));
    { const r3c = driver(); r3c.spawn(); r3c.grow(3000); r3c.settle(); const c3 = r3c.m.checkpoint(); const moved = day.create({ ...c3, revision: 3 }).checkpoint();
      eq('C05 a revision 3 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c3.data) && (c3.data as Progress).start === 1, true);
      const r3day = await sdk.loadDay('01-28', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
      let refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; }
      eq('C05 revision 3 refuses a revision 4 checkpoint', refused, true); }
    // Reload, faults, duplicates.
    d = driver(); d.spawn(); d.grow(3000); d.settle(); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored', d.p().start, 1);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), start: 2 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), legend: 0.5 }, 'x']) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    d = driver(); d.spawn(); let faulted = false; try { d.frame({ mutate: x => { delete x.splitInteractions; } }); } catch (e) { faulted = true; } eq('missing splits fault', faulted, true);
    d = driver(); d.spawn(); faulted = false; try { d.frame({ mutate: x => { x.splitInteractions = [{ kind: 'split', owner: x.localLife, action: 'a', children: [], beforeMass: 1, beforeCount: 1 }]; } }); } catch (e) { faulted = true; } eq('empty split faults', faulted, true);
    d = driver(); d.spawn(); d.grow(3000); d.settle(); eq('duplicate seq returns 0', d.frame({ repeat: true }), 0); eq('no double credit', d.p().start, 1);
    console.log('The Perfect Game (01-28 r4): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
