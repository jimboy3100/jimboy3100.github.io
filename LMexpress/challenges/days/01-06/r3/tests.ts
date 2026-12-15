/* January 6 r3 package tests (#238 DC-C05: the running attempts are shown after the durable rows, never stored; the
 * checks marked C05, the migration of a revision 2 checkpoint and its refusal by revision 2). Revision 2's checks
 * (#223 reachability R6-1): node LMexpress/challenges/days/01-06/r3/tests.js
 * Synthetic clan samples (observe.clan-ffa) through the real SDK core's grouped-day wrapper and the generated
 * day.js (and the Legend Mod adapter's descriptors for negotiation): every slot at and just below its threshold,
 * a settled stall (combat-settled complete, then the next update) against an unsettled gap, the stalled interval
 * never credited, the per-life spawn and credits, member freshness (5 s) and the revision 1 migration. The rules
 * revision 2 keeps from revision 1 stay tested with revision 1 in developers/tests/trophy-sdk.js (JAN6 R1-R26). */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly gatheringMs: number; readonly growth: number; readonly survival: number; readonly topTenMs: number; readonly firstMs: number; readonly empire: number };
interface StepOptions {
    readonly dt?: number; readonly repeat?: boolean; readonly skipSerial?: boolean; readonly masses?: number[]; readonly interval?: number;
    readonly edit?: (m: TrophyClanMember[]) => TrophyClanMember[];
}

(async () => {
    const k = await kit.load(__dirname, 'January 6 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'in FFA (combat.accounting is offered there)', descriptor: A.descriptor, mode: A.mode, ok: true },
        { label: 'in Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: false },
        { label: 'with the Party-local descriptor', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: false },
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: false }
    ]);

    /* a driver: one frame per clan sample, one second apart unless dt says otherwise */
    let lifeN = 0, streamN = 0;
    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const machine = day.create(cp);
        let seq = 0, at = 0, serial = 0, life = 'local.' + (++lifeN), stream = 'st.' + (++streamN), spawn = true;
        const members = (masses = [30000, 30000, 30000, 30000]) => masses.map((mass, i): TrophyClanMember => ({
            participant: 'member.' + i, life: i === 0 ? life : 'remote.' + i, primary: true, eligible: true, alive: true, mass, ageMs: 0, rank: i + 1, rankAgeMs: 0, listed: 10
        }));
        function step(o: StepOptions = {}) {
            const dt = o.dt === undefined ? 1000 : o.dt;
            at += dt; if (!o.repeat) serial += o.skipSerial ? 2 : 1;
            const m = o.edit ? o.edit(members(o.masses)) : members(o.masses);
            const clanFfa: TrophyClanFfaView = { mode: 'agario.ffa', provenance: 'relay-claimed', scope: 'clan.room', localParticipant: 'member.0',
                serial, at, intervalMs: o.repeat ? 0 : o.interval === undefined ? dt : o.interval, complete: true, members: m };
            const f: TrophyDayFrame = { kind: 'frame', version: 1, stream, life, localLife: life, ownedLives: [life], seq: ++seq, at, eligible: true, continuity: true,
                spawnConfirmed: spawn, observed: { incomplete: [], clanFfa } };
            spawn = false;
            return machine.acceptMask(f);
        }
        function run(n: number, o: StepOptions = {}) { let r = 0; for (let i = 0; i < n; i++) r = step(o); return r; }
        /* a boundary after the last frame, then a new stream (the runtime's view of a gap) */
        function boundary(reason: TrophyDayBoundary['reason'], complete?: boolean) {
            const b: TrophyDayBoundary = { kind: 'boundary', version: 1, stream, life, localLife: life, ownedLives: [life], seq: ++seq, at, reason };
            machine.acceptMask(complete === undefined ? b : { ...b, complete });
            stream = 'st.' + (++streamN);
        }
        const settled = () => boundary('combat-settled', true);
        function nextLife(observed = true) { life = 'local.' + (++lifeN); stream = 'st.' + (++streamN); spawn = observed; }
        function value(slot: TrophySlot, id: string) { const r = machine.progress(slot).find(x => x.id === id); return r ? r.current : -1; }
        return { machine, step, run, boundary, settled, nextLife, value, skip() { seq++; } };
    }

    /* slot 1: 30 minutes with the same three members, each reaching 2,000 */
    let d = driver(); d.run(1800);
    k.eq('slot 1 below: 1,799 credited seconds (the first sample credits none)', [d.value(1, 'gathering'), (d.step() & 1) === 1], [1799000, true]);
    k.eq('slot 1 at: 30 minutes', d.value(1, 'gathering'), 1800000);
    k.eq('slot 1: a third member under 2,000 mass gives no qualified time', (() => { const x = driver(); x.run(1801, { masses: [30000, 30000, 1999] }); return x.value(1, 'gathering'); })(), 0);
    k.eq('slot 1: two members (no third) give nothing', (() => { const x = driver(); x.run(400, { masses: [30000, 30000] }); return x.value(1, 'gathering'); })(), 0);

    /* slot 2: 30,000 combined, three members at 5,000, three minutes */
    d = driver(); d.run(180, { masses: [10000, 10000, 10000] });
    k.eq('slot 2 below: 179 seconds', d.value(2, 'growth'), 0);
    d.step({ masses: [10000, 10000, 10000] });
    k.eq('slot 2 at: 180 seconds', d.value(2, 'growth'), 1);
    k.eq('slot 2: 29,999 combined is short', (() => { const x = driver(); x.run(400, { masses: [10000, 10000, 9999] }); return x.value(2, 'growth'); })(), 0);

    /* slot 3: twenty minutes of the same three, all reaching 5,000, in three observed lives */
    d = driver(); d.run(1200, { masses: [6000, 6000, 6000] });
    k.eq('slot 3 below: 1,199 seconds', d.value(3, 'survival'), 0);
    d.step({ masses: [6000, 6000, 6000] });
    k.eq('slot 3 at: 1,200 seconds', d.value(3, 'survival'), 1);
    d.run(1300, { masses: [6000, 6000, 6000] });
    k.eq('slot 3: once per life', d.value(3, 'survival'), 1);
    d.nextLife(); d.run(1201, { masses: [6000, 6000, 6000] }); d.nextLife(); d.run(1201, { masses: [6000, 6000, 6000] });
    k.eq('slot 3 at: three lives', d.value(3, 'survival'), 3);
    k.eq('slot 3: a member that never reaches 5,000 gives no session', (() => { const x = driver(); x.run(1300, { masses: [6000, 6000, 4999] }); return x.value(3, 'survival'); })(), 0);
    k.eq('slot 3: a joined life (no observed spawn) gives no session', (() => { const x = driver(); x.nextLife(false); x.run(1300, { masses: [6000, 6000, 6000] }); return x.value(3, 'survival'); })(), 0);

    /* slot 4: 30 minutes with four in the top ten, 10 minutes of a first place */
    d = driver(); d.run(1800);
    k.eq('slot 4 below: 1,799 seconds in the top ten', [d.value(4, 'top-ten'), d.value(4, 'first')], [1799000, 600000]);
    d.step();
    k.eq('slot 4 at: 30 minutes and 10 minutes of first place', d.machine.progress(4).every(r => r.done), true);
    k.eq('slot 4: three members in the top ten are not four', (() => { const x = driver(); x.run(1900, { masses: [30000, 30000, 30000] }); return x.value(4, 'top-ten'); })(), 0);

    /* slot 5 (R6-1): ranks 1-3 with 50,000 combined mass for five minutes, three lives */
    const empire = [20000, 15000, 15000];
    d = driver(); d.run(300, { masses: empire });
    k.eq('slot 5 below: 299 seconds', d.value(5, 'empire'), 0);
    d.step({ masses: empire });
    k.eq('slot 5 at: five minutes with 50,000 combined (r1: 100,000)', d.value(5, 'empire'), 1);
    d.nextLife(); d.run(301, { masses: empire }); d.nextLife(); d.run(301, { masses: empire });
    k.eq('slot 5 at: three lives', d.value(5, 'empire'), 3);
    k.eq('slot 5: 49,999 combined is short', (() => { const x = driver(); x.run(400, { masses: [20000, 15000, 14999] }); return x.value(5, 'empire'); })(), 0);
    k.eq('slot 5: the earning player in fourth place does not count', (() => { const x = driver(); x.run(400, { masses: empire, edit: m => m.map((y, i) => i === 0 ? { ...y, rank: 4 } : y) }); return x.value(5, 'empire'); })(), 0);

    /* R6-1: a settled stall continues, nothing else does */
    function survival(between: (x: ReturnType<typeof driver>) => void, after = 601) {
        const x = driver(); x.run(600, { masses: [6000, 6000, 6000] }); between(x); x.run(after, { masses: [6000, 6000, 6000] });
        return x.value(3, 'survival');
    }
    k.eq('a settled stall (complete) inside the session: it continues (the next sample one second late, its interval not credited)',
        survival(x => { x.settled(); x.step({ masses: [6000, 6000, 6000], dt: 1800, interval: 1800 }); }), 1);
    k.eq('the stalled interval is never credited: 599 more seconds after the stall are short', survival(x => { x.settled(); x.step({ masses: [6000, 6000, 6000], dt: 1800, interval: 1800 }); }, 599), 0);
    k.eq('a settled stall followed by the sample before it again, then the next one: it continues',
        survival(x => { x.settled(); x.step({ masses: [6000, 6000, 6000], dt: 100, repeat: true }); x.step({ masses: [6000, 6000, 6000], dt: 2500, interval: 0 }); }), 1);
    k.eq('a stall of 5 seconds (the clan interval 0) still continues', survival(x => { x.settled(); x.step({ masses: [6000, 6000, 6000], dt: 5000, interval: 0 }); }), 1);
    k.eq('an unsettled gap boundary ends the session', survival(x => { x.boundary('gap'); x.step({ masses: [6000, 6000, 6000] }); }), 0);
    k.eq('an incomplete settlement (complete false) ends the session', survival(x => { x.boundary('combat-settled', false); x.step({ masses: [6000, 6000, 6000] }); }), 0);
    k.eq('a message lost after the settled boundary (sequence gap) ends the session', survival(x => { x.settled(); x.skip(); x.step({ masses: [6000, 6000, 6000] }); }), 0);
    k.eq('a skipped clan sample after a settled stall ends the session', survival(x => { x.settled(); x.step({ masses: [6000, 6000, 6000], skipSerial: true }); }), 0);
    k.eq('a member respawned during the stall is no member of the running cohort', survival(x => { x.settled(); x.step({ masses: [6000, 6000, 6000], edit: m => m.map((y, i) => i === 1 ? { ...y, life: 'remote.new' } : y) }); }, 601), 0);
    k.eq('growth hold across a settled stall: 90 + 90 credited seconds complete it', (() => {
        const x = driver(); x.run(91, { masses: [10000, 10000, 10000] }); x.settled(); x.step({ masses: [10000, 10000, 10000], dt: 1500, interval: 1500 }); x.run(90, { masses: [10000, 10000, 10000] });
        return x.value(2, 'growth');
    })(), 1);

    /* R6-1: the spawn and the once-per-life credits belong to the life token */
    k.eq('after an unsettled gap the life observed from its spawn still earns a session (r1: no)', (() => {
        const x = driver(); x.run(100, { masses: [6000, 6000, 6000] }); x.boundary('gap'); x.run(1201, { masses: [6000, 6000, 6000] });
        return x.value(3, 'survival');
    })(), 1);
    k.eq('a break does not give a life a second session', (() => {
        const x = driver(); x.run(1201, { masses: [6000, 6000, 6000] }); x.boundary('gap'); x.run(1201, { masses: [6000, 6000, 6000] });
        return x.value(3, 'survival');
    })(), 1);
    k.eq('a break does not give a life a second empire', (() => {
        const x = driver(); x.run(301, { masses: empire }); x.boundary('gap'); x.run(301, { masses: empire });
        return x.value(5, 'empire');
    })(), 1);

    /* R6-1: member freshness */
    k.eq('a member whose report is 5 s old still counts', (() => { const x = driver(); x.run(181, { masses: [10000, 10000, 10000], edit: m => m.map((y, i) => i ? { ...y, ageMs: 5000, rankAgeMs: 5000 } : y) }); return [x.value(2, 'growth'), x.value(1, 'gathering')]; })(), [1, 180000]);
    k.eq('a member whose report is 5.001 s old does not', (() => { const x = driver(); x.run(181, { masses: [10000, 10000, 10000], edit: m => m.map((y, i) => i === 2 ? { ...y, ageMs: 5001 } : y) }); return x.value(2, 'growth'); })(), 0);
    k.eq('the earning player\'s own report older than 2 s refuses the sample', (() => { const x = driver(); x.run(181, { masses: [10000, 10000, 10000], edit: m => m.map((y, i) => i === 0 ? { ...y, ageMs: 2001 } : y) }); return x.value(2, 'growth'); })(), 0);
    k.eq('one report late (4 s) in a twenty-minute session does not end it (r1: it did)', survival(x => { x.step({ masses: [6000, 6000, 6000], edit: m => m.map((y, i) => i === 2 ? { ...y, ageMs: 4000, rankAgeMs: 4000 } : y) }); }), 1);

    /* canonical message rules, interruptions, reload, migration */
    let fseq = 0;
    const plain = (s0: number, at0: number, n: number): TrophyDayFrame[] => Array.from({ length: n }, (_, i) => ({ kind: 'frame', version: 1, stream: 'w', life: 'wl', localLife: 'wl', ownedLives: ['wl'], seq: s0 + i, at: at0 + i * 1000,
        eligible: true, continuity: true, spawnConfirmed: i === 0, observed: { incomplete: [], clanFfa: { mode: 'agario.ffa', provenance: 'relay-claimed', scope: 'clan.w', localParticipant: 'member.0', serial: ++fseq, at: at0 + i * 1000, intervalMs: i ? 1000 : 0, complete: true,
            members: [0, 1, 2].map(j => ({ participant: 'member.' + j, life: j ? 'wr.' + j : 'wl', primary: true, eligible: true, alive: true, mass: 10000, ageMs: 0, rank: j + 1, rankAgeMs: 0, listed: 10 })) } } }));
    kit.wrapper(k, (s0, at0) => plain(s0, at0, 5));
    kit.interruptions(k, (s0, at0) => plain(s0, at0, 182), 90, n => (n.checkpoint().data as Progress).growth === 1);
    d = driver(); d.run(181, { masses: [10000, 10000, 10000] });
    k.eq('a reload keeps durable progress', driver(d.machine.checkpoint()).value(2, 'growth'), 1);
    const r1cp = { version: 1 as const, date: '01-06', revision: 1, schema: 1, data: { gatheringMs: 1000, growth: 1, survival: 2, topTenMs: 5000, firstMs: 4000, empire: 1 } };
    k.eq('a revision 1 checkpoint is migrated as it is', driver(r1cp).machine.checkpoint().data, r1cp.data);
    k.throws('an invalid revision 1 checkpoint is refused', () => day.create({ ...r1cp, data: { ...r1cp.data, growth: 2 } }));
    /* C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage) */
    const show = (x: TrophyObjective) => x.id + '=' + x.current + '/' + x.target + (x.done ? '!' : '') + ':' + x.unit;
    const att = (x: ReturnType<typeof driver>, s: TrophySlot) => x.machine.progress(s).slice(s === 4 ? 2 : 1).map(show).join(' ');
    d = driver(); d.run(5, { masses: [30000, 30000, 1000] });
    k.eq('C05 slot 1 before the session qualifies: the durable row, then the members at 2,000', d.machine.progress(1).map(show).join(' '), 'gathering=0/1800000:ms gathering-members=2/3:count');
    k.eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.machine.checkpoint().data as Progress), ['gatheringMs', 'growth', 'survival', 'topTenMs', 'firstMs', 'empire']);
    d.settled();
    k.eq('C05 slot 1: a settled stall keeps the cohort', att(d, 1), 'gathering-members=2/3:count');
    d.step({ masses: [30000, 30000, 1000], dt: 1500, interval: 1500 }); d.boundary('gap');
    k.eq('C05 slot 1: an unsettled gap ends it', att(d, 1), 'gathering-members=0/3:count');
    d = driver(); d.run(91, { masses: [10000, 10000, 10000] });
    k.eq('C05 slot 2: the running growth hold', att(d, 2), 'growth-hold=90/180:seconds');
    d.step({ masses: [10000, 10000, 9999] });
    k.eq('C05 slot 2: 29,999 combined restarts it', att(d, 2), 'growth-hold=0/180:seconds');
    d = driver(); d.run(181, { masses: [10000, 10000, 10000] });
    k.eq('C05 a completed slot shows only its durable row', d.machine.progress(2).map(show), ['growth=1/1!:count']);
    d = driver(); d.run(601, { masses: [6000, 6000, 6000] });
    k.eq('C05 slot 3: the running session and its members at 5,000', att(d, 3), 'survival-session=600/1200:seconds survival-members=3/3:count');
    d.boundary('gap');
    k.eq('C05 slot 3: an unsettled gap ends it', att(d, 3), 'survival-session=0/1200:seconds survival-members=0/3:count');
    d.run(1202, { masses: [6000, 6000, 6000] });
    k.eq('C05 slot 3: the life\'s session credited, the rows show 0', [d.value(3, 'survival'), att(d, 3)].join(), '1,survival-session=0/1200:seconds survival-members=0/3:count');
    d = driver(); d.nextLife(false); d.run(601, { masses: [6000, 6000, 6000] });
    k.eq('C05 slot 3: a joined life (no observed spawn) shows 0', att(d, 3), 'survival-session=0/1200:seconds survival-members=0/3:count');
    k.eq('C05 slot 4: no attempt row', d.machine.progress(4).length, 2);
    d = driver(); d.run(101, { masses: empire });
    k.eq('C05 slot 5: the running top-three hold', att(d, 5), 'empire-hold=100/300:seconds');
    d.step({ masses: empire, edit: m => m.map((y, i) => i === 0 ? { ...y, rank: 4 } : y) });
    k.eq('C05 slot 5: the earning player in fourth place restarts it', att(d, 5), 'empire-hold=0/300:seconds');
    const r2cp = { version: 1 as const, date: '01-06', revision: 2, schema: 1, data: { gatheringMs: 1000, growth: 1, survival: 2, topTenMs: 5000, firstMs: 4000, empire: 1 } };
    k.eq('C05 a revision 2 checkpoint is migrated as it is', driver(r2cp).machine.checkpoint().data, r2cp.data);
    const fs6 = require('node:fs') as typeof import('node:fs'), path6 = require('node:path') as typeof import('node:path');
    const r2day = await k.C.loadDay('01-06', 2, async () => { (new Function('DailyTrophies', fs6.readFileSync(path6.join(__dirname, '../r2/day.js'), 'utf8')) as (C: TrophySdkGlobal) => void)(k.C); });
    k.throws('C05 revision 2 refuses a revision 3 checkpoint', () => r2day.create(day.create(null).checkpoint()));    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
