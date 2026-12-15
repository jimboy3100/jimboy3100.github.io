'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Comeback King (category 01-26 r1): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-26/r1/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly second: number; readonly business: number; readonly returned: number; readonly unfinished: number; readonly legend: number };
/* a frame the test builds and may edit before sending it (mutate) */
type Frame = TrophyKitMutable<TrophyDayFrame>;
interface RankState { rank: number | null; listed: number; outside: boolean; fresh: boolean }
interface FrameOpts { combat?: TrophyKitMutable<TrophyCombatEat>[]; dt?: number; interval?: number; cont?: boolean; spawn?: boolean; skip?: boolean; newStream?: boolean; repeat?: boolean; mutate?: ((x: Frame) => void) | null }
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-26', 1, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-26' && desc.revision === 1 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, life = 0, next = 0, stream = 1, mass = 0, epoch = 0, key = '';
        let rank: RankState = { rank: null, listed: 10, outside: false, fresh: true };
        const local = () => 'life' + life;
        function frame({ combat = [], dt = 500, interval, cont = true, spawn = false, skip = false, newStream = false, repeat = false, mutate = null }: FrameOpts = {}) {
            if (newStream) stream++;
            if (skip) seq++;
            if (!repeat) { seq++; at += dt; }
            const k = JSON.stringify(rank); if (k !== key) { epoch++; key = k; }
            const l = local();
            const msg: Frame = { kind: 'frame', version: 1, stream: 's' + stream, life: l, localLife: l, ownedLives: [l], seq, at, eligible: true, continuity: cont, spawnConfirmed: spawn,
                world: { mass, count: mass > 0 ? 1 : 0, intervalMs: interval === undefined ? (dt <= 1000 ? dt : 0) : interval },
                rank: { owner: rank.rank === null ? null : l, rank: rank.rank, fresh: rank.fresh, population: rank.listed, epoch, listed: rank.fresh ? rank.listed : 0, outside: rank.outside },
                combat };
            if (mutate) mutate(msg);
            return m.acceptMask(msg);
        }
        function spawn(m0 = 5000) { life++; mass = m0; rank = { rank: null, listed: 10, outside: false, fresh: true }; return frame({ spawn: true }); }
        function setRank(r: number | null, extra: Partial<RankState> = {}) { rank = { rank: r, listed: 10, outside: false, fresh: true, ...extra }; }
        function lose(share: number, kind: TrophyCombatEat['kind'] = 'loss', opts: FrameOpts = {}) {
            const lost = Math.ceil(mass * share); mass -= lost;
            return frame({ combat: [{ kind, victim: 'o' + (++next), eater: 'x' + next, victimOwner: local(), eaterOwner: kind === 'loss' ? 'remote' + next : null, mass: lost }], ...opts });
        }
        function outside(opts: FrameOpts = {}) { setRank(null, { outside: true }); return frame(opts); }
        // A complete fall: top-N update, the hostile loss, then confirmed outside.
        function fall(from: number, share = 0.3) { setRank(from); frame(); lose(share); return outside(); }
        function back(r: number, dt = 500) { setRank(r); return frame({ dt }); }
        function hold(ms: number, dt = 1000) { for (let t = 0; t < ms; t += dt) frame({ dt }); }
        function die() { mass = 0; return frame(); }
        return { m, frame, spawn, setRank, lose, outside, fall, back, hold, die, p: () => m.checkpoint().data as Progress };
    }
    let d: ReturnType<typeof driver>;
    // Slot 1: three falls from the Top 10 and returns to it in the same life.
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) { d.fall(8); d.back(9); } eq('three second chances', d.p().second, 3);
    eq('slot 1 complete', d.m.progress(1)[0].done, true);
    d = driver(); d.spawn(); d.fall(8); d.back(9); d.back(7); d.back(10); eq('one fall credits once', d.p().second, 1);
    d = driver(); d.spawn(); d.fall(8, 0.24); d.back(9); eq('24% loss is no fall', d.p().second, 0);
    d = driver(); d.spawn(); d.fall(8, 0.25); d.back(9); eq('25% loss is a fall', d.p().second, 1);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.3, 'unknown-loss'); d.outside(); d.back(9); eq('unknown eater is no fall', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(null); d.frame(); d.lose(0.3); d.outside(); d.back(9); eq('unknown rank before the loss is no fall', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(8, { listed: 9 }); d.frame(); d.lose(0.3); d.outside(); d.back(9); eq('nine listed rows are not a Top 10 rank', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.setRank(null, { outside: true }); d.lose(0.3); d.back(9); eq('outside in the loss update itself does not confirm', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.3); d.setRank(null, { outside: true, listed: 9 }); d.frame(); d.back(9); eq('outside of nine rows does not confirm', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.3); d.setRank(null); d.frame({ dt: 1000 }); for (let i = 0; i < 29; i++) d.frame({ dt: 1000 }); d.outside(); d.back(9); eq('outside after 30 s does not confirm', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.3); d.frame({ skip: true }); d.outside(); d.back(9); eq('a gap ends a fall in progress', d.p().second, 0);
    d = driver(); d.spawn(); d.fall(8); d.frame({ skip: true }); d.back(9); eq('a confirmed fall survives a gap of its life', d.p().second, 1);
    d = driver(); d.spawn(); d.fall(8); d.die(); d.spawn(); d.back(9); eq('a return in a new life does not count', d.p().second, 0);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.15); d.lose(0.15); d.outside(); d.back(9); eq('losses add up within 10 s', d.p().second, 1);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.15); d.frame({ dt: 1000 }); for (let i = 0; i < 10; i++) d.frame({ dt: 1000 }); d.lose(0.15); d.outside(); d.back(9); eq('losses after 10 s do not add up', d.p().second, 0);

    // Slot 2: Top 5 within three minutes of the confirmation.
    d = driver(); d.spawn(); for (let i = 0; i < 3; i++) { d.fall(9); d.back(5, 179000); } eq('three back in business', d.p().business, 3);
    d = driver(); d.spawn(); d.fall(9); d.back(5, 180000); eq('at three minutes', d.p().business, 1);
    d = driver(); d.spawn(); d.fall(9); d.back(5, 180500); eq('after three minutes', d.p().business, 0); eq('but a second chance', d.p().second, 1);
    d = driver(); d.spawn(); d.fall(9); d.back(6); eq('rank 6 is not Top 5', d.p().business, 0);

    // Slot 3: from the Top 3, back to the Top 3 within five minutes.
    d = driver(); d.spawn(); for (let i = 0; i < 2; i++) { d.fall(3); d.back(2, 299000); } eq('two returns', d.p().returned, 2);
    d = driver(); d.spawn(); d.fall(4); d.back(1); eq('from rank 4 is not from the Top 3', d.p().returned, 0);
    d = driver(); d.spawn(); d.fall(2); d.back(3, 300500); eq('after five minutes', d.p().returned, 0);

    // Slot 4: half the mass lost while first, first again.
    d = driver(); d.spawn(); d.fall(1, 0.5); d.back(1, 600000); eq('unfinished business', d.p().unfinished, 1);
    d = driver(); d.spawn(); d.fall(1, 0.49); d.back(1); eq('49% is not half', d.p().unfinished, 0);
    d = driver(); d.spawn(); d.fall(2, 0.6); d.back(1); eq('from second place', d.p().unfinished, 0);

    // Slot 5: two returns to first place from the Top 3 in one life, then three consecutive minutes first.
    function legend(d: ReturnType<typeof driver>, holdMs: number) { d.spawn(); d.fall(2); d.back(1); d.fall(3); d.back(1); d.hold(holdMs); }
    d = driver(); legend(d, 180000); eq('comeback legend', d.p().legend, 1);
    d = driver(); legend(d, 179000); eq('179 s near miss', d.p().legend, 0);
    d = driver(); d.spawn(); d.fall(2); d.back(1); d.hold(200000); d.fall(3); d.back(1); d.hold(100000); eq('time before the second return does not count', d.p().legend, 0);
    d = driver(); legend(d, 100000); d.back(2); d.back(1); d.hold(100000); eq('rank 2 breaks the hold', d.p().legend, 0); d.hold(80000); eq('a new consecutive hold', d.p().legend, 1);
    d = driver(); legend(d, 100000); d.frame({ skip: true }); d.hold(100000); eq('a gap breaks the hold', d.p().legend, 0);
    d = driver(); d.spawn(); d.fall(2); d.back(1); d.die(); d.spawn(); d.fall(3); d.back(1); d.hold(200000); eq('two lives are not one', d.p().legend, 0);
    d = driver(); d.spawn(); d.fall(5); d.back(1); d.fall(3); d.back(1); d.hold(200000); eq('a fall from rank 5 is not a Top 3 fall', d.p().legend, 0);

    // Reload, faults, duplicates.
    d = driver(); d.spawn(); d.fall(8); d.back(9); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored', d.p().second, 1);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), second: 4 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), legend: 0.5 }, []]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    d = driver(); d.spawn(); let faulted = false; try { d.frame({ mutate: x => { x.combat = [{ kind: 'mystery', victim: 'a', eater: 'b', victimOwner: 'life1', eaterOwner: null, mass: 5 } as unknown as TrophyKitMutable<TrophyCombatEat>]; /* an unknown kind on purpose */ } }); } catch (e) { faulted = true; }
    eq('unknown combat kind faults', faulted, true);
    d = driver(); d.spawn(); faulted = false; try { d.frame({ mutate: x => { delete x.world!.intervalMs; } }); } catch (e) { faulted = true; } eq('missing interval faults', faulted, true);
    d = driver(); d.spawn(); d.fall(8); d.back(9); eq('duplicate seq returns 0', d.frame({ repeat: true }), 0); eq('no double credit', d.p().second, 1);
    d = driver(); d.spawn(); d.setRank(8); d.frame(); d.lose(0.3, 'loss', { mutate: x => { x.combat![0]!.eaterOwner = x.localLife; } }); d.outside(); d.back(9); eq('an own eater is no hostile loss', d.p().second, 0);
    console.log('The Comeback King (01-26 r1): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
