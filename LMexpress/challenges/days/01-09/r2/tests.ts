/* January 9 r2 package tests (#223 reachability R9-1): node LMexpress/challenges/days/01-09/r2/tests.js
 * Revision 2: the streak across rounds in their own streams and lives (as the collector sends them) within five
 * minutes; a running round across a machine boundary; the Teams spawn and low point per life token and team.
 * Revision 1 tests (kept where the rule is unchanged):
 * Synthetic committed competition evidence through the real SDK core and the generated day.js (and the
 * Legend Mod adapter's descriptors for negotiation): Teams and Battle Royale only, every slot below, at
 * and above its threshold, round and result evidence (no fake victories), duplicate, older and unknown
 * evidence, gaps, resets, deaths, reloads and the ledger. Not a capture certification (INVENTORY.md D15).
 * The rule checks follow the candidate's tests.js (sdk/candidates/01-09-r1). */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = {
    readonly captures: number; readonly growth: number; readonly top10: number; readonly top5: number; readonly comebacks: number;
    readonly top3: number; readonly wins: number; readonly mass: number; readonly dominance: number; readonly streak: number;
};
interface PushOptions { readonly spawn?: boolean; readonly dt?: number; readonly units?: number; readonly eligible?: boolean; readonly continuity?: boolean }
interface TeamOptions extends PushOptions { readonly captures?: readonly number[]; readonly team?: string; readonly interval?: number; readonly complete?: boolean }
type Phase = Extract<TrophyCompetitionView, { mode: 'agario.battleroyale' }>['phase'];
/* a fixture of this test: a canonical frame's fields with its time */
type Fixture = TrophyKitFixture & { readonly at: number };
interface Recorder {
    readonly out: Fixture[]; life: string;
    push(competition: TrophyCompetitionView, o?: PushOptions): Recorder;
    team(share: number, mass: number, o?: TeamOptions): Recorder;
    br(round: string, phase: Phase, place?: number, players?: number, o?: PushOptions): Recorder;
    match(place: number, players?: number, id?: string): Recorder;
    reconnect(): Recorder;
}

(async () => {
    const k = await kit.load(__dirname, 'January 9 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: true },
        { label: 'in Battle Royale', descriptor: A.descriptor, mode: 'agario.battleroyale', ok: true },
        { label: 'in FFA', descriptor: A.descriptor, mode: A.mode, ok: false },
        { label: 'in Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: false },
        { label: 'with the Party-local descriptor', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: false }
    ]);

    /* a fixture recorder: Teams frames and Battle Royale rounds, one second apart unless dt says otherwise */
    let clock = 0, lifeN = 0, streamN = 1, roundN = 0;
    function recorder() {
        const out: Fixture[] = [];
        const r: Recorder = {
            out, life: 'life' + lifeN,
            push(competition, { spawn = false, dt = 1000, units = 1, eligible = true, continuity = true } = {}) {
                if (spawn) { lifeN++; r.life = 'life' + lifeN; }
                clock += dt;
                out.push({ life: r.life, at: clock, stream: 's' + streamN, spawnConfirmed: spawn, eligible, continuity, ownedLives: units === 1 ? [r.life] : [r.life, 'otherlife'], competition });
                return r;
            },
            team(share, mass, { captures = [], team = 'red', dt = 1000, interval, complete = true, ...o } = {}) {
                return r.push({ mode: 'agario.teams', complete, team, share, captures, mass, count: 1, intervalMs: interval === undefined ? Math.min(dt, 1000) : interval } as TrophyCompetitionView, { dt, ...o }); // complete false: the incomplete negative case
            },
            br(round, phase, place = 0, players = 20, o = {}) {
                return r.push({ mode: 'agario.battleroyale', complete: true, round, phase, startPlayers: players, place }, o);
            },
            /* a whole round: start (a new life), play, result */
            match(place, players = 20, id = 'round' + (++roundN)) { return r.br(id, 'start', 0, players, { spawn: true }).br(id, 'playing', 0, players).br(id, 'result', place, players); },
            reconnect() { streamN++; return r; }
        };
        return r;
    }
    let seq = 0;
    const machine = (cp: TrophyGroupCheckpoint | null = null) => day.create(cp);
    const feed = (m: TrophyDayMachine, list: readonly Fixture[]) => { for (const f of kit.frames(list, seq + 1)) { seq = f.seq; m.acceptMask(f); } return m; };
    const data = (m: TrophyDayMachine) => m.checkpoint().data as Progress;
    const won = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).every(x => x.done);
    const one = (build: (r: Recorder) => unknown) => { const r = recorder(); build(r); return data(feed(machine(), r.out)); };

    /* slot 1: 20 verified captures and three lives reaching 2,000 mass */
    const soldier = (x: Recorder) => x.team(.3, 1000, { spawn: true }).team(.3, 2500, { captures: Array(7).fill(100) });
    let r = recorder(); soldier(r); soldier(r);
    let m = feed(machine(), r.out);
    k.eq('slot 1 below: two lives, 14 captures', [data(m).growth, data(m).captures, won(m, 1)], [2, 14, false]);
    r.out.length = 0; soldier(r); feed(m, r.out);
    k.eq('slot 1 at: the third life and 20 captures', won(m, 1), true);
    r.out.length = 0; soldier(r); feed(m, r.out);
    k.eq('slot 1 above: saturated', [data(m).growth, data(m).captures], [3, 20]);
    k.eq('slot 1: a capture below 100 mass does not count', one(x => x.team(.3, 2000, { spawn: true }).team(.3, 2500, { captures: [99, 100] })).captures, 1);
    k.eq('slot 1: one life reaching 2,000 twice counts once', one(x => x.team(.3, 2500, { spawn: true }).team(.3, 1500).team(.3, 2500)).growth, 1);
    k.eq('slot 1: a life joined without an observed spawn does not count', one(x => { lifeN++; x.life = 'life' + lifeN; x.team(.3, 2500); }).growth, 0);

    /* slot 2: top ten in five eligible rounds, two of them top five */
    r = recorder(); for (let i = 0; i < 3; i++) r.match(8); r.match(5);
    m = feed(machine(), r.out);
    k.eq('slot 2 below: four top-ten finishes', [data(m).top10, won(m, 2)], [4, false]);
    r.out.length = 0; r.match(4); feed(m, r.out);
    k.eq('slot 2 at: the fifth, two of them top five', won(m, 2), true);
    r.out.length = 0; r.match(2); feed(m, r.out);
    k.eq('slot 2 above: saturated', [data(m).top10, data(m).top5], [5, 2]);
    k.eq('slot 2: five top-ten finishes with one top five are short', (() => { const x = recorder(); for (let i = 0; i < 4; i++) x.match(9); x.match(5); const mm = feed(machine(), x.out); return won(mm, 2); })(), false);
    k.eq('slot 2: eleventh place is no top ten', one(x => x.match(11)).top10, 0);

    /* slot 3: two comebacks in separate lives */
    const comeback = (x: Recorder) => x.team(.19, 1000, { spawn: true }).team(.51, 3000);
    r = recorder(); comeback(r);
    m = feed(machine(), r.out);
    k.eq('slot 3 below: one comeback', [data(m).comebacks, won(m, 3)], [1, false]);
    r.out.length = 0; comeback(r); feed(m, r.out);
    k.eq('slot 3 at: the second, in another life', won(m, 3), true);
    k.eq('slot 3: one life counts once', one(x => { comeback(x); x.team(.1, 1000).team(.6, 4000); }).comebacks, 1);
    k.eq('slot 3: 20% is not below 20%', one(x => x.team(.2, 1000, { spawn: true }).team(.51, 3000)).comebacks, 0);
    k.eq('slot 3: 50% is not above 50%', one(x => x.team(.19, 1000, { spawn: true }).team(.5, 3000)).comebacks, 0);
    k.eq('slot 3: 1,999 mass gained is short', one(x => x.team(.19, 1000, { spawn: true }).team(.51, 2999)).comebacks, 0);
    k.eq('slot 3 (R9-1): a 3-second gap inside the life keeps its observed low point', one(x => x.team(.19, 1000, { spawn: true }).team(.51, 3000, { dt: 3000 })).comebacks, 1);
    k.eq('slot 3 (R9-1): a new life drops the low point', one(x => x.team(.19, 1000, { spawn: true }).team(.3, 1000, { spawn: true }).team(.51, 3000)).comebacks, 0);
    k.eq('slot 3 (R9-1): a low point and recovery across a machine boundary in one life count once', (() => {
        const x = recorder(); x.team(.19, 1000, { spawn: true }); const mm = feed(machine(), x.out); mm.resetContinuity();
        x.out.length = 0; x.reconnect(); x.team(.51, 2999).team(.51, 3000).team(.1, 500).team(.6, 5000); feed(mm, x.out); return data(mm).comebacks;
    })(), 1);
    k.eq('slot 1 (R9-1): a life observed from its spawn reaches 2,000 after a gap and still counts', one(x => x.team(.3, 1000, { spawn: true }).team(.3, 1500).team(.3, 2000, { dt: 5000 })).growth, 1);
    k.eq('slot 1 (R9-1): 1,999 mass after the gap is short', one(x => x.team(.3, 1000, { spawn: true }).team(.3, 1999, { dt: 5000 })).growth, 0);
    k.eq('slot 3: a team change breaks it', one(x => x.team(.19, 1000, { spawn: true }).team(.51, 3000, { team: 'blue' })).comebacks, 0);

    /* slot 4: three eligible wins and five top-three finishes */
    r = recorder(); r.match(1).match(1).match(3).match(2);
    m = feed(machine(), r.out);
    k.eq('slot 4 below: two wins, four top three', [data(m).wins, data(m).top3, won(m, 4)], [2, 4, false]);
    r.out.length = 0; r.match(1); feed(m, r.out);
    k.eq('slot 4 at: the third win and fifth top three', won(m, 4), true);
    r.out.length = 0; r.match(1); feed(m, r.out);
    k.eq('slot 4 above: wins saturate at three', data(m).wins, 3);

    /* no fake victories */
    k.eq('a round of 19 starting players is not eligible', one(x => x.match(1, 19)).wins, 0);
    k.eq('a result without an observed start does not count', one(x => x.br('lonely', 'result', 1, 20, { spawn: true })).wins, 0);
    k.eq('a round counts once (start and result again)', one(x => x.match(1, 20, 'x').br('x', 'start', 0, 20).br('x', 'result', 1, 20)).wins, 1);
    k.eq('an old round played again after others still counts once', one(x => { x.match(1, 20, 'old'); x.match(5); x.match(6); x.br('old', 'start', 0, 20).br('old', 'result', 1, 20); }).wins, 1);
    k.eq('an aborted round gives no result', one(x => x.br('a', 'start', 0, 20, { spawn: true }).br('a', 'abort', 0, 20).br('a', 'result', 1, 20)).wins, 0);
    k.eq('a result with another starting population does not count', one(x => x.br('a', 'start', 0, 20, { spawn: true }).br('a', 'result', 1, 21)).wins, 0);
    k.eq('a result after a reconnect (another stream) does not count', one(x => { x.br('a', 'start', 0, 20, { spawn: true }); x.reconnect(); x.br('a', 'result', 1, 20); }).wins, 0);
    k.eq('a result on an ineligible frame does not count', one(x => x.br('a', 'start', 0, 20, { spawn: true }).br('a', 'result', 1, 20, { eligible: false })).wins, 0);
    k.eq('a result with a second local life (Multibox) does not count', one(x => x.br('a', 'start', 0, 20, { spawn: true }).br('a', 'result', 1, 20, { units: 2 })).wins, 0);

    /* slot 5: 10,000 mass, five minutes of dominance and two consecutive eligible wins */
    const dominate = (x: Recorder, secs: number) => { x.team(.6, 10000, { spawn: true }); for (let i = 0; i < secs; i++) x.team(.6, 3000); return x; };
    r = recorder(); dominate(r, 299);
    m = feed(machine(), r.out);
    k.eq('slot 5: 299 seconds of dominance are short', data(m).dominance, 0);
    r.out.length = 0; r.team(.6, 3000); r.match(1); feed(m, r.out);
    k.eq('slot 5 below: mass and dominance, one win', [data(m).mass, data(m).dominance, data(m).streak, won(m, 5)], [1, 1, 0, false]);
    r.out.length = 0; r.match(1); feed(m, r.out);
    k.eq('slot 5 at: the second consecutive win', won(m, 5), true);
    k.eq('slot 5 needs no five wins (B2-6): two wins in a row are enough', [data(m).wins, won(m, 5)], [2, true]);
    k.eq('slot 5: 59% share does not dominate', one(x => { x.team(.59, 10000, { spawn: true }); for (let i = 0; i < 301; i++) x.team(.59, 3000); }).dominance, 0);
    k.eq('slot 5: 2,999 mass does not dominate', one(x => { x.team(.6, 10000, { spawn: true }); for (let i = 0; i < 301; i++) x.team(.6, 2999); }).dominance, 0);
    k.eq('streak: a lost round between wins breaks it', one(x => x.match(1).match(2).match(1)).streak, 0);
    k.eq('streak: an ineligible round (19 players) between wins breaks it (B2-6)', one(x => x.match(1).match(1, 19).match(1)).streak, 0);
    k.eq('streak: a lost small round between wins breaks it', one(x => x.match(1).match(4, 19).match(1)).streak, 0);
    /* R9-1: the collector gives every round its own life and stream (revision 1 required one stream: unreachable) */
    const own = (x: Recorder, place: number, o: PushOptions = {}) => { const id = 'own' + (++roundN); x.reconnect(); x.br(id, 'start', 0, 20, { spawn: true, ...o }); x.reconnect(); x.reconnect(); return x.br(id, 'result', place, 20); };
    k.eq('streak (R9-1): two wins in a row, each round in its own stream (as live) and the start and result of a round in one', (() => {
        const x = recorder(); x.out.length = 0; const id1 = 'live' + (++roundN), id2 = 'live' + (++roundN);
        x.reconnect(); x.br(id1, 'start', 0, 20, { spawn: true }).br(id1, 'result', 1, 20); x.reconnect(); x.br(id2, 'start', 0, 25, { spawn: true }).br(id2, 'result', 1, 25);
        return data(feed(machine(), x.out)).streak;
    })(), 1);
    k.eq('streak (R9-1): the second start five minutes after the first result still counts', one(x => { x.match(1); x.reconnect(); x.br('late', 'start', 0, 20, { spawn: true, dt: 300000 }).br('late', 'result', 1, 20); }).streak, 1);
    k.eq('streak (R9-1): a start more than five minutes after the win breaks it', one(x => { x.match(1); x.reconnect(); x.br('later', 'start', 0, 20, { spawn: true, dt: 300001 }).br('later', 'result', 1, 20); }).streak, 0);
    k.eq('streak (R9-1): a result whose start was in another stream still does not count', one(x => own(x, 1)).wins, 0);
    k.eq('streak: an aborted round between wins breaks it', one(x => x.match(1).br('ab', 'start', 0, 20, { spawn: true }).br('ab', 'abort', 0, 20).match(1)).streak, 0);
    k.eq('streak: an unfinished round between wins breaks it', one(x => x.match(1).br('open', 'start', 0, 20, { spawn: true }).match(1)).streak, 0);
    k.eq('streak: Teams play between wins breaks it', one(x => x.match(1).team(.3, 1000, { spawn: true }).match(1)).streak, 0);

    /* unknown and incomplete evidence */
    const hold = (x: Recorder, secs: number, o: TeamOptions = {}) => { for (let i = 0; i < secs; i++) x.team(.6, 3000, o); return x; };
    k.eq('incomplete competition evidence restarts the dominance hold', one(x => { x.team(.6, 3000, { spawn: true }); hold(x, 150); x.team(.6, 3000, { complete: false }); hold(x, 160); }).dominance, 0);
    k.eq('a frame without the competition family restarts the dominance hold', (() => {
        const x = recorder(); x.team(.6, 3000, { spawn: true }); hold(x, 150); x.out.push({ life: x.life, at: clock += 1000, stream: 's' + streamN, ownedLives: [x.life] }); hold(x, 160);
        return data(feed(machine(), x.out)).dominance;
    })(), 0);
    k.eq('incomplete evidence between the observed low point and the recovery of one life (R9-1): the comeback counts', one(x => x.team(.19, 1000, { spawn: true }).team(.3, 2000, { complete: false }).team(.51, 3000)).comebacks, 1);
    k.eq('a round survives a machine boundary in its stream and life (R9-1)', (() => {
        const x = recorder(); x.br('kept', 'start', 0, 20, { spawn: true }); const mm = feed(machine(), x.out); mm.resetContinuity();
        x.out.length = 0; x.br('kept', 'result', 1, 20); feed(mm, x.out); return data(mm).wins;
    })(), 1);
    k.throws('malformed Teams evidence faults the evaluator', () => feed(machine(), recorder().team(1.5, 1000, { spawn: true }).out));
    k.throws('malformed Battle Royale evidence faults the evaluator', () => feed(machine(), recorder().br('a', 'result', 30, 20, { spawn: true }).out));

    /* canonical message rules, interruptions, reload */
    kit.wrapper(k, s0 => kit.frames(recorder().match(1).out, s0));
    kit.interruptions(k, s0 => kit.frames((() => { const x = recorder(); x.team(.6, 3000, { spawn: true }); hold(x, 300); return x.out; })(), s0), 150, n => data(n).dominance === 1);
    r = recorder(); r.match(1); m = feed(machine(), r.out);
    k.eq('a reload keeps durable progress', data(machine(m.checkpoint())).wins, 1);
    k.throws('a checkpoint with more wins than top-three finishes is refused', () => machine({ ...m.checkpoint(), data: { ...data(m), wins: 2 } }));

    /* the SDK runtime and ledger: Teams, then Battle Royale (another page load in its mode), then a replay of both */
    const a = recorder(); for (let i = 0; i < 3; i++) soldier(a); comeback(a); comeback(a); dominate(a, 300);
    const b = recorder(); b.reconnect(); b.match(1).match(1).match(1).match(2).match(3);
    const res = await kit.ledger(k, ['agario.teams', 'agario.battleroyale', 'agario.teams', 'agario.battleroyale'], [a.out, b.out, a.out, b.out]);
    kit.ledgerComplete(k, res, 'ledger (Teams and Battle Royale page loads, then a replay of both)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
