'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Conquer Expanding Land (category 01-10 r2): positive, boundary and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-10/r2/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly pioneer: number; readonly hunter: number; readonly settler: number; readonly holder: number; readonly ruler: number };
interface SendOptions {
    mass?: number; count?: number; dt?: number; interval?: number; rank?: number | null; fresh?: boolean; listed?: number; owner?: string | null;
    eats?: readonly TrophyConsumption[]; spawn?: boolean; gap?: boolean; eligible?: boolean; continuity?: boolean; units?: number; newLife?: boolean; skipInterval?: boolean;
}

(async () => {
    const C = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const A = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(C);
    const day = await C.loadDay('01-10', 2, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(C)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let n = 0;
    const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); n++; };
    eq(day.requiredCapabilities.map(x => x.id), desc.capabilities, 'description capability parity');
    eq(desc.apiVersion === 3 && desc.date === '01-10' && desc.revision === 2 && desc.trials.length === 5 &&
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
                consumption: eats };
            return m.acceptMask(last);
        }
        return { m, send, p: () => m.checkpoint().data as Progress, repeat: () => m.acceptMask(last!) };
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

    // Checkpoints: completed and best progress persists, an unfinished run never stitches across a restore.
    d = driver(); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 200; i++) d.send({ rank: 1, mass: 10000 });
    const cp = d.m.checkpoint(); d = driver(cp); d.send({ rank: 1, mass: 10000 }); for (let i = 0; i < 150; i++) d.send({ rank: 1, mass: 10000 });
    eq(d.p().ruler, 200000, 'restore keeps the best run and starts a new one');
    assert.throws(() => day.create({ ...cp, data: { ...(cp.data as Progress), hunter: 26 } })); n++;
    assert.throws(() => day.create({ ...cp, data: { ...(cp.data as Progress), extra: 1 } })); n++;
    assert.throws(() => day.create({ ...cp, data: { ...(cp.data as Progress), settler: 1.5 } })); n++;
    eq(d.m.progress(5)[0].unit, 'seconds', 'timed objective unit'); eq(d.m.progress(5)[0].current, 200, 'objective counts whole seconds');
    console.log('Day 10: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
