'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Minimalist (category 01-25 r4, #238 DC-C05: the running attempts of slots 2-5 are shown after the durable rows,
 * never stored; the checks marked C05). Revision 3's checks (#223 reachability, R25-2): positive and negative fixtures
 * for all five trials, unchanged. Run from the repository root: node LMexpress/challenges/days/01-25/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly captures: number; readonly lives: number; readonly pairMs: number; readonly lifeEnemy: number; readonly legend: number };
/* a frame the test builds and may edit before sending it (mutate) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface Cell { id: string; mass: number }
interface RankState { rank: number | null; listed: number; outside: boolean; fresh: boolean }
interface FrameOpts { combat?: TrophyKitMutable<TrophyCombatEat>[]; births?: number; dt?: number; interval?: number; cont?: boolean; eligible?: boolean; spawn?: boolean; skip?: boolean; newStream?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null }
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-25', 4, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('rank.fresh revision 2 required', day.requiredCapabilities.find(x => x.id === 'rank.fresh')!.minimumRevision, 2);
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-25' && desc.revision === 4 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, cells: Cell[] = [], epoch = 0, key = '';
        let rank: RankState = { rank: null, listed: 10, outside: false, fresh: true };
        const local = () => 'life' + life;
        const total = () => cells.reduce((s, c) => s + c.mass, 0);
        function frame({ combat = [], births = 0, dt = 500, interval, cont = true, eligible = true, spawn = false, skip = false, newStream = false, repeat = false, mutate = null }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const k = JSON.stringify(rank); if (k !== key) { epoch++; key = k; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible, continuity: cont, spawnConfirmed: spawn,
                world: { mass: total(), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })), intervalMs: interval === undefined ? Math.min(dt, 1000) : interval },
                rank: { owner: rank.rank === null ? null : l, rank: rank.rank, fresh: rank.fresh, population: rank.listed, epoch, listed: rank.fresh ? rank.listed : 0, outside: rank.outside },
                combat };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function spawn(mass = 20, { confirmed = true }: { confirmed?: boolean } = {}) { life++; cells = [{ id: 'c' + (++next), mass }]; rank = { rank: null, listed: 10, outside: false, fresh: true }; return frame({ spawn: confirmed, births: confirmed ? 1 : 0 }); }
        function split(n = 1) { const born: Cell[] = []; for (const c of cells.slice(0, n)) { const h = Math.floor(c.mass / 2); c.mass -= h; born.push({ id: 'c' + (++next), mass: h }); } cells.push(...born); return frame({ births: born.length }); }
        function merge() { const g = cells.pop()!; cells[0].mass += g.mass; return frame({ combat: [{ kind: 'merge', victim: g.id, eater: cells[0].id, victimOwner: local(), eaterOwner: local(), mass: g.mass }] }); }
        function eat(mass: number, opts: FrameOpts = {}) { cells[0].mass += mass; return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: cells[0].id, victimOwner: 'remote' + next, eaterOwner: local(), mass }], ...opts }); }
        function grow(to: number) { const add = to - total(); cells[0].mass += add; return frame(); }
        function setRank(r: number | null, extra: Partial<RankState> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; }
        function hold(ms: number, dt = 1000) { for (let t = 0; t < ms; t += dt) frame({ dt }); }
        function die() { cells = []; return frame(); }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* r2: a stall that the accounting settles complete, then the next update on a new stream (no interval across it) */
        function stall(dt = 600, complete = true) { boundary('combat-settled', { complete }); return frame({ newStream: true, interval: 0, dt }); }
        return { m, frame, boundary, stall, spawn, split, merge, eat, grow, setRank, hold, die, cells: () => cells, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: 20 captures of 100+ mass while at most two cells (both bounding updates).
    d = driver(); d.spawn(500); for (let i = 0; i < 20; i++) d.eat(100); eq('twenty captures', d.p().captures, 20);
    eq('slot 1 complete', d.m.progress(1)[0].done, true);
    d = driver(); d.spawn(500); d.eat(99); eq('99 mass is not a capture', d.p().captures, 0);
    d = driver(); d.spawn(500); d.split(); d.eat(100); eq('capture with two cells', d.p().captures, 1);
    d = driver(); d.spawn(4000); d.split(); d.split(1); eq('third cell', d.cells().length, 3); d.eat(100); eq('capture with three cells not counted', d.p().captures, 0);
    d.merge(); d.eat(100); eq('back to two: first update after the third cell not counted', d.p().captures, 0); d.eat(100); eq('then counted again', d.p().captures, 1);
    d = driver(); d.spawn(4000); d.split(); d.split(2); eq('two births from two cells is four', d.cells().length, 4);
    d = driver(); d.spawn(2000); d.split(); d.cells().pop(); d.cells().push({ id: 'c900', mass: 100 }); d.frame({ births: 1 });
    d.eat(100); eq('capture after the possible third cell not counted', d.p().captures, 0);
    d.grow(3000); eq('two cells + one birth may be three inside the packet (r2: the life is no longer whole)', d.m.progress(2)[0].current, 0);
    d = driver(); d.spawn(500); d.eat(100, { dt: 2500 }); eq('capture right after a time gap not counted', d.p().captures, 0); d.eat(100); eq('next one counted', d.p().captures, 1);
    d = driver(); d.spawn(500); d.eat(100, { skip: true }); eq('capture right after a sequence gap not counted', d.p().captures, 0);
    d = driver(); d.spawn(500); d.eat(100, { mutate: x => { x.combat![0]!.victimOwner = x.localLife; } }); eq('own victim is no enemy', d.p().captures, 0);

    // Slot 2 (r2): one whole confirmed-spawn life reaching 3,000 with at most two cells.
    d = driver(); d.spawn(); d.split(); d.grow(3000); eq('one life', d.p().lives, 1); eq('slot 2 complete', d.m.progress(2)[0].done, true);
    d = driver(); d.spawn(); d.grow(2999); eq('2,999 is not 3,000', d.p().lives, 0); d.grow(3000); eq('3,000 counts once', d.p().lives, 1); d.grow(6000); eq('once per life', d.p().lives, 1);
    d = driver(); d.spawn(); d.split(); d.split(1); d.merge(); d.grow(3000); eq('a life that had three cells', d.p().lives, 0);
    d = driver(); d.spawn(20, { confirmed: false }); d.grow(3000); eq('a joined life is not whole', d.p().lives, 0);
    d = driver(); d.spawn(); d.frame({ skip: true }); d.grow(3000); eq('a life with a gap is not whole', d.p().lives, 0);
    d = driver(); d.spawn(); d.frame({ cont: false }); d.grow(3000); eq('an incomplete update breaks the life', d.p().lives, 0);
    d = driver(); d.spawn(); d.frame({ eligible: false }); d.grow(3000); eq('ineligibility breaks the life', d.p().lives, 0);
    d = driver(); d.spawn(); d.grow(2000); d.die(); d.spawn(); d.grow(3000); eq('a new life after a death is whole again', d.p().lives, 1);
    // r2: a stall that the accounting settles complete loses no update; any other break still ends the whole life.
    d = driver(); d.spawn(); d.grow(1000); d.stall(); d.split(); d.stall(4000); d.grow(3000); eq('r2: settled stalls (0.6 s, 4 s) keep the whole life', d.p().lives, 1);
    d = driver(); d.spawn(); d.grow(1000); d.stall(600, false); d.grow(3000); eq('r2: an incomplete settlement breaks the life', d.p().lives, 0);
    d = driver(); d.spawn(); d.grow(1000); d.stall(); d.frame({ cont: false }); d.grow(3000); eq('r2: an incomplete update after a stall breaks the life', d.p().lives, 0);
    d = driver(); d.spawn(); d.split(); d.stall(); d.split(1); d.merge(); d.grow(3000); eq('r2: a third cell after a stall', d.p().lives, 0);
    d = driver(); d.spawn(); d.split(); d.boundary('combat-settled', { complete: true }); d.cells().pop(); d.cells().push({ id: 'c990', mass: 100 }); d.frame({ newStream: true, interval: 0, births: 1 }); d.grow(3000); eq('r2: a birth across a stall that may have made a third cell', d.p().lives, 0);

    // Slot 3: two minutes as exactly two cells of 2,000+ in one run.
    d = driver(); d.spawn(4000); d.split(); d.hold(120000); eq('two minutes of pairs', d.p().pairMs, 120000); eq('slot 3 complete', d.m.progress(3)[0].done, true);
    d = driver(); d.spawn(4000); d.split(); d.hold(119000); eq('119 s is not two minutes', d.m.progress(3)[0].done, false);
    d = driver(); d.spawn(3998); d.split(); d.hold(130000); eq('1,999 cells are no pair', d.p().pairMs, 0);
    d = driver(); d.spawn(4000); d.split(); d.hold(60000); d.merge(); d.hold(5000); d.split(); d.hold(60000); eq('one run sums the pair time across a merge', d.p().pairMs, 120000);
    d = driver(); d.spawn(4000); d.split(); d.hold(60000); d.split(1); d.merge(); d.hold(60000); eq('a third cell restarts the run (best kept)', d.p().pairMs, 60000);
    d = driver(); d.spawn(4000); d.split(); d.hold(60000); d.frame({ dt: 3000 }); d.hold(60000); eq('a gap restarts the run', d.p().pairMs < 120000, true);
    d = driver(); d.spawn(4000); d.split(); d.hold(60000, 1000); d.hold(1000, 1000); for (let i = 0; i < 59; i++) d.frame({ dt: 1000, interval: 0 }); eq('no credited interval, no time', d.p().pairMs, 61000);
    d = driver(); d.spawn(4000); d.split(); d.hold(60000); d.stall(); d.hold(60000); eq('r2: a settled stall keeps the run (the stall is not credited)', d.p().pairMs, 120000);

    // Slot 4: 20,000 enemy mass in one whole two-cell life.
    d = driver(); d.spawn(); for (let i = 0; i < 20; i++) d.eat(1000); eq('20,000 enemy mass in a whole life', d.p().lifeEnemy, 20000);
    d = driver(); d.spawn(); for (let i = 0; i < 19; i++) d.eat(1000); d.eat(999); eq('19,999 near miss', d.m.progress(4)[0].done, false);
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(1000); d.split(); d.split(1); d.merge(); for (let i = 0; i < 10; i++) d.eat(1000); eq('the third cell ends the life (best before it)', d.p().lifeEnemy, 10000);
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(1000); d.die(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(1000); eq('two lives are not one', d.p().lifeEnemy, 10000);
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) { for (let j = 0; j < 4; j++) d.eat(1000); d.stall(300 + 500 * i); } eq('r2: five settled stalls in a whole life', d.p().lifeEnemy, 20000);

    // Slot 5: 20,000 mass and five minutes in a fresh Top 3 in one whole two-cell life.
    function legend(d: ReturnType<typeof driver>, { mass = 20000, ms = 300000, rank = 2, listed = 10 }: { mass?: number; ms?: number; rank?: number; listed?: number } = {}) { d.spawn(); d.grow(mass); d.setRank(rank, { listed }); d.frame(); d.hold(ms); }
    d = driver(); legend(d); eq('two-cell legend', d.p().legend, 1);
    d = driver(); legend(d, { ms: 299000 }); eq('299 s near miss', d.p().legend, 0);
    d = driver(); legend(d, { mass: 19999 }); eq('19,999 mass near miss', d.p().legend, 0);
    d = driver(); legend(d, { rank: 4 }); eq('rank 4 is not Top 3', d.p().legend, 0);
    d = driver(); legend(d, { listed: 9 }); eq('nine listed rows are not enough', d.p().legend, 0);
    d = driver(); d.spawn(); d.grow(20000); d.setRank(1); d.frame(); d.hold(150000); d.setRank(3); d.hold(150000); eq('a rank change loses one interval', d.p().legend, 0); d.hold(2000); eq('then completes', d.p().legend, 1);
    d = driver(); d.spawn(); d.grow(20000); d.setRank(1); d.frame(); d.hold(150000); d.setRank(null, { fresh: false }); d.hold(5000); d.setRank(1); d.hold(155000); eq('stale rank time not counted', d.p().legend, 1);
    d = driver(); d.spawn(); d.split(); d.split(1); d.merge(); d.grow(20000); d.setRank(1); d.frame(); d.hold(300000); eq('not after a third cell', d.p().legend, 0);
    d = driver(); d.spawn(); d.grow(20000); d.setRank(2); d.frame(); d.hold(150000); d.stall(); d.hold(149000); eq('r2: a settled stall is not credited', d.p().legend, 0); d.hold(1000); eq('r2: a settled stall keeps the legend life', d.p().legend, 1);

    // R25-2: only the update right after the settled boundary continues; an incomplete update (or a seq gap) right after it ends the life and the run.
    d = driver(); d.spawn(); d.grow(1000); d.boundary('combat-settled', { complete: true }); d.frame({ cont: false, newStream: true, interval: 0 }); d.grow(3000); eq('R25-2 an incomplete update right after a settled stall breaks the life', d.p().lives, 0);
    d = driver(); d.spawn(); d.grow(1000); d.boundary('combat-settled', { complete: true }); d.frame({ skip: true, newStream: true, interval: 0 }); d.grow(3000); eq('R25-2 a sequence gap right after a settled stall breaks the life', d.p().lives, 0);
    d = driver(); d.spawn(4000); d.split(); d.hold(60000); d.boundary('combat-settled', { complete: true }); d.frame({ cont: false, newStream: true, interval: 0 }); d.hold(61000); eq('R25-2 an incomplete update right after a settled stall ends the run', d.p().pairMs, 60000);
    d = driver(); d.spawn(); d.grow(1000); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, interval: 0 }); d.grow(3000); eq('R25-2 the update right after the settled boundary continues the life', d.p().lives, 1);
    { const r2 = driver(); r2.spawn(); r2.eat(500); const c2 = r2.m.checkpoint(); const moved = day.create({ ...c2, revision: 2 }).checkpoint();
      eq('R25-2 an r2 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c2.data), true);
      eq('R25-2 an r1 checkpoint starts fresh', JSON.stringify(day.create({ ...c2, revision: 1 }).checkpoint().data) === JSON.stringify(driver().p()), true);
      const m3 = day.create({ ...c2, revision: 3 }).checkpoint();
      eq('C05 an r3 checkpoint is migrated as it is', m3.revision === 4 && (c2.data as Progress).lifeEnemy === 500 && JSON.stringify(m3.data) === JSON.stringify(c2.data), true); }
    // C05 (revision 4): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(',');
    d = driver(); d.spawn(); d.grow(1000); eq('C05 slot 2 the peak of a whole life', rows(d, 2), 'lives=0/1:count,life-peak=1000/3000:mass');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'captures,legend,lifeEnemy,lives,pairMs');
    d.stall(); eq('C05 slot 2 a settled stall keeps the whole life', rows(d, 2), 'lives=0/1:count,life-peak=1000/3000:mass');
    d.frame({ skip: true }); eq('C05 slot 2 a gap: the life is no longer whole', rows(d, 2), 'lives=0/1:count,life-peak=0/3000:mass');
    d = driver(); d.spawn(1000); d.split(); d.split(1); eq('C05 slot 2 a third cell: the life is no longer whole', rows(d, 2), 'lives=0/1:count,life-peak=0/3000:mass');
    d = driver(); d.spawn(20, { confirmed: false }); d.grow(1000); eq('C05 slot 2 a joined life is never whole', rows(d, 2), 'lives=0/1:count,life-peak=0/3000:mass');
    d = driver(); d.spawn(); d.grow(3000); eq('C05 slot 2 completed: only the durable row', rows(d, 2), 'lives=1/1!:count');
    d = driver(); d.spawn(4000); d.split(); d.hold(60000); eq('C05 slot 3 a 60 s pair run', rows(d, 3), 'pair-ms=60000/120000:ms,pair-run=60/120:seconds');
    d.frame({ dt: 3000 }); eq('C05 slot 3 updates 3 s apart end the run', rows(d, 3), 'pair-ms=60000/120000:ms,pair-run=0/120:seconds');
    d.hold(30000); eq('C05 slot 3 a running run below the best is shown', rows(d, 3), 'pair-ms=60000/120000:ms,pair-run=30/120:seconds');
    d.split(1); eq('C05 slot 3 a third cell ends the run', rows(d, 3), 'pair-ms=60000/120000:ms,pair-run=0/120:seconds');
    d = driver(); d.spawn(4000); d.split(); d.hold(120000); eq('C05 slot 3 completed: only the durable row', rows(d, 3), 'pair-ms=120000/120000!:ms');
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); d.die(); d.spawn(); for (let i = 0; i < 2; i++) d.eat(1000);
    eq('C05 slot 4 a new life below the best is shown', rows(d, 4), 'life-enemy=5000/20000:mass,enemy-now=2000/20000:mass');
    d.stall(600, false); eq('C05 slot 4 an incomplete settlement ends the whole life', rows(d, 4), 'life-enemy=5000/20000:mass,enemy-now=0/20000:mass');
    d = driver(); d.spawn(); for (let i = 0; i < 20; i++) d.eat(1000); eq('C05 slot 4 completed: only the durable row', rows(d, 4), 'life-enemy=20000/20000!:mass');
    d = driver(); legend(d, { ms: 150000 }); eq('C05 slot 5 a whole life at 20,000 with 150 s in the top three', rows(d, 5), 'legend=0/1:count,legend-peak=20000/20000:mass,legend-top3=150/300:seconds');
    d.frame({ skip: true }); eq('C05 slot 5 a gap ends the whole life', rows(d, 5), 'legend=0/1:count,legend-peak=0/20000:mass,legend-top3=0/300:seconds');
    d = driver(); legend(d); eq('C05 slot 5 completed: only the durable row', rows(d, 5), 'legend=1/1!:count');
    d = driver(); d.spawn(500); d.eat(100); eq('C05 slot 1 shows only the durable row', rows(d, 1), 'captures=1/20:count');
    { const r3day = await sdk.loadDay('01-25', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
      let refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 3 refuses a revision 4 checkpoint', refused, true); }
    // Reload: durable values persist, a running life does not.
    d = driver(); d.spawn(); d.eat(100); d.eat(100); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored captures', d.p().captures, 2); d.spawn(100, { confirmed: false }); d.grow(3000); eq('a life is not restored', d.p().lives, 0);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), captures: 21 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), pairMs: 0.5 }, { ...(cp.data as Progress), legend: -1 }, null]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 5);
    let faulted = false; try { day.create({ ...cp, schema: 2 }); } catch (e) { faulted = true; } eq('other schema rejected', faulted, true);
    d = driver(); d.spawn(); faulted = false; try { d.frame({ mutate: x => { x.world!.cells = []; } }); } catch (e) { faulted = true; } eq('cells and count disagree: fault', faulted, true);
    faulted = false; try { d.frame(); } catch (e) { faulted = /faulted/.test((e as Error).message); } eq('faulted machine stays faulted', faulted, true);
    d = driver(); d.spawn(); faulted = false; try { d.frame({ mutate: x => { delete x.rank!.outside; } }); } catch (e) { faulted = true; } eq('rank revision 1 view faults', faulted, true);
    d = driver(); d.spawn(500); d.eat(100); eq('one capture', d.p().captures, 1); eq('duplicate seq returns 0', d.frame({ repeat: true }), 0); eq('no double credit', d.p().captures, 1);
    console.log('The Minimalist (01-25 r4): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
