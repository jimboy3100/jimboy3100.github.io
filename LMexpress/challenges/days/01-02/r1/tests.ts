'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Art of the Popsplit (category 01-02 r1): positive popsplit sequences for every slot (the slots 4 and 5
 * scenarios that developers/tests/trophy-sdk.js does not reach), with their negative cases, through the real
 * SDK machine and the generated day.js. Run from the repository root: node LMexpress/challenges/days/01-02/r1/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly pops: number; readonly substantial: number; readonly doubles: number; readonly nearEqual: number; readonly clean: number; readonly giant: number; readonly capturedMass: number; readonly tripleLives: number };
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-02', 1, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);

    function driver() {
        const m = day.create(null);
        let seq = 0, at = 0, life = 0, n = 0, mass = 3000, mask = 0;
        const local = () => 'life' + life;
        function frame(events: readonly TrophySplitInteraction[] = [], { dt = 300, spawn = false }: { dt?: number; spawn?: boolean } = {}) {
            seq++; at += dt;
            const l = local();
            mask = m.acceptMask({ kind: 'frame', version: 1, stream: 's1', life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: true, spawnConfirmed: spawn,
                world: { mass, count: 1 }, splitInteractions: events });
            return mask;
        }
        function spawn() { life++; mass = 3000; return frame([], { spawn: true }); }
        /* one popsplit: a split of the own cell, the enemy (target) eats the bait child, the target touches an
         * ordinary virus nearby after growing, and the own cell captures the popped target smaller than before */
        function pop({ target = 3500, capture = 2000, start = 3000, virusRatio = 1.1, captureRatio = null, late = 0, own = 'remote', double = false }: { target?: number; capture?: number; start?: number; virusRatio?: number; captureRatio?: number | null; late?: number; own?: string; double?: boolean } = {}) {
            const k = ++n, l = local(), act = 'a' + k, child = 'c' + k, tgt = 't' + k, owner = own + k;
            mass = start;
            frame([{ kind: 'split', action: act, owner: l, children: [child], beforeMass: start, beforeCount: 1 }]);
            if (double) frame([{ kind: 'split', action: act + 'b', owner: l, children: [child + 'b'], beforeMass: start, beforeCount: 2 }], { dt: 100 });
            frame([{ kind: 'loss', eater: tgt, eaterOwner: owner, victim: child, victimOwner: l, mass: start / 2, eaterMass: target }]);
            frame([{ kind: 'virus', eater: tgt, eaterOwner: owner, virus: 'v' + k, beforeMass: target * virusRatio, ordinaryNearby: true }]);
            mass = start - start / 2 + capture;
            frame([{ kind: 'capture', eater: 'own', eaterOwner: l, victim: tgt, victimOwner: owner, mass: captureRatio === null ? capture : target * captureRatio }], { dt: 300 + late });
            return frame([], { dt: 1500 });
        }
        return { m, spawn, pop, frame, p: () => m.checkpoint().data as Progress, mask: () => mask };
    }
    let d: ReturnType<typeof driver>;
    // Slot 4: 15 clean popsplits and 5 against targets of 3,000+.
    d = driver(); d.spawn(); for (let i = 0; i < 15; i++) d.pop();
    eq('slot 4: 15 clean popsplits against 3,500-mass targets', (d.mask() & 8) !== 0, true);
    eq('slot 4: counts', [d.p().clean, d.p().giant, d.p().pops].join(), '15,15,15');
    d = driver(); d.spawn(); for (let i = 0; i < 15; i++) d.pop({ target: 2999, capture: 2000 });
    eq('targets of 2,999 are not giant (slot 4 open)', [d.p().giant, (d.mask() & 8) !== 0].join(), '0,false');
    d = driver(); d.spawn(); for (let i = 0; i < 15; i++) d.pop({ capture: 400, start: 3000 });
    eq('a capture that leaves the own mass below the start is not clean', [d.p().clean, d.p().pops].join(), '0,15');
    d = driver(); d.spawn(); d.pop({ captureRatio: 0.85 });
    eq('a capture above 80% of the target is no popsplit', d.p().pops, 0);
    d = driver(); d.spawn(); d.pop({ late: 2000 });
    eq('a capture more than 2 s after the pop is no popsplit', d.p().pops, 0);
    d = driver(); d.spawn(); d.pop({ virusRatio: 1.0 });
    eq('a target that did not grow by 5% before the virus is no popsplit', d.p().pops, 0);
    // Slot 5: 50 popsplits, 15 giant, 20 clean, three in each of six observed lives, 15,000 captured mass.
    d = driver(); for (let l = 0; l < 6; l++) { d.spawn(); for (let i = 0; i < 9; i++) d.pop(); }
    eq('slot 5: six lives of nine popsplits', (d.mask() & 16) !== 0, true);
    eq('slot 5: counts', [d.p().pops, d.p().giant, d.p().clean, d.p().tripleLives, d.p().capturedMass >= 15000].join(), '54,54,54,6,true');
    d = driver(); for (let l = 0; l < 5; l++) { d.spawn(); for (let i = 0; i < 10; i++) d.pop(); }
    eq('five lives are not six triple lives (slot 5 open)', [d.p().tripleLives, (d.mask() & 16) !== 0].join(), '5,false');
    // Slot 2: 15 double popsplits (the second split from two cells, the bait after both).
    d = driver(); d.spawn(); for (let i = 0; i < 15; i++) d.pop({ double: true });
    eq('slot 2: fifteen double popsplits', [d.p().doubles, (d.mask() & 2) !== 0].join(), '15,true');
    d = driver(); d.spawn(); for (let i = 0; i < 15; i++) d.pop();
    eq('single popsplits are not doubles', d.p().doubles, 0);
    // Slots 1 to 3 on the same rules (also in trophy-sdk.js): 10 pops with 5 substantial, 15 doubles, 12 near-equal.
    d = driver(); d.spawn(); for (let i = 0; i < 12; i++) d.pop({ target: 2500, capture: 1500 });
    eq('slots 1 and 3: twelve near-equal popsplits against 2,500-mass targets', (d.mask() & 5) === 5, true);
    console.log('The Art of the Popsplit (01-02 r1): ' + passed + ' checks passed');
}
run().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });
