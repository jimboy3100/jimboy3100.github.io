'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Conquer Expanding Land (category 01-10 r5, #238 DC-C05): revision 5 shows the current run of each unfinished timed
 * trial (slots 1, 4, 5) after its durable best, never stored; the checks marked C05, with the migration of a revision 4
 * checkpoint and its refusal by revision 4 (every rule check of revision 4 kept). Revision 4 (#223 dt-burst R-BURST): the update after a settled stall (its
 * interval longer than its at difference by the stalled update's handling time) and equal-time updates (a burst of
 * queued updates within the clock resolution) continue the timed runs; the credit is the smaller of interval and at
 * difference; the checks marked R-BURST (the r3 checks unchanged). Revision 3 (#223 stall-modes R10-2): positive, boundary and negative fixtures for all
 * five trials; revision 3: a stall that combat.accounting settled complete (offered in expandingland.ffa since adapter
 * 11) keeps the timed runs (R-STALL with the hole fix), the checks marked R10-2.
 * Run from the repository root: node LMexpress/challenges/days/01-10/r5/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly pioneer: number; readonly hunter: number; readonly settler: number; readonly holder: number; readonly ruler: number };
interface SendOptions {
    mass?: number; count?: number; dt?: number; interval?: number; rank?: number | null; fresh?: boolean; listed?: number; owner?: string | null;
    eats?: readonly TrophyConsumption[]; spawn?: boolean; gap?: boolean; eligible?: boolean; continuity?: boolean; units?: number; newLife?: boolean; skipInterval?: boolean;
}
/* a broken settlement case: what the stall sends, the board after it, or how the settlement goes wrong */
interface Break { stall?: SendOptions; next?: SendOptions; complete?: boolean; incomplete?: boolean; hole?: boolean; unsettled?: boolean }
(async () => {
    const C = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const A = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(C);
    const day = await C.loadDay('01-10', 5, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(C)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let n = 0;
    const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); n++; };
    eq(day.requiredCapabilities.map(x => x.id), desc.capabilities, 'description capability parity');
    eq(desc.apiVersion === 3 && desc.date === '01-10' && desc.revision === 5 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true, 'API 3, five trials, 1-5 trophies');
    eq(C.negotiate(day.requiredCapabilities, A.descriptor, A.expandingLandMode).ok, true, 'negotiates on official Expanding Land FFA');
    for (const m of [A.mode, A.experimentalMode, 'agario.teams', A.partyLocalMode]) eq(C.negotiate(day.requiredCapabilities, A.descriptor, m).ok, false, 'refused in ' + m);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, stream = 1, life = 1, last: TrophyDayFrame | null = null;
        function send({ mass = 1500, count = 1, dt = 1000, interval, rank = null, fresh = true, listed = 10, owner, eats = [], spawn = false,
            gap = false, eligible = true, continuity = true, units = 1, newLife = false, skipInterval = false }: SendOptions = {}) {
            if (gap) stream++;
            if (newLife) life++;
            at += dt; seq++;
            const l = 'life' + life;
            last = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: units === 1 ? [l] : [l, 'unit'], seq, at, eligible, continuity, spawnConfirmed: spawn,
                world: { mass, count, intervalMs: interval ?? (spawn || gap || skipInterval ? 0 : dt) },
                rank: { owner: owner === undefined ? l : owner, rank, fresh, population: 40, epoch: 1, listed: fresh ? listed : 0, outside: false },
                consumption: eats, combat: [] };
            return m.acceptMask(last);
        }
        /* R10-2: the accounting's settlement of the current stream; a sequence number no message used; a settled stall
         * (the late update on a new stream, no interval, the rank unknown until the new stream's first board) */
        function settled(complete = true) { seq++; const l = 'life' + life; return m.acceptMask({ kind: 'boundary', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, reason: 'combat-settled', complete }); }
        function hole() { seq++; }
        function stall(ms = 600, o: SendOptions = {}, complete = true) { settled(complete); return send({ gap: true, dt: ms, interval: 0, rank: null, fresh: false, ...o }); }
        return { m, send, settled, hole, stall, p: () => m.checkpoint().data as Progress, repeat: () => m.acceptMask(last!) };
    }
    const cell = (mass = 150): TrophyConsumption => ({ kind: 'eat', target: 'cell', mass });

    // Slot 1 Pioneer: 1,000+ mass for 300 credited seconds; the first frame of a run credits nothing.
    let d = driver(); d.send({ spawn: true });
    for (let i = 0; i < 299; i++) d.send();
    eq(d.p().pioneer, 299000, 'pioneer near miss');
    eq(d.send() & 1, 1, 'pioneer at exactly five minutes');
    eq(d.repeat(), 0, 'a repeated sequence is ignored'); eq(d.p().pioneer, 300000, 'and changes nothing');
    d = driver(); d.send(); for (let i = 0; i < 200; i++) d.send(); d.send({ mass: 999 }); for (let i = 0; i < 150; i++) d.send();
    eq(d.p().pioneer, 200000, 'a drop below 1,000 restarts the run');
    for (const bad of [{ gap: true }, { eligible: false }, { continuity: false }, { units: 2 }, { dt: 1500, interval: 1000 }, { newLife: true, spawn: true }]) {
        d = driver(); d.send(); for (let i = 0; i < 200; i++) d.send(); d.send(bad); for (let i = 0; i < 150; i++) d.send();
        eq(d.p().pioneer, 200000, 'pioneer interruption ' + JSON.stringify(bad));
    }
    d = driver(); d.send(); d.send({ interval: 900 }); eq(d.p().pioneer, 900, 'credited interval, never wall time');

    // Slot 2 Frontier Hunter: 25 cells of 100+ mass, across lives; other categories do not count.
    d = driver(); d.send({ eats: Array.from({ length: 24 }, () => cell()) });
    eq(d.p().hunter, 24, 'hunter near miss');
    d.send({ newLife: true, spawn: true, eats: [cell(99), { kind: 'eat', target: 'ownUnit', mass: 500 }, { kind: 'eat', target: 'ejected', mass: 500 }, { kind: 'eat', target: 'food', mass: 200 }, { kind: 'eat', target: 'virus', mass: 100 }] });
    eq(d.p().hunter, 24, 'below 100 mass, own units, ejected mass, food and viruses never count');
    eq(d.send({ eats: [cell(100)] }) & 2, 2, 'hunter completes at 100 mass exactly, across lives');
    d = driver(); d.send({ eats: [cell(), cell()], units: 2 }); d.send({ eats: [cell()], eligible: false });
    eq(d.p().hunter, 0, 'multibox and ineligible frames never count');
    d = driver(); d.send({ eats: [cell(), cell()], count: 0, mass: 0 });
    eq(d.p().hunter, 2, 'captures committed in the death packet count');
    assert.throws(() => driver().send({ eats: [cell(-1)] })); n++;

    // Slot 3 Homesteader: 5,000 mass in a run that began at a confirmed spawn.
    d = driver(); d.send({ spawn: true, mass: 20 }); d.send({ mass: 4999 });
    eq(d.p().settler, 4999, 'homesteader near miss');
    eq(d.send({ mass: 5000 }) & 4, 4, 'homesteader at 5,000');
    d = driver(); d.send({ mass: 20 }); d.send({ mass: 6000 });
    eq(d.p().settler, 0, 'a joined life without a confirmed spawn never counts');
    // R10-1: the confirmed spawn belongs to the life token; a stall, an incomplete or ineligible update and a machine
    // boundary keep it, another owned life (Multibox) ends it for the life, and a new life needs its own spawn.
    for (const brk of [{ gap: true }, { continuity: false }, { eligible: false }, { dt: 1500, interval: 1000 }]) {
        d = driver(); d.send({ spawn: true, mass: 20 }); d.send({ mass: 3000 }); d.send({ ...brk, mass: 3000 }); d.send({ mass: 4500 });
        eq(d.p().settler, 4500, 'the spawn survives ' + JSON.stringify(brk));
    }
    d = driver(); d.send({ spawn: true, mass: 20 }); d.send({ mass: 3000 }); d.m.resetContinuity(); d.send({ mass: 5000 });
    eq(d.p().settler, 5000, 'the spawn survives a machine boundary and completes');
    d = driver(); d.send({ spawn: true, mass: 20 }); d.send({ mass: 3000 }); d.send({ units: 2, mass: 3000 }); d.send({ mass: 6000 });
    eq(d.p().settler, 3000, 'a frame of another owned life ends the spawn for the life');
    d = driver(); d.send({ spawn: true, mass: 20 }); d.send({ mass: 3000 }); d.send({ newLife: true, mass: 20 }); d.send({ mass: 6000 });
    eq(d.p().settler, 3000, 'a new life without a confirmed spawn never counts');
    d = driver(); d.send({ eligible: false, spawn: true, mass: 20 }); d.send({ mass: 6000 });
    eq(d.p().settler, 0, 'an ineligible spawn frame is not an observed spawn');
    d = driver(); d.send({ mass: 20 }); d.send({ spawn: true, mass: 20, dt: 1500 }); d.send({ mass: 6000 });
    eq(d.p().settler, 0, 'a confirmed spawn after the life was first seen does not count');
    { const r1: TrophyGroupCheckpoint = { version: 1, date: '01-10', revision: 1, schema: 1, data: { pioneer: 1000, hunter: 3, settler: 4000, holder: 0, ruler: 0 } }; const m = day.create(r1);
        eq(m.checkpoint().data, r1.data, 'a revision 1 checkpoint migrates as it is'); }

    // Slot 4 Landholder: fresh Top 3 with ten listed rows for 180 credited seconds.
    d = driver(); d.send({ rank: 3 }); for (let i = 0; i < 179; i++) d.send({ rank: 1 + i % 3 });
    eq(d.p().holder, 179000, 'holder near miss');
    eq(d.send({ rank: 2 }) & 8, 8, 'holder at three minutes');
    for (const bad of [{ rank: 4 }, { rank: 2, fresh: false }, { rank: 2, listed: 9 }, { rank: null }, { rank: 2, owner: 'other' }, { rank: 2, gap: true }]) {
        d = driver(); d.send({ rank: 2 }); for (let i = 0; i < 100; i++) d.send({ rank: 2 }); d.send(bad); for (let i = 0; i < 100; i++) d.send({ rank: 2 });
        eq(d.p().holder, 100000, 'holder break ' + JSON.stringify(bad));
    }

    // Slot 5 Ruler of the Land: #1 with 10,000+ mass for 300 credited seconds.
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 299; i++) d.send({ rank: 1, mass: 10000 });
    eq(d.p().ruler, 299000, 'ruler near miss');
    eq(d.send({ rank: 1, mass: 12000 }) & 16, 16, 'ruler at five minutes');
    for (const bad of [{ rank: 2, mass: 10000 }, { rank: 1, mass: 9999 }, { rank: 1, mass: 10000, listed: 5 }, { rank: 1, mass: 10000, fresh: false }, { rank: 1, mass: 10000, continuity: false }]) {
        d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 200; i++) d.send({ rank: 1, mass: 10000 }); d.send(bad); for (let i = 0; i < 99; i++) d.send({ rank: 1, mass: 10000 });
        eq(d.p().ruler, 200000, 'ruler break ' + JSON.stringify(bad));
    }

    // R10-2: a stall the accounting settled complete keeps the timed runs; the stalled time is never credited.
    d = driver(); d.send(); for (let i = 0; i < 150; i++) d.send(); d.stall(800); for (let i = 0; i < 149; i++) d.send();
    eq(d.p().pioneer, 299000, 'R10-2 pioneer across a settled stall, the stalled time not credited');
    eq(d.send() & 1, 1, 'R10-2 pioneer completes one second later');
    d = driver(); d.send(); for (let i = 0; i < 60; i++) d.send(); for (const ms of [300, 1500, 3000]) { d.stall(ms); for (let i = 0; i < 80; i++) d.send(); }
    eq(d.p().pioneer, 300000, 'R10-2 pioneer across three settled stalls of 0.3-3 s');
    d = driver(); d.send({ rank: 2 }); for (let i = 0; i < 100; i++) d.send({ rank: 2 }); d.stall(700); for (let i = 0; i < 80; i++) d.send({ rank: 2 });
    eq(d.p().holder, 179000, 'R10-2 holder across a settled stall: the stall and the first fresh board are not credited');
    eq(d.send({ rank: 3 }) & 8, 8, 'R10-2 holder completes one second later');
    d = driver(); d.send({ rank: 2 }); for (let i = 0; i < 100; i++) d.send({ rank: 2 }); d.stall(700); for (let i = 0; i < 5; i++) d.send({ rank: null, fresh: false }); for (let i = 0; i < 81; i++) d.send({ rank: 2 });
    eq(d.p().holder, 180000, 'R10-2 holder: the rank unknown for five updates after the stall keeps it (no credit)');
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 200; i++) d.send({ rank: 1, mass: 10000 }); d.stall(700, { mass: 10000 }); for (let i = 0; i < 101; i++) d.send({ rank: 1, mass: 10000 });
    eq(d.p().ruler, 300000, 'R10-2 ruler across a settled stall (200 + 0 + 0 + 100 s)');
    for (const [label, brk] of [['under 10,000 mass while the rank is unknown', { stall: { mass: 9999 } }], ['second place on the first board after the stall', { next: { rank: 2, mass: 10000 } }],
        ['an incomplete settlement', { complete: false }], ['an update right after the settled boundary with a credited interval', { stall: { mass: 10000, interval: 700 } }],
        ['an incomplete update right after the settled boundary (hole fix)', { incomplete: true }], ['a message the day never saw after the settled boundary (hole fix)', { hole: true }],
        ['an unsettled stall', { unsettled: true }]] as [string, Break][]) {
        d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 200; i++) d.send({ rank: 1, mass: 10000 });
        if (brk.unsettled) d.send({ gap: true, dt: 700, rank: null, fresh: false, mass: 10000 });
        else if (brk.incomplete || brk.hole) { d.settled(); if (brk.hole) d.hole(); d.send({ gap: true, dt: 700, interval: 0, rank: null, fresh: false, mass: 10000, continuity: !brk.incomplete }); }
        else d.stall(700, brk.stall || { mass: 10000 }, brk.complete !== false);
        if (brk.next) d.send(brk.next);
        for (let i = 0; i < 150; i++) d.send({ rank: 1, mass: 10000 });
        eq(d.p().ruler, 200000, 'R10-2 ruler: ' + label + ' ends the run');
    }
    d = driver(); d.send({ rank: 2 }); for (let i = 0; i < 100; i++) d.send({ rank: 2 }); d.stall(700); d.send({ rank: 4 }); for (let i = 0; i < 100; i++) d.send({ rank: 2 });
    eq(d.p().holder, 100000, 'R10-2 holder: fourth place on the first board after the stall ends it');
    d = driver(); d.send({ spawn: true, mass: 20 }); d.send({ mass: 3000 }); d.stall(600, { mass: 3000 }); d.send({ mass: 5000 });
    eq(d.p().settler, 5000, 'R10-2 the confirmed spawn across a settled stall (as R10-1)');
    { const r2: TrophyGroupCheckpoint = { version: 1, date: '01-10', revision: 2, schema: 1, data: { pioneer: 300000, hunter: 25, settler: 3000, holder: 120000, ruler: 0 } }; const m = day.create(r2);
        eq(m.checkpoint().data, r2.data, 'R10-2 a revision 2 checkpoint migrates as it is'); }

    // R-BURST: the collector's real stamps (see day.ts r4). The update after a settled stall has an interval 0.6 ms longer than
    // its at difference; queued updates handled within the clock resolution share a stamp. Revision 3 restarted the runs there.
    d = driver(); d.send(); for (let i = 0; i < 150; i++) d.send(); d.stall(800); d.send({ dt: 400, interval: 400.6 }); for (let i = 0; i < 149; i++) d.send();
    eq(d.p().pioneer, 299400, 'R-BURST pioneer: the update after a settled stall with an interval 0.6 ms longer continues (150 + 0 + 0.4 + 149 s)');
    d = driver(); d.send(); for (let i = 0; i < 150; i++) d.send(); d.stall(800); d.send({ dt: 0, interval: 0.6 }); for (let i = 0; i < 4; i++) d.send({ dt: 0, interval: 0 }); for (let i = 0; i < 149; i++) d.send();
    eq(d.p().pioneer, 299000, 'R-BURST pioneer: after a settled stall a burst of queued updates (the gap\'s stamp, then equal stamps) continues and credits nothing');
    eq(d.send() & 1, 1, 'R-BURST pioneer: ... completes one second later');
    d = driver(); d.send(); for (let i = 0; i < 150; i++) d.send(); for (let i = 0; i < 5; i++) d.send({ dt: 0, interval: 0 }); for (let i = 0; i < 150; i++) d.send();
    eq(d.p().pioneer, 300000, 'R-BURST pioneer: equal-time updates without a stall keep the run');
    d = driver(); d.send(); for (let i = 0; i < 150; i++) d.send(); for (let i = 0; i < 300; i++) d.send({ dt: 500, interval: 1000 });
    eq(d.p().pioneer, 300000, 'R-BURST pioneer: the credit is the smaller of interval and at difference (150 s + 300 x 0.5 s)');
    d = driver(); d.send(); for (let i = 0; i < 150; i++) d.send(); d.send({ interval: 0 }); for (let i = 0; i < 100; i++) d.send();
    eq(d.p().pioneer, 150000, 'R-BURST pioneer: an interval of 0 with a positive at difference still restarts the run');
    d = driver(); d.send({ rank: 2 }); for (let i = 0; i < 100; i++) d.send({ rank: 2 }); d.stall(700); d.send({ rank: 2, dt: 400, interval: 400.6 }); for (let i = 0; i < 80; i++) d.send({ rank: 2 });
    eq(d.p().holder, 180000, 'R-BURST holder: the update after a settled stall with an interval 0.6 ms longer keeps the hold (100 + 0 + 0 + 80 s)');
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 200; i++) d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 5; i++) d.send({ rank: 1, mass: 10000, dt: 0, interval: 0 }); for (let i = 0; i < 100; i++) d.send({ rank: 1, mass: 10000 });
    eq(d.p().ruler, 300000, 'R-BURST ruler: equal-time updates keep the run and credit nothing (200 + 0 + 100 s)');
    { const r3: TrophyGroupCheckpoint = { version: 1, date: '01-10', revision: 3, schema: 1, data: { pioneer: 300000, hunter: 12, settler: 4500, holder: 150000, ruler: 0 } }; const m = day.create(r3);
        eq(m.checkpoint().data, r3.data, 'R-BURST a revision 3 checkpoint migrates as it is'); }

    // Checkpoints: completed and best progress persists, an unfinished run never stitches across a restore.
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 200; i++) d.send({ rank: 1, mass: 10000 });
    const cp = d.m.checkpoint(); d = driver(cp); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 150; i++) d.send({ rank: 1, mass: 10000 });
    eq(d.p().ruler, 200000, 'restore keeps the best run and starts a new one');
    assert.throws(() => day.create({ ...cp, data: { ...(cp.data as Progress), hunter: 26 } })); n++;
    assert.throws(() => day.create({ ...cp, data: { ...(cp.data as Progress), extra: 1 } })); n++;
    assert.throws(() => day.create({ ...cp, data: { ...(cp.data as Progress), settler: 1.5 } })); n++;
    eq(d.m.progress(5)[0].unit, 'seconds', 'timed objective unit'); eq(d.m.progress(5)[0].current, 200, 'objective counts whole seconds');

    // C05 (revision 5): the current run after the durable best (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit);
    d = driver(); d.send({ spawn: true }); for (let i = 0; i < 120; i++) d.send();
    eq(rows(d, 1), ['pioneer=120/300:seconds', 'pioneer-now=120/300:seconds'], 'C05 slot 1 during a run: the best and the current run');
    d.send({ mass: 999 }); for (let i = 0; i < 30; i++) d.send();
    eq(rows(d, 1), ['pioneer=120/300:seconds', 'pioneer-now=29/300:seconds'], 'C05 slot 1: a drop below 1,000 restarted the run, the second run shows below the best');
    d.stall(800); eq(rows(d, 1), ['pioneer=120/300:seconds', 'pioneer-now=29/300:seconds'], 'C05 slot 1: a settled stall keeps the run (no credit), as the rules do');
    d.send({ gap: true }); eq(rows(d, 1), ['pioneer=120/300:seconds', 'pioneer-now=0/300:seconds'], 'C05 slot 1: an unsettled gap restarts the run');
    eq(Object.keys(d.p()).sort(), ['holder', 'hunter', 'pioneer', 'ruler', 'settler'], 'C05 the attempt rows are never stored (checkpoint keys unchanged)');
    d = driver(); d.send({ rank: 2 }); for (let i = 0; i < 60; i++) d.send({ rank: 2 });
    eq(rows(d, 4), ['holder=60/180:seconds', 'holder-now=60/180:seconds'], 'C05 slot 4 during a Top 3 hold');
    d.send({ rank: 4 }); eq(rows(d, 4), ['holder=60/180:seconds', 'holder-now=0/180:seconds'], 'C05 slot 4: fourth place restarts the hold');
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 45; i++) d.send({ rank: 1, mass: 10000 });
    eq(rows(d, 5), ['ruler=45/300:seconds', 'ruler-now=45/300:seconds'], 'C05 slot 5 during a #1 hold at 10,000+');
    d.send({ rank: 1, mass: 9999 }); eq(rows(d, 5), ['ruler=45/300:seconds', 'ruler-now=0/300:seconds'], 'C05 slot 5: 9,999 mass restarts the hold');
    eq([rows(d, 2), rows(d, 3)], [['hunter=0/25:count'], ['settler=0/5000:mass']], 'C05 slots 2 and 3 show no attempt rows');
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 300; i++) d.send({ rank: 1, mass: 10000 });
    eq([rows(d, 1), rows(d, 4), rows(d, 5)], [['pioneer=300/300!:seconds'], ['holder=180/180!:seconds'], ['ruler=300/300!:seconds']], 'C05 a completed slot shows only its durable row');
    { const r4: TrophyGroupCheckpoint = { version: 1, date: '01-10', revision: 4, schema: 1, data: { pioneer: 250000, hunter: 7, settler: 4800, holder: 180000, ruler: 1000 } }; const m = day.create(r4);
        eq(m.checkpoint().data, r4.data, 'C05 a revision 4 checkpoint migrates as it is'); }
    const r4day = await C.loadDay('01-10', 4, async () => (new Function('DailyTrophies', read('../r4/day.js')) as (C: TrophySdkGlobal) => void)(C));
    assert.throws(() => r4day.create(day.create(null).checkpoint())); n++; // C05 revision 4 refuses a revision 5 checkpoint
    console.log('Day 10: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
