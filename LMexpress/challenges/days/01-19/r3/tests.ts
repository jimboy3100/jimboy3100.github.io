'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Mass Economy (category 01-19 r3, #238 DC-C05: the running attempts are shown after the durable rows, never stored;
 * the checks marked C05). Revision 2's checks (the rules are unchanged; settled-stall review R19-1: a settled stall no
 * longer ends a run): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-19/r3/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly pellets: number; readonly food: number; readonly organic: number; readonly efficient: number; readonly master: number };
/* a frame as the fixtures build it (mutate edits it) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
type EatTarget = Extract<TrophyConsumption, { kind: 'eat' }>['target'];
interface FrameOpts {
    combat?: TrophyCombatEat[]; consumption?: TrophyConsumption[]; inputs?: TrophyInputIntent[]; incomplete?: TrophyFamilyGap[];
    dt?: number; cont?: boolean; eligible?: boolean; spawn?: boolean; skip?: boolean; newStream?: boolean; repeat?: boolean;
    mutate?: ((x: Frame) => void) | null; units?: boolean;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-19', 3, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-19' && desc.revision === 3 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, mass = 0, count = 0;
        const local = () => 'life' + life;
        function frame({ combat = [], consumption = [], inputs = [], incomplete = [], dt = 500, cont = true, eligible = true, spawn = false, skip = false, newStream = false, repeat = false, mutate = null, units = false }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: units ? [l, 'unit2'] : [l], seq, at, eligible, continuity: cont, spawnConfirmed: spawn,
                world: { mass, count }, combat, consumption, observed: { incomplete, inputs } };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* R19-1: the accounting settles the stall complete, then the late update arrives on a new stream */
        function stall(ms = 600, complete = true, opts: FrameOpts = {}) { boundary('combat-settled', { complete }); return frame({ newStream: true, dt: ms, ...opts }); }
        function spawn(n = 20, opts: FrameOpts = {}) { life++; mass = n; count = 1; return frame({ spawn: true, ...opts }); }
        function join(n = 1000) { life++; mass = n; count = 1; return frame({ spawn: false }); }
        function food(n: number, each = 1, opts: FrameOpts = {}) { mass += n * each; return frame({ consumption: Array.from({ length: n }, () => ({ kind: 'eat', target: 'food', mass: each })), ...opts }); }
        function eatOther(target: EatTarget, n: number, opts: FrameOpts = {}) { mass += n; return frame({ consumption: [{ kind: 'eat', target, mass: n }], ...opts }); }
        function enemy(n: number, opts: FrameOpts = {}) { mass += n; return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: 'c1', victimOwner: 'remote' + next, eaterOwner: local(), mass: n }], consumption: [{ kind: 'eat', target: 'cell', mass: n }], ...opts }); }
        function loss(n: number, unknown = false) {
            mass -= n;
            const e: TrophyCombatEat = unknown ? { kind: 'unknown-loss', victim: 'o' + (++next), eater: 'x' + next, victimOwner: local(), eaterOwner: null, mass: n } : { kind: 'loss', victim: 'o' + (++next), eater: 'x' + next, victimOwner: local(), eaterOwner: 'remote' + next, mass: n };
            return frame({ combat: [e], consumption: [{ kind: 'loss', by: unknown ? 'unknown' : 'cell', mass: n }] });
        }
        function die() { mass = 0; count = 0; return frame(); }
        function grow(n: number) { mass += n; return frame(); }
        return { m, frame, boundary, stall, spawn, join, food, eatOther, enemy, loss, die, grow, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: 1,000 pellets across lives (below, at, cap).
    d = driver(); d.spawn(); d.food(500); d.spawn(); d.food(499); eq('999 pellets', d.p().pellets, 999); eq('slot 1 not yet', d.m.progress(1)[0].done, false);
    d.food(1); eq('1,000 pellets', d.p().pellets, 1000); d.food(5); eq('pellets capped', d.p().pellets, 1000);
    d = driver(); d.join(); d.food(10, 1, { cont: false }); eq('incomplete frame pellets not counted', d.p().pellets, 0);
    d = driver(); d.join(); d.food(10); eq('duplicate frame ignored', d.frame({ repeat: true, consumption: [{ kind: 'eat', target: 'food', mass: 1 }] }), 0); eq('duplicate pellets not counted', d.p().pellets, 10);
    eq('older seq ignored', d.frame({ mutate: x => { x.seq = 1; }, consumption: [{ kind: 'eat', target: 'food', mass: 1 }] }), 0); eq('older pellets not counted', d.p().pellets, 10);
    d = driver(); d.join(); d.food(10); d.food(10, 1, { eligible: false }); eq('ineligible pellets not counted', d.p().pellets, 10);
    // Slot 2: 2,000 food mass in one life (below, at; not summed across lives; survives a gap of the same life).
    d = driver(); d.spawn(); d.food(999, 2); d.spawn(); d.food(1000, 2); eq('two lives 1,998 / 2,000', d.p().food, 2000);
    d = driver(); d.spawn(); d.food(999, 2); d.food(1, 1); eq('1,999 in one life', d.p().food, 1999); d.food(1, 1); eq('2,000 in one life', d.p().food, 2000);
    d = driver(); d.spawn(); d.food(600, 2); d.spawn(); d.food(600, 2); eq('not summed across lives', d.p().food, 1200);
    d = driver(); d.spawn(); d.food(600, 2); d.frame({ skip: true }); d.food(400, 2); eq('same life across a gap', d.p().food, 2000);
    d = driver(); d.spawn(); d.food(600, 2); d.eatOther('ejected', 1000); eq('ejected mass is not food', d.p().food, 1200);
    // Slot 3: organic growth 300 -> 3,000 (below, at, above; ejected excluded).
    d = driver(); d.spawn(20); d.food(500, 2); d.eatOther('virus', 100); d.grow(1879); eq('2,999 not organic', d.p().organic, 0); d.grow(1); eq('3,000 organic', d.p().organic, 1);
    d = driver(); d.spawn(300); d.grow(2800); eq('spawn at 300 grows to 3,100', d.p().organic, 1);
    d = driver(); d.spawn(301); d.grow(4000); eq('spawn above 300', d.p().organic, 0);
    d = driver(); d.join(20); d.grow(4000); eq('joined life (no confirmed spawn)', d.p().organic, 0);
    d = driver(); d.spawn(20); d.eatOther('ejected', 500); d.grow(2979); eq('ejected mass excluded: 3,499 with 500 ejected', d.p().organic, 0); d.grow(1); eq('3,500 with 500 ejected', d.p().organic, 1);
    d = driver(); d.spawn(20); d.enemy(50); d.grow(4000); eq('player cell eaten', d.p().organic, 0);
    d = driver(); d.spawn(20); d.eatOther('cell', 50); d.grow(4000); eq('player cell eaten (consumption only)', d.p().organic, 0);
    d = driver(); d.spawn(20); d.eatOther('ownUnit', 50); d.grow(4000); eq('own unit eaten', d.p().organic, 0);
    d = driver(); d.spawn(20); d.frame({ inputs: [{ action: 'eject', life: 'life1', t: 1 }] }); d.grow(4000); eq('eject sent', d.p().organic, 0);
    d = driver(); d.spawn(20); d.frame({ inputs: [{ action: 'split', life: 'life1', t: 1 }, { action: 'aim', life: 'life1', t: 1, x: 1, y: 2 }] }); d.grow(3000); eq('split and aim allowed', d.p().organic, 1);
    d = driver(); d.spawn(20); d.frame({ incomplete: [{ family: 'observe.input', reason: 'missing' }] }); d.grow(4000); eq('unknown inputs end the run', d.p().organic, 0);
    d = driver(); d.spawn(20); d.frame({ skip: true }); d.grow(4000); eq('gap ends the run', d.p().organic, 0);
    d = driver(); d.spawn(20); d.boundary('reset'); d.grow(4000); eq('reset ends the run', d.p().organic, 0);
    d = driver(); d.spawn(20); d.die(); d.grow(4000); eq('death ends the run', d.p().organic, 0);
    // Slot 4: 20,000 enemy, at most 2,000 lost (below/at/above; unknown loss counts; unexplained removal counts).
    d = driver(); d.join(5000); d.loss(2000); d.enemy(19999); eq('19,999 enemy', d.p().efficient, 0); d.enemy(1); eq('20,000 enemy with 2,000 lost', d.p().efficient, 1);
    d = driver(); d.join(5000); d.loss(2001); d.enemy(25000); eq('2,001 lost', d.p().efficient, 0);
    d = driver(); d.join(5000); d.loss(1500, true); d.loss(501); d.enemy(25000); eq('unknown loss counts as loss', d.p().efficient, 0);
    d = driver(); d.join(5000); d.frame({ consumption: [{ kind: 'own.removed', mass: 2001 }] }); d.enemy(25000); eq('unexplained removal counts as loss', d.p().efficient, 0);
    d = driver(); d.join(5000); d.enemy(10000); d.frame({ skip: true }); d.enemy(10000); eq('gap splits the stretch', d.p().efficient, 0);
    d = driver(); d.join(5000); d.enemy(10000); d.frame({ newStream: true }); d.enemy(10000); eq('new stream splits the stretch', d.p().efficient, 0);
    d = driver(); d.join(5000); d.loss(3000); d.frame({ skip: true }); d.enemy(20000); eq('a new stretch after a gap starts clean', d.p().efficient, 1);
    d = driver(); d.join(5000); d.frame({ combat: [{ kind: 'enemy', victim: 'u', eater: 'c1', victimOwner: 'unit2', eaterOwner: 'life1', mass: 20000 }], units: true }); eq('own unit victim is not enemy', d.p().efficient, 0);
    // Slot 5: from a confirmed spawn, 25,000 peak, 20,000 enemy, 10:1 (zero loss, at, below).
    d = driver(); d.spawn(20); d.enemy(20000); d.grow(4979); eq('peak 24,999', d.p().master, 0); d.grow(1); eq('master with zero loss', d.p().master, 1);
    d = driver(); d.spawn(20); d.enemy(2000); d.loss(2000); d.enemy(18000); d.grow(7000); eq('20,000 / 2,000 = 10:1', d.p().master, 1);
    d = driver(); d.spawn(20); d.enemy(2000); d.loss(2001); d.enemy(18000); d.grow(7000); eq('below 10:1', d.p().master, 0);
    d = driver(); d.spawn(20); d.enemy(2000); d.loss(1000, true); d.loss(1001); d.enemy(18000); d.grow(7000); eq('unknown loss below 10:1', d.p().master, 0);
    d = driver(); d.join(20); d.enemy(20000); d.grow(5000); eq('joined life is not fully observed', d.p().master, 0);
    d = driver(); d.spawn(20); d.enemy(10000); d.frame({ skip: true }); d.enemy(10000); d.grow(5000); eq('a gap ends full observation', d.p().master, 0);
    d = driver(); d.spawn(20); d.eatOther('ownUnit', 5000); d.enemy(20000); eq('own unit feeding', d.p().master, 0);
    d = driver(); d.spawn(20); d.enemy(19999); d.grow(10000); eq('enemy below 20,000', d.p().master, 0);
    // R19-1 (revision 2): a stall the accounting settled complete continues the organic growth and the runs of slots 4 and 5.
    d = driver(); d.spawn(20); d.food(500, 2); d.stall(); d.food(500, 2); d.stall(3800); d.grow(1980); eq('R19-1 organic growth across two settled stalls', d.p().organic, 1);
    d = driver(); d.join(5000); d.loss(1000); d.enemy(10000); d.stall(1200); d.loss(1000); d.enemy(10000); eq('R19-1 efficient run across a settled stall', d.p().efficient, 1);
    d = driver(); d.join(5000); d.loss(1000); d.enemy(10000); d.stall(1200); d.loss(1001); d.enemy(10000); eq('R19-1 the losses before and after a settled stall add up', d.p().efficient, 0);
    d = driver(); d.spawn(20); for (const ms of [300, 900, 1800, 3800, 600]) { d.enemy(4000); d.stall(ms); } d.grow(5000); eq('R19-1 the economy master from a spawn across five settled stalls', d.p().master, 1);
    d = driver(); d.spawn(20); d.food(500, 2); d.stall(600, false); d.grow(4000); eq('R19-1 an incomplete settlement ends the organic growth', d.p().organic, 0);
    d = driver(); d.join(5000); d.enemy(10000); d.stall(600, false); d.enemy(10000); eq('R19-1 an incomplete settlement splits the stretch', d.p().efficient, 0);
    d = driver(); d.join(5000); d.enemy(10000); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, cont: false }); d.enemy(10000); eq('R19-1 an incomplete update right after a settled stall splits the stretch', d.p().efficient, 0);
    d = driver(); d.join(5000); d.enemy(10000); d.stall(); d.frame({ cont: false }); d.enemy(10000); eq('R19-1 an incomplete update after a stall splits the stretch', d.p().efficient, 0);
    d = driver(); d.spawn(20); d.enemy(10000); d.boundary('gap'); d.frame({ newStream: true }); d.enemy(10000); d.grow(5000); eq('R19-1 a gap the accounting did not settle ends full observation', d.p().master, 0);
    d = driver(); d.spawn(20); d.food(500, 2); d.stall(600, true, { incomplete: [{ family: 'observe.input', reason: 'missing' }] }); d.grow(4000); eq('R19-1 unknown inputs after a stall end the organic growth', d.p().organic, 0);
    // Reload, malformed and faulted.
    d = driver(); d.spawn(20); d.food(300); d.grow(1500); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored pellets', d.p().pellets, 300); eq('restored food', d.p().food, 300); d.spawn(20); d.grow(5000); eq('organic restarts after reload', d.p().organic, 1);
    { const md = day.create({ ...cp, revision: 1 }).checkpoint(); eq('R19-1 an r1 checkpoint is migrated as it is', md.revision === 3 && (md.data as Progress).pellets === 300 && (md.data as Progress).food === 300, true); }
    let rejected = 0;
    for (const bad of [{ ...cp.data as Progress, pellets: 1001 }, { ...cp.data as Progress, extra: 1 }, { ...cp.data as Progress, food: -1 }, []]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let faulted = false; d = driver(); d.spawn(); try { d.frame({ mutate: x => { x.consumption = [{ kind: 'eat', target: 'mystery', mass: 1 }] as unknown as TrophyConsumption[]; /* an unknown target, on purpose */ } }); } catch (e) { faulted = true; } eq('unknown eat target faults', faulted, true);
    faulted = false; d = driver(); d.spawn(); try { d.frame({ mutate: x => { delete x.observed; } }); } catch (e) { faulted = true; } eq('missing observed faults', faulted, true);
    faulted = false; d = driver(); d.spawn(); try { d.frame({ mutate: x => { x.world!.mass = NaN; } }); } catch (e) { faulted = true; } eq('invalid mass faults', faulted, true);
    d = driver(); d.spawn(); d.food(5); eq('older seq ignored', d.m.acceptMask({ kind: 'frame', version: 1, stream: 's1', life: 'life1', localLife: 'life1', ownedLives: ['life1'], seq: 1, at: 0, eligible: true, continuity: true, spawnConfirmed: true, world: { mass: 1, count: 1 }, combat: [], consumption: [{ kind: 'eat', target: 'food', mass: 1 }], observed: { incomplete: [], inputs: [] } }), 0);
    eq('older seq not counted', d.p().pellets, 5);
    // C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(' ');
    d = driver(); d.spawn(); d.food(300, 2);
    eq('C05 slot 1 counts at each update: no attempt row', rows(d, 1), 'pellets=300/1000:count');
    eq('C05 slot 2: the food mass of this life', rows(d, 2), 'food=600/2000:mass food-life=600/2000:mass');
    d.spawn(); d.food(100, 2); eq('C05 slot 2: a new life restarts it (the durable row keeps the best life)', rows(d, 2), 'food=600/2000:mass food-life=200/2000:mass');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'efficient,food,master,organic,pellets');
    d = driver(); d.spawn(20); d.eatOther('ejected', 500); d.grow(1480);
    eq('C05 slot 3: the mass now minus the ejected mass eaten', rows(d, 3), 'organic=0/1:count organic-mass=1500/3000:mass');
    d.frame({ inputs: [{ action: 'eject', life: 'life1', t: 1 }] }); eq('C05 slot 3: an eject request ends the run and its row', rows(d, 3), 'organic=0/1:count organic-mass=0/3000:mass');
    d = driver(); d.join(1000); d.grow(4000); eq('C05 slot 3: a life without a confirmed spawn shows nothing', rows(d, 3), 'organic=0/1:count organic-mass=0/3000:mass');
    d = driver(); d.spawn(20); d.food(500, 2); d.stall(); d.grow(500); eq('C05 slot 3: a settled stall keeps the run', rows(d, 3), 'organic=0/1:count organic-mass=1520/3000:mass');
    d.grow(1480); eq('C05 slot 3 completed: only its durable row', rows(d, 3), 'organic=1/1!:count');
    d = driver(); d.join(5000); d.loss(1500); d.enemy(12000);
    eq('C05 slot 4: the enemy mass and the mass lost in the stretch', rows(d, 4), 'efficient=0/1:count efficient-enemy=12000/20000:mass efficient-loss=1500/2000:mass');
    d.stall(600, false); eq('C05 slot 4: an incomplete settlement ends the stretch and its rows', rows(d, 4), 'efficient=0/1:count efficient-enemy=0/20000:mass efficient-loss=0/2000:mass');
    d.enemy(20000); eq('C05 slot 4 completed: only its durable row', rows(d, 4), 'efficient=1/1!:count');
    d = driver(); d.spawn(20); d.enemy(8000); d.loss(500); d.grow(2000);
    eq('C05 slot 5: the peak, enemy mass and loss since the spawn', rows(d, 5), 'master=0/1:count master-peak=9520/25000:mass master-enemy=8000/20000:mass master-loss=500/800:mass');
    d.eatOther('ownUnit', 100); eq('C05 slot 5: own-unit feeding ends the economy attempt', rows(d, 5), 'master=0/1:count master-peak=0/25000:mass master-enemy=0/20000:mass master-loss=0/0:mass');
    d = driver(); d.join(5000); d.enemy(8000); eq('C05 slot 5: a run without a confirmed spawn shows nothing', rows(d, 5), 'master=0/1:count master-peak=0/25000:mass master-enemy=0/20000:mass master-loss=0/0:mass');
    d = driver(); d.spawn(20); d.enemy(9000); d.die(); eq('C05 slot 5: a death ends the run', rows(d, 5), 'master=0/1:count master-peak=0/25000:mass master-enemy=0/20000:mass master-loss=0/0:mass');
    // C05: a revision 2 checkpoint is migrated as it is; revision 2 refuses a revision 3 checkpoint.
    { const md = day.create({ ...cp, revision: 2 }).checkpoint(); eq('C05 a revision 2 checkpoint is migrated as it is', md.revision === 3 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    const r2day = await sdk.loadDay('01-19', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 2 refuses a revision 3 checkpoint', refused, true);
    console.log('Mass Economy (01-19 r3): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
