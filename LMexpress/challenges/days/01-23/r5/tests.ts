'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Mobile Legends (category 01-23 r5, #238 review DC-R06: every interval of the pointer run is measured between the actual send
 * times, from the run's last pointer input through the update's pointer inputs in time order to the update's time; the checks marked R06),
 * revision 4 (#238 MATRIX F11: the 10 s without a pointer input end at the update's earliest pointer
 * input, so a late update carrying pointer inputs sent within 10 s keeps the run; the checks marked F11), revision 3 (#238 DC-C05: the running attempts of slots 3-5 are shown after the durable rows,
 * never stored; the checks marked C05). Revision 2's checks (settled-stall review R23-1: a settled stall no longer ends
 * the control run): positive and negative fixtures for all five trials, unchanged.
 * Run from the repository root: node LMexpress/challenges/days/01-23/r5/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly touch: number; readonly reflex: number; readonly finger: number; readonly pocket: number; readonly legend: number };
/* a frame the test builds and may edit before sending it (mutate) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
type Intent = TrophyKitMutable<TrophyInputIntent>;
interface Cell { id: string; mass: number }
interface FrameOpts {
    inputs?: Intent[] | (() => Intent[]); combat?: TrophyKitMutable<TrophyCombatEat>[]; consumption?: TrophyKitMutable<TrophyConsumption>[]; incomplete?: TrophyKitMutable<TrophyFamilyGap>[];
    births?: number; dt?: number; skip?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null; rank?: number | null; listed?: number; fresh?: boolean;
    newStream?: boolean; cont?: boolean;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-23', 5, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-23' && desc.revision === 5 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);
    eq('observe.input revision 2 required', day.requiredCapabilities.find(x => x.id === 'observe.input')!.minimumRevision, 2);

    function driver(cp: TrophyGroupCheckpoint | null = null, D: TrophyGroupedDay = day) {
        const m = D.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, cells: Cell[] = [], stream = 1;
        const local = () => 'life' + life;
        const input = (action: TrophyInputIntent['action'], device: TrophyInputDevice, extra: { x?: number; y?: number } = {}): Intent => ({ action, life: local(), t: at, device, ...extra });
        function frame({ inputs = [], combat = [], consumption = [], incomplete = [], births = 0, dt = 1000, skip = false, repeat = false, mutate = null, rank = null, listed = 10, fresh = true, newStream = false, cont = true }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local(), ins = typeof inputs === 'function' ? inputs() : inputs;
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: cont, spawnConfirmed: false,
                world: { mass: cells.reduce((s, c) => s + c.mass, 0), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })) },
                combat, consumption, observed: { incomplete, inputs: ins },
                rank: { owner: rank === null ? null : l, rank, fresh: rank === null ? false : fresh, population: listed, epoch: 1, listed: rank === null ? 0 : listed, outside: false } };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        const aim = (device: TrophyInputDevice = 'mouse') => () => [input('aim', device, { x: 0, y: 0 })];
        // A new life whose first update carries an input of `device`; `settle` waits the 3 s with mouse aims.
        function join(masses = [1000], device: TrophyInputDevice = 'mouse', settle = true) { life++; cells = masses.map(n => ({ id: 'c' + (++next), mass: n })); frame({ inputs: aim(device) }); if (settle) wait(3000); }
        function wait(ms: number, opts: FrameOpts = {}) { let left = ms; while (left > 0) { const step = Math.min(1000, left); left -= step; frame({ dt: step, inputs: aim(), ...opts }); } }
        function capture(mass: number, idx = 0, opts: FrameOpts = {}) { const e = cells[idx]; return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: e.id, victimOwner: 'r' + next, eaterOwner: local(), mass }], inputs: aim(), ...opts }); }
        // A split intent of `device`, then the halves in the next update (dt after the intent).
        function split(device: TrophyInputDevice = 'mouse', { dt = 200, virus = false }: { dt?: number; virus?: boolean } = {}) {
            frame({ inputs: () => [input('split', device)] });
            const born = cells.map(c => { const h = Math.floor(c.mass / 2); c.mass -= h; return { id: 'c' + (++next), mass: h }; });
            cells.push(...born);
            return frame({ dt, births: born.length, consumption: virus ? [{ kind: 'eat', target: 'virus', mass: 100 }] : [], inputs: aim() });
        }
        function merge(n = 1, opts: FrameOpts = {}) {
            const combat: TrophyKitMutable<TrophyCombatEat>[] = [];
            for (let i = 0; i < n; i++) { const v = cells.pop()!; cells[0].mass += v.mass; combat.push({ kind: 'merge', victim: v.id, eater: cells[0].id, victimOwner: local(), eaterOwner: local(), mass: v.mass }); }
            return frame({ combat, inputs: aim(), ...opts });
        }
        function loss() { const v = cells.pop()!; return frame({ combat: [{ kind: 'loss', victim: v.id, eater: 'x' + (++next), victimOwner: local(), eaterOwner: 'r' + next, mass: v.mass }], inputs: aim() }); }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* R23-1: the accounting settles the stall complete, then the late update (with the inputs made during the stall)
         * arrives on a new stream with an unknown rank */
        function stall(ms = 600, complete = true, opts: FrameOpts = {}) { boundary('combat-settled', { complete }); return frame({ newStream: true, dt: ms, inputs: aim(), ...opts }); }
        return { m, frame, boundary, stall, join, wait, capture, split, merge, loss, aim, input, cells: () => cells, setMass: (n: number) => { cells = [{ id: cells[0].id, mass: n }]; }, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: captures in a settled pointer run.
    d = driver(); d.join(); for (let i = 0; i < 21; i++) d.capture(100); eq('Touch Master (capped)', d.p().touch, 20);
    for (const dev of ['touch', 'pen'] as const) { d = driver(); d.join([1000], dev, false); d.wait(3000, { inputs: d.aim(dev) }); d.capture(100, 0, { inputs: d.aim(dev) }); eq(dev + ' run', d.p().touch, 1); }
    d = driver(); d.join([1000], 'mouse', false); d.wait(1000); d.capture(100); eq('2 s into the run', d.p().touch, 0); d.capture(100); eq('3 s into the run', d.p().touch, 1);
    d = driver(); d.join(); d.capture(100, 0, { inputs: () => [d.input('split', 'keyboard'), d.input('aim', 'mouse')] }); eq('keyboard in the update', d.p().touch, 0); d.capture(100); eq('right after a keyboard split', d.p().touch, 0); d.wait(2000); d.capture(100); eq('3 s after', d.p().touch, 1);
    d = driver(); d.join([1000], 'unknown', false); d.wait(4000, { inputs: d.aim('unknown') }); d.capture(100, 0, { inputs: d.aim('unknown') }); eq('unknown device starts no run', d.p().touch, 0);
    d = driver(); d.join(); d.capture(100, 0, { inputs: () => [d.input('eject', 'unknown')] }); eq('unknown device ends no run', d.p().touch, 1);
    d = driver(); d.join(); d.wait(9000, { inputs: [] }); d.capture(100, 0, { inputs: [] }); eq('10 s without a pointer', d.p().touch, 1);
    d = driver(); d.join(); d.wait(9000, { inputs: [] }); d.frame({ dt: 1, inputs: [] }); d.capture(100, 0, { inputs: [] }); eq('10.001 s without a pointer ends the run', d.p().touch, 0);
    d = driver(); d.join(); d.capture(100, 0, { inputs: () => [{ action: 'split', life: 'other', t: 0, device: 'keyboard' }, d.input('aim', 'mouse')] }); eq('another local life\'s keyboard', d.p().touch, 1);
    d = driver(); d.join(); d.capture(100, 0, { incomplete: [{ family: 'observe.input', reason: 'overflow' }] }); eq('incomplete inputs', d.p().touch, 0); d.capture(100); eq('the run starts again', d.p().touch, 0);
    d = driver(); d.join(); d.frame({ skip: true, inputs: d.aim() }); d.capture(100); eq('a gap restarts the run', d.p().touch, 0);
    d = driver(); d.join(); d.frame({ dt: 2500, inputs: d.aim() }); d.capture(100); eq('a stall restarts the run', d.p().touch, 0);
    d = driver(); d.join(); d.capture(100); eq('one', d.p().touch, 1); eq('duplicate seq', d.frame({ repeat: true, combat: [{ kind: 'enemy', victim: 'dup', eater: 'c1', victimOwner: 'r', eaterOwner: 'life1', mass: 100 }] }), 0); eq('still one', d.p().touch, 1);
    eq('older seq ignored', d.capture(100, 0, { mutate: x => { x.seq = 1; } }), 0); eq('older seq not counted', d.p().touch, 1);
    // Slot 2: captures by the cells of a pointer split, within 2 s of the split.
    d = driver(); d.join([2000]); d.split(); d.capture(500, 1); eq('Mobile Reflexes', d.p().reflex, 1); eq('also a capture', d.p().touch, 1);
    d = driver(); d.join([2000]); for (let i = 0; i < 10; i++) { d.split(); d.capture(500, 1); d.setMass(2000); d.wait(1000); } eq('ten', d.p().reflex, 10);
    d = driver(); d.join([2000]); d.split(); d.capture(500, 0); eq('captured by the older half', d.p().reflex, 0);
    d = driver(); d.join([2000]); d.split('unknown'); d.capture(500, 1); eq('unknown-device split', d.p().reflex, 0); eq('still a capture', d.p().touch, 1);
    d = driver(); d.join([2000]); d.split('touch', { dt: 1000 }); d.capture(500, 1, { dt: 1000 }); eq('capture 2 s after the split', d.p().reflex, 1);
    d = driver(); d.join([2000]); d.split('touch', { dt: 1000 }); d.capture(500, 1, { dt: 1001 }); eq('capture 2.001 s after', d.p().reflex, 0);
    d = driver(); d.join([2000]); d.split('mouse', { dt: 1001 }); d.capture(500, 1, { dt: 100 }); eq('halves 1.001 s after the split', d.p().reflex, 0);
    d = driver(); d.join([2000]); d.split('mouse', { virus: true }); d.capture(500, 1); eq('virus pop in the update', d.p().reflex, 0);
    d = driver(); d.join([2000]); d.split('keyboard'); d.capture(500, 1); eq('keyboard split', d.p().reflex, 0);
    // Slot 3: an observed arrival at four, then natural merges to one, no hostile loss.
    function four(d: ReturnType<typeof driver>) { d.join([4000]); d.split(); d.wait(1000); d.split(); d.wait(1000); }
    d = driver(); four(d); d.merge(); d.wait(1000); d.merge(2); eq('Finger Control', d.p().finger, 1);
    d = driver(); for (let i = 0; i < 3; i++) { four(d); d.merge(3); } eq('three', d.p().finger, 3);
    d = driver(); four(d); d.merge(); d.loss(); d.merge(); eq('hostile loss', d.p().finger, 0);
    d = driver(); four(d); d.merge(); d.split(); d.merge(5); eq('a split during', d.p().finger, 0);
    d = driver(); four(d); d.cells().pop(); d.frame({ inputs: d.aim() }); d.merge(2); eq('a cell gone without a merge', d.p().finger, 0);
    d = driver(); d.join([4000], 'mouse', false); d.split(); d.split(); d.merge(3); eq('arrival before the run settled', d.p().finger, 0);
    d = driver(); four(d); d.merge(); d.frame({ inputs: () => [d.input('eject', 'keyboard')] }); d.merge(2); eq('keyboard during', d.p().finger, 0);
    d = driver(); d.join([1000, 1000, 1000, 1000]); d.merge(3); eq('four seen first at the run start', d.p().finger, 0);
    // Slot 4: 10,000 enemy mass in one run.
    d = driver(); d.join(); for (let i = 0; i < 10; i++) d.capture(1000); eq('Pocket Predator', d.p().pocket, 1);
    d = driver(); d.join(); for (let i = 0; i < 9; i++) d.capture(1000); d.capture(999); eq('9,999', d.p().pocket, 0);
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000); d.frame({ inputs: () => [d.input('split', 'keyboard')] }); d.wait(3000); for (let i = 0; i < 5; i++) d.capture(1000); eq('two runs', d.p().pocket, 0);
    // Slot 5: 20,000 mass and a fresh top three for three minutes.
    function legend(d: ReturnType<typeof driver>, ms: number, opts: FrameOpts = {}) { d.join([20000]); d.frame({ rank: 2, inputs: d.aim() }); d.wait(ms, { rank: 3, ...opts }); }
    d = driver(); legend(d, 180000); eq('Mobile Legend', d.p().legend, 1);
    d = driver(); legend(d, 179000); eq('179 s', d.p().legend, 0);
    d = driver(); legend(d, 90000); d.frame({ rank: 4, inputs: d.aim() }); d.wait(90000, { rank: 3 }); eq('a fresh rank four', d.p().legend, 0);
    d = driver(); legend(d, 90000); d.wait(4000, { rank: null }); d.wait(86000, { rank: 3 }); eq('fresh top three rows 5 s apart', d.p().legend, 1);
    d = driver(); legend(d, 90000); d.wait(5000, { rank: null }); d.wait(85000, { rank: 3 }); eq('fresh top three rows 6 s apart', d.p().legend, 0);
    d = driver(); legend(d, 90000); d.setMass(19999); d.frame({ rank: 1, inputs: d.aim() }); d.setMass(20000); d.wait(90000, { rank: 1 }); eq('19,999 mass', d.p().legend, 0);
    d = driver(); legend(d, 90000); d.frame({ rank: 1, inputs: () => [d.input('split', 'keyboard')] }); d.wait(90000, { rank: 1 }); eq('keyboard', d.p().legend, 0);
    d = driver(); legend(d, 180000, { listed: 9 }); eq('nine listed', d.p().legend, 0);
    // R23-1 (revision 2): a stall the accounting settled complete continues the control run; the stalled time is never credited to the streak.
    d = driver(); d.join(); for (let i = 0; i < 10; i++) { d.capture(1000); if (i % 3 === 2) d.stall(300 + 1000 * i / 3); } eq('R23-1 Pocket Predator across three settled stalls', d.p().pocket, 1);
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000); d.stall(600, false); d.wait(3000); for (let i = 0; i < 5; i++) d.capture(1000); eq('R23-1 an incomplete settlement ends the run', d.p().pocket, 0);
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, cont: false, inputs: d.aim() }); d.wait(3000); for (let i = 0; i < 5; i++) d.capture(1000); eq('R23-1 an incomplete update right after a settled stall ends the run', d.p().pocket, 0);
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000); d.boundary('gap'); d.frame({ newStream: true, inputs: d.aim() }); d.wait(3000); for (let i = 0; i < 5; i++) d.capture(1000); eq('R23-1 a gap the accounting did not settle ends the run', d.p().pocket, 0);
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000); d.stall(600, true, { inputs: () => [d.input('split', 'keyboard')] }); d.wait(3000); for (let i = 0; i < 5; i++) d.capture(1000); eq('R23-1 a keyboard input in the late update ends the run', d.p().pocket, 0);
    d = driver(); legend(d, 90000); d.stall(4000); d.wait(89000, { rank: 3 }); eq('R23-1 the stalled 4 s are not credited to the streak', d.p().legend, 0); d.wait(1000, { rank: 3 }); eq('R23-1 three minutes at the top across a settled stall', d.p().legend, 1);
    d = driver(); legend(d, 90000); d.stall(2500); d.wait(3000, { rank: null }); d.wait(90000, { rank: 3 }); eq('R23-1 the rank wait after a stall (no board for 3 s) keeps the streak', d.p().legend, 1);
    d = driver(); legend(d, 90000); d.stall(600); d.frame({ rank: 4, inputs: d.aim() }); d.wait(90000, { rank: 3 }); eq('R23-1 a fresh rank four after the stall ends the streak', d.p().legend, 0);
    // Reload and faults.
    d = driver(); d.join(); d.capture(100); d.capture(100); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored', d.p().touch, 2); d.join([1000], 'mouse', false); d.capture(100); eq('a restored machine starts a new run', d.p().touch, 2);
    { const md = day.create({ ...cp, revision: 1 }).checkpoint(); eq('R23-1 an r1 checkpoint is migrated as it is', md.revision === 5 && (md.data as Progress).touch === 2, true); }
    { const md = day.create({ ...cp, revision: 2 }).checkpoint(); eq('C05 an r2 checkpoint is migrated as it is', md.revision === 5 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    // C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(',');
    d = driver(); four(d); d.merge();
    eq('C05 slot 3 in a four-to-one merge: one cell merged', rows(d, 3), 'finger=0/3:count,finger-merged=1/3:count');
    d.wait(1000); eq('C05 slot 3 ... unchanged while waiting', rows(d, 3), 'finger=0/3:count,finger-merged=1/3:count');
    d.split(); eq('C05 slot 3 a split ends the sequence', rows(d, 3), 'finger=0/3:count,finger-merged=0/3:count');
    d = driver(); four(d); d.merge(); d.frame({ inputs: () => [d.input('eject', 'keyboard')] }); eq('C05 slot 3 a keyboard input (the run ends) resets it', rows(d, 3), 'finger=0/3:count,finger-merged=0/3:count');
    d = driver(); for (let i = 0; i < 3; i++) { four(d); d.merge(3); } eq('C05 slot 3 completed: only the durable row', rows(d, 3), 'finger=3/3!:count');
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000);
    eq('C05 slot 4 in a pointer run', rows(d, 4), 'pocket=0/1:count,pocket-run=5000/10000:mass');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'finger,legend,pocket,reflex,touch');
    d.stall(); eq('C05 slot 4 a settled stall keeps the run', rows(d, 4), 'pocket=0/1:count,pocket-run=5000/10000:mass');
    d.frame({ inputs: () => [d.input('split', 'keyboard')] }); eq('C05 slot 4 a keyboard split ends the run', rows(d, 4), 'pocket=0/1:count,pocket-run=0/10000:mass');
    d = driver(); d.join(); for (let i = 0; i < 5; i++) d.capture(1000); d.frame({ skip: true, inputs: d.aim() }); eq('C05 slot 4 a gap ends the run', rows(d, 4), 'pocket=0/1:count,pocket-run=0/10000:mass');
    d = driver(); d.join(); for (let i = 0; i < 10; i++) d.capture(1000); eq('C05 slot 4 completed: only the durable row', rows(d, 4), 'pocket=1/1!:count');
    d = driver(); legend(d, 90000); eq('C05 slot 5 a 90 s streak', rows(d, 5), 'legend=0/1:count,legend-streak=90/180:seconds');
    d.stall(4000); eq('C05 slot 5 the stalled 4 s are not counted', rows(d, 5), 'legend=0/1:count,legend-streak=90/180:seconds');
    d.wait(1000, { rank: 3 }); eq('C05 slot 5 ... one second later', rows(d, 5), 'legend=0/1:count,legend-streak=91/180:seconds');
    d.frame({ rank: 4, inputs: d.aim() }); eq('C05 slot 5 a fresh rank four ends the streak', rows(d, 5), 'legend=0/1:count,legend-streak=0/180:seconds');
    d = driver(); legend(d, 90000); d.setMass(19999); d.frame({ rank: 1, inputs: d.aim() }); eq('C05 slot 5 under 20,000 mass ends the streak', rows(d, 5), 'legend=0/1:count,legend-streak=0/180:seconds');
    d = driver(); legend(d, 180000); eq('C05 slot 5 completed: only the durable row', rows(d, 5), 'legend=1/1!:count');
    d = driver(); d.join(); d.capture(100); eq('C05 slots 1 and 2 show only the durable row', rows(d, 1) + ';' + rows(d, 2), 'touch=1/20:count;reflex=0/10:count');
    { const r2day = await sdk.loadDay('01-23', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
      let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 2 refuses a revision 5 checkpoint', refused, true); }
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), legend: 2 }, { ...(cp.data as Progress), x: 1 }, { ...(cp.data as Progress), touch: -1 }, 'x']) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { delete x.observed!.inputs; } }); } catch (e) { faulted = true; } eq('missing inputs fault', faulted, true);
    faulted = false; d = driver(); d.join(); try { d.frame({ inputs: () => [d.input('split', 'gamepad' as unknown as TrophyInputDevice /* an unknown device name on purpose */)] }); } catch (e) { faulted = true; } eq('an unknown device name faults', faulted, true);
    faulted = false; d = driver(); d.join(); try { d.frame({ inputs: () => [d.input('jump' as unknown as TrophyInputIntent['action'] /* an unknown action on purpose */, 'mouse')] }); } catch (e) { faulted = true; } eq('an unknown action faults', faulted, true);
    // F11 (revision 4): the 10 s without a pointer input end at the update's earliest pointer input, not at its time.
    const r3day = await sdk.loadDay('01-23', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    // a pointer input sent `back` ms before the update's own time
    const sent = (x: ReturnType<typeof driver>, back: number, device: TrophyInputDevice = 'mouse') => () => { const i = x.input('aim', device, { x: 0, y: 0 }); return [{ ...i, t: i.t - back }]; };
    const lateStall = (D: TrophyGroupedDay, back: number, extra: ((x: ReturnType<typeof driver>) => Intent)[] = []) => { const x = driver(null, D); x.join(); x.stall(12000, true, { inputs: () => [...sent(x, back)(), ...extra.map(e => e(x))] }); x.capture(100); return x.p().touch; };
    eq('F11 fail-first: revision 3 ends the run at a settled 12 s stall whose late update carries a pointer input sent 5 s after the last one', lateStall(r3day, 7000), 0);
    { const x = driver(null, r3day); x.join(); x.stall(600, true, { inputs: sent(x, 300) }); x.capture(100); eq('F11 control: revision 3 keeps the run across a short settled stall', x.p().touch, 1); }
    eq('F11 revision 4: that run goes on (the capture right after it counts)', lateStall(day, 7000), 1);
    eq('F11 a pointer input sent 11 s after the last one still ends the run', lateStall(day, 1000), 0);
    eq('F11 a keyboard input in that late update still ends the run', lateStall(day, 7000, [x => x.input('split', 'keyboard')]), 0);
    d = driver(); d.join(); d.stall(12000, true, { inputs: [] }); d.capture(100, 0, { inputs: [] }); eq('F11 a late update without a pointer input still ends the run after 12 s', d.p().touch, 0);
    const quiet = (D: TrophyGroupedDay) => { const x = driver(null, D); x.join(); x.wait(9000, { inputs: [] }); x.frame({ dt: 1500, inputs: sent(x, 600) }); x.capture(100, 0, { inputs: [] }); return x.p().touch; };
    eq('F11 fail-first: revision 3 ends the run at an update 10.5 s after the last pointer input that carries one sent at 9.9 s', quiet(r3day), 0);
    eq('F11 revision 4: the pointer input at 9.9 s keeps the run', quiet(day), 1);
    d = driver(); d.join(); d.wait(9000, { inputs: [] }); d.frame({ dt: 1500, inputs: sent(d, 400) }); d.capture(100, 0, { inputs: [] }); eq('F11 a pointer input sent at 10.1 s still ends the run', d.p().touch, 0);
    { const md = day.create({ ...cp, revision: 3 }).checkpoint(); eq('F11 an r3 checkpoint is migrated as it is', md.revision === 5 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    { let refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('F11 revision 3 refuses a revision 5 checkpoint', refused, true); }
    // R06 (revision 5, #238 review DC-R06): every interval of the run between actual send times, in time order, ends it when over 10 s.
    const r4day = await sdk.loadDay('01-23', 4, async () => (new Function('DailyTrophies', read('../r4/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    // pointer inputs sent `backs` ms before the update's own time, in the order given
    const late = (x: ReturnType<typeof driver>, backs: number[], action: TrophyInputIntent['action'] = 'aim') => () => backs.map(b => { const i = x.input(action, 'mouse', { x: 0, y: 0 }); return { ...i, t: i.t - b }; });
    // slot 4 (and slot 1): five 1,000-mass captures, a settled 20 s stall whose late update carries pointer inputs sent `backs` ms before it, five more
    const pocket = (D: TrophyGroupedDay, backs: number[]) => { const x = driver(null, D); x.join(); for (let i = 0; i < 5; i++) x.capture(1000); x.stall(20000, true, { inputs: late(x, backs) }); for (let i = 0; i < 5; i++) x.capture(1000); return x.p().touch + ':' + x.p().pocket; };
    eq('R06 fail-first: revision 4 keeps the run through 15 s without a pointer input (the late update\'s one pointer input sent 5 s after the last one, 15 s before the update)', pocket(r4day, [15000]), '10:1');
    eq('R06 trailing silence: 15 s from the last pointer input to the update ends the run (5,000 and 5,000 are two runs; the run after it counts from the next pointer input)', pocket(day, [15000]), '7:0');
    eq('R06 control: one pointer input 1 s before the late update (19 s after the last one) ends the run on revisions 4 and 5', pocket(r4day, [1000]) + ',' + pocket(day, [1000]), '8:0,8:0');
    eq('R06 fail-first: revision 4 keeps the run across 14 s between the late update\'s two pointer inputs', pocket(r4day, [15000, 1000]), '10:1');
    eq('R06 internal gap: 14 s between two pointer inputs of the late update ends the run (the second starts a new one)', pocket(day, [15000, 1000]), '8:0');
    eq('R06 several pointer inputs in the late update, each interval within 10 s: the run goes on (revisions 4 and 5)', pocket(r4day, [15000, 8000, 1000]) + ',' + pocket(day, [15000, 8000, 1000]), '10:1,10:1');
    eq('R06 time order: the same inputs listed in reverse keep the run; the 14 s gap listed in reverse still ends it', pocket(day, [1000, 8000, 15000]) + ',' + pocket(day, [1000, 15000]), '10:1,8:0');
    eq('R06 exact boundary: exactly 10 s from the run\'s last pointer input to the update\'s first keeps the run', pocket(day, [10000, 0]), '10:1');
    eq('R06 10.001 s from the run\'s last pointer input to the update\'s first ends it (the second starts a new run)', pocket(day, [9999, 0]), '8:0');
    eq('R06 10.001 s from the last pointer input to the update ends it', pocket(day, [10001]), '7:0');
    // the next pointer input (1 s after the update) is 11 s after one sent 10 s before it: that interval ends the run in turn
    eq('R06 the interval after the update counts too: a pointer input 10 s before the update, the next 1 s after it', pocket(day, [10000]), '7:0');
    // slot 1: a capture in the late update itself
    const inLate = (D: TrophyGroupedDay, backs: number[]) => { const x = driver(null, D); x.join(); x.stall(20000, true, { inputs: late(x, backs), combat: [{ kind: 'enemy', victim: 'v-late', eater: x.cells()[0].id, victimOwner: 'r-late', eaterOwner: 'life1', mass: 100 }] }); return x.p().touch; };
    eq('R06 fail-first: revision 4 credits a capture in a late update 15 s after its last pointer input', inLate(r4day, [15000]), 1);
    eq('R06 capture after a run reset: a capture in the late update that ends the run, or restarts it after an internal gap, counts nothing', inLate(day, [15000]) + ',' + inLate(day, [15000, 1000]), '0,0');
    eq('R06 control: that capture counts when every interval is within 10 s', inLate(day, [15000, 8000, 1000]), 1);
    eq('R06 exact boundary to the update: the capture counts in an update exactly 10 s after the last pointer input, not 10.001 s after', inLate(day, [10000]) + ',' + inLate(day, [10001]), '1,0');
    // a pointer input stamped after its update's time
    const future = (D: TrophyGroupedDay) => { const x = driver(null, D); x.join(); x.frame({ inputs: late(x, [-500]) }); x.wait(9000, { inputs: [] }); x.capture(100, 0, { dt: 500, inputs: [] }); return x.p().touch; };
    eq('R06 fail-first: revision 4 lets a pointer input stamped after its update keep the run', future(r4day), 1);
    eq('R06 a pointer input stamped after its update keeps no run (the capture 10.5 s after the last timely one counts nothing)', future(day), 0);
    // slot 2: a pointer split in the late update after 14.5 s without a pointer input starts a new run (its cells count after 3 s)
    const reflex = (D: TrophyGroupedDay, backs: number[]) => {
        const x = driver(null, D); x.join([2000]);
        x.stall(20000, true, { inputs: () => [...late(x, backs)(), ...late(x, [500], 'split')()] });
        const c = x.cells(), h = Math.floor(c[0].mass / 2); c[0].mass -= h; c.push({ id: 'c-half', mass: h });
        x.frame({ dt: 200, births: 1, inputs: x.aim() }); x.capture(500, 1, { dt: 500 }); return x.p().reflex;
    };
    eq('R06 slot 2 fail-first: revision 4 credits a split capture whose split came 14.5 s after the last pointer input', reflex(r4day, [15000]), 1);
    eq('R06 slot 2: no credit (a new run, under 3 s old); within 10 s it counts', reflex(day, [15000]) + ',' + reflex(day, [15000, 8000, 1000]), '0,1');
    // slot 3: a running four-to-one merge across the late update
    const finger = (D: TrophyGroupedDay, backs: number[]) => { const x = driver(null, D); four(x); x.merge(); x.stall(20000, true, { inputs: late(x, backs) }); x.merge(2); return x.p().finger; };
    eq('R06 slot 3 fail-first: revision 4 keeps the four-to-one merge through 15 s without a pointer input', finger(r4day, [15000]), 1);
    eq('R06 slot 3: the run and its merge end; within 10 s it goes on', finger(day, [15000]) + ',' + finger(day, [15000, 8000, 1000]), '0,1');
    // slot 5: a running top-three streak across the late update
    const legend5 = (D: TrophyGroupedDay, backs: number[]) => { const x = driver(null, D); legend(x, 90000); x.stall(20000, true, { inputs: late(x, backs), rank: 3 }); x.wait(90000, { rank: 3 }); return x.p().legend; };
    eq('R06 slot 5 fail-first: revision 4 keeps the streak through 15 s without a pointer input', legend5(r4day, [15000]), 1);
    eq('R06 slot 5: the run and its streak end; within 10 s it goes on (the stalled 20 s not counted)', legend5(day, [15000]) + ',' + legend5(day, [15000, 8000, 1000]), '0,1');
    { const md = day.create({ ...cp, revision: 4 }).checkpoint(); eq('R06 an r4 checkpoint is migrated as it is', md.revision === 5 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    { let refused = false; try { r4day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('R06 revision 4 refuses a revision 5 checkpoint', refused, true); }
    console.log('Mobile Legends (01-23 r5): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
