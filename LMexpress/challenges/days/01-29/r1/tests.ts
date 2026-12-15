'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Marathon (category 01-29 r1): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-29/r1/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly activeMs: number; readonly captures: number; readonly enemy: number; readonly top5Ms: number; readonly firstMs: number };
/* the SDK types are readonly; the fixtures here are edited in place */
type Frame = TrophyKitMutable<TrophyDayFrame>;
type EatTarget = Extract<TrophyConsumption, { kind: 'eat' }>['target'];
interface Rank { rank: number | null; listed: number; outside: boolean; fresh: boolean }
interface FrameOptions {
    combat?: NonNullable<Frame['combat']>; consumption?: NonNullable<Frame['consumption']>; dt?: number; interval?: number; skip?: boolean; newStream?: boolean;
    repeat?: boolean; spawn?: boolean; mutate?: ((x: Frame) => void) | null;
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-29', 1, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-29' && desc.revision === 1 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);
    const MIN = 60000;

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, mass = 0, epoch = 0, key = '';
        let rank: Rank = { rank: null, listed: 10, outside: false, fresh: true };
        const local = () => 'life' + life;
        function frame({ combat = [], consumption = [], dt = 1000, interval, skip = false, newStream = false, repeat = false, spawn = false, mutate = null }: FrameOptions = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const k = JSON.stringify(rank); if (k !== key) { epoch++; key = k; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: true, spawnConfirmed: spawn,
                world: { mass, count: mass > 0 ? 1 : 0, intervalMs: interval === undefined ? (dt <= 1000 ? dt : 0) : interval },
                rank: { owner: rank.rank === null ? null : l, rank: rank.rank, fresh: rank.fresh, population: rank.listed, epoch, listed: rank.fresh ? rank.listed : 0, outside: rank.outside },
                combat, consumption };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function spawn(m0 = 1000) { life++; mass = m0; rank = { rank: null, listed: 10, outside: false, fresh: true }; return frame({ spawn: true }); }
        const food = (target: EatTarget = 'food'): TrophyKitMutable<TrophyConsumption>[] => [{ kind: 'eat', target, mass: 1 }];
        // ms of play in 1 s updates with an eat every `every` ms (0: never).
        function play(ms: number, { every = 5000, target = 'food' }: { every?: number; target?: EatTarget } = {}) { for (let t = 0; t < ms; t += 1000) frame({ consumption: every && t % every === 0 ? food(target) : [] }); }
        function eat(m: number, opts: FrameOptions = {}) { return frame({ combat: [{ kind: 'enemy', victim: 'v' + (++next), eater: 'own', victimOwner: 'remote' + next, eaterOwner: local(), mass: m }], consumption: [{ kind: 'eat', target: 'cell', mass: m }], ...opts }); }
        function setRank(r: number, extra: Partial<Rank> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; }
        function die() { mass = 0; return frame(); }
        return { m, frame, spawn, play, eat, setRank, die, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Active time: an eat within the previous 15 s.
    d = driver(); d.spawn(); d.play(20 * MIN + 1000); eq('20 active minutes', d.p().activeMs, 20 * MIN); eq('slot 1 complete', d.m.progress(1)[0].done, true);
    d = driver(); d.spawn(); d.play(10 * MIN + 1000); d.die(); d.spawn(); d.play(10 * MIN + 1000); eq('over two lives', d.p().activeMs, 20 * MIN);
    d = driver(); d.spawn(); d.play(1000); d.play(60000, { every: 0 }); eq('idle stops after 15 s', d.p().activeMs, 15000);
    d = driver(); d.spawn(); d.play(60000, { every: 16000 }); eq('an eat every 16 s leaves a hole', d.p().activeMs < 60000, true);
    d = driver(); d.spawn(); d.play(60000, { target: 'ownUnit' }); eq('feeding from an own unit is not play', d.p().activeMs, 0);
    d = driver(); d.spawn(); d.play(60000, { target: 'ejected' }); eq('ejected mass is an eat', d.p().activeMs, 59000);
    d = driver(); d.spawn(); d.play(5000); d.frame({ skip: true }); d.play(10000, { every: 0 }); eq('a gap forgets the last eat', d.p().activeMs, 4000);
    d = driver(); d.spawn(); d.play(5000); d.frame({ dt: 3000 }); d.play(10000, { every: 0 }); eq('a time gap credits nothing', d.p().activeMs, 4000);
    d = driver(); d.spawn(); d.play(10000); d.die(); d.frame(); d.frame(); eq('no time while dead', d.p().activeMs, 9000);
    d = driver(); d.spawn(); d.play(1000); for (let i = 0; i < 10; i++) d.frame({ consumption: [{ kind: 'eat', target: 'food', mass: 1 }], interval: 0 }); eq('no credited interval, no time', d.p().activeMs, 0);
    d = driver(); d.spawn(); d.play(1000); d.frame({ dt: 1000, interval: 1500 }); eq('an interval longer than the update gap credits nothing', d.p().activeMs, 0);

    // Slot 2: 40 minutes and 50 enemy cells of 100+.
    d = driver(); d.spawn(); d.play(40 * MIN + 1000); for (let i = 0; i < 50; i++) d.eat(100); eq('persistent hunter', d.m.progress(2).every(o => o.done), true);
    d = driver(); d.spawn(); d.play(40 * MIN + 1000); for (let i = 0; i < 49; i++) d.eat(100); d.eat(99); eq('49 cells of 100+', d.m.progress(2).every(o => o.done), false);
    // Slot 3: 60 minutes and 50,000 enemy mass.
    d = driver(); d.spawn(); d.play(60 * MIN + 1000); for (let i = 0; i < 50; i++) d.eat(1000); eq('long-distance predator', (d.m.checkpoint(), d.m.progress(3).every(o => o.done)), true);
    d = driver(); d.spawn(); d.play(59 * MIN); for (let i = 0; i < 50; i++) d.eat(1000); eq('59 minutes', d.m.progress(3).every(o => o.done), false);
    // Slot 4: 30 minutes in the Top 5 and 75,000 enemy mass.
    d = driver(); d.spawn(); d.setRank(5); d.frame(); d.play(30 * MIN + 1000); for (let i = 0; i < 75; i++) d.eat(1000); eq('sustained excellence', d.m.progress(4).every(o => o.done), true);
    // #223-R2: rank time counts only while active (an own eat within the previous 15 s), as active play does.
    d = driver(); d.spawn(); d.setRank(1); d.frame(); d.play(40000, { every: 0 }); eq('rank 1 without eating: no rank time', [d.p().top5Ms, d.p().firstMs, d.p().activeMs].join(), '0,0,0');
    d = driver(); d.spawn(); d.setRank(1); d.frame(); d.play(1000); d.play(60000, { every: 0 }); eq('rank time stops 15 s after the last eat', [d.p().top5Ms, d.p().firstMs].join(), '15000,15000');
    d = driver(); d.spawn(); d.setRank(6); d.frame(); d.play(30 * MIN, { every: 0 }); eq('rank 6 is not Top 5', d.p().top5Ms, 0);
    d = driver(); d.spawn(); d.setRank(2, { listed: 9 }); d.frame(); d.play(MIN, { every: 0 }); eq('nine listed rows', d.p().top5Ms, 0);
    d = driver(); d.spawn(); d.setRank(2); d.frame(); d.play(MIN); d.setRank(3); d.play(MIN); eq('a rank change loses one interval', d.p().top5Ms, 2 * MIN - 2000);
    // Slot 5: everything.
    d = driver(); d.spawn(); d.setRank(1); d.frame(); d.play(90 * MIN + 1000); for (let i = 0; i < 150; i++) d.eat(1000); for (let i = 0; i < 50; i++) d.eat(100);
    eq('marathon legend', d.m.progress(5).every(o => o.done), true); eq('first-place time capped at 15 minutes', d.p().firstMs, 15 * MIN);
    d = driver(); d.spawn(); d.setRank(2); d.frame(); d.play(90 * MIN + 1000); for (let i = 0; i < 200; i++) d.eat(1000); eq('no first place', d.m.progress(5).every(o => o.done), false);

    // Sessions: progress continues from the checkpoint (breaks cost nothing).
    d = driver(); d.spawn(); d.play(10 * MIN + 1000); const cp = d.m.checkpoint();
    d = driver(cp); d.spawn(); d.play(10 * MIN + 1000); eq('two sessions add up', d.p().activeMs, 20 * MIN);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), activeMs: 90 * MIN + 1 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), captures: 1.5 }, { ...(cp.data as Progress), firstMs: 1000, top5Ms: 0 }, null]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 5);
    d = driver(); d.spawn(); let faulted = false; try { d.frame({ mutate: x => { x.consumption = [{ kind: 'mystery', mass: 1 }] as unknown as NonNullable<Frame['consumption']>; /* deliberately unknown */ } }); } catch (e) { faulted = true; } eq('unknown consumption faults', faulted, true);
    d = driver(); d.spawn(); d.eat(100); eq('duplicate seq returns 0', d.frame({ repeat: true }), 0); eq('one capture', d.p().captures, 1);
    d = driver(); d.spawn(); d.eat(100, { mutate: x => { x.combat![0].victimOwner = x.localLife; } }); eq('own victim is no capture', d.p().captures, 0);
    console.log('The Marathon (01-29 r1): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
