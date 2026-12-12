/* Focused January 4 candidate checks. Synthetic committed evidence, not a live accuracy claim. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import assert = require('node:assert/strict');
import { performance } from 'node:perf_hooks';
const root = path.resolve(__dirname, '../..');
const sdk = 'LMexpress/challenges/sdk/';
const read = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');
const env = (new Function(read(sdk + 'src/core/trophy-core.js') + '\n' +
    read(sdk + 'adapters/legend-mod/legend-mod-adapter.js') +
    '\nreturn { C: DailyTrophies, offers: LMTrophyAdapter };') as () =>
    { C: TrophySdkGlobal; offers: { descriptor: TrophyAdapterDescriptor } })();
const C = env.C;
const local = 'local.life', attacker = 'attacker', donor = 'donor';
const cell = (id: string, mass: number, x = 0, y = 0): TrophyCellState =>
    ({ id, mass, x, y, r: Math.sqrt(mass * 100) });
const delta = (id: string, mass: number, change: TrophyCellDelta['change'], x = 600, y = 0): TrophyCellDelta =>
    ({ ...cell(id, mass, x, y), type: 'player', owner: null, change });
const rawEat = (victim: string, eater: string, mass: number, eaterMass: number, ours: boolean): TrophyObservedEat =>
    ({ victim, eater, mass, eaterMass, victimType: 'player', eaterType: 'player', victimOwner: null,
        eaterOwner: ours ? local : null });
const combatEat = (x: TrophyObservedEat): TrophyCombatEat =>
    ({ kind: 'enemy', victim: x.victim, eater: x.eater!, victimOwner: 'enemy.' + x.victim, eaterOwner: local, mass: x.mass });
interface Options {
    noSplit?: boolean; noAttacker?: boolean; ambiguous?: boolean; unrelated?: boolean;
    gap?: boolean; multi?: boolean; missing?: boolean; slow?: boolean; dirty?: boolean;
    stale?: boolean; weakAttacker?: boolean; removed?: boolean; growth?: boolean;
    lostChild?: boolean; lowIntercept?: boolean; rootVirus?: boolean;
}
let seq = 0, time = 0, stream = 'stream.0';
function frame(own: readonly TrophyCellState[], ds: readonly TrophyCellDelta[] = [],
    es: readonly TrophyObservedEat[] = [], cs: readonly TrophyCombatEat[] = [],
    ss: readonly TrophySplitInteraction[] = [], extra: Partial<TrophyDayFrame> = {}): TrophyDayFrame {
    time += 40;
    return { kind: 'frame', version: 1, stream, life: local, seq: ++seq, at: time, localLife: local,
        ownedLives: [local], eligible: true, continuity: true, spawnConfirmed: false,
        world: { count: own.length, mass: own.reduce((s, x) => s + x.mass, 0) },
        combat: cs, splitInteractions: ss, observed: { incomplete: [], ownCells: own, cells: ds, eats: es }, ...extra };
}
function run(d: TrophyDispatcher, opt: Options = {}): void {
    stream = 'stream.' + (seq + 1);
    const start = [cell('own.a', 4000)], split = [cell('own.a', 2000), cell('own.b', 2000)];
    const rootDelta = [delta(donor, 16000, 'add'), delta(attacker, 4500, 'add', 900)];
    if (opt.ambiguous) rootDelta.push(delta('other.donor', 16000, 'add', 620));
    d.accept(frame(start, rootDelta));
    if (opt.stale) time += 300;
    if (opt.rootVirus) d.accept(frame(start, [], [{ ...rawEat('virus', donor, 100, 16000, false), victimType: 'virus' }]));
    const births = [delta(donor, 1000, 'update'), ...Array.from({ length: 15 }, (_, i) =>
        delta('frag.' + i, 1000, 'add', 600 + i * 10))];
    if (opt.ambiguous) births.push(delta('other.donor', 1000, 'update', 620));
    const s: TrophySplitInteraction = { kind: 'split', owner: local, action: 'split.action',
        children: ['own.b'], beforeCount: 1, beforeMass: 4000 };
    d.accept(frame(split, births, [], [], opt.noSplit ? [] : [s],
        opt.multi ? { ownedLives: [local, 'other.unit'] } : {}));
    if (opt.gap) {
        d.accept({ kind: 'boundary', reason: 'gap', version: 1, seq: ++seq, at: time += 40,
            life: local, stream, localLife: local, ownedLives: [local] });
    }
    const raw: TrophyObservedEat[] = [], cs: TrophyCombatEat[] = [];
    if (!opt.noAttacker) raw.push(rawEat('frag.0', attacker, 1000, opt.weakAttacker ? 3000 : 4500, false));
    const n = opt.lowIntercept ? 1 : 7;
    for (let i = 1; i <= n; i++) {
        const x = rawEat('frag.' + i, 'own.b', 1000, 1000 + 1000 * i, true);
        raw.push(x); cs.push(combatEat(x));
    }
    const eaten = raw.map(x => delta(x.victim, x.mass, 'eaten'));
    const growth = [cell('own.a', 2000), cell('own.b', 2000 + n * 1000)];
    if (opt.removed) eaten.push(delta('frag.14', 1000, 'removed'));
    const next = frame(growth, eaten, raw, cs);
    d.accept(opt.missing ? { ...next, observed: { ...next.observed!,
        incomplete: [{ family: 'observe.consumption', reason: 'overflow' }] } } : next);
    let own = growth;
    if (opt.dirty || opt.lostChild) {
        const victim = opt.lostChild ? 'own.b' : 'own.a';
        const m = opt.lostChild ? 2000 + n * 1000 : 2000;
        own = growth.filter(c => c.id !== victim);
        d.accept(frame(own, [], [{ ...rawEat(victim, 'other.enemy', m, 20000, false), victimOwner: local }],
            [{ kind: 'loss', victim, eater: 'other.enemy', victimOwner: local, eaterOwner: 'enemy.other', mass: m }]));
    }
    if (opt.slow) for (let i = 0; i < 21; i++) d.accept(frame(own));
    const capture = rawEat(opt.unrelated ? 'other.enemy' : attacker, 'own.b', 5500,
        opt.growth ? 40000 : 2000 + n * 1000, true);
    const result = own.map(c => c.id === 'own.b' ? cell(c.id, c.mass + capture.mass) : c);
    d.accept(frame(result, [delta(capture.victim, capture.mass, 'eaten')], [capture], [combatEat(capture)]));
}
function data(d: TrophyDispatcher): Record<string, number> { return d.checkpoint().data as unknown as Record<string, number>; }
async function main(): Promise<void> {
    const day = await C.loadDay('01-04', 1, async () =>
        (new Function('DailyTrophies', read(sdk + 'candidates/01-04-r1/day.js')) as (x: TrophySdkGlobal) => void)(C));
    const offers = env.offers.descriptor.capabilities.filter(c => c.modes.includes('agario.ffa'));
    const fresh = (): TrophyDispatcher => C.dispatcher(day, offers);
    assert.equal(day.slotCapabilities?.length, 5);
    assert.equal(day.requiredCapabilities.every(r => offers.some(o => o.id === r.id && o.revision >= r.minimumRevision)), true);
    console.log('ok January 4 negotiates all existing Legend Mod capabilities; no SDK changes');
    const one = fresh(); run(one);
    assert.deepEqual(data(one), { total: 1, fast: 1, giant: 1, clean: 1, triple: 1, huge: 1 });
    console.log('ok complete observed reversal: all applicable counters');
    const negative: Array<keyof Options> = ['noSplit', 'noAttacker', 'ambiguous', 'unrelated', 'gap', 'multi',
        'missing', 'stale', 'weakAttacker', 'removed', 'growth', 'lostChild', 'lowIntercept', 'rootVirus'];
    for (const k of negative) {
        const d = fresh(); run(d, { [k]: true });
        assert.equal(data(d)['total'], 0, k);
        console.log('ok rejects ' + k);
    }
    const slow = fresh(); run(slow, { slow: true });
    assert.equal(data(slow)['total'], 1); assert.equal(data(slow)['fast'], 0);
    const dirty = fresh(); run(dirty, { dirty: true });
    assert.equal(data(dirty)['total'], 1); assert.equal(data(dirty)['clean'], 0);
    console.log('ok only the appropriate fast/clean bonus is withheld');
    const all = fresh();
    for (let i = 0; i < 60; i++) {
        run(all);
        const p = data(all);
        assert.equal(p['total'], i + 1);
        assert.equal(all.progress(1).every(r => r.done), i >= 9);
        assert.equal(all.progress(2).every(r => r.done), i >= 14);
        assert.equal(all.progress(3).every(r => r.done), i >= 9);
        assert.equal(all.progress(4).every(r => r.done), i >= 24);
        assert.equal(all.progress(5).every(r => r.done), i >= 59);
    }
    const cp = all.checkpoint();
    run(all);
    assert.deepEqual(all.checkpoint(), cp, 'completed objectives saturate');
    const restored = C.dispatcher(day, offers, cp);
    assert.deepEqual(restored.checkpoint(), cp);
    assert.throws(() => C.dispatcher(day, offers, { ...cp, data: { ...data(all), fast: 16 } }));
    console.log('ok every trophy threshold, saturated counters, checkpoint restore and corruption rejection');

    // Isolated evaluator timing, not a browser/game benchmark. Maximum delta family with mostly
    // irrelevant records and 16 nearby large players; no scan of any engine-owned object.
    const idle = fresh(), own = [cell('own.a', 4000)], ds: TrophyCellDelta[] = [];
    for (let i = 0; i < 16; i++) ds.push(delta('large.' + i, 5000, 'update', i * 20));
    for (let i = 16; i < 512; i++) ds.push({ ...delta('food.' + i, 1, 'update'), type: 'food' });
    const timings: number[] = [];
    for (let i = 0; i < 3000; i++) {
        const f = frame(own, ds), t = performance.now(); idle.accept(f); timings.push(performance.now() - t);
    }
    timings.sort((a, b) => a - b);
    console.log('indicative idle evaluator ms/update: p50 ' + timings[1500]!.toFixed(4) +
        ' p95 ' + timings[2850]!.toFixed(4) + ' p99 ' + timings[2970]!.toFixed(4) +
        ' max ' + timings[2999]!.toFixed(4));
    console.log('all January 4 candidate checks passed');
}
void main().catch(e => { console.error(e); process.exitCode = 1; });
