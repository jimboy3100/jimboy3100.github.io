'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Ultimate Predator (category 01-30 r4, #238 DC-C05: the running chain and life totals are shown after the durable
 * rows, never stored; the checks marked C05, the migration of a revision 3 checkpoint and its refusal of a revision 4
 * one). Revision 3's checks (#223 reachability; rules unchanged): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-30/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = Readonly<Record<'cells500' | 'cells1000' | 'cells5000' | 'unstoppable' | 'legend', number>>;
/* the SDK types are readonly; the fixtures here are edited in place */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface Rank { rank: number | null; listed: number; outside: boolean; fresh: boolean }
interface FrameOptions {
    combat?: NonNullable<Frame['combat']>; dt?: number; cont?: boolean; skip?: boolean; newStream?: boolean;
    repeat?: boolean; spawn?: boolean; mutate?: ((x: Frame) => void) | null;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-30', 4, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-30' && desc.revision === 4 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, mass = 0, epoch = 0, key = '';
        let rank: Rank = { rank: null, listed: 10, outside: false, fresh: true };
        const local = () => 'life' + life;
        function frame({ combat = [], dt = 500, cont = true, skip = false, newStream = false, repeat = false, spawn = false, mutate = null }: FrameOptions = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const k = JSON.stringify(rank); if (k !== key) { epoch++; key = k; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: cont, spawnConfirmed: spawn,
                world: { mass, count: mass > 0 ? 1 : 0 },
                rank: { owner: rank.rank === null ? null : l, rank: rank.rank, fresh: rank.fresh, population: rank.listed, epoch, listed: rank.fresh ? rank.listed : 0, outside: rank.outside },
                combat };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        const settle = (complete = true) => boundary('combat-settled', { complete });
        function spawn(m0 = 1000) { life++; mass = m0; rank = { rank: null, listed: 10, outside: false, fresh: true }; return frame({ spawn: true }); }
        function eat(m: number, opts: FrameOptions = {}) { mass += m; return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: 'own', victimOwner: 'remote' + next, eaterOwner: local(), mass: m }], ...opts }); }
        function lose(m: number, kind: 'loss' | 'unknown-loss' = 'loss') { mass = Math.max(1, mass - m); return frame({ combat: [{ kind, victim: 'o' + (++next), eater: 'x' + next, victimOwner: local(), eaterOwner: kind === 'loss' ? 'remote' + next : null, mass: m }] }); }
        function setRank(r: number, extra: Partial<Rank> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; return frame(); }
        function die() { mass = 0; return frame(); }
        return { m, frame, boundary, settle, spawn, eat, lose, setRank, die, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: 25 cells of 500+ over the day.
    d = driver(); d.spawn(); for (let i = 0; i < 12; i++) d.eat(500); d.die(); d.spawn(); for (let i = 0; i < 13; i++) d.eat(500); eq('bloodline across lives', d.p().cells500, 25);
    eq('slot 1 complete', d.m.progress(1)[0].done, true);
    d = driver(); d.spawn(); for (let i = 0; i < 30; i++) d.eat(499); eq('499 mass does not count', d.p().cells500, 0);
    d = driver(); d.spawn(); d.eat(500, { mutate: x => { x.combat![0].victimOwner = x.localLife; } }); eq('own victim is no enemy', d.p().cells500, 0);
    d = driver(); d.spawn(); d.frame({ mutate: x => { x.ownedLives = [x.localLife, 'unit2']; x.combat = [{ kind: 'enemy', victim: 'u', eater: 'own', victimOwner: 'unit2', eaterOwner: x.localLife, mass: 600 }]; } }); eq('a cell of an own unit is no enemy', d.p().cells500, 0);

    // Slot 2 (r2): 10 cells of 1,000+ over the day.
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(1000); eq('apex hunter', d.p().cells1000, 10);
    eq('slot 2 complete', d.m.progress(2)[0].done, true);
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); d.die(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); eq('r2: two lives add up', d.p().cells1000, 10);
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.eat(1000); d.frame({ skip: true }); for (let i = 0; i < 5; i++) d.eat(1000); eq('a gap keeps the count', d.p().cells1000, 10);
    d = driver(); d.spawn(); for (let i = 0; i < 9; i++) d.eat(1000); d.eat(999); eq('999 is not 1,000', d.p().cells1000, 9);

    // Slot 3: three cells of 5,000+.
    d = driver(); d.spawn(10000); for (let i = 0; i < 3; i++) d.eat(5000); eq('monster hunter', d.p().cells5000, 3);
    d = driver(); d.spawn(10000); for (let i = 0; i < 3; i++) d.eat(4999); eq('4,999', d.p().cells5000, 0);
    d = driver(); d.spawn(10000); d.eat(5000); eq('a repeated message is one catch', (d.frame({ repeat: true }), d.p().cells5000), 1);

    // Slot 4 (r2): 50,000 enemy mass at 5:1 in one chain of completely settled stretches of a life, confirmed by a complete settlement.
    d = driver(); d.spawn(); for (let i = 0; i < 50; i++) d.eat(1000); eq('a candidate only', d.p().unstoppable, 0); d.settle(); eq('unstoppable (no losses)', d.p().unstoppable, 1);
    d = driver(); d.spawn(); d.lose(10000); for (let i = 0; i < 50; i++) d.eat(1000); d.settle(); eq('exactly 5:1', d.p().unstoppable, 1);
    d = driver(); d.spawn(); d.lose(10001); for (let i = 0; i < 50; i++) d.eat(1000); d.settle(); eq('below 5:1', d.p().unstoppable, 0);
    d = driver(); d.spawn(); d.lose(10001, 'unknown-loss'); for (let i = 0; i < 50; i++) d.eat(1000); d.settle(); eq('unknown losses count against', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 50; i++) d.eat(1000); d.lose(40000); d.settle(); eq('reached at 5:1 before later losses', d.p().unstoppable, 1);
    d = driver(); d.spawn(); for (let i = 0; i < 50; i++) d.eat(1000); d.settle(false); eq('incomplete settlement', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.boundary('gap'); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('a break not settled complete restarts the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ newStream: true }); for (let i = 0; i < 25; i++) d.eat(1000); eq('r2: a candidate only until settled', d.p().unstoppable, 0); d.settle(); eq('r2: a stall settled complete keeps the chain', d.p().unstoppable, 1);
    d = driver(); d.spawn(); for (let i = 0; i < 4; i++) { for (let j = 0; j < 12; j++) d.eat(1000); d.settle(); d.frame({ newStream: true }); } d.lose(2000); d.eat(1000); d.eat(1000); d.settle(); eq('r2: four stalls in one life', d.p().unstoppable, 1);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ newStream: true }); d.lose(10001); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('r2: losses of every stretch count (below 5:1)', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ newStream: true }); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(false); eq('r2: an incomplete settlement after a stall drops the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ newStream: true }); d.frame({ cont: false }); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('r2: an incomplete update after a stall drops the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('r2: a new life restarts the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ newStream: true, mutate: x => { x.combat = [{ kind: 'enemy', victim: 'u9', eater: 'own', victimOwner: x.localLife, eaterOwner: x.localLife, mass: 100 }]; } }); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('r2: an unattributable frame drops the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 49; i++) d.eat(1000); d.eat(999); d.settle(); eq('49,999', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 50; i++) d.eat(1000); d.frame({ cont: false }); d.settle(); eq('an incomplete update drops the candidate', d.p().unstoppable, 0);

    // Slot 5: 100,000 enemy mass with ten 3,000+ cells in one life, then first place.
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(3000); for (let i = 0; i < 70; i++) d.eat(1000); d.setRank(2); eq('second place', d.p().legend, 0); d.setRank(1); eq('apex legend', d.p().legend, 1);
    d = driver(); d.spawn(); d.setRank(1); for (let i = 0; i < 10; i++) d.eat(3000); for (let i = 0; i < 69; i++) d.eat(1000); d.eat(999); eq('99,999', d.p().legend, 0);
    d = driver(); d.spawn(); d.setRank(1); for (let i = 0; i < 9; i++) d.eat(3000); for (let i = 0; i < 80; i++) d.eat(1000); eq('nine big cells', d.p().legend, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(3000); for (let i = 0; i < 70; i++) d.eat(1000); d.setRank(1, { listed: 9 }); eq('nine listed rows', d.p().legend, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(3000); d.die(); d.spawn(); for (let i = 0; i < 70; i++) d.eat(1000); d.setRank(1); eq('two lives', d.p().legend, 0);

    // R30-2: only the update right after the settled boundary continues the chain; an incomplete update (or a seq gap) right after it drops it.
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ cont: false, newStream: true }); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('R30-2 an incomplete update right after a settled stall drops the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ skip: true, newStream: true }); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('R30-2 a sequence gap right after a settled stall drops the chain', d.p().unstoppable, 0);
    d = driver(); d.spawn(); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); d.frame({ newStream: true }); for (let i = 0; i < 25; i++) d.eat(1000); d.settle(); eq('R30-2 the update right after the settled boundary continues the chain', d.p().unstoppable, 1);
    { const r2 = driver(); r2.spawn(); r2.eat(500); const c2 = r2.m.checkpoint(); const moved = day.create({ ...c2, revision: 2 }).checkpoint();
      eq('R30-2 an r2 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c2.data), true);
      eq('R30-2 an r1 checkpoint starts fresh', JSON.stringify(day.create({ ...c2, revision: 1 }).checkpoint().data) === JSON.stringify(driver().p()), true); }
    // C05: the running chain and life totals after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => JSON.stringify(x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit));
    const R = (...a: string[]) => JSON.stringify(a);
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) d.eat(500); eq('C05 slots 1-3: a single catch counts at once, no attempt row', rows(d, 1), R('cells500=3/25:count'));
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'cells1000,cells500,cells5000,legend,unstoppable');
    d = driver(); d.spawn(); d.lose(2000); for (let i = 0; i < 20; i++) d.eat(1000);
    eq('C05 slot 4: the chain enemy mass, its losses and no claim yet', rows(d, 4), R('unstoppable=0/1:count', 'unstoppable-enemy=20000/50000:mass', 'unstoppable-loss=2000/10000:mass', 'unstoppable-claim=0/1:count'));
    d.settle(); d.frame({ newStream: true }); eq('C05 slot 4: a settled stall keeps the chain', rows(d, 4), R('unstoppable=0/1:count', 'unstoppable-enemy=20000/50000:mass', 'unstoppable-loss=2000/10000:mass', 'unstoppable-claim=0/1:count'));
    d.boundary('gap'); d.frame(); eq('C05 slot 4: a break not settled complete shows the chain restarted', rows(d, 4), R('unstoppable=0/1:count', 'unstoppable-enemy=0/50000:mass', 'unstoppable-loss=0/10000:mass', 'unstoppable-claim=0/1:count'));
    d = driver(); d.spawn(); for (let i = 0; i < 60; i++) d.eat(1000); d.lose(1000);
    eq('C05 slot 4: a 5:1 claim waits for its settlement', rows(d, 4), R('unstoppable=0/1:count', 'unstoppable-enemy=60000/50000:mass', 'unstoppable-loss=1000/12000:mass', 'unstoppable-claim=1/1:count'));
    d.settle(); eq('C05 slot 4 completed: only the durable row', rows(d, 4), R('unstoppable=1/1!:count'));
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) d.eat(3000); for (let i = 0; i < 5; i++) d.eat(1000);
    eq('C05 slot 5: the life enemy mass and its cells of 3,000+', rows(d, 5), R('legend=0/1:count', 'legend-enemy=14000/100000:mass', 'legend-cells=3/10:count'));
    d.frame({ skip: true }); eq('C05 slot 5: a gap keeps the life totals (as the rules do)', rows(d, 5), R('legend=0/1:count', 'legend-enemy=14000/100000:mass', 'legend-cells=3/10:count'));
    d.die(); d.spawn(); eq('C05 slot 5: a new life shows the totals restarted', rows(d, 5), R('legend=0/1:count', 'legend-enemy=0/100000:mass', 'legend-cells=0/10:count'));
    d = driver(); d.spawn(); for (let i = 0; i < 10; i++) d.eat(3000); for (let i = 0; i < 70; i++) d.eat(1000); d.setRank(1); eq('C05 slot 5 completed: only the durable row', rows(d, 5), R('legend=1/1!:count'));
    { const r3c = driver(); r3c.spawn(); for (let i = 0; i < 4; i++) r3c.eat(1000); const c3 = r3c.m.checkpoint(); const moved = day.create({ ...c3, revision: 3 }).checkpoint();
      eq('C05 a revision 3 checkpoint is migrated as it is', moved.revision === 4 && JSON.stringify(moved.data) === JSON.stringify(c3.data) && (c3.data as Progress).cells1000 === 4, true);
      const r3day = await sdk.loadDay('01-30', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
      let refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; }
      eq('C05 revision 3 refuses a revision 4 checkpoint', refused, true); }
    // Reload, faults.
    d = driver(); d.spawn(); d.eat(500); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored', d.p().cells500, 1);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), cells5000: 4 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), legend: 0.5 }, 7]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    d = driver(); d.spawn(); let faulted = false; try { d.frame({ mutate: x => { x.combat = [{ kind: 'enemy', victim: 'a', eater: 'a', victimOwner: 'r', eaterOwner: x.localLife, mass: 5 }]; } }); } catch (e) { faulted = true; } eq('self eat faults', faulted, true);
    console.log('The Ultimate Predator (01-30 r4): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
