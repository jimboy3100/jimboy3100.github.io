'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The First Legend (category 01-01 r1): positive scenarios for every slot (slots 1-4 are not reached by
 * developers/tests/trophy-sdk.js) and their negative cases, through the real SDK machine and the generated
 * day.js. Run from the repository root: node LMexpress/challenges/days/01-01/r1/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = {
    readonly growth5k: number; readonly growth10k: number; readonly peak: number; readonly enemyCells: number; readonly enemyMass: number;
    readonly cells100: number; readonly cells1000: number; readonly cells3000: number; readonly combatMass: number; readonly hostileLoss: number;
    readonly clean: number; readonly fragment: number; readonly recovery: number; readonly top10Ms: number; readonly top3Ms: number;
    readonly firstMs: number; readonly climbs: number;
};
interface Cell { id: string; mass: number }
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-01', 1, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);

    function driver() {
        const m = day.create(null);
        let seq = 0, at = 0, life = 0, n = 0, cells: Cell[] = [], mask = 0, epoch = 1;
        let rank: TrophyRankView = { owner: null, rank: null, fresh: false, population: 0, epoch: 1, listed: 0, outside: false };
        const local = () => 'life' + life;
        const total = () => cells.reduce((s, c) => s + c.mass, 0);
        function frame(combat: readonly TrophyCombatEat[] = [], { dt = 500, spawn = false, births = 0 }: { dt?: number; spawn?: boolean; births?: number } = {}) {
            seq++; at += dt;
            const l = local();
            mask = m.acceptMask({ kind: 'frame', version: 1, stream: 's1', life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: true, spawnConfirmed: spawn,
                world: { mass: total(), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })) }, rank: { ...rank, owner: rank.rank === null ? null : l }, combat });
            return mask;
        }
        function settle() { seq++; const l = local(); mask = m.acceptMask({ kind: 'boundary', version: 1, stream: 's1', life: l, localLife: l, ownedLives: [l], seq, at, reason: 'combat-settled', complete: true }); return mask; }
        function spawn(mass = 200) { life++; cells = [{ id: 'c' + (++n), mass }]; return frame([], { spawn: true, births: 1 }); }
        const enemy = (mass: number, eater?: string): TrophyCombatEat => ({ kind: 'enemy', victim: 'e' + (++n), eater: eater || cells[0].id, victimOwner: 'remote' + n, eaterOwner: local(), mass });
        /* the own (single) cell eats one enemy cell per update */
        function eat(mass: number) { const e = enemy(mass); cells[0].mass += mass; return frame([e]); }
        function setMass(mass: number) { cells[0].mass = mass; }
        function setRank(r: Partial<TrophyRankView>) { rank = { owner: null, rank: null, fresh: false, population: 0, epoch: ++epoch, listed: 0, outside: false, ...r }; }
        return { m, frame, settle, spawn, eat, setMass, setRank, enemy, cells: () => cells, setCells: (c: Cell[]) => { cells = c; }, total, local, p: () => m.checkpoint().data as Progress, mask: () => mask };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: five lives grown from 250 or less to 5,000 with 2,000 enemy mass each, three lives to 10,000,
    // 50,000 enemy mass and 100 enemy cells.
    d = driver();
    for (let l = 0; l < 5; l++) { d.spawn(200); const goal = l < 3 ? 10000 : 5000; while (d.total() < goal) d.eat(400); }
    while (d.p().enemyMass < 50000 || d.p().enemyCells < 100) d.eat(400);
    eq('slot 1: five growth lives, three 10,000 lives, 50,000 mass, 100 cells', (d.mask() & 1) !== 0, true);
    eq('slot 1: counts', [d.p().growth5k, d.p().growth10k].join(), '5,3');
    d = driver(); d.spawn(300); while (d.total() < 5200) d.eat(400);
    eq('a life spawned above 250 is no growth life', d.p().growth5k, 0);
    d = driver(); d.spawn(200); d.setMass(5000); d.frame(); d.eat(400);
    eq('growth without 2,000 enemy mass is no growth life', d.p().growth5k, 0);
    // Slot 2: 200 cells of 100+, 25 of 1,000+, 5 of 3,000+, 150,000 combat mass, 15 clean attacks, efficiency 3;
    // credited at a complete combat settlement.
    d = driver(); d.spawn(5000);
    for (let i = 0; i < 5; i++) d.eat(3000);
    for (let i = 0; i < 20; i++) d.eat(2000);
    for (let i = 0; i < 175; i++) d.eat(600);
    eq('slot 2 waits for the settlement', (d.mask() & 2) !== 0, false);
    d.settle();
    eq('slot 2: complete settlement credits the segment', (d.mask() & 2) !== 0, true);
    eq('slot 2: counts', [d.p().cells100, d.p().cells1000, d.p().cells3000, d.p().clean].join(), '200,25,5,15');
    // Slot 3: five fragmentation cycles: 16 own cells from a single cell at the stage's mass, enemy mass eaten
    // by the fragments, then 15 own merges back to one cell keeping the stage's share of the mass.
    const FRAG = [[4000, 500], [6000, 1000], [8000, 1500], [10000, 2000], [12000, 3000]];
    d = driver(); d.spawn(200);
    for (const [base, eaten] of FRAG) {
        d.setCells([{ id: 'x' + base, mass: base }]); d.frame();
        const ids = Array.from({ length: 16 }, (_, i) => 'f' + base + '-' + i);
        d.setCells(ids.map(id => ({ id, mass: base / 16 }))); d.frame([], { births: 15 });
        const e = d.enemy(eaten, ids[1]); d.cells()[1].mass += eaten; d.frame([e]);
        for (let i = 15; i >= 1; i--) {
            const c = d.cells(), victim = c[i];
            c[0].mass += victim.mass; d.setCells(c.slice(0, i));
            d.frame([{ kind: 'merge', victim: victim.id, eater: c[0].id, victimOwner: d.local(), eaterOwner: d.local(), mass: victim.mass }]);
        }
    }
    eq('slot 3: five fragmentation cycles', [d.p().fragment, (d.mask() & 4) !== 0].join(), '5,true');
    d = driver(); d.spawn(200); d.setCells([{ id: 'x', mass: 4000 }]); d.frame();
    { const ids = Array.from({ length: 16 }, (_, i) => 'f' + i); d.setCells(ids.map(id => ({ id, mass: 250 }))); d.frame([], { births: 15 });
        for (let i = 15; i >= 1; i--) { const c = d.cells(), v = c[i]; c[0].mass += v.mass; d.setCells(c.slice(0, i)); d.frame([{ kind: 'merge', victim: v.id, eater: c[0].id, victimOwner: d.local(), eaterOwner: d.local(), mass: v.mass }]); } }
    eq('a cycle without the stage\'s enemy mass is not counted', d.p().fragment, 0);
    // Slot 4: five recoveries: a hostile loss of the stage's share within 15 s from the stage's mass, then back
    // to the stage's factor of the baseline with 40% of the regained mass from enemies.
    const REC = [[3000, 0.5, 1.1], [5000, 0.6, 1.1], [8000, 0.65, 1.1], [10000, 0.7, 1.2], [15000, 0.75, 1.2]];
    d = driver(); d.spawn(200);
    for (const [base, share, back] of REC) {
        d.setCells([{ id: 'r' + base, mass: base }]); d.frame();
        const lost = base * share;
        d.setMass(base - lost); d.frame([{ kind: 'loss', victim: 'piece' + base, eater: 'hunter' + base, victimOwner: d.local(), eaterOwner: 'remote-h' + base, mass: lost }]);
        while (d.total() < base * back) d.eat(500);
    }
    eq('slot 4: five recoveries', [d.p().recovery, (d.mask() & 8) !== 0].join(), '5,true');
    d = driver(); d.spawn(200); d.setCells([{ id: 'r', mass: 3000 }]); d.frame(); d.setMass(2000); d.frame([{ kind: 'loss', victim: 'p', eater: 'h', victimOwner: d.local(), eaterOwner: 'remote-h', mass: 1000 }]);
    while (d.total() < 3300) d.eat(500);
    eq('a loss below the stage\'s share is no recovery', d.p().recovery, 0);
    // Slot 5: 90 min in the top ten, 45 in the top three, 20 in first place at 10,000+, 10 climbs from outside the
    // listed rows to first place in observed lives, a peak of 25,000, 250,000 enemy mass and 500 enemy cells.
    d = driver();
    for (let l = 0; l < 10; l++) {
        d.spawn(200); d.setRank({ fresh: true, population: 10, listed: 10, outside: true }); d.frame();
        d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame();
    }
    eq('ten climbs', d.p().climbs, 10);
    d.setMass(25000); d.frame();
    for (let t = 0; t < 3300; t++) { if (t < 500) d.eat(500); else d.frame([], { dt: 2000 }); }
    eq('slot 5: the whole legend', (d.mask() & 16) !== 0, true);
    eq('slot 5: counts', [d.p().top10Ms >= 5400000, d.p().firstMs >= 1200000, d.p().peak >= 25000, d.p().enemyCells >= 500].join(), 'true,true,true,true');
    d = driver(); d.spawn(200); d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame();
    eq('first place without being outside the listed rows first is no climb', d.p().climbs, 0);
    d = driver(); d.spawn(200); d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame(); for (let t = 0; t < 30; t++) d.frame([], { dt: 2000 });
    eq('first place below 10,000 mass is no first-place time', [d.p().firstMs, d.p().top3Ms > 0].join(), '0,true');
    console.log('The First Legend (01-01 r1): ' + passed + ' checks passed');
}
run().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });
