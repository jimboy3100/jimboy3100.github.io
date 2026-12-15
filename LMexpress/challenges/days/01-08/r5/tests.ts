/* January 8 r5 package tests (#238 DC-C05): node LMexpress/challenges/days/01-08/r5/tests.js
 * Revision 5: the running attempts are shown after the durable rows, never stored (the checks marked C05, the migration
 * of a revision 4 checkpoint and its refusal by revision 4); the revision 4 checks unchanged.
 * Revision 4: the update after a settled stall (its interval longer than its at difference by the stalled update's
 * handling time) and equal-time updates (a burst of queued updates within the clock resolution) continue the attempts;
 * the credit is the smaller of interval and at difference; the checks are marked R-BURST (the r3 checks unchanged).
 * Revision 3: a stall that combat.accounting settled complete (offered by the Party-local descriptor since
 * 7-party-local) keeps the survival, the eject count, the crown window and the top-three hold (R-STALL with the hole
 * fix); the settled-stall checks are marked R8-2.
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
    readonly gap?: boolean; readonly continuity?: boolean;
}
/* a fixture of this test: a canonical frame's fields with its time */
type Fixture = TrophyKitFixture & { readonly at: number };
/* what the recorder holds: fixtures, the accounting's settlements (canonical boundaries) and holes (unused sequence numbers) */
interface BoundaryEntry { readonly boundary: 'combat-settled'; readonly complete: boolean; readonly life: string; readonly stream: string; readonly at: number; readonly hole?: undefined }
type Entry = (Fixture & { readonly boundary?: undefined; readonly hole?: undefined }) | BoundaryEntry | { readonly hole: true; readonly boundary?: undefined };
interface Recorder {
    readonly out: Entry[]; life: string;
    spawn(o?: FrameOptions): Recorder;
    frame(o?: FrameOptions): Recorder;
    settled(complete?: boolean): Recorder;
    hole(): Recorder;
    stall(ms?: number, o?: FrameOptions, complete?: boolean): Recorder;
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
    let clock = 0, lifeN = 0, streamN = 1;
    function recorder() {
        const out: Entry[] = [];
        const r: Recorder = {
            out, life: 'life' + lifeN,
            spawn(o = {}) { lifeN++; r.life = 'life' + lifeN; return r.frame({ ...o, spawn: true }); },
            frame({ spawn = false, mass = 2000, count = 1, ejects = 0, captures = [], rank = null, population = 10, fresh = true, epoch = 1, dt = 1000, interval,
                token = true, claims = 1, membership, mode = ':party', units = 1, foreignInput = false, ownUnit = false, missing = false, state = 'alive', gap = false, continuity = true } = {}) {
                if (gap) streamN++;
                clock += dt;
                const local = r.life;
                const inputs: TrophyInputIntent[] = Array.from({ length: ejects }, (_, i) => ({ action: 'eject', life: local, t: clock - i }));
                if (foreignInput) inputs.push({ action: 'eject', life: 'otherlife', t: clock });
                const consumption: TrophyConsumption[] = captures.map(mass => ({ kind: 'eat', target: 'cell', mass }));
                if (ownUnit) consumption.push({ kind: 'eat', target: 'ownUnit', mass: 50 });
                out.push({ life: local, at: clock, stream: 's' + streamN, spawnConfirmed: spawn, continuity, ownedLives: units === 1 ? [local] : [local, 'otherlife'], combat: [],
                    world: { mass, count, intervalMs: interval === undefined ? (spawn || gap ? 0 : Math.min(dt, 1000)) : interval },
                    rank: { rank, owner: rank === null ? null : local, fresh, population, epoch },
                    consumption,
                    observed: { incomplete: missing ? [{ family: 'observe.party', reason: 'missing' }] : [],
                        units: Array.from({ length: units }, (_, i) => ({ life: i ? 'otherlife' : local, earning: !i, state, input: !i, cells: count, mass })),
                        party: { mode, token, relayClaims: claims, membership: membership || (claims ? 'claimed' : 'unknown') }, inputs,
                        source: { revision: 1, game: 'agario', protocol: 'p1.c1', mode, cellsMax: 16, features: ['virus', 'split', 'merge'], border: null } } });
                return r;
            },
            /* R8-2: the accounting's settlement of the current stream (complete or not) */
            settled(complete = true) { out.push({ boundary: 'combat-settled', complete, life: r.life, stream: 's' + streamN, at: clock }); return r; },
            /* a sequence number no message used (a message the day never saw) */
            hole() { out.push({ hole: true }); return r; },
            /* R8-2: a stall the accounting settled: the late update comes on a new stream, with no interval and the rank
             * unknown until the new stream's first board */
            stall(ms = 600, o = {}, complete = true) { r.settled(complete); return r.frame({ gap: true, dt: ms, interval: 0, rank: null, fresh: false, ...o }); }
        };
        return r;
    }
    let seq = 0;
    const machine = (cp: TrophyGroupCheckpoint | null = null) => day.create(cp);
    const feed = (m: TrophyDayMachine, list: readonly Entry[]) => {
        for (const x of list) {
            if (x.hole) { seq++; continue; }
            if (x.boundary) { seq++; m.acceptMask({ kind: 'boundary', version: 1, stream: x.stream, life: x.life, localLife: x.life, ownedLives: [x.life], seq, at: x.at, reason: x.boundary, complete: x.complete }); continue; }
            const [f] = kit.frames([x], seq + 1); seq = f.seq; m.acceptMask(f);
        }
        return m;
    };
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
        const fs = kit.frames(x.out as Fixture[], seq + 1); seq += fs.length; // only frames were recorded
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

    /* R8-2: a stall the accounting settled complete keeps the running attempts; the stalled time is never credited */
    k.eq('R8-2 slot 1: a settled stall keeps the survival; the stalled time is not credited (150 + 0 + 149 s)', one(x => { x.spawn(); hold(x, 150); x.stall(800); hold(x, 149); }).survival, 0);
    k.eq('R8-2 slot 1: ... and completes it one second later', one(x => { x.spawn(); hold(x, 150); x.stall(800); hold(x, 150); }).survival, 1);
    k.eq('R8-2 slot 1: an unsettled stall still restarts it', one(x => { x.spawn(); hold(x, 150); x.frame({ gap: true, dt: 800 }); hold(x, 200); }).survival, 0);
    k.eq('R8-2 slot 1: an incomplete settlement restarts it', one(x => { x.spawn(); hold(x, 150); x.stall(800, {}, false); hold(x, 200); }).survival, 0);
    k.eq('R8-2 slot 1 (hole fix): an incomplete update right after the settled boundary restarts it', one(x => { x.spawn(); hold(x, 150); x.settled(); x.frame({ gap: true, dt: 300, interval: 0, continuity: false }); hold(x, 200); }).survival, 0);
    k.eq('R8-2 slot 1 (hole fix): a message the day never saw after the settled boundary restarts it', one(x => { x.spawn(); hold(x, 150); x.settled().hole(); x.frame({ gap: true, dt: 300, interval: 0 }); hold(x, 200); }).survival, 0);
    k.eq('R8-2 slot 1: an update right after the settled boundary with a credited interval is no continuation', one(x => { x.spawn(); hold(x, 150); x.stall(800, { interval: 800 }); hold(x, 200); }).survival, 0);
    k.eq('R8-2 slot 1: a relay claim lapse right after the stall still restarts it', one(x => { x.spawn(); hold(x, 150); x.stall(800, { claims: 0 }); hold(x, 200); }).survival, 0);
    k.eq('R8-2 slot 2: the eject count of the life goes on across a settled stall (30 + 20)', one(x => { x.spawn({ mass: 500 }); for (let i = 0; i < 3; i++) x.frame({ mass: 500, ejects: 10 }); x.stall(600, { mass: 500 }); for (let i = 0; i < 2; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 1);
    k.eq('R8-2 slot 2: ... an unsettled stall restarts it (as R8-1)', one(x => { x.spawn({ mass: 500 }); for (let i = 0; i < 3; i++) x.frame({ mass: 500, ejects: 10 }); x.frame({ gap: true, dt: 600, mass: 500 }); for (let i = 0; i < 2; i++) x.frame({ mass: 500, ejects: 10 }); }).feeding, 0);
    k.eq('R8-2 slot 4: the crown window goes on across a settled stall; requests while the rank is unknown are not counted (30 + 10 unknown + 10 + 10)', one(x => { x.spawn().frame({ rank: 2 }).frame({ rank: 1 }); for (let i = 0; i < 3; i++) x.frame({ rank: 1, ejects: 10 }); x.stall(600, { ejects: 10 }); x.frame({ rank: 1, epoch: 2, ejects: 10 }); x.frame({ rank: 1, epoch: 2, ejects: 10 }); }).crown, 1);
    k.eq('R8-2 slot 4: ... one request short', one(x => { x.spawn().frame({ rank: 2 }).frame({ rank: 1 }); for (let i = 0; i < 3; i++) x.frame({ rank: 1, ejects: 10 }); x.stall(600, { ejects: 10 }); x.frame({ rank: 1, epoch: 2, ejects: 10 }); x.frame({ rank: 1, epoch: 2, ejects: 9 }); }).crown, 0);
    k.eq('R8-2 slot 4: a stale board after the stall wait (fresh, out of the listed rows) ends the window', one(x => { x.spawn().frame({ rank: 2 }).frame({ rank: 1 }); for (let i = 0; i < 3; i++) x.frame({ rank: 1, ejects: 10 }); x.stall(600); x.frame({ rank: null, epoch: 2 }); for (let i = 0; i < 3; i++) x.frame({ rank: 1, epoch: 2, ejects: 10 }); }).crown, 0);
    k.eq('R8-2 slot 4: taking first place on the first board after the stall starts a window', one(x => { x.spawn().frame({ rank: 2 }); x.stall(600); for (let i = 0; i < 6; i++) x.frame({ rank: 1, epoch: 2, ejects: 10 }); }).crown, 1);
    const topStall = (x: Recorder, before: number, after: number, o: FrameOptions = {}) => { top(x, before); x.stall(700, { mass: 6000, ...o }); hold(x, after, { mass: 6000, rank: 3, epoch: 5 }); return x; };
    k.eq('R8-2 slot 5: a settled stall keeps the top-three hold; the stall and the first fresh board are not credited (100 + 79 s)', one(x => topStall(x, 100, 80)).top, 0);
    k.eq('R8-2 slot 5: ... and completes it one second later', one(x => topStall(x, 100, 81)).top, 1);
    k.eq('R8-2 slot 5: the rank unknown for five updates keeps it (no credit)', one(x => { top(x, 100); x.stall(700, { mass: 6000 }); hold(x, 5, { mass: 6000, rank: null, fresh: false }); hold(x, 81, { mass: 6000, rank: 3, epoch: 5 }); }).top, 1);
    k.eq('R8-2 slot 5: under 5,000 mass while the rank is unknown ends it', one(x => topStall(x, 100, 100, { mass: 4999 })).top, 0);
    k.eq('R8-2 slot 5: fourth place on the first board after the stall ends it', one(x => { top(x, 100); x.stall(700, { mass: 6000 }); x.frame({ mass: 6000, rank: 4, epoch: 5 }); hold(x, 100, { mass: 6000, rank: 3, epoch: 6 }); }).top, 0);
    k.eq('R8-2 slot 5: an incomplete settlement ends it', one(x => { top(x, 100); x.stall(700, { mass: 6000 }, false); hold(x, 100, { mass: 6000, rank: 3, epoch: 5 }); }).top, 0);
    /* R-BURST: the collector's real stamps (see day.ts r4): the update after a settled stall has an interval 0.6 ms longer
     * than its at difference; queued updates handled within the clock resolution share a stamp. Revision 3 restarted there */
    k.eq('R-BURST slot 1: the update after a settled stall with an interval 0.6 ms longer than its at difference continues the survival (150 + 0 + 0.4 + 149 s: below)',
        one(x => { x.spawn(); hold(x, 150); x.stall(800); x.frame({ dt: 400, interval: 400.6 }); hold(x, 149); }).survival, 0);
    k.eq('R-BURST slot 1: ... one second more completes it', one(x => { x.spawn(); hold(x, 150); x.stall(800); x.frame({ dt: 400, interval: 400.6 }); hold(x, 150); }).survival, 1);
    k.eq('R-BURST slot 1: after a settled stall a burst of queued updates (the gap\'s stamp, then equal stamps) continues it and credits nothing (150 + 0 + 150 s)',
        one(x => { x.spawn(); hold(x, 150); x.stall(800); x.frame({ dt: 0, interval: 0.6 }); hold(x, 4, { dt: 0, interval: 0 }); hold(x, 150); }).survival, 1);
    k.eq('R-BURST slot 1: ... one second short', one(x => { x.spawn(); hold(x, 150); x.stall(800); x.frame({ dt: 0, interval: 0.6 }); hold(x, 4, { dt: 0, interval: 0 }); hold(x, 149); }).survival, 0);
    k.eq('R-BURST slot 1: equal-time updates without a stall keep the survival', one(x => { x.spawn(); hold(x, 150); hold(x, 5, { dt: 0, interval: 0 }); hold(x, 150); }).survival, 1);
    k.eq('R-BURST slot 1: the credit is the smaller of interval and at difference (150 s, then 300 updates 500 ms apart with 1 s intervals)',
        [one(x => { x.spawn(); hold(x, 150); hold(x, 299, { dt: 500, interval: 1000 }); }).survival, one(x => { x.spawn(); hold(x, 150); hold(x, 300, { dt: 500, interval: 1000 }); }).survival], [0, 1]);
    k.eq('R-BURST slot 1: an interval of 0 with a positive at difference still restarts it', one(x => { x.spawn(); hold(x, 150); x.frame({ interval: 0 }); hold(x, 200); }).survival, 0);
    k.eq('R-BURST slot 1: an at difference over 2 s still restarts it', one(x => { x.spawn(); hold(x, 150); x.frame({ dt: 2001, interval: 1000 }); hold(x, 200); }).survival, 0);
    k.eq('R-BURST slot 5: the update after a settled stall with an interval 0.6 ms longer keeps the top-three hold (100 + 0 + 0 + 80 s)',
        one(x => { top(x, 100); x.stall(700, { mass: 6000 }); x.frame({ mass: 6000, rank: 3, epoch: 5, dt: 400, interval: 400.6 }); hold(x, 80, { mass: 6000, rank: 3, epoch: 5 }); }).top, 1);
    k.eq('R-BURST slot 5: equal-time updates in the hold keep it and credit nothing', [one(x => { top(x, 100); hold(x, 5, { mass: 6000, rank: 3, epoch: 4, dt: 0, interval: 0 }); hold(x, 79, { mass: 6000, rank: 3, epoch: 4 }); }).top,
        one(x => { top(x, 100); hold(x, 5, { mass: 6000, rank: 3, epoch: 4, dt: 0, interval: 0 }); hold(x, 80, { mass: 6000, rank: 3, epoch: 4 }); }).top], [0, 1]);
    k.eq('R-BURST: a revision 3 checkpoint is migrated as it is', data(machine({ version: 1, date: '01-08', revision: 3, schema: 1, data: { survival: 1, feeding: 3, captures: 12, captureMass: 2400, crown: 0, top: 1 } })), { survival: 1, feeding: 3, captures: 12, captureMass: 2400, crown: 0, top: 1 });
    k.eq('R8-2: a revision 2 checkpoint is migrated as it is', data(machine({ version: 1, date: '01-08', revision: 2, schema: 1, data: { survival: 1, feeding: 2, captures: 7, captureMass: 900, crown: 0, top: 0 } })), { survival: 1, feeding: 2, captures: 7, captureMass: 900, crown: 0, top: 0 });
    k.eq('R8-2: a revision 1 checkpoint is migrated as it is', data(machine({ version: 1, date: '01-08', revision: 1, schema: 1, data: { survival: 0, feeding: 1, captures: 20, captureMass: 5000, crown: 1, top: 0 } })), { survival: 0, feeding: 1, captures: 20, captureMass: 5000, crown: 1, top: 0 });

    /* C05 (revision 5): the running attempts after the durable rows (display only, never stored or a stage) */
    const show = (x: TrophyObjective) => x.id + '=' + x.current + '/' + x.target + (x.done ? '!' : '') + ':' + x.unit;
    const att = (x: TrophyDayMachine, s: TrophySlot) => x.progress(s).slice(s === 3 ? 2 : 1).map(show).join(' ');
    r = recorder(); r.spawn(); hold(r, 150); m = feed(machine(), r.out);
    k.eq('C05 slot 1: the durable row, then the running survival', m.progress(1).map(show).join(' '), 'survival=0/1:count survival-now=150/300:seconds');
    k.eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(data(m)), ['survival', 'feeding', 'captures', 'captureMass', 'crown', 'top']);
    r.out.length = 0; r.stall(800); feed(m, r.out);
    k.eq('C05 slot 1: a settled stall keeps it (the stalled time not credited)', att(m, 1), 'survival-now=150/300:seconds');
    r.out.length = 0; r.frame({ mass: 999 }); feed(m, r.out);
    k.eq('C05 slot 1: below 1,000 mass it restarts', att(m, 1), 'survival-now=0/300:seconds');
    r = recorder(); r.spawn(); hold(r, 300); m = feed(machine(), r.out);
    k.eq('C05 a completed slot shows only its durable row', m.progress(1).map(show), ['survival=1/1!:count']);
    r = recorder(); r.spawn({ mass: 500 }); for (let i = 0; i < 3; i++) r.frame({ mass: 500, ejects: 10 }); m = feed(machine(), r.out);
    k.eq('C05 slot 2: the eject requests of this life', att(m, 2), 'feed-life=30/50:count');
    r.out.length = 0; r.frame({ mass: 299 }); feed(m, r.out);
    k.eq('C05 slot 2: below 300 mass it restarts', att(m, 2), 'feed-life=0/50:count');
    r = recorder(); lifeN++; r.life = 'life' + lifeN; for (let i = 0; i < 3; i++) r.frame({ mass: 500, ejects: 10 }); m = feed(machine(), r.out);
    k.eq('C05 slot 2: a joined life (no observed spawn) shows 0', att(m, 2), 'feed-life=0/50:count');
    r = recorder(); feeder(r); r.frame({ mass: 500, ejects: 10 }); m = feed(machine(), r.out);
    k.eq('C05 slot 2: a credited life shows 0', [data(m).feeding, att(m, 2)].join(), '1,feed-life=0/50:count');
    k.eq('C05 slot 3: no attempt row', m.progress(3).length, 2);
    r = recorder(); r.spawn().frame({ rank: 2 }); m = feed(machine(), r.out);
    k.eq('C05 slot 4: no window before first place', att(m, 4), 'crown-requests=0/50:count');
    r.out.length = 0; r.frame({ rank: 1 }); for (let i = 0; i < 3; i++) r.frame({ rank: 1, ejects: 10 }); feed(m, r.out);
    k.eq('C05 slot 4: the requests since taking first place', att(m, 4), 'crown-requests=30/50:count');
    r.out.length = 0; r.frame({ rank: 1, mass: 299 }); feed(m, r.out);
    k.eq('C05 slot 4: below 300 mass the window ends', att(m, 4), 'crown-requests=0/50:count');
    r = recorder(); top(r, 100); m = feed(machine(), r.out);
    k.eq('C05 slot 5: the running top-three hold', att(m, 5), 'top-hold=100/180:seconds');
    r.out.length = 0; r.frame({ mass: 6000, rank: 4, epoch: 4 }); feed(m, r.out);
    k.eq('C05 slot 5: fourth place restarts it', att(m, 5), 'top-hold=0/180:seconds');
    const cp4 = { version: 1 as const, date: '01-08', revision: 4, schema: 1, data: { survival: 1, feeding: 2, captures: 9, captureMass: 1500, crown: 0, top: 0 } };
    k.eq('C05 a revision 4 checkpoint is migrated as it is', data(machine(cp4)), cp4.data);
    const fs8 = require('node:fs') as typeof import('node:fs'), path8 = require('node:path') as typeof import('node:path');
    const r4day = await k.C.loadDay('01-08', 4, async () => { (new Function('DailyTrophies', fs8.readFileSync(path8.join(__dirname, '../r4/day.js'), 'utf8')) as (C: TrophySdkGlobal) => void)(k.C); });
    k.throws('C05 revision 4 refuses a revision 5 checkpoint', () => r4day.create(machine().checkpoint()));
    k.throws('malformed evidence faults the evaluator', () => { const x = recorder(); x.spawn(); feed(machine(), kit.frames(x.out as Fixture[], 1).map(f => ({ ...f, world: { ...f.world!, mass: -1 } }))); });

    /* canonical message rules, interruptions, reload */
    const survive = () => { const x = recorder(); x.spawn(); hold(x, 300); return x.out as Fixture[]; }; // only frames recorded
    kit.wrapper(k, s0 => kit.frames((() => { const x = recorder(); feeder(x); return x.out as Fixture[]; })(), s0)); // only frames recorded
    kit.interruptions(k, s0 => kit.frames(survive(), s0), 150, n => data(n).survival === 1);
    r = recorder(); feeder(r); m = feed(machine(), r.out);
    k.eq('a reload keeps durable progress', data(machine(m.checkpoint())).feeding, 1);

    /* the SDK runtime and ledger in the Party-local mode: all five slots, a reload in between, then a replay */
    const a = recorder(); feeder(a); feeder(a); feeder(a); a.spawn(); hold(a, 300, { captures: [] }); a.frame({ captures: Array(20).fill(300) });
    const b = recorder(); crown(b, 50); top(b, 180);
    const res = await kit.ledger(k, A.partyLocalMode, [a.out as Fixture[], b.out as Fixture[], a.out.concat(b.out) as Fixture[]]); // only frames recorded
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
