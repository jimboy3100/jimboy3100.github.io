/* January 5 r1 package tests (#223 B2): node LMexpress/challenges/days/01-05/r1/tests.js
 * Synthetic committed evidence through the real SDK core and the generated day.js (and the Legend Mod
 * adapter's descriptors for negotiation): every slot below, at and above its threshold, what "solo"
 * means (one local unit, no known party, no fed mass; never a proven absence of allies), duplicate,
 * older and unknown evidence, gaps, resets, deaths, reloads and the ledger. Not a capture
 * certification (INVENTORY.md D15). The driver follows the candidate's tests.js. */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly wolf: number; readonly outnumbered: number; readonly revenge: number; readonly army: number; readonly king: number };
interface FrameOptions {
    readonly mass?: number; readonly count?: number; readonly spawn?: boolean; readonly combat?: readonly TrophyCombatEat[]; readonly rank?: number | null;
    readonly outside?: boolean; readonly epoch?: number; readonly units?: number; readonly token?: boolean; readonly claims?: number;
    readonly membership?: TrophyPartyView['membership']; readonly assisted?: boolean; readonly ownUnit?: boolean; readonly unknownLoss?: boolean;
    readonly dt?: number; readonly missing?: boolean; readonly fresh?: boolean; readonly listed?: number; readonly population?: number;
}
/* a fixture of this test: a canonical frame's fields with its time */
type Fixture = TrophyKitFixture & { readonly at: number };
interface Recorder {
    readonly out: Fixture[]; life: string;
    spawn(o?: FrameOptions): Recorder;
    eat(mass: number, kind?: TrophyCombatEat['kind'], target?: string): TrophyCombatEat;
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
    let clock = 0, lifeN = 0, id = 0;
    function recorder() {
        const out: Fixture[] = [];
        const r: Recorder = {
            out, life: '',
            spawn(o = {}) { lifeN++; r.life = 'life' + lifeN; return r.frame({ ...o, spawn: true }); },
            eat(mass, kind = 'enemy', target) {
                const n = 'cell' + (++id), loss = kind === 'loss';
                return { kind, mass, victim: loss ? n : target || n, eater: loss ? target || 'enemy' + id : 'own' + lifeN,
                    victimOwner: loss ? r.life : 'remote' + id, eaterOwner: loss ? 'remote' + id : r.life };
            },
            frame({ mass = 5000, count = 1, spawn = false, combat = [], rank = null, outside = false, epoch = 1, units = 1, token = false, claims = 0, membership,
                assisted = false, ownUnit = false, unknownLoss = false, dt = 1000, missing = false, fresh = true, listed = 10, population = 10 } = {}) {
                clock += dt;
                const local = r.life, consumption: TrophyConsumption[] = [];
                if (assisted) consumption.push({ kind: 'eat', target: 'ejected', mass: 12 });
                if (ownUnit) consumption.push({ kind: 'eat', target: 'ownUnit', mass: 40 });
                if (unknownLoss) consumption.push({ kind: 'loss', by: 'unknown', mass: 40 });
                out.push({ life: local, at: clock, spawnConfirmed: spawn, ownedLives: units === 1 ? [local] : [local, 'otherlife'],
                    world: { mass, count, intervalMs: spawn ? 0 : Math.min(dt, 1000) },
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
    const feed = (m: TrophyDayMachine, list: readonly Fixture[]) => { for (const f of kit.frames(list, seq + 1)) { seq = f.seq; m.acceptMask(f); } return m; };
    const data = (m: TrophyDayMachine) => m.checkpoint().data as Progress;
    const won = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).every(x => x.done);
    /* the five winning patterns */
    const wolf = (r: Recorder, o: FrameOptions = {}) => r.spawn({ mass: 300, ...o }).frame({ mass: 5000, combat: [r.eat(3000)], ...o });
    const outnumbered = (r: Recorder, o: FrameOptions = {}) => r.frame({ combat: Array.from({ length: 10 }, () => r.eat(500)), ...o });
    const revenge = (r: Recorder, o: FrameOptions = {}) => { const t = 'attacker' + (++id); return r.frame({ mass: 10000 }).frame({ mass: 5500, combat: [r.eat(4500, 'loss', t)], ...o }).frame({ mass: 10000, combat: [r.eat(4500, 'enemy', t)] }); };
    const army = (r: Recorder) => r.frame({ count: 8 }).frame({ count: 8, combat: [r.eat(10000)] });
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
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 5000, combat: [r.eat(3000)] }).frame({ mass: 6000, combat: [r.eat(3000)] });
    k.eq('slot 1: one life counts once', data(feed(machine(), r.out)).wolf, 1);
    r = recorder(); r.spawn({ mass: 301 }).frame({ mass: 5000, combat: [r.eat(3000)] });
    k.eq('slot 1: a life starting above 300 mass does not count', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 4999, combat: [r.eat(3000)] });
    k.eq('slot 1: 4,999 mass is short', data(feed(machine(), r.out)).wolf, 0);
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 5000, combat: [r.eat(2999)] });
    k.eq('slot 1: 2,999 enemy mass is short', data(feed(machine(), r.out)).wolf, 0);

    /* what solo means: one local unit and no known party; an unknown absence of allies is not required */
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 5000, combat: [r.eat(3000)], membership: 'unknown' });
    k.eq('solo: one local unit, no party token, no relay claim and unknown membership qualifies (absence of allies is never asserted)', data(feed(machine(), r.out)).wolf, 1);
    for (const [label, o] of [['a second local unit (Multibox)', { units: 2 }], ['a party token', { token: true }], ['a relay-listed party member', { claims: 1 }],
        ['consumed ejected mass', { assisted: true }], ['eaten own-unit mass', { ownUnit: true }], ['an unknown loss', { unknownLoss: true }], ['an incomplete family', { missing: true }]] as [string, FrameOptions][]) {
        r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 500, ...o }).frame({ mass: 5000, combat: [r.eat(3000)] });
        k.eq('not solo: ' + label + ' ends the life attempt', data(feed(machine(), r.out)).wolf, 0);
    }
    r = recorder(); r.spawn({ mass: 300 }).frame({ mass: 500, dt: 3000 }).frame({ mass: 5000, combat: [r.eat(3000)] });
    k.eq('a gap of more than 2 s inside the life ends the whole-life attempt', data(feed(machine(), r.out)).wolf, 0);

    /* slot 2: five clean sequences */
    r = recorder(); r.spawn(); for (let i = 0; i < 4; i++) outnumbered(r);
    m = feed(machine(), r.out);
    k.eq('slot 2 below: four sequences', [data(m).outnumbered, won(m, 2)], [4, false]);
    r = recorder(); r.life = 'life' + lifeN; outnumbered(r); feed(m, r.out);
    k.eq('slot 2 at: the fifth', won(m, 2), true);
    r = recorder(); r.spawn(); r.frame({ combat: [...Array.from({ length: 10 }, () => r.eat(500)), r.eat(100, 'loss')] });
    k.eq('slot 2: a hostile loss in the window spoils it', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 9 }, () => r.eat(600)) });
    k.eq('slot 2: nine cells are short', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 10 }, () => r.eat(499)) });
    k.eq('slot 2: 4,990 mass is short', data(feed(machine(), r.out)).outnumbered, 0);
    r = recorder(); r.spawn(); r.frame({ combat: Array.from({ length: 9 }, () => r.eat(500)) }); for (let i = 0; i < 91; i++) r.frame(); r.frame({ combat: [r.eat(500)] });
    k.eq('slot 2: the 90-second window expires', data(feed(machine(), r.out)).outnumbered, 0);

    /* slot 3: three exact counterattacks */
    r = recorder(); r.spawn({ mass: 10000 }); revenge(r); revenge(r);
    m = feed(machine(), r.out);
    k.eq('slot 3 below: two counterattacks', [data(m).revenge, won(m, 3)], [2, false]);
    r = recorder(); r.life = 'life' + lifeN; revenge(r); feed(m, r.out);
    k.eq('slot 3 at: the third', won(m, 3), true);
    r = recorder(); r.life = 'life' + lifeN; revenge(r); feed(m, r.out);
    k.eq('slot 3 above: saturated', data(m).revenge, 3);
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
    r = recorder(); r.spawn({ count: 7 }).frame({ count: 8, combat: [r.eat(10000)] });
    k.eq('slot 4: crossing to eight cells in the capture update does not count', data(feed(machine(), r.out)).army, 0);
    r = recorder(); r.spawn({ count: 8 }).frame({ count: 8, combat: [r.eat(6000)] }).frame({ count: 7 }).frame({ count: 8, combat: [r.eat(6000)] });
    k.eq('slot 4: dropping below eight cells resets the sequence', data(feed(machine(), r.out)).army, 0);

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

    /* the SDK runtime and ledger in agario.ffa: all five patterns, a page reload in between, then a replay */
    const a = recorder(); wolf(a); wolf(a); wolf(a); a.spawn(); for (let i = 0; i < 5; i++) outnumbered(a);
    const b = recorder(); b.spawn({ mass: 10000 }); revenge(b); revenge(b); revenge(b); b.spawn({ count: 8 }); army(b); army(b); army(b); king(b, 300);
    const res = await kit.ledger(k, 'agario.ffa', [a.out, b.out, a.out.concat(b.out)]);
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
