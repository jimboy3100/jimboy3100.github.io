'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Territorial Control (category 01-20 r3, #238 DC-C05: the running attempts are shown after the durable rows, never
 * stored; the checks marked C05). Revision 2's checks (the rules are unchanged; settled-stall review R20-1: a settled stall
 * no longer ends the circuit): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-20/r3/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = {
    readonly explorer: number; readonly patrolA: number; readonly patrolB: number; readonly patrolC: number; readonly patrolD: number;
    readonly hunter: number; readonly traveller: number; readonly master: number;
};
/* a frame as the fixtures build it (mutate edits it) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface Cell { id: string; x: number; y: number; mass: number }
interface FrameOpts {
    combat?: TrophyCombatEat[]; eats?: TrophyObservedEat[]; incomplete?: TrophyFamilyGap[]; consumption?: TrophyConsumption[];
    dt?: number; cont?: boolean; eligible?: boolean; skip?: boolean; repeat?: boolean; newStream?: boolean;
    mutate?: ((x: Frame) => void) | null; rank?: number | null; listed?: number; fresh?: boolean;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-20', 3, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-20' && desc.revision === 3 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);
    eq('observe.source revision 2 required', day.requiredCapabilities.find(x => x.id === 'observe.source')!.minimumRevision, 2);

    // The raw frame is shifted and scaled: canonical = (x - 1000 - 7071) * 14142 / 14142 (x), y doubled.
    const W = 14142.135623730952, T = W / 3;
    const border = { minX: 1000, minY: -W, maxX: 1000 + W, maxY: W };
    const rawX = (cx: number) => 1000 + cx, rawY = (cy: number) => -W + 2 * cy;
    const centre = (s: number) => [rawX((s % 3 + 0.5) * T), rawY((Math.floor(s / 3) + 0.5) * T)];
    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, revision = 1, cells: Cell[] = [], src: TrophySourceProfile['border'] = border;
        const local = () => 'life' + life;
        function frame({ combat = [], eats = [], incomplete = [], dt = 1000, cont = true, eligible = true, skip = false, repeat = false, mutate = null, rank = null, listed = 10, fresh = true, consumption = [], newStream = false }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const l = local(), mass = cells.reduce((s, c) => s + c.mass, 0);
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible, continuity: cont, spawnConfirmed: false,
                world: { mass, count: cells.length }, combat, consumption,
                observed: { incomplete, eats, ownCells: cells.map(c => ({ id: c.id, x: c.x, y: c.y, r: 50, mass: c.mass })),
                    source: { revision, game: 'agario', protocol: 'agario', mode: 'ffa', cellsMax: 16, features: [], border: src } },
                rank: { owner: rank === null ? null : l, rank, fresh: rank === null ? false : fresh, population: listed, epoch: 1, listed: rank === null ? 0 : listed, outside: false } };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function join(mass = 1000, s = 4) { life++; const [x, y] = centre(s); cells = [{ id: 'c' + (++next), x, y, mass }]; return frame(); }
        function place(x: number, y: number) { for (const c of cells) { c.x = x; c.y = y; } }
        function go(s: number, opts?: FrameOpts) { const [x, y] = centre(s); place(x, y); return frame(opts); }
        function wait(ms: number, opts: FrameOpts = {}) { let left = ms; while (left > 0) { const step = Math.min(1000, left); left -= step; frame({ dt: step, ...opts }); } }
        function hold(s: number, ms = 5000) { go(s); wait(ms); }
        // A capture by the first own cell eating from raw position (x, y) before the eat.
        function capture(mass: number, x?: number, y?: number, opts: FrameOpts = {}) {
            const v = 'v' + (++next), e = cells[0].id;
            const eat: TrophyKitMutable<TrophyObservedEat> = { victim: v, eater: e, victimType: 'player', eaterType: 'player', victimOwner: null, eaterOwner: local(), mass, eaterMass: cells[0].mass };
            if (x !== undefined) { eat.ex = x; eat.ey = y!; }
            return frame({ combat: [{ kind: 'enemy', victim: v, eater: e, victimOwner: 'r' + next, eaterOwner: local(), mass }], eats: [eat], ...opts });
        }
        function captureIn(s: number, mass = 100, opts?: FrameOpts) { const [x, y] = centre(s); return capture(mass, x, y, opts); }
        function boundary(reason: TrophyDayBoundary['reason'], extra: { complete?: boolean } = {}) { seq++; const l = local(); return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason, ...extra }); }
        /* R20-1: the accounting settles the stall complete, then the late update arrives on a new stream */
        function stall(ms = 600, complete = true, opts: FrameOpts = {}) { boundary('combat-settled', { complete }); return frame({ newStream: true, dt: ms, ...opts }); }
        return { m, frame, boundary, stall, join, place, go, wait, hold, capture, captureIn, setCells: (c: Cell[]) => { cells = c; }, setRevision: (n: number) => { revision = n; }, setBorder: (b: TrophySourceProfile['border']) => { src = b; }, p: () => m.checkpoint().data as Progress };
    }
    const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    let d: ReturnType<typeof driver>;
    // Slot 1: nine sectors held 5 s in one life.
    d = driver(); d.join(); for (const s of ALL) d.hold(s); eq('Explorer', d.p().explorer, 1);
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.hold(8, 4000); eq('last sector 4 s', d.p().explorer, 0); d.wait(1000); eq('then 5 s', d.p().explorer, 1);
    d = driver(); d.join(); for (const s of ALL.slice(0, 5)) d.hold(s); d.join(); for (const s of ALL.slice(5)) d.hold(s); eq('across two lives', d.p().explorer, 0);
    d = driver(); d.join(); for (const s of ALL.slice(0, 5)) d.hold(s); d.frame({ skip: true }); for (const s of ALL.slice(5)) d.hold(s); eq('across a gap of the same life', d.p().explorer, 1);
    d = driver(); d.join(); for (const s of ALL.slice(0, 5)) d.hold(s); d.setRevision(2); for (const s of ALL.slice(5)) d.hold(s); eq('a new source revision starts again', d.p().explorer, 0);
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.go(8); d.wait(2000); d.frame({ skip: true }); d.wait(3000); eq('a gap breaks the hold', d.p().explorer, 0);
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.go(8); d.wait(2000); d.frame({ dt: 2500 }); d.wait(2500); eq('a stall breaks the hold', d.p().explorer, 0);
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.go(8); d.wait(2000); d.frame({ incomplete: [{ family: 'observe.own-cells', reason: 'overflow' }] }); d.wait(3000); eq('incomplete own cells break the hold', d.p().explorer, 0);
    d = driver(); d.join(); d.setBorder(null); for (const s of ALL) d.hold(s); eq('unknown border', d.p().explorer, 0);
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.go(8); d.wait(2000); d.go(5); d.go(8); d.wait(3000); eq('leaving restarts the hold', d.p().explorer, 0);
    // Margins: 300 from an inner line is in the sector, 299 is in none.
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.place(rawX(2 * T + 299), rawY(2.5 * T)); d.frame(); d.wait(5000); eq('299 from the line', d.p().explorer, 0);
    d.place(rawX(2 * T + 300), rawY(2.5 * T)); d.frame(); d.wait(5000); eq('300 from the line', d.p().explorer, 1);
    // The position is the mass-weighted centre: a split piece far away does not move the player.
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); { const [x, y] = centre(8), [fx, fy] = centre(4); d.setCells([{ id: 'big', x, y, mass: 9000 }, { id: 'far', x: fx, y: fy, mass: 900 }]); } d.frame(); d.wait(5000); eq('weighted centre stays in the sector', d.p().explorer, 1);
    // Slot 2: three captures in each corner, by the eater's pre-eat position.
    const corners = [0, 2, 6, 8];
    d = driver(); d.join(); for (const s of corners) for (let i = 0; i < 3; i++) d.captureIn(s); eq('Border Patrol mask', d.frame() & 2, 2);
    d = driver(); d.join(); for (const s of corners) for (let i = 0; i < 3; i++) if (!(s === 8 && i === 2)) d.captureIn(s); eq('two in one corner', d.frame() & 2, 0); eq('south-east 2', d.p().patrolD, 2);
    d = driver(); d.join(); for (const s of corners.slice(0, 2)) for (let i = 0; i < 3; i++) d.captureIn(s); d.join(); for (const s of corners.slice(2)) for (let i = 0; i < 3; i++) d.captureIn(s); eq('corners over two lives', d.frame() & 2, 2);
    d = driver(); d.join(); d.capture(100); eq('no eater position', d.p().patrolA, 0);
    d = driver(); d.join(); d.capture(100, rawX(T - 299), rawY(T / 2)); eq('capture near the line', d.p().patrolA, 0); d.capture(100, rawX(T - 300), rawY(T / 2)); eq('capture 300 from the line', d.p().patrolA, 1);
    d = driver(); d.join(); d.captureIn(0, 100, { incomplete: [{ family: 'observe.consumption', reason: 'overflow' }] }); eq('incomplete consumption', d.p().patrolA, 0);
    d = driver(); d.join(); d.captureIn(0); eq('one', d.p().patrolA, 1); eq('duplicate seq', d.frame({ repeat: true }), 0); eq('still one', d.p().patrolA, 1);
    eq('older seq ignored', d.captureIn(0, 100, { mutate: x => { x.seq = 1; } }), 0); eq('older seq not counted', d.p().patrolA, 1);
    d = driver(); d.join(); d.frame({ combat: [{ kind: 'enemy', victim: 'u', eater: 'c1', victimOwner: 'life1', eaterOwner: 'life1', mass: 100 }], eats: [{ victim: 'u', eater: 'c1', victimType: 'player', eaterType: 'player', victimOwner: 'life1', eaterOwner: 'life1', mass: 100, eaterMass: 1000, ex: centre(0)[0], ey: centre(0)[1] }] }); eq('own unit is no capture', d.p().patrolA, 0);
    // Slot 3: 1,000 enemy mass in each sector in one life.
    d = driver(); d.join(); for (const s of ALL) d.captureIn(s, 1000); eq('Cross-Country Hunter', d.p().hunter, 1);
    d = driver(); d.join(); for (const s of ALL) d.captureIn(s, s === 4 ? 999 : 1000); eq('999 in the centre', d.p().hunter, 0); d.captureIn(4, 1); eq('then 1 more', d.p().hunter, 1);
    d = driver(); d.join(); for (const s of ALL.slice(0, 4)) d.captureIn(s, 1000); d.join(); for (const s of ALL.slice(4)) d.captureIn(s, 1000); eq('across two lives', d.p().hunter, 0);
    d = driver(); d.join(); for (const s of ALL.slice(0, 4)) d.captureIn(s, 1000); d.frame({ skip: true }); for (const s of ALL.slice(4)) d.captureIn(s, 1000); eq('across a gap of the same life', d.p().hunter, 1);
    // Slot 4: the outer ring in order within 10 minutes at 3,000 or more.
    const RING = [0, 1, 2, 5, 8, 7, 6, 3];
    d = driver(); d.join(3000, 0); for (const s of RING) d.hold(s); eq('World Traveller clockwise', d.p().traveller, 1);
    d = driver(); d.join(3000, 0); for (const s of [2, 1, 0, 3, 6, 7, 8, 5]) d.hold(s); eq('counter-clockwise', d.p().traveller, 1);
    d = driver(); d.join(3000, 0); for (const s of [0, 1, 4, 2, 5, 8, 4, 7, 6, 3]) d.hold(s); eq('centre stops between', d.p().traveller, 1);
    d = driver(); d.join(3000, 0); for (const s of [0, 1, 2, 5, 8, 7, 3]) d.hold(s); eq('a sector skipped', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); for (const s of [0, 1, 2, 5, 8, 7, 8, 7, 6, 3]) d.hold(s); eq('turned back', d.p().traveller, 0);
    d = driver(); d.join(2999, 0); for (const s of RING) d.hold(s); eq('2,999 mass', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); d.hold(RING[0]); d.hold(RING[1], 557000); for (const s of RING.slice(2)) d.hold(s); eq('600 s', d.p().traveller, 1);
    d = driver(); d.join(3000, 0); d.hold(RING[0]); d.hold(RING[1], 558000); for (const s of RING.slice(2)) d.hold(s); eq('601 s', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 4)) d.hold(s); d.frame({ skip: true }); for (const s of RING.slice(4)) d.hold(s); eq('a gap ends the circuit', d.p().traveller, 0);
    // R20-1 (revision 2): a stall the accounting settled complete continues the circuit; a hold in progress restarts there.
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 4)) d.hold(s); d.stall(2500); for (const s of RING.slice(4, 6)) d.hold(s); d.stall(400); for (const s of RING.slice(6)) d.hold(s); eq('R20-1 the circuit across two settled stalls', d.p().traveller, 1);
    d = driver(); d.join(); for (const s of ALL.slice(0, 8)) d.hold(s); d.go(8); d.wait(3000); d.stall(2500); d.wait(4000); eq('R20-1 the stalled time never counts toward a hold', d.p().explorer, 0); d.wait(1000); eq('R20-1 the hold restarted at the late update', d.p().explorer, 1);
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 4)) d.hold(s); d.stall(600, false); for (const s of RING.slice(4)) d.hold(s); eq('R20-1 an incomplete settlement ends the circuit', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 4)) d.hold(s); d.boundary('combat-settled', { complete: true }); d.frame({ newStream: true, cont: false }); for (const s of RING.slice(4)) d.hold(s); eq('R20-1 an incomplete update right after a settled stall ends the circuit', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 4)) d.hold(s); d.stall(); d.frame({ incomplete: [{ family: 'observe.own-cells', reason: 'missing' }] }); for (const s of RING.slice(4)) d.hold(s); eq('R20-1 an incomplete observation after a stall ends the circuit', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 4)) d.hold(s); d.boundary('gap'); d.frame({ newStream: true }); for (const s of RING.slice(4)) d.hold(s); eq('R20-1 a gap the accounting did not settle ends the circuit', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); d.hold(RING[0]); d.hold(RING[1], 540000); d.stall(18000); for (const s of RING.slice(2)) d.hold(s); eq('R20-1 the ten minutes run through a stall (601 s)', d.p().traveller, 0);
    d = driver(); d.join(3000, 0); d.hold(RING[0]); d.hold(RING[1], 540000); d.stall(17000); for (const s of RING.slice(2)) d.hold(s); eq('R20-1 600 s with a 17 s settled stall', d.p().traveller, 1);
    // Slot 5: circuit, then the centre, 15,000 enemy with 1,000 in six sectors, then a fresh top three.
    function master(d: ReturnType<typeof driver>, { centreFirst = false, sectors = 6, total = 15000, rank = 3, listed = 10 }: { centreFirst?: boolean; sectors?: number; total?: number; rank?: number; listed?: number } = {}) {
        d.join(3000, 0);
        if (centreFirst) d.hold(4);
        for (let i = 0; i < sectors; i++) d.captureIn(i, i === 0 ? total - 1000 * (sectors - 1) : 1000);
        for (const s of RING) d.hold(s);
        if (!centreFirst) d.hold(4);
        return d.frame({ rank, listed });
    }
    d = driver(); eq('Master of the Map mask', master(d) & 16, 16);
    d = driver(); master(d, { centreFirst: true }); eq('centre before the circuit', d.p().master, 0);
    d = driver(); master(d, { sectors: 5, total: 16000 }); eq('five sectors', d.p().master, 0);
    d = driver(); master(d, { total: 14999 }); eq('14,999 enemy', d.p().master, 0);
    d = driver(); master(d, { rank: 4 }); eq('rank four', d.p().master, 0); d.frame({ rank: 1 }); eq('then rank one', d.p().master, 1);
    d = driver(); master(d, { listed: 9 }); eq('nine listed', d.p().master, 0);
    // Reload and faults.
    d = driver(); d.join(); d.captureIn(0); d.captureIn(8); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored corner', d.p().patrolA, 1); eq('restored corner D', d.p().patrolD, 1);
    { const md = day.create({ ...cp, revision: 1 }).checkpoint(); eq('R20-1 an r1 checkpoint is migrated as it is', md.revision === 3 && (md.data as Progress).patrolA === 1 && (md.data as Progress).patrolD === 1, true); }
    let rejected = 0;
    for (const bad of [{ ...cp.data as Progress, patrolA: 4 }, { ...cp.data as Progress, x: 1 }, { ...cp.data as Progress, master: 0.5 }, []]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    let faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { delete x.observed!.source; } }); } catch (e) { faulted = true; } eq('missing source faults', faulted, true);
    faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { x.observed!.source!.border = { minX: 5, minY: 0, maxX: 5, maxY: 10 }; } }); } catch (e) { faulted = true; } eq('empty border faults', faulted, true);
    faulted = false; d = driver(); d.join(); try { d.frame({ mutate: x => { x.observed!.ownCells![0].x = NaN; } }); } catch (e) { faulted = true; } eq('invalid own cell faults', faulted, true);
    // C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit).join(' ');
    d = driver(); d.join(); for (const s of [0, 1, 2]) d.hold(s);
    eq('C05 slot 1: the sectors held this life', rows(d, 1), 'explorer=0/1:count explorer-held=3/9:count');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'explorer,hunter,master,patrolA,patrolB,patrolC,patrolD,traveller');
    d.frame({ skip: true }); eq('C05 slot 1: a gap of the same life keeps them (as the rule does)', rows(d, 1), 'explorer=0/1:count explorer-held=3/9:count');
    d.join(); eq('C05 slot 1: a new life restarts them', rows(d, 1), 'explorer=0/1:count explorer-held=0/9:count');
    d = driver(); d.join(); for (const s of ALL) d.hold(s); eq('C05 slot 1 completed: only its durable row', rows(d, 1), 'explorer=1/1!:count');
    eq('C05 slot 2 counts at each capture: no attempt row', rows(d, 2), 'patrol-nw=0/3:count patrol-ne=0/3:count patrol-sw=0/3:count patrol-se=0/3:count');
    d = driver(); d.join(); d.captureIn(0, 1000); d.captureIn(1, 999); d.captureIn(2, 1500);
    eq('C05 slot 3: the sectors with 1,000 enemy mass this life', rows(d, 3), 'hunter=0/1:count hunter-sectors=2/9:count');
    d.join(); eq('C05 slot 3: a new life restarts them', rows(d, 3), 'hunter=0/1:count hunter-sectors=0/9:count');
    d = driver(); d.join(); for (const s of ALL) d.captureIn(s, 1000); eq('C05 slot 3 completed: only its durable row', rows(d, 3), 'hunter=1/1!:count');
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 3)) d.hold(s);
    eq('C05 slot 4: the outer sectors of the circuit and its time', rows(d, 4), 'traveller=0/1:count traveller-sectors=3/8:count traveller-time=18/600:seconds');
    d.frame({ skip: true }); eq('C05 slot 4: a gap ends the circuit and its rows', rows(d, 4), 'traveller=0/1:count traveller-sectors=0/8:count traveller-time=0/600:seconds');
    d = driver(); d.join(3000, 0); for (const s of RING.slice(0, 3)) d.hold(s); d.stall(2500);
    eq('C05 slot 4: a settled stall keeps the circuit, its time runs through the stall', rows(d, 4), 'traveller=0/1:count traveller-sectors=3/8:count traveller-time=20/600:seconds');
    d.setCells([{ id: 'small', x: centre(0)[0], y: centre(0)[1], mass: 2999 }]); d.frame();
    eq('C05 slot 4: below 3,000 mass the circuit ends', rows(d, 4), 'traveller=0/1:count traveller-sectors=0/8:count traveller-time=0/600:seconds');
    d = driver(); d.join(3000, 0); for (const s of RING) d.hold(s); eq('C05 slot 4 completed: only its durable row', rows(d, 4), 'traveller=1/1!:count');
    d = driver(); d.join(3000, 0); d.captureIn(0, 5000); d.captureIn(1, 1000); for (const s of RING) d.hold(s);
    eq('C05 slot 5 after the circuit: one phase, the enemy mass and sectors of this life', rows(d, 5), 'master=0/1:count master-phase=1/2:count master-enemy=6000/15000:mass master-sectors=2/6:count');
    d.hold(4); eq('C05 slot 5: then the centre', rows(d, 5), 'master=0/1:count master-phase=2/2:count master-enemy=6000/15000:mass master-sectors=2/6:count');
    d.join(); eq('C05 slot 5: a new life restarts them', rows(d, 5), 'master=0/1:count master-phase=0/2:count master-enemy=0/15000:mass master-sectors=0/6:count');
    d = driver(); master(d); eq('C05 slot 5 completed: only its durable row', rows(d, 5), 'master=1/1!:count');
    // C05: a revision 2 checkpoint is migrated as it is; revision 2 refuses a revision 3 checkpoint.
    { const md = day.create({ ...cp, revision: 2 }).checkpoint(); eq('C05 a revision 2 checkpoint is migrated as it is', md.revision === 3 && JSON.stringify(md.data) === JSON.stringify(cp.data), true); }
    const r2day = await sdk.loadDay('01-20', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; } eq('C05 revision 2 refuses a revision 3 checkpoint', refused, true);
    console.log('Territorial Control (01-20 r3): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
