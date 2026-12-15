'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* PRO GAMING: The Art of Precision (category 01-22 r4, #238 MATRIX F10: a clean capture whose 5 s passed is credited before a birth or a loss of the update that first passes its 5 s mark is applied; the checks marked F10), revision 3 (#238 DC-C05: the running attempts are shown after the durable
 * rows, never stored; the checks marked C05). Revision 2's checks (the rules are unchanged; settled-stall review R22-1: a
 * settled stall no longer ends the running attempts): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-22/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly calculated: number; readonly surgical: number; readonly selection: number; readonly chaos: number; readonly pro: number };
/* a frame as the fixtures build it (mutate edits it) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface Cell { id: string; mass: number }
interface FrameOpts {
    combat?: TrophyCombatEat[]; consumption?: TrophyConsumption[]; eats?: TrophyObservedEat[]; incomplete?: TrophyFamilyGap[]; births?: number;
    dt?: number; cont?: boolean; eligible?: boolean; spawn?: boolean; skip?: boolean; newStream?: boolean; repeat?: boolean;
    mutate?: ((x: Frame) => void) | null; rank?: number | null; listed?: number; fresh?: boolean;
}
/* a capture: the observed eat's eater mass (null: unknown) and eater, or no observed eat */
type ShotOpts = FrameOpts & { eaterMass?: number | null; observed?: boolean; eater?: string };
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-22', 4, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-22' && desc.revision === 4 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);
    eq('PRO GAMING candidate keeps its own date folder', (JSON.parse(read('../../../sdk/candidates/01-06-r1/description.json')) as TrophyKitDescription).date, '01-22');

    function driver(cp: TrophyGroupCheckpoint | null = null, D = day) {
        const m = D.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, cells: Cell[] = [];
        const local = () => 'life' + life;
        function frame({ combat = [], consumption = [], eats = [], incomplete = [], births = 0, dt = 500, cont = true, eligible = true, spawn = false, skip = false, newStream = false, repeat = false, mutate = null, rank = null, listed = 10, fresh = true }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible, continuity: cont, spawnConfirmed: spawn,
                world: { mass: cells.reduce((s, c) => s + c.mass, 0), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })) },
                combat, consumption, observed: { incomplete, eats },
                rank: { owner: rank === null ? null : l, rank, fresh: rank === null ? false : fresh, population: listed, epoch: 1, listed: rank === null ? 0 : listed, outside: false } };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* R22-1: the accounting settles the stall complete, then the late update arrives on a new stream (rank unknown) */
        function stall(ms = 600, complete = true, opts: FrameOpts = {}) { boundary('combat-settled', { complete }); return frame({ newStream: true, dt: ms, ...opts }); }
        function join(masses = [1000]) { life++; cells = masses.map(n => ({ id: 'c' + (++next), mass: n })); return frame({ births: 0 }); }
        // A capture of `mass` by own cell idx; the observed eat carries the eater's pre-eat mass (or an override).
        function shot(mass: number, idx = 0, { eaterMass, observed = true, eater, ...opts }: ShotOpts = {}) {
            const e = cells[idx], victim = 'v' + (++next);
            const combat: TrophyCombatEat[] = [{ kind: 'enemy', victim, eater: e.id, victimOwner: 'remote' + next, eaterOwner: local(), mass }];
            const eats: TrophyObservedEat[] = observed ? [{ victim, eater: eater || e.id, victimType: 'player', eaterType: 'player', victimOwner: null, eaterOwner: local(), mass, eaterMass: eaterMass === undefined ? e.mass : eaterMass }] : [];
            return frame({ combat, eats, consumption: [{ kind: 'eat', target: 'cell', mass }], ...opts });
        }
        function split() { const born = cells.map(c => { const h = Math.floor(c.mass / 2); c.mass -= h; return { id: 'c' + (++next), mass: h }; }); cells.push(...born); return frame({ births: born.length }); }
        function loss(unknown = false) { const v = cells.pop()!; return frame({ combat: [unknown ? { kind: 'unknown-loss', victim: v.id, eater: 'x' + (++next), victimOwner: local(), eaterOwner: null, mass: v.mass } : { kind: 'loss', victim: v.id, eater: 'x' + (++next), victimOwner: local(), eaterOwner: 'remote' + next, mass: v.mass }], consumption: [{ kind: 'loss', by: unknown ? 'unknown' : 'cell', mass: v.mass }] }); }
        function wait(ms: number, opts: FrameOpts = {}) { let left = ms; while (left > 0) { const step = Math.min(1000, left); left -= step; frame({ dt: step, ...opts }); } }
        function die() { cells = []; return frame(); }
        return { m, frame, boundary, stall, join, shot, split, loss, wait, die, cells: () => cells, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: ratio 40-60% inclusive, victim >= 100, eater mass known.
    d = driver(); d.join([1000]); d.shot(399); eq('39.9%', d.p().calculated, 0); d.shot(400); eq('40%', d.p().calculated, 1); d.shot(600); eq('60%', d.p().calculated, 2); d.shot(601); eq('60.1%', d.p().calculated, 2);
    d = driver(); d.join([200]); d.shot(99, 0, { eaterMass: 198 }); eq('victim 99', d.p().calculated, 0); d.shot(100); eq('victim 100 at 50%', d.p().calculated, 1);
    d = driver(); d.join([1000]); d.shot(500, 0, { eaterMass: null }); eq('unknown eater mass', d.p().calculated, 0);
    d = driver(); d.join([1000]); d.shot(500, 0, { eaterMass: 0 }); eq('eater out of view (0)', d.p().calculated, 0);
    d = driver(); d.join([1000]); d.shot(500, 0, { observed: false }); eq('no observed eat', d.p().calculated, 0);
    d = driver(); d.join([1000, 1000]); d.shot(500, 0, { eater: d.cells()[1].id }); eq('observed eat of another eater', d.p().calculated, 0);
    d = driver(); d.join([1000]); d.shot(500, 0, { incomplete: [{ family: 'observe.consumption', reason: 'overflow' }] }); eq('incomplete consumption observations', d.p().calculated, 0);
    d = driver(); d.join([1000]); d.shot(500, 0, { cont: false }); eq('incomplete update', d.p().calculated, 0);
    d = driver(); d.join([1000]); d.frame({ combat: [{ kind: 'enemy', victim: 'u', eater: d.cells()[0].id, victimOwner: 'life1', eaterOwner: 'life1', mass: 500 }], eats: [{ victim: 'u', eater: d.cells()[0].id, victimType: 'player', eaterType: 'player', victimOwner: 'life1', eaterOwner: 'life1', mass: 500, eaterMass: 1000 }] }); eq('own cell is not a precision capture', d.p().calculated, 0);
    d = driver(); for (let i = 0; i < 4; i++) { d.join([1000]); for (let k = 0; k < 4; k++) d.shot(500); } eq('16 over lives capped at 15', d.p().calculated, 15);
    d = driver(); d.join([1000]); d.shot(500); eq('duplicate ignored', d.frame({ repeat: true, combat: [{ kind: 'enemy', victim: 'dup', eater: d.cells()[0].id, victimOwner: 'r', eaterOwner: 'life1', mass: 500 }], eats: [{ victim: 'dup', eater: d.cells()[0].id, victimType: 'player', eaterType: 'player', victimOwner: null, eaterOwner: 'life1', mass: 500, eaterMass: 1000 }] }), 0); eq('duplicate not counted', d.p().calculated, 1);
    { const e = d.cells()[0]; eq('older seq ignored', d.frame({ mutate: x => { x.seq = 1; }, combat: [{ kind: 'enemy', victim: 'old', eater: e.id, victimOwner: 'r', eaterOwner: 'life1', mass: 500 }], eats: [{ victim: 'old', eater: e.id, victimType: 'player', eaterType: 'player', victimOwner: null, eaterOwner: 'life1', mass: 500, eaterMass: 1000 }] }), 0); eq('older capture not counted', d.p().calculated, 1); }
    // Slot 2: clean for 5 s (at/below), births and losses, the capture's own update.
    d = driver(); d.join([1000]); d.shot(500); d.wait(4500); eq('4.5 s', d.p().surgical, 0); d.wait(500); eq('5 s clean', d.p().surgical, 1);
    d = driver(); d.join([1000]); for (let i = 0; i < 10; i++) { d.shot(500); d.wait(5000); } eq('ten clean', d.p().surgical, 10);
    d = driver(); d.join([1000]); d.shot(500); d.wait(2000); d.split(); d.wait(3000); eq('split within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000, 1000]); d.shot(500); d.wait(2000); d.loss(); d.wait(3000); eq('loss within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000, 1000]); d.shot(500); d.wait(2000); d.loss(true); d.wait(3000); eq('unknown loss within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(500); d.wait(2000); d.frame({ consumption: [{ kind: 'own.removed', mass: 5 }] }); d.wait(3000); eq('unexplained removal within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(500, 0, { births: 1 }); d.wait(5000); eq('birth in the capture update', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(500); d.wait(2000); d.frame({ skip: true }); d.wait(3000); eq('gap within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(500); d.wait(2000); d.frame({ dt: 2500 }); d.wait(3000); eq('2.5 s stall within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(500); d.wait(2000); d.die(); eq('death within 5 s', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(300); d.wait(5000); eq('imprecise capture is not surgical', d.p().surgical, 0);
    // Slot 3: four of >= 300 within 30 s (at/over), 299 does not count, five times.
    d = driver(); d.join([1000]); for (let i = 0; i < 5; i++) { d.shot(500); d.wait(9000); d.shot(500); d.wait(9000); d.shot(500); d.wait(10500); d.shot(500); d.wait(3000); } eq('five selections at 30 s', d.p().selection, 5);
    d = driver(); d.join([1000]); d.shot(500); d.wait(9000); d.shot(500); d.wait(9000); d.shot(500); d.wait(10501); d.shot(500); eq('30.001 s', d.p().selection, 0);
    d = driver(); d.join([700]); d.shot(299); d.shot(300); d.shot(300); d.shot(300); eq('299 does not count', d.p().selection, 0); d.shot(300); eq('fourth of 300', d.p().selection, 1);
    d = driver(); d.join([1000]); d.shot(500); d.shot(500); d.shot(500); d.boundary('reset'); d.join([1000]); d.shot(500); eq('reset splits a selection', d.p().selection, 0);
    // Slot 4: four distinct own eaters within 30 s.
    d = driver(); d.join([800, 800, 800, 800]); for (let i = 0; i < 3; i++) { d.shot(400, 0); d.shot(400, 1); d.shot(400, 2); d.wait(28500); d.shot(400, 3); d.wait(2000); } eq('three chains at 30 s', d.p().chaos, 3);
    d = driver(); d.join([800, 800, 800, 800]); d.shot(400, 0); d.shot(400, 0); d.shot(400, 1); d.shot(400, 2); eq('three distinct eaters', d.p().chaos, 0); d.shot(400, 3); eq('fourth distinct eater', d.p().chaos, 1);
    d = driver(); d.join([800, 800, 800, 800]); d.shot(400, 0); d.shot(400, 1); d.shot(400, 2); d.wait(28501); d.shot(400, 3); eq('first eater 30.001 s before', d.p().chaos, 0);
    d = driver(); d.join([800, 800, 800, 800]); d.shot(400, 0); d.shot(400, 1); d.shot(400, 2); d.shot(300, 3); eq('imprecise fourth', d.p().chaos, 0);
    // Slot 5: The Professional.
    function pro(d: ReturnType<typeof driver>, { lossAt = -1, rank = 3, listed = 10 }: { lossAt?: number; rank?: number; listed?: number } = {}) { d.join([2000, 2000]); for (let i = 0; i < 20; i++) { if (i === lossAt) d.loss(); d.shot(1000, 0); } return d.frame({ rank, listed }); }
    d = driver(); eq('professional mask', pro(d) & 16, 16); eq('professional', d.p().pro, 1);
    d = driver(); pro(d, { rank: 4 }); eq('rank four', d.p().pro, 0); d.frame({ rank: 2 }); eq('later top two in the same run', d.p().pro, 1);
    d = driver(); pro(d, { listed: 9 }); eq('nine listed', d.p().pro, 0);
    d = driver(); pro(d, { lossAt: 10 }); eq('loss in the run', d.p().pro, 0);
    d = driver(); d.join([2000]); for (let i = 0; i < 19; i++) d.shot(1000); d.shot(800, 0, { eaterMass: 1000 }); d.shot(1000); d.frame({ rank: 1 }); eq('20 precision, 15,000+ enemy (one imprecise eat in between)', d.p().pro, 1);
    d = driver(); d.join([2000]); for (let i = 0; i < 19; i++) d.shot(1000); d.frame({ rank: 1 }); eq('19 precision captures', d.p().pro, 0);
    d = driver(); d.join([1000]); for (let i = 0; i < 20; i++) d.shot(500); d.frame({ rank: 1 }); eq('10,000 enemy only', d.p().pro, 0); d.shot(5000, 0, { eaterMass: 1000 }); d.frame({ rank: 1 }); eq('then 15,000 enemy', d.p().pro, 1);
    d = driver(); d.join([2000]); for (let i = 0; i < 20; i++) d.shot(1000); d.frame({ skip: true }); d.frame({ rank: 1 }); eq('gap before the rank', d.p().pro, 0);
    d = driver(); d.join([2000]); for (let i = 0; i < 20; i++) d.shot(1000); d.frame({ rank: 1, fresh: false }); eq('stale rank', d.p().pro, 0);
    // R22-1 (revision 2): a stall the accounting settled complete continues the attempts.
    d = driver(); d.join([2000, 2000]); for (let i = 0; i < 20; i++) { d.shot(1000, 0); if (i % 5 === 4) d.stall(300 + 700 * i / 5); } d.frame({ rank: 2 }); eq('R22-1 The Professional across four settled stalls', d.p().pro, 1);
    d = driver(); d.join([2000, 2000]); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.stall(600, false); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.frame({ rank: 2 }); eq('R22-1 an incomplete settlement ends the run', d.p().pro, 0);
    d = driver(); d.join([2000, 2000]); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, cont: false }); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.frame({ rank: 2 }); eq('R22-1 an incomplete update right after a settled stall ends the run', d.p().pro, 0);
    d = driver(); d.join([2000, 2000]); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.boundary('gap'); d.frame({ newStream: true }); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.frame({ rank: 2 }); eq('R22-1 a gap the accounting did not settle ends the run', d.p().pro, 0);
    d = driver(); d.join([2000, 2000]); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.stall(); d.loss(); for (let i = 0; i < 10; i++) d.shot(1000, 0); d.frame({ rank: 2 }); eq('R22-1 a loss after a stall still ends the run', d.p().pro, 0);
    // Reload, faults.
    d = driver(); d.join([1000]); d.shot(500); d.shot(500); d.wait(1000); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored calculated', d.p().calculated, 2); d.join([1000]); d.wait(5000); eq('pending clean capture not restored', d.p().surgical, 0);
    { const md = day.create({ ...cp, revision: 1 }).checkpoint(); eq('R22-1 an r1 checkpoint is migrated as it is', md.revision === 4 && (md.data as Progress).calculated === 2, true); }
    let rejected = 0;
    for (const bad of [{ ...cp.data as Progress, chaos: 4 }, { ...cp.data as Progress, x: 1 }, { ...cp.data as Progress, pro: '1' }, null]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { delete x.observed!.eats; } }); } catch (e) { faulted = true; } eq('missing observed eats faults', faulted, true);
    faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { x.observed!.eats = [{ victim: 'a', eater: null, victimType: 'player', eaterType: null, victimOwner: null, eaterOwner: null, mass: -1, eaterMass: null }]; } }); } catch (e) { faulted = true; } eq('invalid observed eat faults', faulted, true);
    faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { x.world!.count = 2; } }); } catch (e) { faulted = true; } eq('count and cells disagree faults', faulted, true);
    // C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(' ');
    d = driver(); d.join([1000]); d.shot(500);
    eq('C05 slot 1 counts at each capture: no attempt row', rows(d, 1), 'calculated=1/15:count');
    eq('C05 slot 2: the 5 s clean check is not shown', rows(d, 2), 'surgical=0/10:count');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'calculated,chaos,pro,selection,surgical');
    d = driver(); d.join([1000]); d.shot(500); d.wait(10000); d.shot(500);
    eq('C05 slot 3: the precise 300+ captures of the last 30 seconds', rows(d, 3), 'selection=0/5:count selection-window=2/4:count');
    d.wait(20000); eq('C05 slot 3: counted up to the last update (an older capture left the window)', rows(d, 3), 'selection=0/5:count selection-window=1/4:count');
    d.frame({ skip: true }); eq('C05 slot 3: a gap ends the window', rows(d, 3), 'selection=0/5:count selection-window=0/4:count');
    d = driver(); d.join([1000]); for (let i = 0; i < 20; i++) d.shot(500);
    eq('C05 slot 3 completed: only its durable row', rows(d, 3), 'selection=5/5!:count');
    d = driver(); d.join([800, 800, 800, 800]); d.shot(400, 0); d.wait(10000); d.shot(400, 1); d.shot(400, 1);
    eq('C05 slot 4: the own cells with a precise capture in the last 30 seconds', rows(d, 4), 'chaos=0/3:count chaos-cells=2/4:count');
    d.wait(20000); eq('C05 slot 4: counted up to the last update', rows(d, 4), 'chaos=0/3:count chaos-cells=1/4:count');
    d.die(); eq('C05 slot 4: a death ends the window', rows(d, 4), 'chaos=0/3:count chaos-cells=0/4:count');
    d = driver(); d.join([800, 800, 800, 800]); for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) d.shot(400, k); eq('C05 slot 4 completed: only its durable row', rows(d, 4), 'chaos=3/3!:count');
    d = driver(); d.join([2000, 2000]); for (let i = 0; i < 5; i++) d.shot(1000, 0);
    eq('C05 slot 5: the precision captures and enemy mass of the run', rows(d, 5), 'pro=0/1:count pro-precise=5/20:count pro-enemy=5000/15000:mass');
    d.stall(); eq('C05 slot 5: a settled stall keeps the run', rows(d, 5), 'pro=0/1:count pro-precise=5/20:count pro-enemy=5000/15000:mass');
    d.loss(); eq('C05 slot 5: a hostile loss ends the run', rows(d, 5), 'pro=0/1:count pro-precise=0/20:count pro-enemy=0/15000:mass');
    d.shot(1000, 0); eq('C05 slot 5: ... and the next update starts a new one', rows(d, 5), 'pro=0/1:count pro-precise=1/20:count pro-enemy=1000/15000:mass');
    d = driver(); pro(d); eq('C05 slot 5 completed: only its durable row', rows(d, 5), 'pro=1/1!:count');
    // C05: a revision 2 checkpoint is migrated as it is; revision 2 refuses a revision 3 checkpoint.
    { const md = day.create({ ...cp, revision: 2 }).checkpoint(); eq('C05 a revision 2 checkpoint is migrated as it is', md.revision === 4 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    const r2day = await sdk.loadDay('01-22', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 2 refuses a revision 4 checkpoint', refused, true);
    // F10 (revision 4): the capture whose 5 s passed is credited before the update's birth or loss wipes the window.
    const r3day = await sdk.loadDay('01-22', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    d = driver(null, r3day); d.join([1000]); d.shot(500); d.wait(4500); d.split(); eq('F10 fail-first: revision 3 wipes a capture whose 5 s passed at the split of the update that passes the mark', d.p().surgical, 0);
    d = driver(null, r3day); d.join([1000]); d.shot(500); d.wait(4500); d.frame(); eq('F10 control: revision 3 credits it without the split', d.p().surgical, 1);
    d = driver(); d.join([1000]); d.shot(500); d.wait(4500); d.split(); eq('F10 revision 4: that capture is credited (the split came after its 5 s)', d.p().surgical, 1);
    d = driver(null, r3day); d.join([1000, 1000]); d.shot(500); d.wait(4500); d.loss(); eq('F10 fail-first: revision 3 wipes it at a loss of that update', d.p().surgical, 0);
    d = driver(); d.join([1000, 1000]); d.shot(500); d.wait(4500); d.loss(); eq('F10 revision 4: a loss after the 5 s keeps the credit', d.p().surgical, 1);
    d = driver(); d.join([1000]); d.shot(500); d.wait(4000); d.frame({ births: 1, dt: 999 }); d.wait(2000); eq('F10 a birth at 4.999 s still wipes it', d.p().surgical, 0);
    d = driver(); d.join([1000, 1000]); d.shot(500); d.wait(4000); { const v = d.cells().pop()!; d.frame({ dt: 999, combat: [{ kind: 'loss', victim: v.id, eater: 'xx', victimOwner: 'life1', eaterOwner: 'remoteX', mass: v.mass }], consumption: [{ kind: 'loss', by: 'cell', mass: v.mass }] }); } d.wait(2000); eq('F10 a loss at 4.999 s still wipes it', d.p().surgical, 0);
    d = driver(); d.join([1000]); d.shot(500); d.wait(2000); d.shot(500); d.wait(2500); d.split(); d.wait(3000); eq('F10 a split 5.5 s after a first capture credits it and wipes a second one 3 s old', d.p().surgical, 1);
    d = driver(); d.join([1000]); d.shot(500, 0, { births: 1 }); d.wait(5000); eq('F10 a birth in the capture update still gives it nothing', d.p().surgical, 0);
    { const md = day.create({ ...cp, revision: 3 }).checkpoint(); eq('F10 a revision 3 checkpoint is migrated as it is', md.revision === 4 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('F10 revision 3 refuses a revision 4 checkpoint', refused, true);
    console.log('PRO GAMING: The Art of Precision (01-22 r4): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
