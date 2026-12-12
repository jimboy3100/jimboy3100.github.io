/* Monthly category 01-29, revision 1: The Marathon (#223 batch B5). A grouped day (API 3) of the Daily
 * Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Staged, not published
 * (manifest.json is the core owner's). Tests: days/01-29/r1/tests.js. The category runs only on UTC
 * day 29 (and on February 29 of a leap year), like every 01-DD category (README.md).
 *
 * Everything is cumulative over the UTC day, across lives, servers and sessions, so breaks cost nothing.
 * Active time is the eligible interval world.interval credits between two adjacent committed updates of
 * a living earning life (one stream, at most 2 s apart) that ends at most 15 s after an earlier update in
 * which the life ate something itself (food, a virus, ejected mass or a player cell; never a cell of one
 * of the player's own units). Recent eating is the evidence of play (a proxy, not proof of input): idle,
 * background or away time that eats nothing stops counting after 15 s; a break forgets the last eat. Captures
 * are enemy player cells of 100 mass or more (combat.eats). Rank time is the same active interval (#223-R2:
 * no rank time while inactive) between two adjacent updates of one rank epoch with a fresh rank of at least
 * ten listed rows. Durable progress: five capped counters; nothing is extrapolated. */
(function () {
'use strict';
type Key = 'activeMs' | 'captures' | 'enemy' | 'top5Ms' | 'firstMs';
type Progress = Record<Key, number>;
interface Prev { readonly at: number; readonly rank: number; readonly epoch: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['activeMs', 'captures', 'enemy', 'top5Ms', 'firstMs'];
const MIN = 60000;
const caps: Readonly<Progress> = { activeMs: 90 * MIN, captures: 200, enemy: 150000, top5Ms: 30 * MIN, firstMs: 15 * MIN };
const ACTIVE_MS = 15000, CAPTURE_MASS = 100, MAX_GAP_MS = 2000;
const empty = (): Progress => ({ activeMs: 0, captures: 0, enemy: 0, top5Ms: 0, firstMs: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 29 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 29 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > caps[k]) throw Error('Invalid January 29 counter ' + k);
        p[k] = v;
    }
    if (p.firstMs > p.top5Ms) throw Error('Inconsistent January 29 checkpoint');
    return p;
}
/* the five slots: [objective id, label, counter, target, unit] */
type Row = readonly [string, string, Key, number, string];
const slots: readonly (readonly Row[])[] = [
    [['active', 'Active play', 'activeMs', 20 * MIN, 'ms']],
    [['active', 'Active play', 'activeMs', 40 * MIN, 'ms'], ['captures', 'Enemy cells of 100+ mass', 'captures', 50, 'count']],
    [['active', 'Active play', 'activeMs', 60 * MIN, 'ms'], ['enemy-mass', 'Enemy mass', 'enemy', 50000, 'mass']],
    [['top-five', 'Time in the Top 5', 'top5Ms', 30 * MIN, 'ms'], ['enemy-mass', 'Enemy mass', 'enemy', 75000, 'mass']],
    [['active', 'Active play', 'activeMs', 90 * MIN, 'ms'], ['enemy-mass', 'Enemy mass', 'enemy', 150000, 'mass'],
        ['captures', 'Enemy cells of 100+ mass', 'captures', 200, 'count'], ['first-place', 'Time in first place', 'firstMs', 15 * MIN, 'ms']]];
const mask = (p: Progress): number => slots.reduce((m, rows, i) => m | (rows.every(x => p[x[2]] >= x[3]) ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January29 {
    private p: Progress;
    private prev: Prev | null = null;
    private life = '';
    private lastEat = -1;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.prev = null; this.lastEat = -1; }
    private add(k: Key, v: number): void { this.p[k] = Math.min(caps[k], this.p[k] + Math.floor(v)); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, combat = f.combat, con = f.consumption;
        if (!w || w.intervalMs === undefined || !r || r.listed === undefined || r.outside === undefined || !combat || !con) throw Error('Missing January 29 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 60000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 || !Number.isSafeInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || combat.length > 4096 || con.length > 4096) throw Error('Invalid January 29 evidence');
        const victims = new Set<string>();
        let unsafe = !A.validOwnership(f), enemy = 0, captures = 0, ate = false;
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0)
                throw Error('Invalid January 29 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else { enemy += e.mass; if (e.mass >= CAPTURE_MASS) captures++; }
            } else if (e.kind === 'loss') { if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true; }
            else if (e.kind === 'unknown-loss') { if (e.victimOwner !== f.localLife || e.eaterOwner !== null) unsafe = true; }
            else if (e.kind === 'merge') { if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true; }
            else throw Error('Unknown January 29 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 29 consumption');
            if (c.kind === 'eat') { if (c.target !== 'ownUnit') ate = true; }
            else if (c.kind !== 'loss' && c.kind !== 'merge' && c.kind !== 'own.added' && c.kind !== 'own.removed') throw Error('Unknown January 29 consumption');
        }
        if (r.fresh && r.rank !== null && r.owner !== f.localLife) unsafe = true;
        if (f.life !== this.life) { this.resetContinuity(); this.life = f.life; }
        if (unsafe) { this.resetContinuity(); return mask(this.p); }
        const old = this.prev, dt = old ? f.at - old.at : 0;
        const adjacent = !!old && dt >= 0 && dt <= MAX_GAP_MS;
        if (old && !adjacent) this.resetContinuity();
        // Captures and enemy mass are committed facts of any eligible update.
        this.add('enemy', enemy); this.add('captures', captures);
        if (w.count === 0) { this.resetContinuity(); return mask(this.p); }
        const credit = adjacent && old && w.intervalMs > 0 && w.intervalMs <= dt ? w.intervalMs : 0;
        // The interval since the previous update counts when it ends at most 15 s after an earlier own eat
        // (an eat in this update counts from the next interval on).
        const active = credit > 0 && this.lastEat >= 0 && f.at - this.lastEat <= ACTIVE_MS;
        if (active) this.add('activeMs', credit);
        if (ate) this.lastEat = f.at;
        const rank = r.fresh && r.rank !== null && r.listed >= 10 && r.rank <= r.listed ? r.rank : 0;
        if (active && old && old.epoch === r.epoch && rank >= 1 && old.rank === rank) {
            if (rank <= 5) this.add('top5Ms', credit);
            if (rank === 1) this.add('firstMs', credit);
        }
        this.prev = { at: f.at, rank, epoch: r.epoch };
        return mask(this.p);
    }
}
const capabilities = ['combat.eats', 'consumption.own', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.interval', 'world.mass'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-29', revision: 1, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January29(initial), restore, project: f => f,
    objectives: (p, slot) => slots[slot - 1]!.map(x => ({ id: x[0], label: x[1], current: p[x[2]], target: x[3], done: p[x[2]] >= x[3], unit: x[4] }))
}));
})();
