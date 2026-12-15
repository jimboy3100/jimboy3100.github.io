/* January 7 r5 package tests (#238 DC-C05): node LMexpress/challenges/days/01-07/r5/tests.js
 * Revision 5: the running attempts are shown after the durable rows, never stored (the checks marked C05, the migration
 * of a revision 4 checkpoint and its refusal by revision 4); the revision 4 checks unchanged.
 * Revision 4: the update after a settled stall (its interval longer than its at difference by the stalled update's
 * handling time) and equal-time updates (a burst of queued updates within the clock resolution) continue the attempts;
 * the credit is the smaller of interval and at difference; the checks are marked R-BURST (the r3 checks unchanged).
 * Revision 3: a stall that combat.accounting settled complete (offered in agario.experimental since adapter 11) keeps
 * the survival and first-place attempts (R-STALL with the hole fix); the settled-stall checks are marked R7-2.
 * Synthetic committed evidence through the real SDK core and the generated day.js (and the Legend Mod
 * adapter's descriptors for negotiation): Experimental only (source.agario.experimental, refused in
 * FFA), every slot below, at and above its revision 2 threshold, the profile and evidence rules, the
 * collection counts per life token across stalls and gaps against the attempts a break still ends,
 * duplicate, older and unknown evidence, gaps, resets, deaths, reloads, the revision 1 and 2 migration and the ledger. Not a capture certification
 * (INVENTORY.md D15). The checks follow the candidate's tests.js (sdk/candidates/01-07-r1). */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly heavy: number; readonly ordinary: number; readonly giant: number; readonly survivalMs: number; readonly king: number };
interface FrameOptions {
    readonly spawn?: boolean; readonly mass?: number; readonly count?: number; readonly events?: readonly TrophyConsumption[]; readonly rank?: number | null;
    readonly fresh?: boolean; readonly population?: number; readonly epoch?: number; readonly mode?: string; readonly game?: string; readonly cellsMax?: number;
    readonly sourceRevision?: number; readonly units?: number; readonly dt?: number; readonly interval?: number; readonly eligible?: boolean;
    readonly continuity?: boolean; readonly gap?: boolean; readonly missing?: boolean; readonly owner?: string | null;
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
    const k = await kit.load(__dirname, 'January 7 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'in Legend Mod Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: true },
        { label: 'in FFA (no source.agario.experimental)', descriptor: A.descriptor, mode: A.mode, ok: false },
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: false },
        { label: 'with the Party-local descriptor', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: false }
    ]);

    /* a fixture recorder: frames one second apart unless dt says otherwise */
    let clock = 0, lifeN = 0, streamN = 1;
    const virus = (mass: number): TrophyConsumption => ({ kind: 'eat', target: 'virus', mass });
    const many = (n: number, mass: number) => Array.from({ length: n }, () => virus(mass));
    function recorder() {
        const out: Entry[] = [];
        const r: Recorder = {
            out, life: 'life' + lifeN,
            spawn(o = {}) { lifeN++; r.life = 'life' + lifeN; return r.frame({ ...o, spawn: true }); },
            frame({ spawn = false, mass = 3000, count = 1, events = [], rank = null, fresh = true, population = rank === null ? 0 : 10, epoch = 1, mode = ':experimental',
                game = 'agario', cellsMax = 16, sourceRevision = 1, units = 1, dt = 1000, interval, eligible = true, continuity = true, gap = false, missing = false, owner } = {}) {
                if (gap) streamN++;
                clock += dt;
                const local = r.life;
                out.push({ life: local, at: clock, stream: 's' + streamN, spawnConfirmed: spawn, eligible, continuity, ownedLives: units === 1 ? [local] : [local, 'otherlife'], combat: [],
                    world: { mass, count, intervalMs: interval === undefined ? (spawn || gap ? 0 : Math.min(dt, 1000)) : interval },
                    rank: { rank, fresh, population, epoch, owner: owner === undefined ? (rank === null ? null : local) : owner },
                    consumption: events,
                    observed: { incomplete: missing ? [{ family: 'observe.source', reason: 'missing' }] : [],
                        source: { revision: sourceRevision, game, protocol: 'p1.c1', mode, cellsMax, features: ['virus', 'split', 'merge'], border: null } } });
                return r;
            },
            /* R7-2: the accounting's settlement of the current stream (complete or not) */
            settled(complete = true) { out.push({ boundary: 'combat-settled', complete, life: r.life, stream: 's' + streamN, at: clock }); return r; },
            /* a sequence number no message used (a message the day never saw) */
            hole() { out.push({ hole: true }); return r; },
            /* R7-2: a stall the accounting settled: the late update comes on a new stream, with no interval and the rank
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

    /* slot 1: 10 heavy spiked cells (above 220) in one life from spawn (R7-1: 25 in revision 1) */
    let r = recorder(); r.spawn().frame({ events: [...many(9, 221), virus(220), virus(201)] });
    let m = feed(machine(), r.out);
    k.eq('slot 1 below: 9 heavy (220 and 201 are not heavy)', [data(m).heavy, won(m, 1)], [9, false]);
    r.out.length = 0; r.frame({ events: [virus(221)] }); feed(m, r.out);
    k.eq('slot 1 at: the 10th', [won(m, 1), m.progress(1)[0].current, m.progress(1)[0].target], [true, 10, 10]);
    r.out.length = 0; r.frame({ events: many(18, 900) }); feed(m, r.out);
    k.eq('slot 1 above: the record keeps counting up to the revision 1 cap of 25 (shown as 10 of 10)', [data(m).heavy, m.progress(1)[0].current], [25, 10]);
    k.eq('slot 1: separate lives never stitch', one(x => x.spawn({ events: many(9, 221) }).spawn({ events: [virus(221)] })).heavy, 9);
    k.eq('slot 1: a life joined without an observed spawn does not count', one(x => { lifeN++; x.life = 'life' + lifeN; x.frame({ events: many(25, 221) }); }).heavy, 0);

    /* slot 2: 30 small spiked cells (1 to 200) */
    r = recorder(); r.spawn().frame({ events: [...many(29, 200), virus(0), virus(201)] });
    m = feed(machine(), r.out);
    k.eq('slot 2 below: 29 small (0 and 201 are not small)', [data(m).ordinary, won(m, 2)], [29, false]);
    r.out.length = 0; r.frame({ events: [virus(1)] }); feed(m, r.out);
    k.eq('slot 2 at: the 30th', won(m, 2), true);
    r.out.length = 0; r.frame({ events: many(5, 100) }); feed(m, r.out);
    k.eq('slot 2 above: saturated at 30', data(m).ordinary, 30);

    /* slot 3: one spiked cell of at least 500 */
    r = recorder(); r.spawn().frame({ events: [{ kind: 'eat', target: 'food', mass: 999 }, { kind: 'eat', target: 'cell', mass: 999 }, virus(499)] });
    m = feed(machine(), r.out);
    k.eq('slot 3 below: 499 (food and player cells never count)', [data(m).giant, won(m, 3)], [499, false]);
    r.out.length = 0; r.frame({ events: [virus(500)] }); feed(m, r.out);
    k.eq('slot 3 at: 500', won(m, 3), true);
    r.out.length = 0; r.frame({ events: [virus(4000)] }); feed(m, r.out);
    k.eq('slot 3 above: the record saturates at 500', data(m).giant, 500);

    /* slot 4: reach 16 cells on an update with a spiked eat, then 120 credited seconds above 75% */
    const chaos = (x: Recorder, secs: number, o: FrameOptions = {}) => { x.frame({ count: 16, events: [virus(300)], mass: 4000 }); for (let i = 0; i < secs; i++) x.frame({ count: 8, mass: 3000, ...o }); return x; };
    r = recorder(); r.spawn(); chaos(r, 119);
    m = feed(machine(), r.out);
    k.eq('slot 4 below: 119 seconds', [data(m).survivalMs, won(m, 4)], [119000, false]);
    r.out.length = 0; r.frame({ mass: 3000 }); feed(m, r.out);
    k.eq('slot 4 at: 120 seconds at 75% of the triggering mass', won(m, 4), true);
    r.out.length = 0; for (let i = 0; i < 5; i++) r.frame({ mass: 3000 }); feed(m, r.out);
    k.eq('slot 4 above: saturated at 120 seconds', data(m).survivalMs, 120000);
    k.eq('slot 4: no spiked eat on the crossing update, no attempt', one(x => { x.spawn().frame({ count: 16, mass: 4000 }); for (let i = 0; i < 121; i++) x.frame({ count: 16, mass: 4000 }); }).survivalMs, 0);
    k.eq('slot 4: already at 16 cells cannot trigger', one(x => { x.spawn({ count: 16 }).frame({ count: 16, events: [virus(300)], mass: 4000 }); for (let i = 0; i < 121; i++) x.frame({ count: 16, mass: 4000 }); }).survivalMs, 0);
    k.eq('slot 4: falling below 75% resets it', one(x => { x.spawn(); chaos(x, 1); x.frame({ mass: 2999 }); for (let i = 0; i < 121; i++) x.frame({ mass: 4000 }); }).survivalMs, 1000);
    k.eq('slot 4: an interval that does not match the elapsed time breaks it', one(x => { x.spawn(); chaos(x, 0); x.frame({ interval: 0, mass: 4000 }); x.frame({ mass: 4000 }); }).survivalMs, 0);
    k.eq('slot 4: a 3-second unobserved gap resets it', one(x => { x.spawn(); chaos(x, 0); x.frame({ dt: 3000, mass: 4000 }); x.frame({ mass: 4000 }); }).survivalMs, 0);

    /* slot 5: fresh first place on a full board for five minutes with five heavy eats in the run */
    const king = (x: Recorder, secs: number, o: FrameOptions = {}, heavy = 5) => { x.frame({ rank: 1, epoch: 2, ...o }); for (let i = 0; i < secs; i++) x.frame({ rank: 1, epoch: 2, events: i === 0 ? many(heavy, 221) : [], ...o }); return x; };
    r = recorder(); r.spawn(); king(r, 299);
    m = feed(machine(), r.out);
    k.eq('slot 5 below: 299 seconds', [data(m).king, won(m, 5)], [0, false]);
    r.out.length = 0; r.frame({ rank: 1, epoch: 2 }); feed(m, r.out);
    k.eq('slot 5 at: 300 seconds with five heavy eats', won(m, 5), true);
    r.out.length = 0; for (let i = 0; i < 5; i++) r.frame({ rank: 1, epoch: 2 }); feed(m, r.out);
    k.eq('slot 5 above: stays one', data(m).king, 1);
    k.eq('slot 5: four heavy eats in the run are short', one(x => king(x.spawn(), 310, {}, 4)).king, 0);
    k.eq('slot 5: a nine-player leaderboard is no full board (B2-4)', one(x => king(x.spawn(), 310, { population: 9 })).king, 0);
    k.eq('slot 5: a ten-player leaderboard is', one(x => king(x.spawn(), 300, { population: 10 })).king, 1);
    k.eq('slot 5: a stale board does not count', one(x => king(x.spawn(), 310, { fresh: false })).king, 0);
    k.eq('slot 5: a first place owned by another life does not count', one(x => king(x.spawn(), 310, { owner: 'remote' })).king, 0);
    k.eq('slot 5: losing first place discards the earlier eats', one(x => { x.spawn(); king(x, 150); x.frame({ rank: 2, epoch: 3 }); for (let i = 0; i < 160; i++) x.frame({ rank: 1, epoch: 4 }); }).king, 0);

    /* Experimental profile and complete evidence only */
    for (const [label, o] of [['an FFA source', { mode: ':ffa' }], ['another game', { game: 'other' }], ['a 32-cell profile', { cellsMax: 32 }],
        ['a second local life (Multibox)', { units: 2 }], ['an incomplete source family', { missing: true }], ['an ineligible frame', { eligible: false }]] as [string, FrameOptions][]) {
        k.eq('no credit with ' + label, one(x => x.spawn({ events: many(30, 500), ...o })), { heavy: 0, ordinary: 0, giant: 0, survivalMs: 0, king: 0 });
    }
    k.eq('an unknown loss in the update gives no credit', one(x => x.spawn({ events: [virus(500), { kind: 'loss', by: 'unknown', mass: 100 }] })).giant, 0);
    k.eq('an unexplained own removal gives no credit', one(x => x.spawn({ events: [virus(500), { kind: 'own.removed', mass: 100 }] })).giant, 0);
    /* R7-1: the collections count per life token; a break of the stream ends no life's count */
    k.eq('R7-1: a stall (a new stream, no interval) keeps the life count', one(x => x.spawn({ events: many(29, 100) }).frame({ gap: true, dt: 600, events: [virus(100)] })).ordinary, 30);
    k.eq('R7-1: a long gap keeps the life count', one(x => x.spawn({ events: many(9, 221) }).frame({ gap: true, dt: 8000 }).frame({ events: [virus(221)] })).heavy, 10);
    k.eq('R7-1: a dropped incomplete update keeps the life count (its eats are not counted)', one(x => x.spawn({ events: many(8, 221) }).frame({ continuity: false, events: [virus(221)] }).frame({ events: [virus(221)] })).heavy, 9);
    k.eq('R7-1: a dropped ineligible update keeps the life count (its eats are not counted)', one(x => x.spawn({ events: many(8, 221) }).frame({ eligible: false, events: [virus(221)] }).frame({ events: [virus(221)] })).heavy, 9);
    k.eq('R7-1: a source revision change keeps the life count', one(x => x.spawn({ events: many(9, 221) }).frame({ sourceRevision: 2, events: [virus(221)] })).heavy, 10);
    for (const [label, o] of [['a second local life (Multibox)', { units: 2 }], ['an incomplete source family', { missing: true }], ['an FFA source', { mode: ':ffa' }],
        ['an unknown loss', { events: [{ kind: 'loss', by: 'unknown', mass: 100 }] }], ['an unexplained own removal', { events: [{ kind: 'own.removed', mass: 100 }] }]] as [string, FrameOptions][]) {
        k.eq('R7-1: ' + label + ' seen in the life ends its count', one(x => x.spawn({ events: many(9, 221) }).frame(o).frame({ events: [virus(221)] })).heavy, 9);
    }
    k.eq('R7-1: a new life after a stall starts a new count', one(x => x.spawn({ events: many(9, 221) }).spawn({ gap: true, events: [virus(221)] })).heavy, 9);
    /* a break the accounting did not settle still ends a survival or first-place attempt */
    k.eq('R7-1: an unsettled stall ends the survival attempt', one(x => { x.spawn(); chaos(x, 60); x.frame({ gap: true, dt: 600, mass: 3000 }); for (let i = 0; i < 70; i++) x.frame({ mass: 3000 }); }).survivalMs, 60000);
    k.eq('R7-1: an unsettled stall ends the first-place run', one(x => { x.spawn(); king(x, 200); x.frame({ gap: true, dt: 600, rank: 1, epoch: 2 }); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 2, events: i === 0 ? many(5, 221) : [] }); }).king, 0);
    /* R7-2: a stall the accounting settled complete keeps the attempts; the stalled time is never credited */
    k.eq('R7-2: a settled stall keeps the survival attempt; the stalled time is not credited (60 + 0 + 59 s)', one(x => { x.spawn(); chaos(x, 60); x.stall(600, { mass: 3000 }); for (let i = 0; i < 59; i++) x.frame({ mass: 3000 }); }).survivalMs, 119000);
    k.eq('R7-2: ... and completes it one second later', one(x => { x.spawn(); chaos(x, 60); x.stall(600, { mass: 3000 }); for (let i = 0; i < 60; i++) x.frame({ mass: 3000 }); }).survivalMs, 120000);
    k.eq('R7-2: three settled stalls of 0.3 to 3 s in one survival attempt', one(x => { x.spawn(); chaos(x, 30); for (const ms of [300, 1500, 3000]) { x.stall(ms, { mass: 3000 }); for (let i = 0; i < 30; i++) x.frame({ mass: 3000 }); } }).survivalMs, 120000);
    k.eq('R7-2: a settled stall keeps the first-place run: the stall and the first fresh board are not credited (200 + 99 s)', one(x => { x.spawn(); king(x, 200); x.stall(600); for (let i = 0; i < 100; i++) x.frame({ rank: 1, epoch: 3 }); }).king, 0);
    k.eq('R7-2: ... and wins it one second later', one(x => { x.spawn(); king(x, 200); x.stall(600); for (let i = 0; i < 101; i++) x.frame({ rank: 1, epoch: 3 }); }).king, 1);
    k.eq('R7-2: the rank unknown for five updates after the stall keeps the run; heavy eats then do not count for it', one(x => { x.spawn(); king(x, 200, {}, 4); x.stall(600, { events: [virus(221)] }); for (let i = 0; i < 4; i++) x.frame({ rank: null, fresh: false, events: [virus(221)] }); for (let i = 0; i < 101; i++) x.frame({ rank: 1, epoch: 3 }); }).king, 0);
    k.eq('R7-2: ... a heavy eat in the run after the fresh board does', one(x => { x.spawn(); king(x, 200, {}, 4); x.stall(600); for (let i = 0; i < 4; i++) x.frame({ rank: null, fresh: false }); for (let i = 0; i < 101; i++) x.frame({ rank: 1, epoch: 3, events: i === 5 ? [virus(221)] : [] }); }).king, 1);
    k.eq('R7-2: a fresh rank 2 on the first board after the stall ends the run', one(x => { x.spawn(); king(x, 200); x.stall(600); x.frame({ rank: 2, epoch: 3 }); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 4 }); }).king, 0);
    k.eq('R7-2: a nine-player board after the stall ends the run', one(x => { x.spawn(); king(x, 200); x.stall(600); x.frame({ rank: 1, epoch: 3, population: 9 }); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 4 }); }).king, 0);
    k.eq('R7-2: falling below 75% right after the stall ends the survival attempt', one(x => { x.spawn(); chaos(x, 60); x.stall(600, { mass: 2999 }); for (let i = 0; i < 70; i++) x.frame({ mass: 4000 }); }).survivalMs, 60000);
    k.eq('R7-2: an incomplete settlement ends the survival attempt', one(x => { x.spawn(); chaos(x, 60); x.stall(600, { mass: 3000 }, false); for (let i = 0; i < 70; i++) x.frame({ mass: 3000 }); }).survivalMs, 60000);
    k.eq('R7-2: an incomplete settlement ends the first-place run', one(x => { x.spawn(); king(x, 200); x.stall(600, {}, false); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 3 }); }).king, 0);
    k.eq('R7-2 (hole fix): an incomplete update right after the settled boundary ends the survival attempt', one(x => { x.spawn(); chaos(x, 60); x.settled(); x.frame({ gap: true, dt: 300, interval: 0, continuity: false, mass: 3000 }); for (let i = 0; i < 70; i++) x.frame({ mass: 3000 }); }).survivalMs, 60000);
    k.eq('R7-2 (hole fix): a message the day never saw after the settled boundary ends the first-place run', one(x => { x.spawn(); king(x, 200); x.settled().hole().frame({ gap: true, dt: 600, interval: 0, rank: null, fresh: false }); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 3 }); }).king, 0);
    k.eq('R7-2: an update right after the settled boundary with a credited interval is no continuation', one(x => { x.spawn(); chaos(x, 60); x.stall(600, { interval: 600, mass: 3000 }); for (let i = 0; i < 70; i++) x.frame({ mass: 3000 }); }).survivalMs, 60000);
    k.eq('R7-2: an unsettled gap after a settled stall still ends the attempt', one(x => { x.spawn(); chaos(x, 30); x.stall(600, { mass: 3000 }); for (let i = 0; i < 30; i++) x.frame({ mass: 3000 }); x.frame({ gap: true, dt: 600, mass: 3000 }); for (let i = 0; i < 70; i++) x.frame({ mass: 3000 }); }).survivalMs, 60000);
    k.eq('R7-2: a settled stall keeps the life count too (as R7-1)', one(x => x.spawn({ events: many(9, 221) }).stall(600, { events: [virus(221)] })).heavy, 10);
    /* R-BURST: the collector's real stamps. The update right after a settled stall carries the gap's stamp (pushed in the
     * commit, after the stalled update was applied), so the next update's interval is longer than its at difference by that
     * handling time (0.6 ms here); queued updates handled within the clock resolution share a stamp (interval and at
     * difference 0). Revision 3 ended both attempts there */
    k.eq('R-BURST: the update after a settled stall with an interval 0.6 ms longer than its at difference continues the survival attempt (60 + 0 + 0.4 + 59 s)',
        one(x => { x.spawn(); chaos(x, 60); x.stall(600, { mass: 3000 }); x.frame({ mass: 3000, dt: 400, interval: 400.6 }); for (let i = 0; i < 59; i++) x.frame({ mass: 3000 }); }).survivalMs, 119400);
    k.eq('R-BURST: ... and the first-place run (200 + 100 s after the unknown rank)',
        one(x => { x.spawn(); king(x, 200); x.stall(600); x.frame({ rank: 1, epoch: 3, dt: 400, interval: 400.6 }); for (let i = 0; i < 100; i++) x.frame({ rank: 1, epoch: 3 }); }).king, 1);
    k.eq('R-BURST: after a settled stall, a burst of queued updates (the gap\'s stamp, then equal stamps) continues the survival attempt and credits nothing of it',
        one(x => { x.spawn(); chaos(x, 60); x.stall(600, { mass: 3000 }); x.frame({ mass: 3000, dt: 0, interval: 0.6 }); for (let i = 0; i < 4; i++) x.frame({ mass: 3000, dt: 0, interval: 0 }); for (let i = 0; i < 59; i++) x.frame({ mass: 3000 }); }).survivalMs, 119000);
    k.eq('R-BURST: equal-time updates inside the first-place run keep it and credit nothing (299 s with a burst of five is not yet five minutes)',
        one(x => { x.spawn(); king(x, 150); for (let i = 0; i < 5; i++) x.frame({ rank: 1, epoch: 2, dt: 0, interval: 0 }); for (let i = 0; i < 149; i++) x.frame({ rank: 1, epoch: 2 }); }).king, 0);
    k.eq('R-BURST: ... one second more wins it', one(x => { x.spawn(); king(x, 150); for (let i = 0; i < 5; i++) x.frame({ rank: 1, epoch: 2, dt: 0, interval: 0 }); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 2 }); }).king, 1);
    k.eq('R-BURST: the credit is the smaller of interval and at difference (60 updates 500 ms apart with 1 s intervals add 30 s)',
        one(x => { x.spawn(); chaos(x, 60); for (let i = 0; i < 60; i++) x.frame({ count: 8, mass: 3000, dt: 500, interval: 1000 }); }).survivalMs, 90000);
    k.eq('R-BURST: an interval of 0 with a positive at difference (the collector restarted its interval) still ends the survival attempt',
        one(x => { x.spawn(); chaos(x, 60); x.frame({ mass: 3000, interval: 0 }); for (let i = 0; i < 70; i++) x.frame({ mass: 3000 }); }).survivalMs, 60000);
    k.eq('R-BURST: an at difference over 1 s still ends the first-place run', one(x => { x.spawn(); king(x, 200); x.frame({ rank: 1, epoch: 2, dt: 1001, interval: 1000 }); for (let i = 0; i < 150; i++) x.frame({ rank: 1, epoch: 2 }); }).king, 0);
    k.eq('two distinct committed updates at the same time both count', one(x => x.spawn({ events: many(24, 221) }).frame({ dt: 0, events: [virus(221)] })).heavy, 25);
    k.throws('unknown evidence: a frame without the source family faults the evaluator', () => {
        const x = recorder(); x.spawn();
        const [f] = kit.frames(x.out as Fixture[], 1); // only frames were recorded
        machine().acceptMask({ ...f, observed: { incomplete: [] } });
    });
    k.throws('a malformed record faults instead of crediting part of the update', () => {
        const x = recorder(); x.spawn({ events: [virus(500), virus(-1)] });
        feed(machine(), x.out);
    });

    /* canonical message rules, interruptions, reload */
    const heavyLife = () => { const x = recorder(); x.spawn(); for (let i = 0; i < 25; i++) x.frame({ events: [virus(221)] }); return x.out as Fixture[]; }; // only frames recorded
    kit.wrapper(k, s0 => kit.frames(heavyLife(), s0));
    const chaosRun = () => { const x = recorder(); x.spawn(); chaos(x, 120); return x.out as Fixture[]; }; // only frames recorded
    kit.interruptions(k, s0 => kit.frames(chaosRun(), s0), 10, n => data(n).survivalMs === 120000);
    k.eq('R-BURST: a revision 3 checkpoint is migrated as it is', data(machine({ version: 1, date: '01-07', revision: 3, schema: 1, data: { heavy: 10, ordinary: 30, giant: 400, survivalMs: 110000, king: 0 } })), { heavy: 10, ordinary: 30, giant: 400, survivalMs: 110000, king: 0 });
    k.eq('R7-2: a revision 2 checkpoint is migrated as it is', data(machine({ version: 1, date: '01-07', revision: 2, schema: 1, data: { heavy: 10, ordinary: 12, giant: 300, survivalMs: 90000, king: 0 } })), { heavy: 10, ordinary: 12, giant: 300, survivalMs: 90000, king: 0 });
    k.eq('R7-1: a revision 1 checkpoint is migrated as it is', data(machine({ version: 1, date: '01-07', revision: 1, schema: 1, data: { heavy: 12, ordinary: 30, giant: 500, survivalMs: 60000, king: 0 } })), { heavy: 12, ordinary: 30, giant: 500, survivalMs: 60000, king: 0 });
    r = recorder(); r.spawn({ events: many(25, 221) }); m = feed(machine(), r.out);
    k.eq('a reload keeps durable progress', data(machine(m.checkpoint())).heavy, 25);
    k.throws('a checkpoint above a limit is refused', () => machine({ ...m.checkpoint(), data: { ...data(m), heavy: 26 } }));

    /* C05 (revision 5): the running attempts after the durable row (display only, never stored or a stage) */
    const show = (x: TrophyObjective) => x.id + '=' + x.current + '/' + x.target + (x.done ? '!' : '') + ':' + x.unit;
    const att = (x: TrophyDayMachine, s: TrophySlot) => x.progress(s).slice(1).map(show).join(' ');
    r = recorder(); r.spawn({ events: many(9, 221) }).spawn({ events: many(3, 221) }); m = feed(machine(), r.out);
    k.eq('C05 slot 1: the best life (9) in the durable row, then the 3 of this life', m.progress(1).map(show).join(' '), 'heavy=9/10:count heavy-life=3/10:count');
    k.eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(data(m)), ['heavy', 'ordinary', 'giant', 'survivalMs', 'king']);
    r.out.length = 0; r.stall(600, { events: [virus(221)] }); feed(m, r.out);
    k.eq('C05 slot 1: a settled stall keeps the life count (as the rule)', att(m, 1), 'heavy-life=4/10:count');
    r.out.length = 0; r.frame({ mode: ':ffa' }); feed(m, r.out);
    k.eq('C05 slot 1: an update outside the profile ends it', att(m, 1), 'heavy-life=0/10:count');
    r = recorder(); lifeN++; r.life = 'life' + lifeN; r.frame({ events: many(5, 221) }); m = feed(machine(), r.out);
    k.eq('C05 slot 1: a joined life (no observed spawn) shows 0', att(m, 1), 'heavy-life=0/10:count');
    r = recorder(); r.spawn({ events: many(12, 100) }); m = feed(machine(), r.out);
    k.eq('C05 slot 2: the small spiked cells of this life', att(m, 2), 'small-life=12/30:count');
    r = recorder(); r.spawn().frame({ events: [virus(500)] }); m = feed(machine(), r.out);
    k.eq('C05 a completed slot shows only its durable row', m.progress(3).map(show), ['giant=500/500!:mass']);
    k.eq('C05 slot 3: no attempt row while it runs either', feed(machine(), recorder().spawn({ events: [virus(300)] }).out).progress(3).length, 1);
    r = recorder(); r.spawn(); chaos(r, 30); m = feed(machine(), r.out);
    k.eq('C05 slot 4: the running survival run', att(m, 4), 'survival-run=30/120:seconds');
    r.out.length = 0; r.frame({ mass: 2999 }); feed(m, r.out);
    k.eq('C05 slot 4: falling below 75% restarts it', att(m, 4), 'survival-run=0/120:seconds');
    r = recorder(); r.spawn(); king(r, 100); m = feed(machine(), r.out);
    k.eq('C05 slot 5: the running first-place run and its heavy spiked cells', att(m, 5), 'king-run=100/300:seconds king-heavy=5/5:count');
    r.out.length = 0; r.stall(600); feed(m, r.out);
    k.eq('C05 slot 5: a settled stall keeps the run', att(m, 5), 'king-run=100/300:seconds king-heavy=5/5:count');
    r.out.length = 0; r.frame({ rank: 2, epoch: 3 }); feed(m, r.out);
    k.eq('C05 slot 5: losing first place restarts it', att(m, 5), 'king-run=0/300:seconds king-heavy=0/5:count');
    const cp4 = { version: 1 as const, date: '01-07', revision: 4, schema: 1, data: { heavy: 7, ordinary: 30, giant: 410, survivalMs: 95000, king: 0 } };
    k.eq('C05 a revision 4 checkpoint is migrated as it is', data(machine(cp4)), cp4.data);
    const fs7 = require('node:fs') as typeof import('node:fs'), path7 = require('node:path') as typeof import('node:path');
    const r4day = await k.C.loadDay('01-07', 4, async () => { (new Function('DailyTrophies', fs7.readFileSync(path7.join(__dirname, '../r4/day.js'), 'utf8')) as (C: TrophySdkGlobal) => void)(k.C); });
    k.throws('C05 revision 4 refuses a revision 5 checkpoint', () => r4day.create(machine().checkpoint()));
    /* the SDK runtime and ledger in agario.experimental: all five slots, a page reload in between, then a replay */
    const a = recorder(); a.spawn(); for (let i = 0; i < 10; i++) a.frame({ events: [virus(221)] }); for (let i = 0; i < 30; i++) a.frame({ events: [virus(100)] }); a.frame({ events: [virus(500)] });
    const b = recorder(); b.spawn(); chaos(b, 120); king(b, 300);
    const res = await kit.ledger(k, 'agario.experimental', [a.out as Fixture[], b.out as Fixture[], a.out.concat(b.out) as Fixture[]]); // only frames recorded
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
