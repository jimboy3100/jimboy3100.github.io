/* January 8 r2 package tests (#223 reachability R8-1): node LMexpress/challenges/days/01-08/r2/tests.js
 * Revision 2: the observed spawn belongs to the life token (a gap, a claim lapse or a machine boundary inside the
 * life keeps it; the eject count still restarts). Revision 1 tests (every rule but that one unchanged):
 * Synthetic committed evidence through the real SDK core and the generated day.js (and the Legend Mod
 * adapter's descriptors for negotiation): Party-local only, every slot below, at and above its
 * threshold, relay claims as context (never as proof), duplicate, older and unknown evidence, gaps,
 * resets, deaths, reloads and the ledger. Not a capture certification (INVENTORY.md D15). */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly survival: number; readonly feeding: number; readonly captures: number; readonly captureMass: number; readonly crown: number; readonly top: number };
interface FrameOptions {
    readonly spawn?: boolean; readonly mass?: number; readonly count?: number; readonly ejects?: number; readonly captures?: readonly number[];
    readonly rank?: number | null; readonly population?: number; readonly fresh?: boolean; readonly epoch?: number; readonly dt?: number; readonly interval?: number;
    readonly token?: boolean; readonly claims?: number; readonly membership?: TrophyPartyView['membership']; readonly mode?: string; readonly units?: number;
    readonly foreignInput?: boolean; readonly ownUnit?: boolean; readonly missing?: boolean; readonly state?: TrophyLocalUnit['state'];
}
/* a fixture of this test: a canonical frame's fields with its time */
type Fixture = TrophyKitFixture & { readonly at: number };
interface Recorder {
    readonly out: Fixture[]; life: string;
    spawn(o?: FrameOptions): Recorder;
    frame(o?: FrameOptions): Recorder;
}

(async () => {
    const k = await kit.load(__dirname, 'January 8 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'with the Party-local descriptor in its mode', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: true },
        { label: 'in FFA', descriptor: A.descriptor, mode: A.mode, ok: false },
        { label: 'in Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: false },
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: false }
    ]);

    /* a fixture recorder: frames one second apart unless dt says otherwise */
    let clock = 0, lifeN = 0;
    function recorder() {
        const out: Fixture[] = [];
        const r: Recorder = {
            out, life: 'life' + lifeN,
            spawn(o = {}) { lifeN++; r.life = 'life' + lifeN; return r.frame({ ...o, spawn: true }); },
            frame({ spawn = false, mass = 2000, count = 1, ejects = 0, captures = [], rank = null, population = 10, fresh = true, epoch = 1, dt = 1000, interval,
                token = true, claims = 1, membership, mode = ':party', units = 1, foreignInput = false, ownUnit = false, missing = false, state = 'alive' } = {}) {
                clock += dt;
                const local = r.life;
                const inputs: TrophyInputIntent[] = Array.from({ length: ejects }, (_, i) => ({ action: 'eject', life: local, t: clock - i }));
                if (foreignInput) inputs.push({ action: 'eject', life: 'otherlife', t: clock });
                const consumption: TrophyConsumption[] = captures.map(mass => ({ kind: 'eat', target: 'cell', mass }));
                if (ownUnit) consumption.push({ kind: 'eat', target: 'ownUnit', mass: 50 });
                out.push({ life: local, at: clock, spawnConfirmed: spawn, ownedLives: units === 1 ? [local] : [local, 'otherlife'],
                    world: { mass, count, intervalMs: interval === undefined ? (spawn ? 0 : Math.min(dt, 1000)) : interval },
                    rank: { rank, owner: rank === null ? null : local, fresh, population, epoch },
                    consumption,
                    observed: { incomplete: missing ? [{ family: 'observe.party', reason: 'missing' }] : [],
                        units: Array.from({ length: units }, (_, i) => ({ life: i ? 'otherlife' : local, earning: !i, state, input: !i, cells: count, mass })),
                        party: { mode, token, relayClaims: claims, membership: membership || (claims ? 'claimed' : 'unknown') }, inputs,
                        source: { revision: 1, game: 'agario', protocol: 'p1.c1', mode, cellsMax: 16, features: ['virus', 'split', 'merge'], border: null } } });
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
    const one = (build: (r: Recorder) => unknown) => { const r = recorder(); build(r); return data(feed(machine(), r.out)); };
    const hold = (x: Recorder, secs: number, o: FrameOptions = {}) => { for (let i = 0; i < secs; i++) x.frame(o); return x; };

    /* slot 1: five credited minutes at 1,000 mass or more */
    let r = recorder(); r.spawn(); hold(r, 299);
    let m = feed(machine(), r.out);
    k.eq('slot 1 below: 299 seconds', [data(m).survival, won(m, 1)], [0, false]);
    r.out.length = 0; r.frame(); feed(m, r.out);
    k.eq('slot 1 at: 300 seconds', won(m, 1), true);
    r.out.length = 0; hold(r, 5); feed(m, r.out);
    k.eq('slot 1 above: stays one', data(m).survival, 1);
    k.eq('slot 1: dropping below 1,000 mass restarts the five minutes', one(x => { x.spawn(); hold(x, 200); x.frame({ mass: 999 }); hold(x, 200); }).survival, 0);

    /* relay claims are context: required, never proof */
    for (const [label, o] of [['no relay claim (membership unknown)', { claims: 0 }], ['a claim without membership "claimed"', { membership: 'unknown' }], ['no party token', { token: false }],
        ['an FFA source mode', { mode: ':ffa' }], ['a second local life (Multibox)', { units: 2 }], ['an input of another life', { foreignInput: true }],
        ['an eaten own-unit cell', { ownUnit: true }], ['a missing family', { missing: true }]] as [string, FrameOptions][]) {
        k.eq('no context with ' + label + ': the hold restarts', one(x => { x.spawn(); hold(x, 150); x.frame(o); hold(x, 160); }).survival, 0);
    }
    k.eq('a frame without the party family gives no credit (unknown evidence resets)', (() => {
        const x = recorder(); x.spawn(); hold(x, 301);
        const fs = kit.frames(x.out, seq + 1); seq += fs.length;
        const mm = machine(); fs.forEach((f, i) => mm.acceptMask(i === 150 ? { ...f, observed: { ...f.observed, party: undefined } } as unknown as TrophyDayFrame : f));
        return data(mm).survival;
    })(), 0);

    /* slot 2: 50 eject requests in each of three separately observed lives */
    const feeder = (x: Recorder, o: FrameOptions = {}) => { x.spawn({ mass: 500 }); for (let i = 0; i < 5; i++) x.frame({ mass: 500, ejects: 10, ...o }); return x; };
    r = recorder(); feeder(r); feeder(r);
    m = feed(machine(), r.out);
    k.eq('slot 2 below: two lives', [data(m).feeding, won(m, 2)], [2, false]);
    r.out.length = 0; feeder(r); feed(m, r.out);
    k.eq('slot 2 at: the third life', won(m, 2), true);
    r.out.length = 0; feeder(r); feed(m, r.out);
    k.eq('slot 2 above: saturated at three', data(m).feeding, 3);
    k.eq('slot 2: one life counts once', one(x => { feeder(x); for (let i = 0; i < 5; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 1);
    k.eq('slot 2: 49 requests are short', one(x => { x.spawn({ mass: 500 }); for (let i = 0; i < 7; i++) x.frame({ mass: 500, ejects: 7 }); }).feeding, 0);
    k.eq('slot 2: below 300 mass restarts the count', one(x => { x.spawn({ mass: 500 }); for (let i = 0; i < 3; i++) x.frame({ mass: 500, ejects: 10 }); x.frame({ mass: 299 }); for (let i = 0; i < 2; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 0);
    k.eq('slot 2: a life joined without an observed spawn does not count', one(x => { lifeN++; x.life = 'life' + lifeN; for (let i = 0; i < 6; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 0);
    /* R8-1: a break inside a life observed from its spawn */
    k.eq('slot 2 (R8-1): 50 requests after a gap (3-second frame) in a life observed from its spawn count', one(x => { x.spawn({ mass: 500 }); x.frame({ mass: 500, dt: 3000 }); for (let i = 0; i < 5; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 1);
    k.eq('slot 2 (R8-1): 49 requests after the gap are short', one(x => { x.spawn({ mass: 500 }); x.frame({ mass: 500, dt: 3000 }); for (let i = 0; i < 7; i++) x.frame({ mass: 500, ejects: 7 }); }).feeding, 0);
    k.eq('slot 2 (R8-1): a relay claim lapse keeps the spawn, the count restarts (30 + 10 are short, then 50 count; the first frame after the lapse starts the count)', (() => {
        const x = recorder(); x.spawn({ mass: 500 }); for (let i = 0; i < 3; i++) x.frame({ mass: 500, ejects: 10 }); x.frame({ mass: 500, claims: 0 });
        for (let i = 0; i < 2; i++) x.frame({ mass: 500, ejects: 10 });
        const mm = feed(machine(), x.out), short = data(mm).feeding;
        x.out.length = 0; for (let i = 0; i < 4; i++) x.frame({ mass: 500, ejects: 10 }); feed(mm, x.out);
        return [short, data(mm).feeding];
    })(), [0, 1]);
    k.eq('slot 2 (R8-1): a machine boundary (stall) inside the life keeps the spawn', (() => {
        const x = recorder(); x.spawn({ mass: 500 }); x.frame({ mass: 500 }); const mm = feed(machine(), x.out); mm.resetContinuity();
        x.out.length = 0; for (let i = 0; i < 6; i++) x.frame({ mass: 500, ejects: 10 }); feed(mm, x.out); return data(mm).feeding;
    })(), 1);
    k.eq('slot 2 (R8-1): a spawn frame without context gives the life no spawn', one(x => { x.spawn({ mass: 500, claims: 0 }); for (let i = 0; i < 6; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 0);
    k.eq('slot 2 (R8-1): one life still counts once across breaks', one(x => { feeder(x); x.frame({ mass: 500, dt: 3000 }); for (let i = 0; i < 5; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 1);

    /* slot 3: 20 captured player cells of at least 100 mass, 5,000 mass in all */
    r = recorder(); r.spawn(); r.frame({ captures: [...Array(19).fill(300), 99] });
    m = feed(machine(), r.out);
    k.eq('slot 3 below: 19 cells (a 99-mass cell does not count)', [data(m).captures, won(m, 3)], [19, false]);
    r.out.length = 0; r.frame({ captures: [100] }); feed(m, r.out);
    k.eq('slot 3 at: the 20th cell and 5,800 mass', won(m, 3), true);
    k.eq('slot 3: 20 cells of 4,000 mass in all are short', (() => { const d = one(x => x.spawn().frame({ captures: Array(20).fill(200) })); return [d.captures, d.captureMass]; })(), [20, 4000]);
    k.eq('slot 3 above: saturated', (() => { const d = one(x => x.spawn().frame({ captures: Array(40).fill(1000) })); return [d.captures, d.captureMass]; })(), [20, 5000]);

    /* slot 4: first place on a board of 5+, then 50 eject requests within five minutes */
    const crown = (x: Recorder, ejects: number, o: FrameOptions = {}) => { x.spawn().frame({ rank: 2, ...o }).frame({ rank: 1, ...o }); for (let i = 0; i < ejects / 10; i++) x.frame({ rank: 1, ejects: 10, ...o }); return x; };
    k.eq('slot 4 below: 40 requests after reaching first place', one(x => crown(x, 40)).crown, 0);
    r = recorder(); crown(r, 50); m = feed(machine(), r.out);
    k.eq('slot 4 at: 50 requests', won(m, 4), true);
    k.eq('slot 4: a board of 4 players gives no first place (B2-5)', one(x => crown(x, 60, { population: 4 })).crown, 0);
    k.eq('slot 4: a stale board gives no first place', one(x => crown(x, 60, { fresh: false })).crown, 0);
    k.eq('slot 4: after five minutes it is too late', one(x => { x.spawn().frame({ rank: 2 }).frame({ rank: 1 }); hold(x, 300, { rank: 1 }); for (let i = 0; i < 6; i++) x.frame({ rank: 1, ejects: 10 }); }).crown, 0);
    k.eq('slot 4: below 300 mass ends it', one(x => { x.spawn().frame({ rank: 2 }).frame({ rank: 1 }); x.frame({ rank: 1, ejects: 30 }); x.frame({ rank: 1, mass: 299 }); x.frame({ rank: 1, ejects: 30 }); }).crown, 0);

    /* slot 5: top three on a board of 5+ at 5,000 mass for three minutes */
    const top = (x: Recorder, secs: number, o: FrameOptions = {}) => { x.spawn({ mass: 6000, rank: 3, epoch: 4, ...o }); hold(x, secs, { mass: 6000, rank: 3, epoch: 4, ...o }); return x; };
    r = recorder(); top(r, 179); m = feed(machine(), r.out);
    k.eq('slot 5 below: 179 seconds', [data(m).top, won(m, 5)], [0, false]);
    r.out.length = 0; hold(r, 1, { mass: 6000, rank: 3, epoch: 4 }); feed(m, r.out);
    k.eq('slot 5 at: 180 seconds', won(m, 5), true);
    k.eq('slot 5: the candidate\'s 3,000 mass for one minute is no longer enough (B2-5)', one(x => top(x, 120, { mass: 3000 })).top, 0);
    k.eq('slot 5: 4,999 mass is short', one(x => top(x, 200, { mass: 4999 })).top, 0);
    k.eq('slot 5: fourth place is not top three', one(x => top(x, 200, { rank: 4 })).top, 0);
    k.eq('slot 5: a board of 4 players does not count', one(x => top(x, 200, { population: 4 })).top, 0);
    k.eq('slot 5: a new board epoch restarts the hold', one(x => { top(x, 100); hold(x, 100, { mass: 6000, rank: 3, epoch: 5 }); }).top, 0);

    k.throws('malformed evidence faults the evaluator', () => { const x = recorder(); x.spawn(); feed(machine(), kit.frames(x.out, 1).map(f => ({ ...f, world: { ...f.world!, mass: -1 } }))); });

    /* canonical message rules, interruptions, reload */
    const survive = () => { const x = recorder(); x.spawn(); hold(x, 300); return x.out; };
    kit.wrapper(k, s0 => kit.frames((() => { const x = recorder(); feeder(x); return x.out; })(), s0));
    kit.interruptions(k, s0 => kit.frames(survive(), s0), 150, n => data(n).survival === 1);
    r = recorder(); feeder(r); m = feed(machine(), r.out);
    k.eq('a reload keeps durable progress', data(machine(m.checkpoint())).feeding, 1);

    /* the SDK runtime and ledger in the Party-local mode: all five slots, a reload in between, then a replay */
    const a = recorder(); feeder(a); feeder(a); feeder(a); a.spawn(); hold(a, 300, { captures: [] }); a.frame({ captures: Array(20).fill(300) });
    const b = recorder(); crown(b, 50); top(b, 180);
    const res = await kit.ledger(k, A.partyLocalMode, [a.out, b.out, a.out.concat(b.out)]);
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
