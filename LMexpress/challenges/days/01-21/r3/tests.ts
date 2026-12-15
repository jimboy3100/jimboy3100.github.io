'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Against the Clock (category 01-21 r3, #238 DC-C05: the running attempts are shown after the durable rows, never
 * stored; the checks marked C05). Revision 2's checks (the rules are unchanged; settled-stall review R21-1: a settled stall
 * no longer ends the running attempts): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-21/r3/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly fast: number; readonly rapid: number; readonly hunter: number; readonly gauntlet: number; readonly lightning: number };
/* a frame as the fixtures build it (mutate edits it) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface FrameOpts {
    combat?: TrophyCombatEat[]; consumption?: TrophyConsumption[]; dt?: number; cont?: boolean; eligible?: boolean; spawn?: boolean;
    skip?: boolean; newStream?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null; rank?: number | null; listed?: number;
    fresh?: boolean; owner?: string | null;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-21', 3, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('rank.fresh revision 2 required', day.requiredCapabilities.find(c => c.id === 'rank.fresh')!.minimumRevision, 2);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-21' && desc.revision === 3 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, mass = 0, count = 0;
        const local = () => 'life' + life;
        function frame({ combat = [], consumption = [], dt = 1000, cont = true, eligible = true, spawn = false, skip = false, newStream = false, repeat = false, mutate = null, rank = null, listed = 10, fresh = true, owner = null }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible, continuity: cont, spawnConfirmed: spawn,
                world: { mass, count }, combat, consumption,
                rank: { owner: rank === null ? null : (owner || l), rank, fresh: rank === null ? false : fresh, population: listed, epoch: 1, listed: rank === null ? 0 : listed, outside: false } };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* R21-1: the accounting settles the stall complete, then the late update arrives on a new stream */
        function stall(ms = 600, complete = true, opts: FrameOpts = {}) { boundary('combat-settled', { complete }); return frame({ newStream: true, dt: ms, ...opts }); }
        function spawn(n = 20) { life++; mass = n; count = 1; return frame({ spawn: true, dt: 1000 }); }
        function join(n: number) { life++; mass = n; count = 1; return frame({ dt: 1000 }); }
        const cap = (n: number, owner?: string): TrophyCombatEat => ({ kind: 'enemy', victim: 'v' + (++next), eater: 'c1', victimOwner: owner || 'remote' + next, eaterOwner: local(), mass: n });
        function eat(masses: number | number[], opts: FrameOpts = {}) { const list = ([] as number[]).concat(masses); for (const n of list) mass += n; return frame({ combat: list.map(n => cap(n)), consumption: list.map(n => ({ kind: 'eat', target: 'cell', mass: n })), ...opts }); }
        function grow(n: number, opts: FrameOpts = {}) { mass += n; return frame(opts); }
        function eject(n: number, opts: FrameOpts = {}) { mass += n; return frame({ consumption: [{ kind: 'eat', target: 'ejected', mass: n }], ...opts }); }
        function wait(ms: number) { let left = ms; while (left > 0) { const step = Math.min(1000, left); left -= step; frame({ dt: step }); } }
        function die() { mass = 0; count = 0; return frame(); }
        return { m, frame, boundary, stall, spawn, join, eat, grow, eject, wait, die, p: () => m.checkpoint().data as Progress, mass: () => mass };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: three lives 300 -> 1,000 within 120 s (below/at/above the deadline and the mass).
    d = driver(); for (let i = 0; i < 3; i++) { d.spawn(20); d.wait(119000); d.grow(980); } eq('three fast starts at exactly 120 s', d.p().fast, 3);
    d = driver(); d.spawn(20); d.wait(119000); d.grow(980, { dt: 1001 }); eq('120.001 s too late', d.p().fast, 0);
    d = driver(); d.spawn(20); d.grow(979); d.wait(5000); eq('999 mass', d.p().fast, 0); d.grow(1); eq('1,000 mass', d.p().fast, 1); d.grow(500); eq('once per life', d.p().fast, 1);
    d = driver(); d.spawn(300); d.grow(700); eq('spawn at 300', d.p().fast, 1);
    d = driver(); d.spawn(301); d.grow(1000); eq('spawn at 301', d.p().fast, 0);
    d = driver(); d.join(20); d.grow(1000); eq('joined life', d.p().fast, 0);
    d = driver(); d.spawn(20); d.eject(500); d.grow(979); eq('ejected mass excluded (999 + 500)', d.p().fast, 0); d.grow(1); eq('1,000 + 500 ejected', d.p().fast, 1);
    d = driver(); d.spawn(20); d.grow(500); d.frame({ dt: 2001 }); d.grow(500); eq('time gap > 2 s ends the run', d.p().fast, 0);
    d = driver(); d.spawn(20); d.grow(500); d.frame({ skip: true }); d.grow(500); eq('sequence gap ends the run', d.p().fast, 0);
    d = driver(); d.spawn(20); d.grow(500); d.boundary('reset'); d.grow(500); eq('reset ends the run', d.p().fast, 0);
    d = driver(); d.spawn(20); d.grow(500); d.frame({ consumption: [{ kind: 'eat', target: 'ownUnit', mass: 1 }] }); d.grow(500); eq('own unit feeding ends the run', d.p().fast, 0);
    d = driver(); d.spawn(20); d.grow(500); d.frame({ eligible: false }); d.grow(500); eq('ineligible ends the run', d.p().fast, 0);
    // Slot 2: four captures >= 100 within 20 s, five times, non-overlapping.
    d = driver(); d.join(3000); for (let i = 0; i < 5; i++) { d.eat(100); d.wait(4000); d.eat(100); d.wait(4000); d.eat(100); d.wait(9000); d.eat(100); d.wait(3000); } eq('five bursts at exactly 20 s', d.p().rapid, 5);
    d = driver(); d.join(3000); d.eat(100); d.wait(4000); d.eat(100); d.wait(4000); d.eat(100); d.wait(9001); d.eat(100); eq('20.001 s too slow', d.p().rapid, 0);
    d = driver(); d.join(3000); d.eat([100, 100, 100, 99]); eq('99 mass does not count', d.p().rapid, 0); d.eat(100); eq('fourth qualifying capture', d.p().rapid, 1);
    d = driver(); d.join(3000); d.eat([100, 100, 100, 100, 100, 100, 100]); eq('seven in one packet: one burst, three left', d.p().rapid, 1); d.eat(100); eq('non-overlapping second burst', d.p().rapid, 2);
    d = driver(); d.join(3000); d.eat([100, 100, 100]); d.frame({ skip: true }); d.eat(100); eq('gap splits a burst', d.p().rapid, 0);
    d = driver(); d.join(3000); d.eat([100, 100, 100]); d.die(); d.join(3000); d.eat(100); eq('death splits a burst', d.p().rapid, 0);
    d = driver(); d.join(3000); d.frame({ combat: [{ kind: 'enemy', victim: 'own', eater: 'c1', victimOwner: 'life1', eaterOwner: 'life1', mass: 500 }] }); d.eat([100, 100, 100]); eq('own cell is not a capture', d.p().rapid, 0);
    // Slot 3: 3,000 within 30 s (below/at), three times.
    d = driver(); d.join(5000); for (let i = 0; i < 3; i++) { d.eat(1500); d.wait(29000); d.eat(1500); d.wait(2000); } eq('three hunts at exactly 30 s', d.p().hunter, 3);
    d = driver(); d.join(5000); d.eat(1500); d.wait(29001); d.eat(1500); eq('30.001 s', d.p().hunter, 0);
    d = driver(); d.join(5000); d.eat(1500); d.eat(1499); eq('2,999 mass', d.p().hunter, 0); d.eat(1); eq('3,000 mass', d.p().hunter, 1); d.eat(2999); eq('hunts do not overlap', d.p().hunter, 1);
    d = driver(); d.join(5000); d.eat(1500); d.frame({ dt: 2500 }); d.eat(1500); eq('a 2.5 s stall splits the hunt', d.p().hunter, 0);
    // Slot 4: the Five-Minute Gauntlet.
    d = driver(); d.spawn(20); d.wait(293000); d.eat(5000); d.wait(5000); d.grow(4980); eq('10,000 at 300 s with 5,000 enemy', d.p().gauntlet, 1);
    d = driver(); d.spawn(20); d.wait(293000); d.eat(5000); d.wait(5000); d.grow(4980, { dt: 1001 }); eq('300.001 s', d.p().gauntlet, 0);
    d = driver(); d.spawn(20); d.eat(4999); d.grow(4981); eq('4,999 enemy', d.p().gauntlet, 0); d.eat(1); eq('5,000 enemy', d.p().gauntlet, 1);
    d = driver(); d.spawn(20); d.eat(5000); d.eject(1000); d.grow(3980); eq('ejected excluded', d.p().gauntlet, 0); d.grow(1000); eq('ejected excluded, then reached', d.p().gauntlet, 1);
    d = driver(); d.spawn(20); d.eat(5000); d.frame({ newStream: true }); d.grow(5000); eq('new stream ends the gauntlet', d.p().gauntlet, 0);
    d = driver(); d.join(20); d.eat(5000); d.grow(5000); eq('joined life no gauntlet', d.p().gauntlet, 0);
    // Slot 5: Lightning Legend.
    d = driver(); d.join(5000); d.eat(3750, { dt: 1000 }); d.grow(1250, { dt: 1000, rank: 3 }); eq('double with 75% from captures, top three', d.p().lightning, 1);
    d = driver(); d.join(5000); d.eat(3749); d.grow(1251, { rank: 1 }); eq('74.98% from captures', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(3750); d.grow(1249, { rank: 1 }); eq('9,999 is not double', d.p().lightning, 0); d.grow(1, { rank: 1 }); eq('10,000 is double', d.p().lightning, 1);
    d = driver(); d.join(5000); d.eat(3750); d.grow(1250, { rank: 4 }); eq('rank four', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(3750); d.grow(1250, { rank: 2, listed: 9 }); eq('nine listed rows', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(3750); d.grow(1250, { rank: 1, fresh: false }); eq('stale rank', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(3750); d.grow(1250, { rank: 1, owner: 'someone' }); eq('rank of another life', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(3750); d.wait(87000); d.grow(1250); d.frame({ rank: 2 }); eq('top three at exactly 90 s', d.p().lightning, 1);
    d = driver(); d.join(5000); d.eat(3750); d.wait(87000); d.grow(1250); d.frame({ rank: 2, dt: 1001 }); eq('90.001 s too late', d.p().lightning, 0);
    d = driver(); d.join(4999); d.eat(3750); d.grow(1250, { rank: 1 }); eq('start below 5,000', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(3750); d.eject(1250, { rank: 1 }); eq('ejected does not double', d.p().lightning, 0);
    d = driver(); d.join(5000); d.eat(2000); d.frame({ skip: true }); d.eat(1750); d.grow(1250, { rank: 1 }); eq('gap ends lightning', d.p().lightning, 0);
    // R21-1 (revision 2): a stall the accounting settled complete continues the attempts; every time limit runs through it.
    d = driver(); d.spawn(20); d.grow(500); d.stall(2500); d.grow(480); eq('R21-1 a fast start across a settled stall', d.p().fast, 1);
    d = driver(); d.spawn(20); d.wait(110000); d.stall(9000); d.grow(980, { dt: 1001 }); eq('R21-1 the stall counts against the two minutes', d.p().fast, 0);
    d = driver(); d.spawn(20); for (const ms of [300, 900, 1800, 3800]) { d.eat(1250); d.wait(60000); d.stall(ms); } d.grow(4980); eq('R21-1 the gauntlet across four settled stalls', d.p().gauntlet, 1);
    d = driver(); d.join(1000); d.eat([100, 100]); d.stall(1500, true); d.eat([100, 100]); eq('R21-1 a burst across a settled stall', d.p().rapid, 1);
    d = driver(); d.join(1000); d.eat(1500); d.stall(800, true, { combat: [] }); d.eat(1500); eq('R21-1 thirty seconds of hunting across a settled stall', d.p().hunter, 1);
    d = driver(); d.join(5000); d.eat(2000); d.stall(2000); d.eat(1750); d.grow(1250, { rank: 1 }); eq('R21-1 a lightning doubling across a settled stall', d.p().lightning, 1);
    d = driver(); d.spawn(20); d.eat(5000); d.stall(600, false); d.grow(5000); eq('R21-1 an incomplete settlement ends the gauntlet', d.p().gauntlet, 0);
    d = driver(); d.spawn(20); d.eat(5000); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, cont: false }); d.grow(5000); eq('R21-1 an incomplete update right after a settled stall ends the gauntlet', d.p().gauntlet, 0);
    d = driver(); d.spawn(20); d.eat(5000); d.stall(); d.frame({ cont: false }); d.grow(5000); eq('R21-1 an incomplete update after a stall ends the gauntlet', d.p().gauntlet, 0);
    d = driver(); d.spawn(20); d.eat(5000); d.boundary('gap'); d.frame({ newStream: true }); d.grow(5000); eq('R21-1 a gap the accounting did not settle ends the gauntlet', d.p().gauntlet, 0);
    d = driver(); d.spawn(20); d.eat(5000); d.stall(600, true, { consumption: [{ kind: 'eat', target: 'ownUnit', mass: 100 }] }); d.grow(5000); eq('R21-1 own-unit feeding in the late update ends the gauntlet', d.p().gauntlet, 0);
    // Reload, faults and order.
    d = driver(); d.spawn(20); d.grow(980); d.spawn(20); d.grow(500); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored fast', d.p().fast, 1); d.join(520); d.grow(500); eq('running start not restored', d.p().fast, 1);
    { const c0 = driver(); c0.spawn(20); c0.grow(980); const cp1 = c0.m.checkpoint(); const md = day.create({ ...cp1, revision: 1 }).checkpoint(); eq('R21-1 an r1 checkpoint is migrated as it is', md.revision === 3 && (md.data as Progress).fast === 1, true); }
    let rejected = 0;
    for (const bad of [{ ...cp.data as Progress, fast: 4 }, { ...cp.data as Progress, x: 1 }, { ...cp.data as Progress, rapid: 1.5 }, 'x']) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let faulted = false; d = driver(); d.join(100); try { d.frame({ mutate: x => { delete x.rank; } }); } catch (e) { faulted = true; } eq('missing rank faults', faulted, true);
    faulted = false; d = driver(); d.join(100); try { d.frame({ mutate: x => { x.rank!.listed = undefined as unknown as number; /* a revision 1 rank view, on purpose */ } }); } catch (e) { faulted = true; } eq('revision 1 rank view faults', faulted, true);
    faulted = false; d = driver(); d.join(100); try { d.frame({ mutate: x => { x.combat = [{ kind: 'enemy', victim: 'a', eater: 'a', victimOwner: 'r', eaterOwner: 'life1', mass: 5 }]; } }); } catch (e) { faulted = true; } eq('self eat faults', faulted, true);
    d = driver(); d.join(3000); d.eat([100, 100, 100]); eq('duplicate ignored', d.frame({ repeat: true, combat: [{ kind: 'enemy', victim: 'dup', eater: 'c1', victimOwner: 'r9', eaterOwner: 'life1', mass: 100 }] }), 0); eq('duplicate capture not counted', d.p().rapid, 0);
    eq('older seq ignored', d.frame({ mutate: x => { x.seq = 1; }, combat: [{ kind: 'enemy', victim: 'old', eater: 'c1', victimOwner: 'r8', eaterOwner: 'life1', mass: 100 }] }), 0); eq('older capture not counted', d.p().rapid, 0);
    // C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(' ');
    d = driver(); d.spawn(20); d.eject(200); d.grow(480); d.wait(30000);
    eq('C05 slot 1: the mass now minus the ejected mass and the time since the spawn', rows(d, 1), 'fast=0/3:count fast-mass=500/1000:mass fast-time=32/120:seconds');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'fast,gauntlet,hunter,lightning,rapid');
    d.frame({ skip: true }); eq('C05 slot 1: a gap ends the run and its rows', rows(d, 1), 'fast=0/3:count fast-mass=0/1000:mass fast-time=0/120:seconds');
    d = driver(); d.spawn(20); d.wait(121000); eq('C05 slot 1: after two minutes the start cannot credit: nothing shown', rows(d, 1), 'fast=0/3:count fast-mass=0/1000:mass fast-time=0/120:seconds');
    eq('C05 slot 4: ... while the gauntlet still runs', rows(d, 4), 'gauntlet=0/1:count gauntlet-mass=20/10000:mass gauntlet-enemy=0/5000:mass gauntlet-time=121/300:seconds');
    d = driver(); d.spawn(20); d.grow(980); eq('C05 slot 1: a spawn with its fast start shows nothing more', rows(d, 1), 'fast=1/3:count fast-mass=0/1000:mass fast-time=0/120:seconds');
    d = driver(); for (let i = 0; i < 3; i++) { d.spawn(20); d.grow(980); } d.spawn(20); eq('C05 slot 1 completed: only its durable row', rows(d, 1), 'fast=3/3!:count');
    d = driver(); d.join(3000); d.eat(100); d.wait(4000); d.eat(100);
    eq('C05 slot 2: the captures of the last 20 seconds', rows(d, 2), 'rapid=0/5:count rapid-window=2/4:count');
    d.wait(16000); eq('C05 slot 2: counted up to the last update (an older capture left the window)', rows(d, 2), 'rapid=0/5:count rapid-window=1/4:count');
    d.frame({ skip: true }); eq('C05 slot 2: a gap ends the window', rows(d, 2), 'rapid=0/5:count rapid-window=0/4:count');
    d = driver(); d.join(3000); for (let i = 0; i < 5; i++) d.eat([100, 100, 100, 100]); eq('C05 slot 2 completed: only its durable row', rows(d, 2), 'rapid=5/5!:count');
    d = driver(); d.join(5000); d.eat(1000); d.wait(10000); d.eat(1200);
    eq('C05 slot 3: the enemy mass of the last 30 seconds', rows(d, 3), 'hunter=0/3:count hunter-window=2200/3000:mass');
    d.wait(20000); eq('C05 slot 3: counted up to the last update', rows(d, 3), 'hunter=0/3:count hunter-window=1200/3000:mass');
    d.die(); eq('C05 slot 3: a death ends the window', rows(d, 3), 'hunter=0/3:count hunter-window=0/3000:mass');
    d = driver(); d.join(5000); for (let i = 0; i < 3; i++) d.eat(3000); eq('C05 slot 3 completed: only its durable row', rows(d, 3), 'hunter=3/3!:count');
    d = driver(); d.spawn(20); d.eat(2000); d.eject(500); d.wait(60000);
    eq('C05 slot 4: the mass now minus the ejected mass, the enemy mass and the time since the spawn', rows(d, 4), 'gauntlet=0/1:count gauntlet-mass=2020/10000:mass gauntlet-enemy=2000/5000:mass gauntlet-time=62/300:seconds');
    d.stall(2500); eq('C05 slot 4: a settled stall keeps the run, its time runs through the stall', rows(d, 4), 'gauntlet=0/1:count gauntlet-mass=2020/10000:mass gauntlet-enemy=2000/5000:mass gauntlet-time=64/300:seconds');
    d.frame({ consumption: [{ kind: 'eat', target: 'ownUnit', mass: 1 }] }); eq('C05 slot 4: own-unit feeding ends the run', rows(d, 4), 'gauntlet=0/1:count gauntlet-mass=0/10000:mass gauntlet-enemy=0/5000:mass gauntlet-time=0/300:seconds');
    d = driver(); d.spawn(20); d.eat(5000); d.grow(4980); eq('C05 slot 4 completed: only its durable row', rows(d, 4), 'gauntlet=1/1!:count');
    d = driver(); d.join(5000); d.eat(2000); d.eject(500);
    eq('C05 slot 5: the start closest to a doubling: mass, enemy mass and time since it', rows(d, 5), 'lightning=0/1:count lightning-mass=7000/10000:mass lightning-enemy=2000/3750:mass lightning-time=2/90:seconds');
    d.frame({ skip: true }); eq('C05 slot 5: a gap ends every start', rows(d, 5), 'lightning=0/1:count');
    d.frame(); eq('C05 slot 5: ... the next update is a new start', rows(d, 5), 'lightning=0/1:count lightning-mass=7500/15000:mass lightning-enemy=0/5625:mass lightning-time=0/90:seconds');
    d.die(); eq('C05 slot 5: a death leaves no start', rows(d, 5), 'lightning=0/1:count');
    d = driver(); d.join(5000); d.eat(3750); d.grow(1250, { rank: 3 }); eq('C05 slot 5 completed: only its durable row', rows(d, 5), 'lightning=1/1!:count');
    // C05: a revision 2 checkpoint is migrated as it is; revision 2 refuses a revision 3 checkpoint.
    { const md = day.create({ ...cp, revision: 2 }).checkpoint(); eq('C05 a revision 2 checkpoint is migrated as it is', md.revision === 3 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    const r2day = await sdk.loadDay('01-21', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 2 refuses a revision 3 checkpoint', refused, true);
    console.log('Against the Clock (01-21 r3): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
