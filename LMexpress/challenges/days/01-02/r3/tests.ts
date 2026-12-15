'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Art of the Popsplit (category 01-02 r3, #238 DC-C05: slot 5 shows the popsplits of this life after its durable
 * rows, never stored; the checks marked C05, the migration of a revision 2 checkpoint and its refusal by revision 2).
 * Revision 2's checks (#223 R2-1): positive popsplit sequences for every slot (the slots 4 and 5
 * scenarios that developers/tests/trophy-sdk.js does not reach), with their negative cases, through the real
 * SDK machine and the generated day.js. Run from the repository root: node LMexpress/challenges/days/01-02/r3/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly pops: number; readonly substantial: number; readonly doubles: number; readonly nearEqual: number; readonly clean: number; readonly giant: number; readonly capturedMass: number; readonly tripleLives: number };
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-02', 3, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);

    function driver() {
        const m = day.create(null);
        let seq = 0, at = 0, life = 0, n = 0, mass = 3000, mask = 0;
        const local = () => 'life' + life;
        function frame(events: readonly TrophySplitInteraction[] = [], { dt = 300, spawn = false, continuity = true }: { dt?: number; spawn?: boolean; continuity?: boolean } = {}) {
            seq++; at += dt;
            const l = local();
            mask = m.acceptMask({ kind: 'frame', version: 1, stream: 's1', life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity, spawnConfirmed: spawn,
                world: { mass, count: mass > 0 ? 1 : 0 }, splitInteractions: events });
            return mask;
        }
        function spawn(observed = true) { life++; mass = 3000; return frame([], { spawn: observed, continuity: observed }); }
        /* one popsplit: a split of the own cell, the enemy (target) eats the bait child, the target touches an
         * ordinary virus nearby after growing, and the own cell captures the popped target smaller than before */
        function pop({ target = 3500, capture = 2000, start = 3000, virusRatio = 1.1, captureRatio = null, late = 0, own = 'remote', double = false, triple = false, killSplit = false, count = 1 }: { target?: number; capture?: number; start?: number; virusRatio?: number; captureRatio?: number | null; late?: number; own?: string; double?: boolean; triple?: boolean; killSplit?: boolean; count?: number } = {}) {
            const k = ++n, l = local(), act = 'a' + k, child = 'c' + k, tgt = 't' + k, owner = own + k;
            mass = start;
            frame([{ kind: 'split', action: act, owner: l, children: [child], beforeMass: start, beforeCount: count }]);
            if (double) frame([{ kind: 'split', action: act + 'b', owner: l, children: [child + 'b'], beforeMass: start, beforeCount: count * 2 }], { dt: 100 });
            if (triple) frame([{ kind: 'split', action: act + 'c', owner: l, children: [child + 'c'], beforeMass: start, beforeCount: count * 4 }], { dt: 100 });
            const bait = count > 1 ? Math.max(0.06 * target, 60) : start / 2;
            frame([{ kind: 'loss', eater: tgt, eaterOwner: owner, victim: child, victimOwner: l, mass: bait, eaterMass: target }]);
            frame([{ kind: 'virus', eater: tgt, eaterOwner: owner, virus: 'v' + k, beforeMass: target * virusRatio, ordinaryNearby: true }]);
            if (killSplit) frame([{ kind: 'split', action: act + 'k', owner: l, children: [child + 'k'], beforeMass: start - bait, beforeCount: count * 2 }], { dt: 100 });
            mass = start - bait + capture;
            frame([{ kind: 'capture', eater: 'own', eaterOwner: l, victim: tgt, victimOwner: owner, mass: captureRatio === null ? capture : target * captureRatio }], { dt: 300 + late });
            return frame([], { dt: 1500 });
        }
        function die() { mass = 0; return frame(); }
        return { m, spawn, pop, frame, die, p: () => m.checkpoint().data as Progress, mask: () => mask };
    }
    let d: ReturnType<typeof driver>;
    // #223 R2-1: the geometry the rules are fitted to (popsplit-scan in INVENTORY.md R2-1): a big cell and a small
    // one split (beforeCount 2); the small new piece is the bait, a big half eats the popped target.
    // Slot 1: three popsplits, one against 1,000+.
    d = driver(); d.spawn(); d.pop({ target: 900, capture: 520, start: 2000, count: 2 }); d.pop({ target: 900, capture: 520, start: 2000, count: 2 });
    eq('two popsplits are not slot 1', (d.mask() & 1) !== 0, false);
    d.pop({ target: 900, capture: 520, start: 2000, count: 2 });
    eq('three popsplits under 1,000 are not slot 1 (one of 1,000+ needed)', [d.p().pops, d.p().substantial, (d.mask() & 1) !== 0].join(), '3,0,false');
    d.pop({ target: 1000, capture: 575, start: 1600, count: 2 });
    eq('slot 1: three popsplits including one of 1,000+', (d.mask() & 1) !== 0, true);
    // Slot 2: three double popsplits from a two-cell start (no one-cell start needed in r2).
    d = driver(); d.spawn(); for (let i = 0; i < 2; i++) d.pop({ double: true, count: 2, start: 4000, target: 1100, capture: 640 });
    eq('two doubles are not slot 2', [d.p().doubles, (d.mask() & 2) !== 0].join(), '2,false');
    d.pop({ double: true, count: 2, start: 4000, target: 1100, capture: 640 });
    eq('slot 2: three double popsplits from a two-cell start', [d.p().doubles, (d.mask() & 2) !== 0].join(), '3,true');
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) d.pop({ double: true, count: 2, start: 4000, target: 1100, capture: 640, killSplit: true });
    eq('a split after the sacrifice voids the double (still a popsplit)', [d.p().doubles, d.p().pops].join(), '0,3');
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) d.pop({ double: true, triple: true, count: 2, start: 4000, target: 1100, capture: 640 });
    eq('three splits before the sacrifice are no double', [d.p().doubles, d.p().pops].join(), '0,3');
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) d.pop({ double: true, count: 2, start: 4000, target: 900, capture: 520 });
    eq('doubles against targets under 1,000 do not count', d.p().doubles, 0);
    // Slot 3: five near-equal popsplits (target 50-100% of the pre-split combined mass), any start count.
    d = driver(); d.spawn(); for (let i = 0; i < 4; i++) d.pop({ count: 2, start: 2000, target: 1100, capture: 640 });
    eq('four near-equal popsplits are not slot 3', [d.p().nearEqual, (d.mask() & 4) !== 0].join(), '4,false');
    d.pop({ count: 2, start: 2000, target: 1100, capture: 640 });
    eq('slot 3: five near-equal popsplits from a two-cell start', [d.p().nearEqual, (d.mask() & 4) !== 0].join(), '5,true');
    d = driver(); d.spawn(); for (let i = 0; i < 5; i++) d.pop({ count: 2, start: 2400, target: 1100, capture: 640 });
    eq('a target under 50% of the combined mass is not near-equal', d.p().nearEqual, 0);
    // Slot 4: eight clean popsplits against 1,000+ and three against 3,000+.
    d = driver(); d.spawn(); for (let i = 0; i < 8; i++) d.pop({ count: 2, start: 2000, target: 1100, capture: 640 });
    eq('eight clean popsplits without giants are not slot 4', [d.p().clean, d.p().giant, (d.mask() & 8) !== 0].join(), '8,0,false');
    for (let i = 0; i < 3; i++) d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 });
    eq('slot 4: eight clean and three giant popsplits', [d.p().giant, (d.mask() & 8) !== 0].join(), '3,true');
    d = driver(); d.spawn(); for (let i = 0; i < 7; i++) d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 });
    eq('seven clean popsplits are not slot 4', [d.p().clean, (d.mask() & 8) !== 0].join(), '7,false');
    d = driver(); d.spawn(); for (let i = 0; i < 15; i++) d.pop({ target: 2999, capture: 2000 });
    eq('targets of 2,999 are not giant (slot 4 open)', [d.p().giant, (d.mask() & 8) !== 0].join(), '0,false');
    d = driver(); d.spawn(); for (let i = 0; i < 8; i++) d.pop({ capture: 400, start: 3000 });
    eq('a capture that leaves the own mass below the start is not clean', [d.p().clean, d.p().pops].join(), '0,8');
    d = driver(); d.spawn(); d.pop({ captureRatio: 0.85 });
    eq('a capture above 80% of the target is no popsplit', d.p().pops, 0);
    d = driver(); d.spawn(); d.pop({ late: 2000 });
    eq('a capture more than 2 s after the pop is no popsplit', d.p().pops, 0);
    d = driver(); d.spawn(); d.pop({ virusRatio: 1.0 });
    eq('a target that did not grow by 5% before the virus is no popsplit', d.p().pops, 0);
    // Slot 5: 25 popsplits, 8 giant, 12 clean, three in each of four observed lives, 15,000 captured mass.
    d = driver(); for (let l = 0; l < 4; l++) { d.spawn(); for (let i = 0; i < 4; i++) d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 }); }
    for (let i = 0; i < 9; i++) d.pop({ count: 2, start: 2000, target: 1100, capture: 640 });
    eq('slot 5: 25 popsplits over four lives', (d.mask() & 16) !== 0, true);
    eq('slot 5: counts', [d.p().pops, d.p().giant, d.p().clean, d.p().tripleLives, d.p().capturedMass >= 15000].join(), '25,16,25,4,true');
    d = driver(); for (let l = 0; l < 4; l++) { d.spawn(); for (let i = 0; i < 6; i++) d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 }); }
    eq('24 popsplits are not slot 5', [d.p().pops, (d.mask() & 16) !== 0].join(), '24,false');
    d = driver(); for (let l = 0; l < 3; l++) { d.spawn(); for (let i = 0; i < 9; i++) d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 }); }
    eq('three triple lives are not four (slot 5 open)', [d.p().tripleLives, (d.mask() & 16) !== 0].join(), '3,false');
    // R2-1 stalls: a break between popsplits ends no life's count; an unobserved spawn is never a counted life.
    d = driver(); for (let l = 0; l < 4; l++) { d.spawn(); for (let i = 0; i < 3; i++) { d.frame([], { continuity: false }); d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 }); } }
    eq('breaks between the popsplits of a life keep its count', d.p().tripleLives, 4);
    d = driver(); for (let l = 0; l < 4; l++) { d.spawn(false); for (let i = 0; i < 3; i++) d.pop({ count: 2, start: 5600, target: 3200, capture: 1800 }); }
    eq('lives whose spawn was not observed are not counted', [d.p().pops, d.p().tripleLives].join(), '12,0');
    d = driver(); for (let l = 0; l < 4; l++) { d.spawn(); for (let i = 0; i < 7; i++) d.pop({ count: 2, start: 2000, target: 1100, capture: 640 }); }
    eq('popsplits without 3,000+ targets are not slot 5', [d.p().pops, d.p().giant, (d.mask() & 16) !== 0].join(), '28,0,false');
    // C05 (revision 3): slot 5 shows the popsplits of this life after its five durable rows (display only).
    const show = (r: TrophyObjective) => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit;
    const att = (x: ReturnType<typeof driver>, s: TrophySlot) => x.m.progress(s).slice(s === 5 ? 5 : s === 1 || s === 4 ? 2 : 1).map(show).join(' ');
    const giant = { count: 2, start: 5600, target: 3200, capture: 1800 };
    d = driver(); d.spawn(); d.pop(giant); d.pop(giant);
    eq('C05 slot 5 during a life: durable rows, then the popsplits of this life', d.m.progress(5).map(show).join(' '),
        'popsplits=2/25:count targets-3000=2/8:count clean-popsplits=2/12:count triple-lives=0/4:count directly-captured-mass=3600/15000:mass life-pops=2/3:count');
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).length, 8);
    eq('C05 slots 1 to 4 show no attempt row (a sequence lasts seconds)', [1, 2, 3, 4].map(s => d.m.progress(s as TrophySlot).length).join(), '2,1,1,2');
    d.frame([], { continuity: false }); d.frame();
    eq('C05 slot 5: a break keeps the life\'s count (as the rule does)', att(d, 5), 'life-pops=2/3:count');
    d.die();
    eq('C05 slot 5: the life\'s cells gone, the count shows 0', att(d, 5), 'life-pops=0/3:count');
    d.spawn();
    eq('C05 slot 5: a new life starts at 0', att(d, 5), 'life-pops=0/3:count');
    d.pop(giant); d.pop(giant); d.pop(giant);
    eq('C05 slot 5: a credited triple life shows 0', [d.p().tripleLives, att(d, 5)].join(), '1,life-pops=0/3:count');
    d = driver(); d.spawn(false); d.pop(giant);
    eq('C05 slot 5: an unobserved spawn shows 0', att(d, 5), 'life-pops=0/3:count');
    d = driver(); for (let l = 0; l < 4; l++) { d.spawn(); for (let i = 0; i < 4; i++) d.pop(giant); }
    for (let i = 0; i < 9; i++) d.pop({ count: 2, start: 2000, target: 1100, capture: 640 });
    eq('C05 a completed slot shows only its durable rows', d.m.progress(5).map(show).join(' '),
        'popsplits=25/25!:count targets-3000=16/8!:count clean-popsplits=25/12!:count triple-lives=4/4!:count directly-captured-mass=34560/15000!:mass');
    const cp = d.m.checkpoint();
    eq('C05 a revision 2 checkpoint is migrated as it is', JSON.stringify(day.create({ ...cp, revision: 2 }).checkpoint().data), JSON.stringify(cp.data));
    const r2day = await sdk.loadDay('01-02', 2, async () => (new Function('DailyTrophies', read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r2day.create(day.create(null).checkpoint()); } catch (e) { refused = true; }
    eq('C05 revision 2 refuses a revision 3 checkpoint', refused, true);
    console.log('The Art of the Popsplit (01-02 r3): ' + passed + ' checks passed');
}
run().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });
