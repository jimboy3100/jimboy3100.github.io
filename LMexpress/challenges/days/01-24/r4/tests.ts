'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Giant Killer (category 01-24 r4, #238 DC-C05: the running attempts of slots 4 and 5 are shown after the durable
 * rows, never stored; the checks marked C05). Revision 3's checks (settled-stall review R24-2: a settled stall no longer
 * ends the watches; reachability R24-1: giants of 3,000 / 5,000 / 10,000 for slots 3-5): positive and negative fixtures
 * for all five trials, unchanged. Run from the repository root: node LMexpress/challenges/days/01-24/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly fearless: number; readonly hunter: number; readonly david: number; readonly slayer: number; readonly king: number };
/* a frame the test builds and may edit before sending it (mutate) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
type Delta = TrophyKitMutable<TrophyCellDelta>;
interface FrameOpts {
    combat?: TrophyKitMutable<TrophyCombatEat>[]; cells?: Delta[]; incomplete?: TrophyKitMutable<TrophyFamilyGap>[]; dt?: number; cont?: boolean; eligible?: boolean; skip?: boolean;
    newStream?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null; rank?: number | null; listed?: number; fresh?: boolean; count?: number;
}
interface KingOpts { own?: number; size?: number; killAfter?: number; rankAfter?: number; rank?: number; listed?: number }
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-24', 4, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-24' && desc.revision === 4 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, mass = 0;
        const local = () => 'life' + life;
        function frame({ combat = [], cells = [], incomplete = [], dt = 1000, cont = true, eligible = true, skip = false, newStream = false, repeat = false, mutate = null, rank = null, listed = 10, fresh = true, count = mass > 0 ? 1 : 0 }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible, continuity: cont, spawnConfirmed: false,
                world: { mass, count }, combat, observed: { incomplete, cells },
                rank: { owner: rank === null ? null : l, rank, fresh: rank === null ? false : fresh, population: listed, epoch: 1, listed: rank === null ? 0 : listed, outside: false } };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* R24-2: the accounting settles the stall complete, then the late update arrives on a new stream */
        function stall(ms = 600, complete = true, opts: FrameOpts = {}) { boundary('combat-settled', { complete }); return frame({ newStream: true, dt: ms, ...opts }); }
        function join(n: number) { life++; mass = n; return frame(); }
        function setMass(n: number) { mass = n; }
        // A remote player cell enters the view.
        function see(n: number, { type = 'player', owner = null, ...opts }: FrameOpts & { type?: TrophyCellDelta['type']; owner?: string | null } = {}) { const id = 'g' + (++next); frame({ cells: [{ id, change: 'add', type, owner, x: 0, y: 0, r: 10, mass: n }], ...opts }); return id; }
        function upd(id: string, n: number | undefined, opts: FrameOpts = {}) { return frame({ cells: [{ id, change: 'update', type: 'player', owner: null, ...(n === undefined ? {} : { mass: n }) }], ...opts }); }
        function gone(id: string) { return frame({ cells: [{ id, change: 'removed', type: 'player', owner: null, mass: 1 }] }); }
        function kill(id: string, n: number, opts: FrameOpts = {}) { mass += n; return frame({ combat: [{ kind: 'enemy', victim: id, eater: 'own1', victimOwner: 'remote-' + id, eaterOwner: local(), mass: n }], cells: [{ id, change: 'eaten', type: 'player', owner: null, mass: n }], ...opts }); }
        function wait(ms: number, opts: FrameOpts = {}) { let left = ms; while (left > 0) { const step = Math.min(1000, left); left -= step; frame({ dt: step, ...opts }); } }
        return { m, frame, boundary, stall, join, setMass, see, upd, gone, kill, wait, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>, g: string;
    // Slot 1: 125% of own total mass at first sight (below/at), five kills.
    d = driver(); d.join(1000); g = d.see(1249); d.setMass(2000); d.kill(g, 1249); eq('124.9%', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1250); d.setMass(2000); d.kill(g, 1250); eq('125%', d.p().fearless, 1); eq('125% is not twice', d.p().hunter, 0);
    d = driver(); d.join(1000); for (let i = 0; i < 6; i++) { d.setMass(1000); g = d.see(1300); d.setMass(2000); d.kill(g, 1300); } eq('five fearless (capped)', d.p().fearless, 5);
    d = driver(); d.join(1000); d.frame({ combat: [{ kind: 'enemy', victim: 'same', eater: 'own1', victimOwner: 'r', eaterOwner: 'life1', mass: 1300 }], cells: [{ id: 'same', change: 'add', type: 'player', owner: null, mass: 1300 }] }); eq('added and eaten in one update', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.gone(g); d.kill(g, 1300); eq('left the view', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1250); d.upd(g, 749); d.kill(g, 749); eq('dropped below 60% (split)', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1250); d.upd(g, 750); d.setMass(2000); d.kill(g, 750); eq('at 60% still the same giant', d.p().fearless, 1);
    d = driver(); d.join(1000); g = d.see(1250); d.setMass(2000); d.kill(g, 749); eq('pre-eat mass below 60% of last', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1250); d.upd(g, undefined); d.kill(g, 1250); eq('unknown mass ends the watch', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.frame({ skip: true }); d.kill(g, 1300); eq('gap ends the watch', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.frame({ dt: 2500 }); d.kill(g, 1300); eq('stall ends the watch', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.boundary('reset'); d.kill(g, 1300); eq('reset ends the watch', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.frame({ incomplete: [{ family: 'observe.cell-deltas', reason: 'overflow' }] }); d.kill(g, 1300); eq('incomplete deltas end the watch', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300, { owner: 'life1' }); d.kill(g, 1300); eq('own cell never a giant', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300, { type: 'virus' }); d.kill(g, 1300); eq('virus never a giant', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.wait(599000); d.kill(g, 1300); eq('kill 600 s after first sight', d.p().fearless, 1);
    d = driver(); d.join(1000); g = d.see(1300); d.wait(600000); d.kill(g, 1300); eq('kill 601 s after first sight', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.frame({ combat: [{ kind: 'enemy', victim: g, eater: 'own1', victimOwner: 'life1', eaterOwner: 'life1', mass: 1300 }] }); eq('own unit victim is not a kill', d.p().fearless, 0);
    d = driver(); d.join(1000); g = d.see(1300); d.kill(g, 1300); eq('one kill', d.p().fearless, 1); eq('duplicate seq ignored', d.frame({ repeat: true, combat: [{ kind: 'enemy', victim: 'x', eater: 'own1', victimOwner: 'r', eaterOwner: 'life1', mass: 1 }] }), 0); d.kill(g, 1300); eq('same giant never twice', d.p().fearless, 1);
    eq('older seq ignored', d.frame({ mutate: x => { x.seq = 1; }, combat: [{ kind: 'enemy', victim: 'y', eater: 'own1', victimOwner: 'r', eaterOwner: 'life1', mass: 1 }] }), 0); eq('still one kill', d.p().fearless, 1);
    d = driver(); d.join(1000); const many: Delta[] = []; for (let i = 0; i < 70; i++) many.push({ id: 'm' + i, change: 'add', type: 'player', owner: null, mass: 1300 }); d.frame({ cells: many }); d.kill('m69', 1300); eq('65th and later giants are not watched', d.p().fearless, 0); d.kill('m0', 1300); eq('the first 64 are', d.p().fearless, 1);
    // Slot 2: twice own mass (below/at).
    d = driver(); d.join(1000); g = d.see(1999); d.setMass(3000); d.kill(g, 1999); eq('1.999x', d.p().hunter, 0);
    d = driver(); d.join(1000); for (let i = 0; i < 5; i++) { d.setMass(1000); g = d.see(2000); d.setMass(3000); d.kill(g, 2000); } eq('five hunters', d.p().hunter, 5); eq('also fearless', d.p().fearless, 5);
    // Slot 3: under 2,000 own, giant >= 3,000 (below/at both bounds; R24-1, revision 1: 5,000).
    d = driver(); d.join(1999); g = d.see(3000); d.setMass(4000); d.kill(g, 3000); eq('David at 3,000', d.p().david, 1);
    d = driver(); d.join(1999); g = d.see(5000); d.setMass(7000); d.kill(g, 5000); eq('David', d.p().david, 1);
    d = driver(); d.join(2000); g = d.see(5000); d.setMass(7000); d.kill(g, 5000); eq('own 2,000 is not under 2,000', d.p().david, 0);
    d = driver(); d.join(1999); g = d.see(2999); d.setMass(4000); d.kill(g, 2999); eq('giant 2,999', d.p().david, 0);
    d = driver(); for (let i = 0; i < 3; i++) { d.join(1500); g = d.see(6000); d.setMass(8000); d.kill(g, 6000); } eq('three Davids', d.p().david, 3);
    // Slot 4: three giants of >= 5,000 in one life (R24-1, revision 1: 10,000).
    d = driver(); d.join(9000); for (let i = 0; i < 3; i++) { g = d.see(5000); d.kill(g, 5000); d.setMass(9000); } eq('three 5,000 giants in one life', d.p().slayer, 1);
    d = driver(); d.join(20000); for (let i = 0; i < 3; i++) { g = d.see(10000); d.kill(g, 10000); } eq('three 10,000 giants in one life', d.p().slayer, 1); eq('big player: not fearless', d.p().fearless, 0);
    d = driver(); d.join(20000); for (let i = 0; i < 2; i++) { g = d.see(10000); d.kill(g, 10000); } d.join(20000); g = d.see(10000); d.kill(g, 10000); eq('across two lives', d.p().slayer, 0);
    d = driver(); d.join(7000); for (let i = 0; i < 3; i++) { g = d.see(4999); d.setMass(14000); d.kill(g, 4999); d.setMass(7000); } eq('4,999 giants', d.p().slayer, 0);
    d = driver(); d.join(20000); for (let i = 0; i < 2; i++) { g = d.see(10000); d.kill(g, 10000); } d.frame({ skip: true }); g = d.see(10000); d.kill(g, 10000); eq('three in one life across a gap', d.p().slayer, 1);
    // Slot 5: King Slayer.
    function king(d: ReturnType<typeof driver>, { own = 4999, size = 10000, killAfter = 1000, rankAfter = 0, rank = 3, listed = 10 }: KingOpts = {}) {
        d.join(own); const id = d.see(size); d.setMass(20000); d.wait(killAfter - 1000); d.kill(id, size, rankAfter === 0 ? { rank, listed } : {});
        if (rankAfter > 0) { d.wait(rankAfter - 1000); d.frame({ rank, listed }); }
    }
    d = driver(); king(d); eq('King Slayer at the kill', d.p().king, 1);
    d = driver(); king(d, { own: 5000 }); eq('own 5,000', d.p().king, 0);
    d = driver(); king(d, { size: 9999 }); eq('giant 9,999', d.p().king, 0);
    d = driver(); king(d, { size: 15000 }); eq('giant 15,000', d.p().king, 1);
    d = driver(); king(d, { killAfter: 300000 }); eq('kill at 300 s', d.p().king, 1);
    d = driver(); king(d, { killAfter: 600000 }); eq('R24-1 kill at 600 s (within the watch)', d.p().king, 1);
    d = driver(); king(d, { killAfter: 601000 }); eq('kill at 601 s (the watch ended)', d.p().king, 0);
    d = driver(); king(d, { rankAfter: 60000 }); eq('top three 60 s after the kill', d.p().king, 1);
    d = driver(); king(d, { rankAfter: 61000 }); eq('top three 61 s after the kill', d.p().king, 0);
    d = driver(); king(d, { rank: 4 }); eq('rank four', d.p().king, 0);
    d = driver(); king(d, { listed: 9 }); eq('nine listed', d.p().king, 0);
    d = driver(); d.join(4999); g = d.see(15000); d.setMass(20000); d.kill(g, 15000); d.frame({ skip: true }); d.frame({ rank: 1 }); eq('gap before the finish', d.p().king, 0);
    // R24-2 (revision 3): a stall the accounting settled complete continues the watches; their limits run through it.
    d = driver(); d.join(1999); g = d.see(3000); d.wait(60000); d.stall(2500); d.upd(g, 3100); d.wait(60000); d.stall(400); d.setMass(4200); d.kill(g, 3100); eq('R24-2 David across two settled stalls', d.p().david, 1);
    d = driver(); d.join(4999); g = d.see(10000); d.setMass(9000); d.wait(200000); d.stall(3800); d.setMass(20000); d.wait(100000); d.kill(g, 10000); d.stall(1200); d.frame({ rank: 2 }); eq('R24-2 King Slayer across settled stalls (the watch and the finish)', d.p().king, 1);
    d = driver(); d.join(1000); g = d.see(1300); d.wait(590000); d.stall(9000); d.wait(1000); d.kill(g, 1300); eq('R24-2 the ten-minute watch runs through a stall', d.p().fearless, 0);
    d = driver(); d.join(1999); g = d.see(3000); d.stall(600, false); d.setMass(4200); d.kill(g, 3000); eq('R24-2 an incomplete settlement ends the watch', d.p().david, 0);
    d = driver(); d.join(1999); g = d.see(3000); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, cont: false }); d.setMass(4200); d.kill(g, 3000); eq('R24-2 an incomplete update right after a settled stall ends the watch', d.p().david, 0);
    d = driver(); d.join(1999); g = d.see(3000); d.stall(); d.frame({ incomplete: [{ family: 'observe.cell-deltas', reason: 'missing' }] }); d.setMass(4200); d.kill(g, 3000); eq('R24-2 incomplete cell deltas after a stall end the watch', d.p().david, 0);
    d = driver(); d.join(1999); g = d.see(3000); d.boundary('gap'); d.frame({ newStream: true }); d.setMass(4200); d.kill(g, 3000); eq('R24-2 a gap the accounting did not settle ends the watch', d.p().david, 0);
    d = driver(); d.join(1999); g = d.see(3000); d.stall(600, true, { cells: [{ id: g, change: 'update', type: 'player', owner: null, mass: 1700 }] }); d.setMass(4200); d.kill(g, 1700); eq('R24-2 the 60% rule across a stall', d.p().david, 0);
    // Reload and faults.
    d = driver(); d.join(1000); g = d.see(1300); d.setMass(2000); d.kill(g, 1300); d.setMass(1000); const g2 = d.see(1300); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored fearless', d.p().fearless, 1); d.join(1000); d.kill(g2, 1300); eq('watch list not restored', d.p().fearless, 1);
    { const md = day.create({ ...cp, revision: 2 }).checkpoint(); eq('R24-2 an r2 checkpoint is migrated as it is', md.revision === 4 && (md.data as Progress).fearless === 1, true); }
    { const md = day.create({ ...cp, revision: 3 }).checkpoint(); eq('C05 an r3 checkpoint is migrated as it is', md.revision === 4 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    // C05 (revision 4): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: number) => x.m.progress(s as TrophySlot).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(',');
    d = driver(); d.join(9000); for (let i = 0; i < 2; i++) { g = d.see(5000); d.kill(g, 5000); d.setMass(9000); }
    eq('C05 slot 4 two giants of 5,000 this life', rows(d, 4), 'slayer=0/1:count,slayer-life=2/3:count');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'david,fearless,hunter,king,slayer');
    d.frame({ skip: true }); eq('C05 slot 4 a gap of the same life keeps the life count (as the rule)', rows(d, 4), 'slayer=0/1:count,slayer-life=2/3:count');
    d.join(9000); eq('C05 slot 4 a new life starts it at 0', rows(d, 4), 'slayer=0/1:count,slayer-life=0/3:count');
    d = driver(); d.join(9000); for (let i = 0; i < 3; i++) { g = d.see(5000); d.kill(g, 5000); d.setMass(9000); } eq('C05 slot 4 completed: only the durable row', rows(d, 4), 'slayer=1/1!:count');
    d = driver(); d.join(4999); g = d.see(10000); d.see(6000);
    eq('C05 slot 5 a King giant in view', rows(d, 5), 'king=0/1:count,king-watch=1/1:count,king-minute=0/60:seconds');
    d.setMass(20000); d.kill(g, 10000); d.wait(30000);
    eq('C05 slot 5 30 s after the kill', rows(d, 5), 'king=0/1:count,king-watch=0/1:count,king-minute=30/60:seconds');
    d.wait(30000); eq('C05 slot 5 ... 60 s', rows(d, 5), 'king=0/1:count,king-watch=0/1:count,king-minute=60/60:seconds');
    d.wait(1000); eq('C05 slot 5 the minute ended', rows(d, 5), 'king=0/1:count,king-watch=0/1:count,king-minute=0/60:seconds');
    d = driver(); d.join(4999); g = d.see(10000); d.setMass(20000); d.kill(g, 10000); d.wait(10000); d.frame({ skip: true });
    eq('C05 slot 5 a gap ends the minute', rows(d, 5), 'king=0/1:count,king-watch=0/1:count,king-minute=0/60:seconds');
    d = driver(); d.join(4999); g = d.see(10000); d.frame({ dt: 2500 }); eq('C05 slot 5 updates 2.5 s apart end the watch', rows(d, 5), 'king=0/1:count,king-watch=0/1:count,king-minute=0/60:seconds');
    d = driver(); d.join(5000); g = d.see(10000); eq('C05 slot 5 a giant seen at 5,000 own mass is no King giant', rows(d, 5), 'king=0/1:count,king-watch=0/1:count,king-minute=0/60:seconds');
    d = driver(); king(d); eq('C05 slot 5 completed: only the durable row', rows(d, 5), 'king=1/1!:count');
    d = driver(); d.join(1000); g = d.see(1300); eq('C05 slots 1 to 3 show only the durable row', [1, 2, 3].map(s => rows(d, s)).join(';'), 'fearless=0/5:count;hunter=0/5:count;david=0/3:count');
    { const r3day = await sdk.loadDay('01-24', 3, async () => (new Function('DailyTrophies', read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
      let refused = false; try { r3day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 3 refuses a revision 4 checkpoint', refused, true); }
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), king: 2 }, { ...(cp.data as Progress), x: 1 }, { ...(cp.data as Progress), david: -1 }, 5]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let faulted = false; d = driver(); d.join(1000); try { d.frame({ mutate: x => { x.observed!.cells = [{ id: 'a', change: 'teleported', type: 'player', owner: null } as unknown as Delta]; /* an unknown change on purpose */ } }); } catch (e) { faulted = true; } eq('unknown delta change faults', faulted, true);
    faulted = false; d = driver(); d.join(1000); try { d.frame({ mutate: x => { delete x.observed!.cells; } }); } catch (e) { faulted = true; } eq('missing deltas fault', faulted, true);
    console.log('The Giant Killer (01-24 r4): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
