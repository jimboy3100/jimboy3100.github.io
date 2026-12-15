'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Art of Recombination (category 01-18 r2, #238 DC-C05: the running attempts are shown after the durable rows,
 * never stored; the checks marked C05). Revision 1's checks (the rules are unchanged): positive and negative fixtures for
 * all five trials. Run from the repository root: node LMexpress/challenges/days/01-18/r2/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly pairs: number; readonly balanced: number; readonly safe: number; readonly combat: number; readonly legend: number };
interface Cell { id: string; mass: number }
/* a frame a fixture edits before it is sent (the SDK types are readonly) */
type MutableFrame = Omit<{ -readonly [K in keyof TrophyDayFrame]: TrophyDayFrame[K] }, 'world'> & { world?: { -readonly [K in keyof TrophyWorldView]: TrophyWorldView[K] } };
/* the fixture options of the driver's frame() */
interface FrameOpts {
    readonly combat?: readonly TrophyCombatEat[]; readonly consumption?: readonly TrophyConsumption[]; readonly births?: number; readonly dt?: number;
    readonly cont?: boolean; readonly eligible?: boolean; readonly spawn?: boolean; readonly skip?: boolean; readonly newStream?: boolean;
    readonly repeat?: boolean; readonly ownerless?: boolean; readonly mutate?: ((msg: MutableFrame) => void) | null;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-18', 2, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-18' && desc.revision === 2 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, cells: Cell[] = [];
        const local = () => 'life' + life;
        const total = () => cells.reduce((s, c) => s + c.mass, 0);
        function frame({ combat = [], consumption = [], births = 0, dt = 500, cont = true, eligible = true, spawn = false, skip = false, newStream = false, repeat = false, ownerless = false, mutate = null }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local();
            const msg: MutableFrame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible, continuity: cont, spawnConfirmed: spawn,
                world: { mass: total(), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: ownerless ? 'other' : l })) }, combat, consumption };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { readonly complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        function spawn(mass: number, count = 1) {
            life++; cells = [];
            for (let i = 0; i < count; i++) cells.push({ id: 'c' + (++next), mass: Math.floor(mass / count) });
            return frame({ spawn: true, births: count });
        }
        // Splits every cell (or n cells) in half: new incarnations, births.
        function split(n = cells.length) {
            const born: Cell[] = [];
            for (const c of cells.slice(0, n)) { const half = Math.floor(c.mass / 2); c.mass -= half; born.push({ id: 'c' + (++next), mass: half }); }
            cells.push(...born);
            return frame({ births: born.length });
        }
        // Merges the last k cells into the first one.
        function merge(k = 1, opts: FrameOpts = {}) {
            const gone = cells.splice(cells.length - k, k), eater = cells[0];
            for (const g of gone) eater.mass += g.mass;
            const combat = gone.map((g): TrophyCombatEat => ({ kind: 'merge', victim: g.id, eater: eater.id, victimOwner: local(), eaterOwner: local(), mass: g.mass }));
            return frame({ combat, consumption: combat.map((e): TrophyConsumption => ({ kind: 'merge', mass: e.mass })), ...opts });
        }
        function eat(mass: number, i = 0, opts: FrameOpts = {}) {
            cells[i].mass += mass;
            return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: cells[i].id, victimOwner: 'remote' + next, eaterOwner: local(), mass }], consumption: [{ kind: 'eat', target: 'cell', mass }], ...opts });
        }
        function loss() {
            const v = cells.pop()!;
            return frame({ combat: [{ kind: 'loss', victim: v.id, eater: 'x' + (++next), victimOwner: local(), eaterOwner: 'remote' + next, mass: v.mass }], consumption: [{ kind: 'loss', by: 'cell', mass: v.mass }] });
        }
        // Merges cell victimIdx into cell eaterIdx.
        function mergeIdx(victimIdx: number, eaterIdx: number) {
            const v = cells[victimIdx], e = cells[eaterIdx]; e.mass += v.mass; cells.splice(victimIdx, 1);
            return frame({ combat: [{ kind: 'merge', victim: v.id, eater: e.id, victimOwner: local(), eaterOwner: local(), mass: v.mass }], consumption: [{ kind: 'merge', mass: v.mass }] });
        }
        // Merges the second half of the cells into the first half, pairwise, in one packet.
        function mergeEven() {
            const h = cells.length / 2, gone = cells.splice(h), combat: TrophyCombatEat[] = [];
            gone.forEach((g, i) => { cells[i].mass += g.mass; combat.push({ kind: 'merge', victim: g.id, eater: cells[i].id, victimOwner: local(), eaterOwner: local(), mass: g.mass }); });
            return frame({ combat, consumption: combat.map((e): TrophyConsumption => ({ kind: 'merge', mass: e.mass })) });
        }
        function decay(f: number) { for (const c of cells) c.mass = Math.floor(c.mass * f); return frame(); }
        return { m, frame, boundary, spawn, split, merge, mergeIdx, mergeEven, eat, loss, decay, cells: () => cells, p: () => m.checkpoint().data as Progress };
    }
    type Driver = ReturnType<typeof driver>;
    let d: Driver;
    // Slot 1: two-to-one, 90% retention (below, at, above), ten needed, cap.
    d = driver(); for (let i = 0; i < 10; i++) { d.spawn(1000); d.split(); d.merge(); } eq('ten pairs', d.p().pairs, 10);
    eq('pairs complete slot 1', d.m.progress(1)[0].done, true);
    d.spawn(1000); d.split(); d.merge(); eq('pairs capped', d.p().pairs, 10);
    d = driver(); d.spawn(1000); d.split(); d.decay(0.9); d.merge(); eq('pairs at 90%', d.p().pairs, 1);
    d = driver(); d.spawn(1000); d.split(); d.decay(0.89); d.merge(); eq('pairs below 90%', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.eat(300); d.merge(); eq('pairs above (grew)', d.p().pairs, 1);
    // A pair that was not observed as a pair: spawn with two cells is a start; a pair arriving via a birth after a merge restarts.
    d = driver(); d.spawn(1000); d.split(); d.split(1); d.merge(); d.merge(); eq('three cells then pair counted once', d.p().pairs, 1);
    // Negative: split during cycle, loss, unknown loss, own.removed, ownUnit, gap, reset, death, ineligible, ownership.
    d = driver(); d.spawn(1000); d.split(); d.frame({ consumption: [{ kind: 'eat', target: 'ownUnit', mass: 50 }] }); d.merge(); eq('own unit feeding ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ combat: [{ kind: 'unknown-loss', victim: 'u1', eater: 'u2', victimOwner: d.cells()[0].id, eaterOwner: null, mass: 10 }] }); d.merge(); eq('unknown loss ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ consumption: [{ kind: 'own.removed', mass: 10 }] }); d.merge(); eq('unexplained removal ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ skip: true }); d.merge(); eq('sequence gap ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ dt: 2500 }); d.merge(); eq('time gap ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.boundary('reset'); d.merge(); eq('reset ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ newStream: true }); d.merge(); eq('new stream ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ cont: false }); d.merge(); eq('incomplete frame ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ eligible: false }); d.merge(); eq('ineligible ends cycle', d.p().pairs, 0);
    d = driver(); d.spawn(1000); d.split(); d.frame({ ownerless: true }); d.merge(); eq('foreign own cell ends cycle', d.p().pairs, 0);
    // Merge whose victim is not one of the set: impure.
    d = driver(); d.spawn(1000); d.split(); const keep = d.cells()[1]; d.frame({ combat: [{ kind: 'merge', victim: 'ghost', eater: keep.id, victimOwner: 'life1', eaterOwner: 'life1', mass: 5 }] }); d.merge(); eq('merge of an unknown cell ends cycle', d.p().pairs, 0);
    // Duplicate and out-of-order messages are ignored (no double credit).
    d = driver(); d.spawn(1000); d.split(); d.merge(); eq('one pair', d.p().pairs, 1); eq('duplicate seq returns 0', d.frame({ repeat: true }), 0); eq('duplicate not counted', d.p().pairs, 1);
    // Unknown own cell disappearance without merge: impure.
    d = driver(); d.spawn(1000); d.split(); d.cells().pop(); d.frame(); eq('vanished cell no credit', d.p().pairs, 0);

    // Slot 2: four-to-two balanced.
    d = driver(); for (let i = 0; i < 5; i++) { d.spawn(2000); d.split(); d.split(); d.mergeEven(); } eq('five balanced', d.p().balanced, 5);
    d = driver(); d.spawn(2000); d.split(); d.split(); d.mergeIdx(2, 0); d.mergeIdx(2, 1); eq('four-to-two step by step', d.p().balanced, 1);
    d = driver(); d.spawn(2000); d.split(); d.split(); d.mergeEven(); d.frame(); d.frame(); eq('balanced once per cycle', d.p().balanced, 1);
    // 35% share: below and at (masses set by pellet growth and decay, no eat records).
    function four(d: Driver, masses: readonly number[]) { d.spawn(2000); d.split(); d.split(); d.cells().forEach((c, i) => { c.mass = masses[i]; }); d.frame(); }
    d = driver(); four(d, [1000, 300, 300, 400]); d.merge(); d.merge(); eq('two left 1700/300: share below', d.p().balanced, 0);
    d = driver(); four(d, [650, 700, 300, 350]); d.merge(); d.merge(); eq('two left 1300/700 = 35%: at share', d.p().balanced, 1);
    d = driver(); four(d, [600, 800, 300, 300]); d.merge(); d.merge(); eq('two left 1200/800: above share', d.p().balanced, 1);
    d = driver(); d.spawn(2000); d.split(); d.split(); d.decay(0.89); d.mergeEven(); eq('balanced retention below', d.p().balanced, 0);
    d = driver(); d.spawn(2000); d.split(); d.split(); d.decay(0.9); d.mergeEven(); eq('balanced retention at 90%', d.p().balanced, 1);
    d = driver(); d.spawn(2000); d.split(); d.split(); d.loss(); d.merge(); eq('balanced with loss', d.p().balanced, 0);
    d = driver(); d.spawn(2000); d.split(); d.split(); d.merge(); d.split(1); d.mergeEven(); eq('a re-split voids the cycle and the new one counts once', d.p().balanced, 1);

    // Slot 3: eight-to-one from 5,000 (below, at, above); no hostile loss.
    d = driver(); for (let i = 0; i < 5; i++) { d.spawn(5000); d.split(); d.split(); d.split(); d.mergeEven(); d.mergeEven(); d.mergeEven(); } eq('five safe', d.p().safe, 5);
    eq('safe cycles also count pairs and balanced', d.p().pairs + ',' + d.p().balanced, '5,5');
    d = driver(); d.spawn(8000); d.split(); d.split(); d.split(); d.merge(7); eq('safe above 5,000 in one packet', d.p().safe, 1);
    d = driver(); d.spawn(4999); d.split(); d.split(); d.split(); d.merge(7); eq('safe below 5,000', d.p().safe, 0);
    d = driver(); d.spawn(4000); d.split(); d.split(); d.split(); d.eat(1000); d.merge(7); eq('safe starts below 5,000 even after growth', d.p().safe, 0);
    d = driver(); d.spawn(6000); d.split(); d.split(); d.split(); d.merge(3); d.loss(); d.merge(3); eq('safe with hostile loss', d.p().safe, 0);
    d = driver(); d.spawn(6000); d.split(); d.split(); d.split(); d.merge(3); d.boundary('life-end'); d.merge(4); eq('safe across life end', d.p().safe, 0);

    // Slot 4: eight-to-two with 3,000 enemy mass.
    d = driver(); for (let i = 0; i < 3; i++) { d.spawn(3000); d.split(); d.split(); d.split(); d.eat(1500, 0); d.eat(1500, 3); d.merge(6); } eq('three combat', d.p().combat, 3);
    d = driver(); d.spawn(3000); d.split(); d.split(); d.split(); d.eat(1500); d.eat(1499); d.merge(6); eq('combat below 3,000', d.p().combat, 0);
    d = driver(); d.spawn(3000); d.split(); d.split(); d.split(); d.eat(1500); d.eat(1501); d.merge(5); eq('combat at three cells not yet', d.p().combat, 0); d.merge(); eq('combat at two cells', d.p().combat, 1);
    d = driver(); d.spawn(3000); d.eat(3000); d.split(); d.split(); d.split(); d.merge(6); eq('enemy before the cycle does not count', d.p().combat, 0);
    d = driver(); d.spawn(3000); d.split(); d.split(); d.split(); d.eat(1500); d.loss(); d.eat(1500); d.merge(5); eq('combat with loss', d.p().combat, 0);
    // Enemy with an owner that is a local life is not combat (own-unit farming).
    d = driver(); d.spawn(3000); d.split(); d.split(); d.split(); d.cells()[0].mass += 3000; d.frame({ combat: [{ kind: 'enemy', victim: 'own2', eater: d.cells()[0].id, victimOwner: 'life1', eaterOwner: 'life1', mass: 3000 }] }); d.merge(6); eq('own victim is not enemy', d.p().combat, 0);

    // Slot 5: three 4-to-1 cycles from 10,000 in one life plus 15,000 enemy mass in the life.
    function legendCycle(d: Driver, base = 10000) { const now = d.cells().reduce((s, c) => s + c.mass, 0); if (now < base) d.eat(base - now); d.split(); d.split(); d.merge(3); }
    d = driver(); d.spawn(10000); legendCycle(d); legendCycle(d); d.eat(15000); legendCycle(d); eq('legend', d.p().legend, 1);
    d = driver(); d.spawn(10000); legendCycle(d); legendCycle(d); d.eat(14999); d.decay(0.6); legendCycle(d); eq('legend enemy below 15,000', d.p().legend, 0);
    d = driver(); d.spawn(9999); legendCycle(d, 9999); legendCycle(d, 9999); d.eat(15000); d.decay(0.6); d.eat(1); legendCycle(d, 9999); eq('legend cycle below 10,000', d.p().legend, 0);
    d = driver(); d.spawn(10000); legendCycle(d); legendCycle(d); d.eat(15000); d.spawn(25000); legendCycle(d); eq('legend cannot cross lives', d.p().legend, 0);
    d = driver(); d.spawn(10000); legendCycle(d); legendCycle(d); d.frame({ skip: true }); d.eat(15000); legendCycle(d); eq('legend survives a gap in the same life', d.p().legend, 1);
    d = driver(); d.spawn(10000); d.split(); d.split(); d.merge(); d.merge(); d.merge(); eq('one cycle only', d.p().legend, 0);
    // Death: count 0 ends running cycles.
    d = driver(); d.spawn(2000); d.split(); d.cells().length = 0; d.frame(); eq('death ends cycle', d.p().pairs, 0);

    // Reload: durable counters persist, a running cycle does not.
    d = driver(); d.spawn(1000); d.split(); d.merge(); d.split(); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored pairs', d.p().pairs, 1); d.spawn(1000, 2); d.merge(); eq('running cycle not restored', d.p().pairs, 1);
    d.spawn(1000); d.split(); d.merge(); eq('fresh cycle after reload', d.p().pairs, 2);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), pairs: 11 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), legend: 0.5 }, null]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let incompatible = false; try { day.create({ ...cp, schema: 2 }); } catch (e) { incompatible = true; } eq('other schema rejected', incompatible, true);
    // Malformed evidence faults the machine instead of crediting.
    d = driver(); d.spawn(1000); let faulted = false; try { d.frame({ mutate: x => { x.world!.cells = []; } }); } catch (e) { faulted = true; }
    eq('malformed world faults', faulted, true);
    faulted = false; try { d.frame(); } catch (e) { faulted = /faulted/.test((e as Error).message); } eq('faulted machine stays faulted', faulted, true);
    d = driver(); d.spawn(1000); d.split(); faulted = false; try { d.frame({ mutate: x => { x.combat = [{ kind: 'mystery', victim: 'a', eater: 'b', victimOwner: 'life1', eaterOwner: null, mass: 5 }] as unknown as TrophyCombatEat[]; /* a kind the SDK does not know, on purpose */ } }); } catch (e) { faulted = true; } eq('unknown combat kind faults', faulted, true);
    d = driver(); d.spawn(1000); faulted = false; try { d.frame({ mutate: x => { delete x.combat; } }); } catch (e) { faulted = true; } eq('missing evidence family faults', faulted, true);
    // Out-of-order: an older seq after a newer one is ignored; a clock that goes back faults.
    d = driver(); d.spawn(1000); d.split(); d.merge(); eq('pair before replay', d.p().pairs, 1);
    eq('older seq ignored', d.m.acceptMask({ kind: 'frame', version: 1, stream: 's1', life: 'life1', localLife: 'life1', ownedLives: ['life1'], seq: 1, at: 0, eligible: true, continuity: true, spawnConfirmed: true, world: { mass: 1000, count: 1, births: 1, cells: [{ id: 'c1', mass: 1000, owner: 'life1' }] }, combat: [], consumption: [] }), 0);
    eq('pair after replay', d.p().pairs, 1);
    // C05 (revision 2): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: { readonly m: TrophyDayMachine }, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(' ');
    d = driver(); d.spawn(1000); d.split();
    eq('C05 slot 1 during a two-cell cycle: waiting, the mass now against 90% of the start', rows(d, 1), 'pairs=0/10:count pair-open=1/1:count pair-mass=1000/900:mass');
    d.decay(0.89); eq('C05 slot 1: the mass now follows the committed mass', rows(d, 1), 'pairs=0/10:count pair-open=1/1:count pair-mass=890/900:mass');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'balanced,combat,legend,pairs,safe');
    d.frame({ skip: true }); eq('C05 slot 1: a gap ends the cycle and its rows', rows(d, 1), 'pairs=0/10:count pair-open=0/1:count');
    d = driver(); for (let i = 0; i < 10; i++) { d.spawn(1000); d.split(); d.merge(); } d.spawn(1000); d.split();
    eq('C05 a completed slot shows only its durable row (even with a cycle running)', rows(d, 1), 'pairs=10/10!:count');
    d = driver(); d.spawn(2000); d.split(); d.split();
    eq('C05 slot 2 at four cells: no merge yet, the mass against 90% of the start', rows(d, 2), 'balanced=0/5:count balanced-merges=0/2:count balanced-mass=2000/1800:mass');
    d.merge(); eq('C05 slot 2 at three cells: one merge', rows(d, 2), 'balanced=0/5:count balanced-merges=1/2:count balanced-mass=2000/1800:mass');
    d.loss(); eq('C05 slot 2: a hostile loss ends the cycle and its rows', rows(d, 2), 'balanced=0/5:count balanced-merges=0/2:count');
    d = driver(); d.spawn(6000); d.split(); d.split(); d.split(); d.eat(1000); d.merge(3);
    eq('C05 slot 3: the merges of an eight-cell cycle from 5,000', rows(d, 3), 'safe=0/5:count safe-merges=3/7:count');
    eq('C05 slot 4: the enemy mass and the merges before two cells', rows(d, 4), 'combat=0/3:count combat-enemy=1000/3000:mass combat-merges=3/6:count');
    d.frame({ cont: false });
    eq('C05 slot 3: an incomplete frame ends the cycle', rows(d, 3), 'safe=0/5:count safe-merges=0/7:count');
    eq('C05 slot 4: ... and its enemy mass', rows(d, 4), 'combat=0/3:count combat-enemy=0/3000:mass combat-merges=0/6:count');
    d = driver(); d.spawn(4999); d.split(); d.split(); d.split(); d.merge(3);
    eq('C05 slot 3: a cycle below 5,000 shows no merges (it cannot credit)', rows(d, 3), 'safe=0/5:count safe-merges=0/7:count');
    eq('C05 slot 4: ... the same cycle counts for slot 4', rows(d, 4), 'combat=0/3:count combat-enemy=0/3000:mass combat-merges=3/6:count');
    d = driver(); d.spawn(10000); legendCycle(d); d.eat(5000); d.split(); d.split(); d.merge(2);
    eq('C05 slot 5: the big cycles and enemy mass of this life, the merges of the running big cycle', rows(d, 5), 'legend=0/1:count legend-cycles=1/3:count legend-enemy=5000/15000:mass legend-merges=2/3:count');
    d.frame({ skip: true }); eq('C05 slot 5: a gap ends the cycle, the life counters stay (as the rule keeps them)', rows(d, 5), 'legend=0/1:count legend-cycles=1/3:count legend-enemy=5000/15000:mass legend-merges=0/3:count');
    d.spawn(1000); eq('C05 slot 5: a new life restarts the life counters', rows(d, 5), 'legend=0/1:count legend-cycles=0/3:count legend-enemy=0/15000:mass legend-merges=0/3:count');
    d = driver(); d.spawn(10000); legendCycle(d); legendCycle(d); d.eat(15000); legendCycle(d); eq('C05 slot 5 completed: only its durable row', rows(d, 5), 'legend=1/1!:count');
    // C05: a revision 1 checkpoint is migrated as it is; revision 1 refuses a revision 2 checkpoint.
    { const md = day.create({ ...cp, revision: 1 }).checkpoint(); eq('C05 a revision 1 checkpoint is migrated as it is', md.revision === 2 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    const r1day = await sdk.loadDay('01-18', 1, async () => (new Function('DailyTrophies', read('../r1/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r1day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 1 refuses a revision 2 checkpoint', refused, true);
    console.log('The Art of Recombination (01-18 r2): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
