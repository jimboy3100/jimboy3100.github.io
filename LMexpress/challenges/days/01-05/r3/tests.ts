/* January 5 r3 package tests (#238 DC-C05: the running attempts are shown after the durable rows, never stored; the
 * checks marked C05, the migration of a revision 2 checkpoint and its refusal by revision 2). Revision 2's checks
 * (#223 reachability R5-1): node LMexpress/challenges/days/01-05/r3/tests.js
 * Synthetic committed evidence through the real SDK core and the generated day.js (and the Legend Mod
 * adapter's descriptors for negotiation): every slot below, at and above its revision 2 threshold, what
 * "solo" means (one local unit, no known party, no own-unit mass; eaten ejected mass is taken off the goals'
 * mass; never a proven absence of allies), a stall settled complete against an unsettled gap, duplicate,
 * older and unknown evidence, gaps, resets, deaths, reloads and the ledger. Not a capture
 * certification (INVENTORY.md D15). The driver follows the candidate's tests.js. */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly wolf: number; readonly outnumbered: number; readonly revenge: number; readonly army: number; readonly king: number };
interface FrameOptions {
    readonly mass?: number; readonly count?: number; readonly spawn?: boolean; readonly combat?: readonly TrophyCombatEat[]; readonly rank?: number | null;
    readonly outside?: boolean; readonly epoch?: number; readonly units?: number; readonly token?: boolean; readonly claims?: number;
    readonly membership?: TrophyPartyView['membership']; readonly assisted?: boolean | number; readonly ownUnit?: boolean; readonly unknownLoss?: boolean;
    readonly dt?: number; readonly missing?: boolean; readonly fresh?: boolean; readonly listed?: number; readonly population?: number;
    readonly interval?: number; readonly continuity?: boolean;
}
/* a fixture of this test: a canonical frame's fields with its time */
type Fixture = TrophyKitFixture & { readonly at: number };
/* a boundary entry of the recorder: becomes a canonical boundary message (messages below) */
interface BoundaryEntry { readonly boundary: 'combat-settled' | 'gap'; readonly complete?: boolean; readonly life: string; readonly stream: string; readonly at: number }
type Entry = (Fixture & { readonly boundary?: undefined; readonly complete?: undefined }) | BoundaryEntry;
interface Recorder {
    readonly out: Entry[]; life: string; stream: string;
    spawn(o?: FrameOptions): Recorder;
    eat(mass: number, kind?: TrophyCombatEat['kind'], target?: string): TrophyCombatEat;
    stall(o?: FrameOptions, complete?: boolean): Recorder;
    gap(o?: FrameOptions): Recorder;
    frame(o?: FrameOptions): Recorder;
}

(async () => {
    const k = await kit.load(__dirname, 'January 5 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'in Legend Mod FFA', descriptor: A.descriptor, mode: A.mode, ok: true },
        { label: 'in Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: false },
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: false },
        { label: 'with the Party-local descriptor (static match since adapter 7-party-local; the collector selects that descriptor only for a day requiring source.agario.party-local, so this day is never tracked in Party)', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: true }
    ]);
    k.eq('rank.fresh is required at revision 2 (the outside-the-top-ten marker)', day.requiredCapabilities.find(c => c.id === 'rank.fresh')!.minimumRevision, 2);

    /* a fixture recorder: one life at a time, frames one second apart unless dt says otherwise */
    let clock = 0, lifeN = 0, id = 0, streamN = 0;
    function recorder() {
        const out: Entry[] = [];
        const r: Recorder = {
            out, life: '', stream: 'stream',
            /* R5-1: the accounting settles the segment (complete or not), then the late update arrives on a new
             * stream with no interval (the core's stall); o are that update's fields */
            stall(o = {}, complete = true) {
                out.push({ boundary: 'combat-settled', complete, life: r.life, stream: r.stream, at: clock });
                r.stream = 'stream' + (++streamN);
                return r.frame({ dt: 600, interval: 0, fresh: false, ...o });
            },
            /* an unsettled break: a gap boundary, then the next update on a new stream */
            gap(o = {}) {
                out.push({ boundary: 'gap', life: r.life, stream: r.stream, at: clock });
                r.stream = 'stream' + (++streamN);
                return r.frame({ dt: 600, interval: 0, ...o });
            },
            spawn(o = {}) { lifeN++; r.life = 'life' + lifeN; return r.frame({ ...o, spawn: true }); },
            eat(mass, kind = 'enemy', target) {
                const n = 'cell' + (++id), loss = kind === 'loss';
                return { kind, mass, victim: loss ? n : target || n, eater: loss ? target || 'enemy' + id : 'own' + lifeN,
                    victimOwner: loss ? r.life : 'remote' + id, eaterOwner: loss ? 'remote' + id : r.life };
            },
            frame({ mass = 5000, count = 1, spawn = false, combat = [], rank = null, outside = false, epoch = 1, units = 1, token = false, claims = 0, membership,
                assisted = false, ownUnit = false, unknownLoss = false, dt = 1000, interval, missing = false, fresh = true, listed = 10, population = 10, continuity = true } = {}) {
                clock += dt;
                const local = r.life, consumption: TrophyConsumption[] = [];
                if (assisted) consumption.push({ kind: 'eat', target: 'ejected', mass: assisted === true ? 12 : assisted });
                if (ownUnit) consumption.push({ kind: 'eat', target: 'ownUnit', mass: 40 });
                if (unknownLoss) consumption.push({ kind: 'loss', by: 'unknown', mass: 40 });
                out.push({ life: local, stream: r.stream, at: clock, spawnConfirmed: spawn, continuity, ownedLives: units === 1 ? [local] : [local, 'otherlife'],
                    world: { mass, count, intervalMs: interval !== undefined ? interval : spawn ? 0 : Math.min(dt, 1000) },
                    rank: { rank, owner: rank === null ? null : local, fresh, population, epoch, listed, outside },
                    combat, consumption,
                    observed: { incomplete: missing ? [{ family: 'observe.units', reason: 'missing' }] : [],
                        units: Array.from({ length: units }, (_, i) => ({ life: i ? 'otherlife' : local, earning: !i, state: 'alive', input: !i, cells: count, mass })),
                        party: { mode: 'agario.ffa', token, relayClaims: claims, membership: membership || (claims ? 'claimed' : 'unknown') } } });
                return r;
            }
        };
        return r;
    }
    let seq = 0;
    const machine = (cp: TrophyGroupCheckpoint | null = null) => day.create(cp);
    /* frames through the kit; a boundary entry becomes a canonical boundary message with the next sequence number */
    const messages = (list: readonly Entry[]) => {
        const out: TrophyDayMessage[] = [];
        for (const x of list) {
            if (x.boundary) {
                seq++;
                out.push({ kind: 'boundary', version: 1, stream: x.stream, life: x.life, localLife: x.life, ownedLives: [x.life], seq, at: x.at,
                    reason: x.boundary, ...(x.complete === undefined ? {} : { complete: x.complete }) });
            } else { const [f] = kit.frames([x], seq + 1); seq = f.seq; out.push(f); }
        }
        return out;
    };
    const feed = (m: TrophyDayMachine, list: readonly Entry[]) => { for (const f of messages(list)) m.acceptMask(f); return m; };
    const data = (m: TrophyDayMachine) => m.checkpoint().data as Progress;
    const won = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).every(x => x.done);
    /* the five winning patterns */
    const wolf = (r: Recorder, o: FrameOptions = {}) => r.spawn({ mass: 300, ...o }).frame({ mass: 3000, combat: [r.eat(1000)], ...o });
    const outnumbered = (r: Recorder, o: FrameOptions = {}) => r.frame({ combat: Array.from({ length: 8 }, () => r.eat(375)), ...o });
    const revenge = (r: Recorder, o: FrameOptions = {}) => { const t = 'attacker' + (++id); return r.frame({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', t)], ...o }).frame({ mass: 10000, combat: [r.eat(4500, 'enemy', t)] }); };
    const army = (r: Recorder) => r.frame({ count: 8 }).frame({ count: 8, combat: [r.eat(5000)] });
    const king = (r: Recorder, secs = 300, o: FrameOptions = {}) => {
        r.spawn({ mass: 300, outside: true }).frame({ mass: 30000, rank: 1, epoch: 2, combat: [r.eat(30000)] });
        for (let i = 0; i < secs; i++) r.frame({ mass: 30000, rank: 1, epoch: 2, ...o });
        return r;
    };

    /* slot 1: three single-unit lives */
    let r = recorder(); wolf(r); wolf(r);
    let m = feed(machine(), r.out);
    k.eq('slot 1 below: two qualifying lives', [data(m).wolf, won(m, 1)], [2, false]);
    r = recorder(); wolf(r); feed(m, r.out);
    k.eq('slot 1 at: the third', won(m, 1), true);
    r = recorder(); wolf(r); feed(m, r.out);
    k.eq('slot 1 above: saturated', data(m).wolf, 3);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 3000, combat: [r.eat(1000)] }).frame({ mass: 6000, combat: [r.eat(3000)] });
    k.eq('slot 1: one life counts once', data(feed(machine(), r.out)).wolf, 1);
    r = recorder(); r.spawn({ mass: 301 }).frame({ mass: 3000, combat: [r.eat(1000)] });
    k.eq('slot 1: a life starting above 300 mass does not count', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 2999, combat: [r.eat(1000)] });
    k.eq('slot 1: 2,999 mass is short', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 3000, combat: [r.eat(999)] });
    k.eq('slot 1: 999 enemy mass is short', data(feed(machine(), r.out)).wolf, 0);

    /* what solo means: one local unit and no known party; an unknown absence of allies is not required */
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 3000, combat: [r.eat(1000)], membership: 'unknown' });
    k.eq('solo: one local unit, no party token, no relay claim and unknown membership qualifies (absence of allies is never asserted)', data(feed(machine(), r.out)).wolf, 1);
    for (const [label, o] of [['a second local unit (Multibox)', { units: 2 }], ['a party token', { token: true }], ['a relay-listed party member', { claims: 1 }],
        ['eaten own-unit mass', { ownUnit: true }], ['an unknown loss', { unknownLoss: true }], ['an incomplete family', { missing: true }]] as [string, FrameOptions][]) {
        r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 500, ...o }).frame({ mass: 3000, combat: [r.eat(1000)] });
        k.eq('not solo: ' + label + ' ends the life attempt', data(feed(machine(), r.out)).wolf, 0);
    }
    /* R5-1: eaten ejected mass no longer ends the life; it is taken off the mass the goals read */
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 500, assisted: 200 }).frame({ mass: 3199, combat: [r.eat(1000)] });
    k.eq('R5-1: 200 eaten ejected mass is taken off the life mass (3,199 - 200 is short)', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 500, assisted: 200 }).frame({ mass: 3200, combat: [r.eat(1000)] });
    k.eq('R5-1: eaten ejected mass does not end the solo life (3,200 - 200 reaches 3,000)', data(feed(machine(), r.out)).wolf, 1);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 500, dt: 3000 }).frame({ mass: 3000, combat: [r.eat(1000)] });
    k.eq('a gap of more than 2 s inside the life ends the whole-life attempt', data(feed(machine(), r.out)).wolf, 0);
    /* R5-1: a stall the accounting settled complete continues the life; an unsettled gap ends it */
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 1500, combat: [r.eat(500)] }).stall({ mass: 1500, dt: 3500 }).frame({ mass: 3000, combat: [r.eat(500)] });
    k.eq('R5-1: a settled stall (3.5 s) keeps the life and its enemy mass', data(feed(machine(), r.out)).wolf, 1);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 1500, combat: [r.eat(500)] }).stall({ mass: 1500 }, false).frame({ mass: 3000, combat: [r.eat(500)] });
    k.eq('R5-1: a stall settled incomplete ends the life', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 1500, combat: [r.eat(500)] }).gap({ mass: 1500 }).frame({ mass: 3000, combat: [r.eat(500)] });
    k.eq('R5-1: an unsettled gap ends the life', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 1500, combat: [r.eat(500)] }).stall({ mass: 1500, continuity: false }).frame({ mass: 1500 }).frame({ mass: 3000, combat: [r.eat(500)] });
    k.eq('R5-1: an incomplete update right after a settled stall ends the life', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 1500, combat: [r.eat(500)] }).stall({ mass: 1500, ownUnit: true }).frame({ mass: 3000, combat: [r.eat(500)] });
    k.eq('R5-1: own-unit mass right after a settled stall ends the life', data(feed(machine(), r.out)).wolf, 0);

    /* slot 2: three clean sequences of eight cells and 3,000 mass */
    r = recorder(); r.spawn(); for (let i = 0; i < 2; i++) outnumbered(r);
    m = feed(machine(), r.out);
    k.eq('slot 2 below: two sequences', [data(m).outnumbered, won(m, 2)], [2, false]);
    r = recorder(); r.life = 'life' + lifeN; outnumbered(r); feed(m, r.out);
    k.eq('slot 2 at: the third', won(m, 2), true);
    r = recorder(); r.spawn(); r.frame({ combat: [...Array.from({ length: 8 }, () => r.eat(375)), r.eat(100, 'loss')] });
    k.eq('slot 2: a hostile loss in the window spoils it', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 7 }, () => r.eat(600)) });
    k.eq('slot 2: seven cells are short', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: [...Array.from({ length: 7 }, () => r.eat(375)), r.eat(374)] });
    k.eq('slot 2: 2,999 mass is short', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 7 }, () => r.eat(500)) }); for (let i = 0; i < 91; i++) r.frame(); r.frame({ combat: [r.eat(500)] });
    k.eq('slot 2: the 90-second window expires', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 4 }, () => r.eat(375)) }).stall().frame({ combat: Array.from({ length: 4 }, () => r.eat(375)) });
    k.eq('R5-1: a sequence goes on across a settled stall', data(feed(machine(), r.out)).outnumbered, 1);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 4 }, () => r.eat(375)) }).gap().frame({ combat: Array.from({ length: 4 }, () => r.eat(375)) });
    k.eq('R5-1: an unsettled gap ends the sequence', data(feed(machine(), r.out)).outnumbered, 0);

    /* slot 3: three exact counterattacks */
    r = recorder(); r.spawn({ mass: 10000 }); revenge(r);
    m = feed(machine(), r.out);
    k.eq('slot 3 below: one counterattack', [data(m).revenge, won(m, 3)], [1, false]);
    r = recorder(); r.life = 'life' + lifeN; revenge(r); feed(m, r.out);
    k.eq('slot 3 at: the second', won(m, 3), true);
    r = recorder(); r.life = 'life' + lifeN; revenge(r); revenge(r); feed(m, r.out);
    k.eq('slot 3 above: counted up to the revision 1 cap', data(m).revenge, 3);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).stall({ mass: 5500 }).frame({ mass: 10000, combat: [r.eat(4500, 'enemy', 'attacker')] });
    k.eq('R5-1: a counterattack across a settled stall', data(feed(machine(), r.out)).revenge, 1);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).gap({ mass: 5500 }).frame({ mass: 10000, combat: [r.eat(4500, 'enemy', 'attacker')] });
    k.eq('R5-1: an unsettled gap ends the counterattack', data(feed(machine(), r.out)).revenge, 0);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).frame({ mass: 6000, assisted: 500 }).frame({ mass: 10000, combat: [r.eat(4000, 'enemy', 'attacker')] });
    k.eq('R5-1: ejected mass eaten after the loss does not count toward the recovery', data(feed(machine(), r.out)).revenge, 0);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).frame({ mass: 6000, assisted: 500 }).frame({ mass: 10500, combat: [r.eat(4500, 'enemy', 'attacker')] });
    k.eq('R5-1: the recovery without the ejected mass', data(feed(machine(), r.out)).revenge, 1);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).frame({ mass: 10000, combat: [r.eat(4500, 'enemy', 'different')] });
    k.eq('slot 3: another cell than the attacker does not count (no name or lineage guessing)', data(feed(machine(), r.out)).revenge, 0);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 6500, combat: [r.eat(3500, 'loss', 'attacker')] }).frame({ mass: 10000, combat: [r.eat(3500, 'enemy', 'attacker')] });
    k.eq('slot 3: a 35% loss is below the 40% threshold', data(feed(machine(), r.out)).revenge, 0);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }); for (let i = 0; i < 121; i++) r.frame({ mass: 5500 }); r.frame({ mass: 10000, combat: [r.eat(4500, 'enemy', 'attacker')] });
    k.eq('slot 3: after 120 seconds it is too late', data(feed(machine(), r.out)).revenge, 0);
    r = recorder(); r.spawn({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).frame({ mass: 9000, combat: [r.eat(3500, 'enemy', 'attacker')] });
    k.eq('slot 3: the capture without recovering the previous mass is short', data(feed(machine(), r.out)).revenge, 0);

    /* slot 4: three 10,000 sequences on eight cells */
    r = recorder(); r.spawn({ count: 8 }); army(r); army(r);
    m = feed(machine(), r.out);
    k.eq('slot 4 below: two sequences', [data(m).army, won(m, 4)], [2, false]);
    r = recorder(); r.life = 'life' + lifeN; army(r); feed(m, r.out);
    k.eq('slot 4 at: the third', won(m, 4), true);
    r = recorder(); r.spawn({ count: 7 }).frame({ count: 8, combat: [r.eat(5000)] });
    k.eq('slot 4: crossing to eight cells in the capture update does not count', data(feed(machine(), r.out)).army, 0);
    r = recorder(); r.spawn({ count: 8 }).frame({ count: 8, combat: [r.eat(3000)] }).frame({ count: 7 }).frame({ count: 8, combat: [r.eat(3000)] });
    k.eq('slot 4: dropping below eight cells resets the sequence', data(feed(machine(), r.out)).army, 0);
    r = recorder(); r.spawn({ count: 8 }).frame({ count: 8, combat: [r.eat(4999)] });
    k.eq('slot 4: 4,999 enemy mass is short', data(feed(machine(), r.out)).army, 0);
    r = recorder(); r.spawn({ count: 8 }).frame({ count: 8, combat: [r.eat(2500)] }).stall({ count: 8 }).frame({ count: 8, combat: [r.eat(2500)] });
    k.eq('R5-1: a sequence goes on across a settled stall', data(feed(machine(), r.out)).army, 1);
    r = recorder(); r.spawn({ count: 8 }).frame({ count: 8, combat: [r.eat(2500)] }).gap({ count: 8 }).frame({ count: 8, combat: [r.eat(2500)] });
    k.eq('R5-1: an unsettled gap ends the sequence', data(feed(machine(), r.out)).army, 0);

    /* slot 5: one life climbing to first and holding it for five credited minutes */
    r = recorder(); king(r, 299);
    m = feed(machine(), r.out);
    k.eq('slot 5 below: 299 seconds at first place', [data(m).king, won(m, 5)], [0, false]);
    r = recorder(); king(r, 300); feed(m, r.out);
    k.eq('slot 5 at: 300 seconds in one life', [data(m).king, won(m, 5)], [1, true]);
    r = recorder(); r.spawn({ mass: 300, outside: false }).frame({ mass: 30000, rank: 1, epoch: 2, combat: [r.eat(30000)] }); for (let i = 0; i < 301; i++) r.frame({ mass: 30000, rank: 1, epoch: 2 });
    k.eq('slot 5: an unknown start position (not confirmed outside the top ten) does not count', data(feed(machine(), r.out)).king, 0);
    r = recorder(); king(r, 150); r.frame({ mass: 30000, rank: 2, epoch: 3 }); for (let i = 0; i < 160; i++) r.frame({ mass: 30000, rank: 1, epoch: 4 });
    k.eq('slot 5: losing first place resets the hold', data(feed(machine(), r.out)).king, 0);
    r = recorder(); king(r, 301, { listed: 9, population: 9 });
    k.eq('slot 5: a leaderboard of nine rows does not count', data(feed(machine(), r.out)).king, 0);
    r = recorder(); king(r, 301, { fresh: false });
    k.eq('slot 5: a stale leaderboard does not count', data(feed(machine(), r.out)).king, 0);
    r = recorder(); r.spawn({ mass: 300, outside: true }).frame({ mass: 30000, rank: 1, epoch: 2, combat: [r.eat(29999)] }); for (let i = 0; i < 301; i++) r.frame({ mass: 30000, rank: 1, epoch: 2 });
    k.eq('slot 5: 29,999 enemy mass in the life is short', data(feed(machine(), r.out)).king, 0);
    r = recorder(); r.spawn({ mass: 300, outside: true }).frame({ mass: 30000, rank: 1, epoch: 2, combat: [r.eat(30000)] }).frame({ mass: 30000, rank: 1, epoch: 2, assisted: 10001 });
    for (let i = 0; i < 301; i++) r.frame({ mass: 30000, rank: 1, epoch: 2 });
    k.eq('R5-1: first place under 20,000 without the eaten ejected mass does not count', data(feed(machine(), r.out)).king, 0);
    /* R5-1: a settled stall keeps the hold; the stalled time and the rank-blind wait after it are not credited */
    const kingStall = (o: FrameOptions, complete = true, after = 150) => {
        const x = recorder(); king(x, 150); x.stall({ mass: 30000, rank: null, epoch: 2, ...o }, complete);
        for (let i = 0; i < 3; i++) x.frame({ mass: 30000, rank: null, epoch: 2, fresh: false });
        for (let i = 0; i < after; i++) x.frame({ mass: 30000, rank: 1, epoch: 3 });
        return data(feed(machine(), x.out)).king;
    };
    k.eq('R5-1: 150 + 149 credited seconds across a settled stall are short (stall and blind wait not credited)', kingStall({}, true, 150), 0);
    k.eq('R5-1: 150 + 150 credited seconds across a settled stall', kingStall({}, true, 151), 1);
    k.eq('R5-1: a stall settled incomplete ends the hold', kingStall({}, false, 200), 0);
    r = recorder(); king(r, 150); r.gap({ mass: 30000, rank: null, epoch: 2, fresh: false }); for (let i = 0; i < 200; i++) r.frame({ mass: 30000, rank: 1, epoch: 3 });
    k.eq('R5-1: an unsettled gap ends the hold', data(feed(machine(), r.out)).king, 0);
    r = recorder(); king(r, 150); r.stall({ mass: 30000, rank: null, epoch: 2 }); r.frame({ mass: 30000, rank: 2, epoch: 3 }); for (let i = 0; i < 200; i++) r.frame({ mass: 30000, rank: 1, epoch: 4 });
    k.eq('R5-1: a fresh rank other than first after a stall ends the hold', data(feed(machine(), r.out)).king, 0);
    r = recorder(); king(r, 150); r.stall({ mass: 30000, rank: 1, epoch: 2, fresh: true, dt: 1000, interval: 1000 }); for (let i = 0; i < 149; i++) r.frame({ mass: 30000, rank: 1, epoch: 2 });
    k.eq('R5-1: an interval reported across a stall is never credited', data(feed(machine(), r.out)).king, 0);

    k.throws('unknown evidence: a frame without the units family faults the evaluator (the SDK then restarts it from its last checkpoint)', () => {
        const x = recorder(); x.spawn();
        const [f] = kit.frames(x.out, 1);
        machine().acceptMask({ ...f, observed: { incomplete: [], party: f.observed!.party! } });
    });
    k.throws('malformed evidence faults the evaluator', () => {
        const x = recorder(); x.spawn();
        const [f] = kit.frames(x.out, 1);
        machine().acceptMask({ ...f, world: { ...f.world!, count: 17 } });
    });

    /* canonical message rules, interruptions, reload */
    const lifeFixture = () => { const x = recorder(); x.spawn({ mass: 300 }).frame({ mass: 2000, combat: [x.eat(1500)] }).frame({ mass: 5000, combat: [x.eat(1500)] }); return x.out; };
    kit.wrapper(k, s0 => kit.frames(lifeFixture(), s0));
    kit.interruptions(k, s0 => kit.frames(lifeFixture(), s0), 2, n => data(n).wolf === 1);
    r = recorder(); wolf(r); m = feed(machine(), r.out);
    k.eq('a reload keeps durable progress', data(machine(m.checkpoint())).wolf, 1);
    k.eq('R5-1: a revision 1 checkpoint is migrated as it is (same keys and caps)', data(machine({ version: 1, date: '01-05', revision: 1, schema: 2, data: { wolf: 3, outnumbered: 5, revenge: 3, army: 3, king: 1 } })).outnumbered, 5);

    /* C05 (revision 3): the running attempts after the durable row (display only, never stored or a stage) */
    const show = (x: TrophyObjective) => x.id + '=' + x.current + '/' + x.target + (x.done ? '!' : '') + ':' + x.unit;
    const att = (x: TrophyDayMachine, s: TrophySlot) => x.progress(s).slice(1).map(show).join(' ');
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 1500, combat: [r.eat(500)] }); m = feed(machine(), r.out);
    k.eq('C05 slot 1 during a life: the durable row, then the enemy mass and the mass of this life', m.progress(1).map(show).join(' '), 'wolf=0/3:count wolf-enemy=500/1000:mass wolf-mass=1500/3000:mass');
    k.eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(data(m)), ['wolf', 'outnumbered', 'revenge', 'army', 'king']);
    r = recorder(); r.life = 'life' + lifeN; r.frame({ mass: 1700, assisted: 200 }); feed(m, r.out);
    k.eq('C05 slot 1: eaten ejected mass is left out', att(m, 1), 'wolf-enemy=500/1000:mass wolf-mass=1500/3000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.stall({ mass: 1700 }); feed(m, r.out);
    k.eq('C05 slot 1: a settled stall keeps the life', att(m, 1), 'wolf-enemy=500/1000:mass wolf-mass=1500/3000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.gap({ mass: 1700 }); feed(m, r.out);
    k.eq('C05 slot 1: an unsettled gap ends it', att(m, 1), 'wolf-enemy=0/1000:mass wolf-mass=0/3000:mass');
    r = recorder(); r.spawn({ mass: 301 }).frame({ mass: 1500, combat: [r.eat(500)] });
    k.eq('C05 slot 1: a life starting above 300 shows 0', att(feed(machine(), r.out), 1), 'wolf-enemy=0/1000:mass wolf-mass=0/3000:mass');
    r = recorder(); wolf(r); wolf(r); wolf(r);
    k.eq('C05 a completed slot shows only its durable row', feed(machine(), r.out).progress(1).map(show), ['wolf=3/3!:count']);
    r = recorder(); r.spawn().frame({ combat: Array.from({ length: 4 }, () => r.eat(375)) }); m = feed(machine(), r.out);
    k.eq('C05 slot 2: the running sequence', att(m, 2), 'sequence-cells=4/8:count sequence-mass=1500/3000:mass');
    r = recorder(); r.life = 'life' + lifeN; for (let i = 0; i < 91; i++) r.frame(); feed(m, r.out);
    k.eq('C05 slot 2: captures over 90 s old are not shown', att(m, 2), 'sequence-cells=0/8:count sequence-mass=0/3000:mass');
    r = recorder(); r.spawn().frame({ combat: Array.from({ length: 4 }, () => r.eat(375)) }).gap();
    k.eq('C05 slot 2: an unsettled gap ends it', att(feed(machine(), r.out), 2), 'sequence-cells=0/8:count sequence-mass=0/3000:mass');
    r = recorder(); r.spawn({ mass: 10000 }); m = feed(machine(), r.out);
    k.eq('C05 slot 3: no rows while no counterattack runs', att(m, 3), '');
    r = recorder(); r.life = 'life' + lifeN; r.frame({ mass: 5500, combat: [r.eat(4500, 'loss', 'attacker')] }).frame({ mass: 6000, assisted: 500 }); feed(m, r.out);
    k.eq('C05 slot 3: after the loss', att(m, 3), 'revenge-caught=0/1:count revenge-mass=5500/10000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.frame({ mass: 9000, combat: [r.eat(3000, 'enemy', 'attacker')] }); feed(m, r.out);
    k.eq('C05 slot 3: the attacker eaten back, mass short', att(m, 3), 'revenge-caught=1/1:count revenge-mass=8500/10000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.gap({ mass: 9000 }); feed(m, r.out);
    k.eq('C05 slot 3: an unsettled gap ends it', att(m, 3), '');
    r = recorder(); r.spawn({ count: 8 }).frame({ count: 8, combat: [r.eat(2500)] }); m = feed(machine(), r.out);
    k.eq('C05 slot 4: the running sequence', att(m, 4), 'army-mass=2500/5000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.frame({ count: 7 }); feed(m, r.out);
    k.eq('C05 slot 4: below eight cells it restarts', att(m, 4), 'army-mass=0/5000:mass');
    r = recorder(); king(r, 100); m = feed(machine(), r.out);
    k.eq('C05 slot 5: outside first, the hold and the enemy mass', att(m, 5), 'king-outside=1/1:count king-hold=100/300:seconds king-enemy=30000/30000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.frame({ mass: 30000, rank: 2, epoch: 3 }); feed(m, r.out);
    k.eq('C05 slot 5: losing first place restarts the hold', att(m, 5), 'king-outside=1/1:count king-hold=0/300:seconds king-enemy=30000/30000:mass');
    r = recorder(); r.life = 'life' + lifeN; r.gap({ mass: 30000, rank: 1, epoch: 4 }); feed(m, r.out);
    k.eq('C05 slot 5: an unsettled gap ends the life attempt', att(m, 5), 'king-outside=0/1:count king-hold=0/300:seconds king-enemy=0/30000:mass');
    const cp5: TrophyGroupCheckpoint = { version: 1, date: '01-05', revision: 2, schema: 2, data: { wolf: 2, outnumbered: 1, revenge: 0, army: 3, king: 0 } };
    k.eq('C05 a revision 2 checkpoint is migrated as it is', data(machine(cp5)), cp5.data);
    const fs5 = require('node:fs') as typeof import('node:fs'), path5 = require('node:path') as typeof import('node:path');
    const r2day = await k.C.loadDay('01-05', 2, async () => { (new Function('DailyTrophies', fs5.readFileSync(path5.join(__dirname, '../r2/day.js'), 'utf8')) as (C: TrophySdkGlobal) => void)(k.C); });
    k.throws('C05 revision 2 refuses a revision 3 checkpoint', () => r2day.create(machine().checkpoint()));
    /* the SDK runtime and ledger in agario.ffa: all five patterns, a page reload in between, then a replay */
    const a = recorder(); wolf(a); wolf(a); wolf(a); a.spawn(); for (let i = 0; i < 3; i++) outnumbered(a);
    const b = recorder(); b.spawn({ mass: 10000 }); revenge(b); revenge(b); b.spawn({ count: 8 }); army(b); army(b); army(b); king(b, 300);
    const res = await kit.ledger(k, 'agario.ffa', [a.out, b.out, a.out.concat(b.out)]);
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
