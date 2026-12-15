'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The First Legend (category 01-01 r3, #238 DC-C05: the running attempts are shown after the durable rows, never stored;
 * the checks marked C05, the migration of a revision 2 checkpoint and its refusal by revision 2). Revision 2's checks
 * (#223 R1-1): positive scenarios for every slot (slots 1-4 are not reached by
 * developers/tests/trophy-sdk.js) and their negative cases, through the real SDK machine and the generated
 * day.js. Run from the repository root: node LMexpress/challenges/days/01-01/r3/tests.js */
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
    const day = await sdk.loadDay('01-01', 3, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);

    function driver() {
        const m = day.create(null);
        let seq = 0, at = 0, life = 0, n = 0, cells: Cell[] = [], mask = 0, epoch = 1, stream = 's1', streams = 1;
        let rank: TrophyRankView = { owner: null, rank: null, fresh: false, population: 0, epoch: 1, listed: 0, outside: false };
        const local = () => 'life' + life;
        const total = () => cells.reduce((s, c) => s + c.mass, 0);
        function frame(combat: readonly TrophyCombatEat[] = [], { dt = 500, spawn = false, births = 0 }: { dt?: number; spawn?: boolean; births?: number } = {}) {
            seq++; at += dt;
            const l = local();
            mask = m.acceptMask({ kind: 'frame', version: 1, stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: true, spawnConfirmed: spawn,
                world: { mass: total(), count: cells.length, births, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })) }, rank: { ...rank, owner: rank.rank === null ? null : l }, combat });
            return mask;
        }
        function settle() { seq++; const l = local(); mask = m.acceptMask({ kind: 'boundary', version: 1, stream, life: l, localLife: l, ownedLives: [l], seq, at, reason: 'combat-settled', complete: true }); return mask; }
        /* a stall: settled complete first (an update arrived late, nothing lost) or not; then the gap and a new stream */
        function stall(settled: boolean) { if (settled) settle(); else { seq++; const l = local(); m.acceptMask({ kind: 'boundary', version: 1, stream, life: l, localLife: l, ownedLives: [l], seq, at, reason: 'gap' }); } stream = 's' + (++streams); }
        /* an update the runtime refuses (incomplete): it only takes a sequence number */
        function incomplete() { seq++; at += 40; const l = local(); m.acceptMask({ kind: 'frame', version: 1, stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: false, spawnConfirmed: false,
            world: { mass: total(), count: cells.length, births: 0, cells: cells.map(c => ({ id: c.id, mass: c.mass, owner: l })) }, rank: { ...rank, owner: null }, combat: [] }); }
        function spawn(mass = 200) { life++; cells = [{ id: 'c' + (++n), mass }]; return frame([], { spawn: true, births: 1 }); }
        const enemy = (mass: number, eater?: string): TrophyCombatEat => ({ kind: 'enemy', victim: 'e' + (++n), eater: eater || cells[0].id, victimOwner: 'remote' + n, eaterOwner: local(), mass });
        /* the own (single) cell eats one enemy cell per update */
        function eat(mass: number) { const e = enemy(mass); cells[0].mass += mass; return frame([e]); }
        function setMass(mass: number) { cells[0].mass = mass; }
        function setRank(r: Partial<TrophyRankView>) { rank = { owner: null, rank: null, fresh: false, population: 0, epoch: ++epoch, listed: 0, outside: false, ...r }; }
        return { m, frame, settle, stall, incomplete, spawn, eat, setMass, setRank, enemy, cells: () => cells, setCells: (c: Cell[]) => { cells = c; }, total, local, p: () => m.checkpoint().data as Progress, mask: () => mask };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: two lives grown from 250 or less to 3,000 with 1,000 enemy mass each, 10,000 enemy mass, 30 cells.
    d = driver();
    for (let l = 0; l < 2; l++) { d.spawn(200); while (d.total() < 3000) d.eat(400); }
    eq('slot 1 needs the cumulative enemy mass', [d.p().growth5k, (d.mask() & 1) !== 0].join(), '2,false');
    while (d.p().enemyMass < 10000 || d.p().enemyCells < 30) d.eat(400);
    eq('slot 1: two growth lives, 10,000 mass, 30 cells', (d.mask() & 1) !== 0, true);
    d = driver(); d.spawn(200); while (d.total() < 3000) d.eat(400); while (d.p().enemyCells < 30) d.eat(400);
    eq('one growth life is not slot 1', [d.p().growth5k, (d.mask() & 1) !== 0].join(), '1,false');
    d = driver(); d.spawn(300); while (d.total() < 3200) d.eat(400);
    eq('a life spawned above 250 is no growth life', d.p().growth5k, 0);
    d = driver(); d.spawn(200); d.setMass(3000); d.frame(); d.eat(400);
    eq('growth without 1,000 enemy mass is no growth life', d.p().growth5k, 0);
    // R1-1 stalls: a settled stall keeps the growth attempt; an unsettled gap ends it.
    d = driver(); d.spawn(200); while (d.total() < 1500) d.eat(400); d.stall(true); d.frame([], { dt: 900 }); while (d.total() < 3000) d.eat(400);
    eq('a settled stall keeps the growth life', d.p().growth5k, 1);
    d = driver(); d.spawn(200); while (d.total() < 1500) d.eat(400); d.stall(false); d.frame([], { dt: 900 }); while (d.total() < 3000) d.eat(400);
    eq('an unsettled gap ends the growth life', d.p().growth5k, 0);
    d = driver(); d.spawn(200); while (d.total() < 1500) d.eat(400); d.stall(true); d.incomplete(); d.frame([], { dt: 900 }); while (d.total() < 3000) d.eat(400);
    eq('an incomplete update right after the settled boundary ends the growth life (R-STALL)', d.p().growth5k, 0);
    // Slot 2: 60 cells of 100+, 8 of 1,000+, 1 of 3,000+, 25,000 combat mass, 5 clean attacks, efficiency 2;
    // credited at a complete combat settlement.
    d = driver(); d.spawn(5000);
    d.eat(3000);
    for (let i = 0; i < 7; i++) d.eat(1000);
    for (let i = 0; i < 52; i++) d.eat(200);
    eq('slot 2 needs 25,000 combat mass', d.settle() & 2, 0);
    for (let i = 0; i < 30; i++) d.eat(300);
    eq('slot 2 waits for the settlement', (d.mask() & 2) !== 0, false);
    d.settle();
    eq('slot 2: complete settlement credits the segment', (d.mask() & 2) !== 0, true);
    eq('slot 2: counts', [d.p().cells100, d.p().cells1000, d.p().cells3000, d.p().clean >= 5, d.p().combatMass].join(), '90,8,1,true,29400');
    d = driver(); d.spawn(5000); for (let i = 0; i < 8; i++) d.eat(1000); for (let i = 0; i < 52; i++) d.eat(400); d.settle();
    eq('no cell of 3,000+ is not slot 2', [d.p().cells3000, (d.mask() & 2) !== 0].join(), '0,false');
    d = driver(); d.spawn(5000); d.eat(3000); for (let i = 0; i < 7; i++) d.eat(1000); for (let i = 0; i < 82; i++) d.eat(300);
    d.setMass(d.total() - 18000); d.frame([{ kind: 'loss', victim: 'big', eater: 'h', victimOwner: d.local(), eaterOwner: 'remote-h', mass: 18000 }]); d.settle();
    eq('combat efficiency under 2:1 is not slot 2', (d.mask() & 2) !== 0, false);
    // Slot 3: three fragmentation cycles: 16 own cells from a single cell at the stage's mass, enemy mass eaten
    // by the fragments, then 15 own merges back to one cell keeping the stage's share of the mass.
    function cycle(d: ReturnType<typeof driver>, base: number, eaten: number, mid?: () => void) {
        d.setCells([{ id: 'x' + base, mass: base }]); d.frame();
        const ids = Array.from({ length: 16 }, (_, i) => 'f' + base + '-' + i);
        d.setCells(ids.map(id => ({ id, mass: base / 16 }))); d.frame([], { births: 15 });
        const e = d.enemy(eaten, ids[1]); d.cells()[1].mass += eaten; d.frame([e]);
        for (let i = 15; i >= 1; i--) {
            if (i === 8 && mid) mid();
            const c = d.cells(), victim = c[i];
            c[0].mass += victim.mass; d.setCells(c.slice(0, i));
            d.frame([{ kind: 'merge', victim: victim.id, eater: c[0].id, victimOwner: d.local(), eaterOwner: d.local(), mass: victim.mass }]);
        }
    }
    const FRAG = [[3000, 300], [5000, 600], [8000, 1000]];
    d = driver(); d.spawn(200);
    for (const [base, eaten] of FRAG.slice(0, 2)) cycle(d, base, eaten);
    eq('two cycles are not slot 3', [d.p().fragment, (d.mask() & 4) !== 0].join(), '2,false');
    cycle(d, 8000, 1000, () => d.stall(true));
    eq('slot 3: three fragmentation cycles (a settled stall inside the third)', [d.p().fragment, (d.mask() & 4) !== 0].join(), '3,true');
    d = driver(); d.spawn(200); cycle(d, 3000, 300, () => d.stall(false));
    eq('an unsettled gap ends the cycle', d.p().fragment, 0);
    d = driver(); d.spawn(200); cycle(d, 3000, 299);
    eq('a cycle without the stage\'s enemy mass is not counted', d.p().fragment, 0);
    // Slot 4: three recoveries: a hostile loss of the stage's share within 15 s from the stage's mass, then back
    // to 110% of the baseline with 40% of the regained mass from enemies.
    const REC = [[3000, 0.5], [5000, 0.55], [8000, 0.6]];
    d = driver(); d.spawn(200);
    for (const [base, share] of REC) {
        d.setCells([{ id: 'r' + base, mass: base }]); d.frame();
        const lost = base * share;
        d.setMass(base - lost); d.frame([{ kind: 'loss', victim: 'piece' + base, eater: 'hunter' + base, victimOwner: d.local(), eaterOwner: 'remote-h' + base, mass: lost }]);
        if (base === 8000) d.stall(true);
        while (d.total() < base * 1.1) d.eat(500);
    }
    eq('slot 4: three recoveries (a settled stall inside the third)', [d.p().recovery, (d.mask() & 8) !== 0].join(), '3,true');
    d = driver(); d.spawn(200); d.setCells([{ id: 'r', mass: 3000 }]); d.frame(); d.setMass(2000); d.frame([{ kind: 'loss', victim: 'p', eater: 'h', victimOwner: d.local(), eaterOwner: 'remote-h', mass: 1000 }]);
    while (d.total() < 3300) d.eat(500);
    eq('a loss below the stage\'s share is no recovery', d.p().recovery, 0);
    // Slot 5: 30 min in the top ten, 15 in the top three, 5 in first place at 10,000+, 3 climbs from outside the
    // listed rows to first place in observed lives, a peak of 20,000, 75,000 enemy mass and 300 enemy cells.
    d = driver();
    for (let l = 0; l < 3; l++) {
        d.spawn(200); d.setRank({ fresh: true, population: 10, listed: 10, outside: true }); d.frame();
        if (l === 2) d.stall(true);
        d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame();
    }
    eq('three climbs (the third across a settled stall)', d.p().climbs, 3);
    d.setMass(20000); d.frame();
    for (let t = 0; t < 1300; t++) { if (t < 300) d.eat(250); else d.frame([], { dt: 2000 }); }
    eq('slot 5: the whole legend', (d.mask() & 16) !== 0, true);
    eq('slot 5: counts', [d.p().top10Ms >= 1800000, d.p().firstMs >= 300000, d.p().peak >= 20000, d.p().enemyCells >= 300, d.p().enemyMass >= 75000].join(), 'true,true,true,true,true');
    d = driver(); d.spawn(200); d.setRank({ fresh: true, population: 10, listed: 10, outside: true }); d.frame(); d.stall(false); d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame();
    eq('an unsettled gap ends the climb', d.p().climbs, 0);
    d = driver(); d.spawn(200); d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame();
    eq('first place without being outside the listed rows first is no climb', d.p().climbs, 0);
    d = driver(); d.spawn(200); d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame(); for (let t = 0; t < 30; t++) d.frame([], { dt: 2000 });
    eq('first place below 10,000 mass is no first-place time', [d.p().firstMs, d.p().top3Ms > 0].join(), '0,true');
    d = driver(); d.spawn(200); d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame(); d.frame(); const before = d.p().top10Ms; d.stall(true); d.frame([], { dt: 3000 });
    eq('the interval across a settled stall is never credited', d.p().top10Ms, before);
    // C05 (revision 3): the running attempts after the durable rows (display only, never stored or a stage).
    const DURABLE = [0, 3, 6, 1, 1, 7];
    const show = (r: TrophyObjective) => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit;
    const att = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).slice(DURABLE[s]).map(show).join(' ');
    d = driver(); d.spawn(200); d.eat(300); d.eat(300);
    eq('C05 slot 1 during a growth life: durable rows, then the enemy mass and the mass of this life', d.m.progress(1).map(show).join(' '),
        'growth-lives=0/2:count enemy-mass=600/10000:mass enemy-cells=2/30:count growth-enemy=600/1000:mass growth-mass=800/3000:mass');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).length, 17);
    d.stall(true); d.frame([], { dt: 900 });
    eq('C05 slot 1: a settled stall keeps the growth life', att(d, 1), 'growth-enemy=600/1000:mass growth-mass=800/3000:mass');
    d.stall(false); d.frame([], { dt: 900 });
    eq('C05 slot 1: an unsettled gap ends it', att(d, 1), 'growth-enemy=0/1000:mass growth-mass=0/3000:mass');
    d = driver(); d.spawn(300); d.eat(300);
    eq('C05 slot 1: a life spawned above 250 shows no growth life', att(d, 1), 'growth-enemy=0/1000:mass growth-mass=0/3000:mass');
    d = driver(); for (let l = 0; l < 2; l++) { d.spawn(200); while (d.total() < 3000) d.eat(400); } while (d.p().enemyMass < 10000 || d.p().enemyCells < 30) d.eat(400);
    eq('C05 a completed slot shows only its durable rows', d.m.progress(1).map(show).join(' '), 'growth-lives=2/2!:count enemy-mass=12000/10000!:mass enemy-cells=30/30!:count');
    d = driver(); d.spawn(5000); d.eat(300); d.eat(300); d.eat(300);
    eq('C05 slot 2: the running clean attack', att(d, 2), 'clean-cells=3/5:count clean-mass=900/2000:mass');
    eq('C05 slot 2: the six durable rows stay first', d.m.progress(2).length, 8);
    for (let i = 0; i < 46; i++) d.frame([], { dt: 2000 });
    eq('C05 slot 2: entries over 90 s old are not shown', att(d, 2), 'clean-cells=0/5:count clean-mass=0/2000:mass');
    d = driver(); d.spawn(5000); d.eat(300); d.eat(300);
    d.setMass(d.total() - 100); d.frame([{ kind: 'loss', victim: 'bit', eater: 'h', victimOwner: d.local(), eaterOwner: 'remote-h', mass: 100 }]);
    eq('C05 slot 2: a loss ends the clean attack', att(d, 2), 'clean-cells=0/5:count clean-mass=0/2000:mass');
    let mid = '';
    d = driver(); d.spawn(200); cycle(d, 3000, 300, () => { mid = att(d, 3); });
    eq('C05 slot 3: the running cycle (7 merges)', mid, 'cycle-merges=7/15:count cycle-enemy=300/300:mass');
    eq('C05 slot 3: after the counted cycle the next stage starts at 0', [d.p().fragment, att(d, 3)].join(), '1,cycle-merges=0/15:count cycle-enemy=0/600:mass');
    d = driver(); d.spawn(200); cycle(d, 3000, 300, () => { d.stall(false); mid = att(d, 3); });
    eq('C05 slot 3: an unsettled gap ends the cycle', mid, 'cycle-merges=0/15:count cycle-enemy=0/300:mass');
    d = driver(); d.spawn(200); d.setCells([{ id: 'r', mass: 3000 }]); d.frame();
    eq('C05 slot 4: no rows while no attack runs', att(d, 4), '');
    d.setMass(2000); d.frame([{ kind: 'loss', victim: 'p1', eater: 'h', victimOwner: d.local(), eaterOwner: 'remote-h', mass: 1000 }]);
    eq('C05 slot 4: the attack phase', att(d, 4), 'attack-lost=1000/1500:mass recovery-mass=0/3300:mass recovery-enemy=0/0:mass');
    d.setMass(1500); d.frame([{ kind: 'loss', victim: 'p2', eater: 'h', victimOwner: d.local(), eaterOwner: 'remote-h', mass: 500 }]); d.eat(500);
    eq('C05 slot 4: the recovery phase', att(d, 4), 'attack-lost=1500/1500:mass recovery-mass=2000/3300:mass recovery-enemy=500/200:mass');
    d.stall(false); d.frame([], { dt: 900 });
    eq('C05 slot 4: an unsettled gap ends the recovery', att(d, 4), '');
    d = driver(); d.spawn(200); d.setRank({ fresh: true, population: 10, listed: 10, outside: true }); d.frame();
    eq('C05 slot 5: confirmed outside the top ten this life', att(d, 5), 'climb-outside=1/1:count');
    d.setRank({ fresh: true, rank: 1, population: 10, listed: 10 }); d.frame();
    eq('C05 slot 5: the climb is credited, the row restarts', [d.p().climbs, att(d, 5)].join(), '1,climb-outside=0/1:count');
    d = driver(); d.spawn(200); d.setRank({ fresh: true, population: 10, listed: 10, outside: true }); d.frame(); d.stall(false); d.setRank({ fresh: true, rank: 5, population: 10, listed: 10 }); d.frame();
    eq('C05 slot 5: an unsettled gap ends it (rank 5 after it)', att(d, 5), 'climb-outside=0/1:count');
    d = driver(); d.spawn(200); d.setRank({ fresh: true, population: 10, listed: 10, outside: true }); d.frame(); d.setCells([]); d.frame();
    eq('C05 slot 5: a death ends it', att(d, 5), 'climb-outside=0/1:count');
    d = driver(); d.spawn(200); for (const [base, eaten] of FRAG.slice(0, 2)) cycle(d, base, eaten);
    const cp = d.m.checkpoint();
    eq('C05 a revision 2 checkpoint is migrated as it is', JSON.stringify(day.create({ ...cp, revision: 2 }).checkpoint().data), JSON.stringify(cp.data));
    const r2day = await sdk.loadDay('01-01', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; }
    eq('C05 revision 2 refuses a revision 3 checkpoint', refused, true);
    console.log('The First Legend (01-01 r3): ' + passed + ' checks passed');
}
run().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });
