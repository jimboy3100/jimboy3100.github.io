/* Day 10, revision 2: Expanding Land (#223, owner decision D5; reachability R10-1). API 3 grouped day for the
 * official Expanding Land FFA server only (source.expandingland.live, contract 1.10.0: read only, Expanding Land's own
 * daily rewards are not touched). A consumed cell is a cell of another player or of a server bot, never an
 * elimination; masses and ranks are the committed ones of the earning life. Unknown, interrupted or ineligible
 * evidence restarts the timed runs (slots 1, 4, 5). R10-1: the confirmed spawn of slot 3 belongs to the life token.
 * Revision 1 cleared it at every break (a stall of one world update, an incomplete update), so a life interrupted
 * before 5,000 mass could no longer count; Expanding Land offers no combat.accounting, but a confirmed spawn is proven
 * once per life and no missing update can fake it. A frame of another owned life (Multibox) still ends it for the
 * life, and a joined life (no confirmed spawn) still earns nothing. Thresholds, keys and schema 1 unchanged; a
 * revision 1 checkpoint is migrated as it is. */
(function () {
'use strict';
const A = DailyTrophies.authoring;
/* pioneer, holder, ruler: best uninterrupted credited ms; hunter: cells; settler: best mass of a run from a spawn */
const limits = Object.freeze({ pioneer: 300000, hunter: 25, settler: 5000, holder: 180000, ruler: 300000 });
type Key = keyof typeof limits;
type Progress = Record<Key, number>;
const keys = Object.keys(limits) as Key[];
const PIONEER_MASS = 1000, HUNT_MASS = 100, RULER_MASS = 10000, LISTED = 10;
function empty(): Progress { return { pioneer: 0, hunter: 0, settler: 0, holder: 0, ruler: 0 }; }
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length) throw Error('Invalid Day 10 checkpoint');
    const p = empty();
    for (const k of keys) {
        const v = (raw as Record<string, unknown>)[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k]) throw Error('Invalid Day 10 ' + k);
        p[k] = v;
    }
    return p;
}
function mask(p: Progress): number { return keys.reduce((m, k, i) => m | (p[k] >= limits[k] ? 1 << i : 0), 0); }
const mass = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
class ExpandingLand10 {
    private p: Progress;
    private life = '';
    private prev: { at: number; mass: number; top: boolean; first: boolean } | null = null;
    /* the current uninterrupted run of each timed slot; whether this life was observed from its confirmed spawn */
    private pioneerMs = 0;
    private holderMs = 0;
    private rulerMs = 0;
    private fromSpawn = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.prev = null; this.pioneerMs = this.holderMs = this.rulerMs = 0; }
    private best(k: Key, n: number): void { this.p[k] = Math.max(this.p[k], Math.min(limits[k], Math.floor(n))); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, c = f.consumption;
        const owned = A.validOwnership(f) && f.ownedLives.length === 1 && f.ownedLives[0] === f.localLife;
        // R10-1: a new life is observed from its spawn only when its first frame is an eligible confirmed spawn
        if (f.life !== this.life) { this.resetContinuity(); this.life = f.life; this.fromSpawn = f.eligible && owned && f.spawnConfirmed === true; }
        if (!owned) this.fromSpawn = false;
        if (!f.eligible || !f.continuity || !owned) { this.resetContinuity(); return mask(this.p); }
        if (!w || !r || !c || !mass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            typeof w.intervalMs !== 'number' || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
            c.length > 4096 || c.some(x => !mass(x.mass))) throw Error('Missing or invalid Day 10 evidence');
        // Cells consumed in this committed update: other players' or server bots' cells (category only), never own units,
        // food, viruses or ejected mass. A death packet's eats still count: they happened before the death.
        let eaten = 0;
        for (const x of c) if (x.kind === 'eat' && x.target === 'cell' && x.mass >= HUNT_MASS) eaten++;
        if (eaten) this.best('hunter', this.p.hunter + eaten);
        if (w.count === 0) { this.resetContinuity(); return mask(this.p); }
        const old = this.prev, dt = old ? f.at - old.at : 0;
        const adjacent = !!old && !f.spawnConfirmed && dt > 0 && dt <= 1000 && w.intervalMs > 0 && w.intervalMs <= dt;
        if (!adjacent) this.pioneerMs = this.holderMs = this.rulerMs = 0;
        const credit = adjacent ? w.intervalMs : 0;
        // Rank needs a fresh leaderboard of at least ten rows that names the earning life (server bots are rows too).
        const listed = r.fresh === true && r.owner === f.localLife && r.rank !== null && Number.isSafeInteger(r.rank) &&
            r.rank >= 1 && typeof r.listed === 'number' && r.listed >= LISTED && r.rank <= r.listed;
        const top = listed && (r.rank as number) <= 3, first = listed && r.rank === 1 && w.mass >= RULER_MASS;
        this.pioneerMs = w.mass >= PIONEER_MASS && !!old && old.mass >= PIONEER_MASS ? this.pioneerMs + credit : 0;
        this.holderMs = top && !!old && old.top ? this.holderMs + credit : 0;
        this.rulerMs = first && !!old && old.first ? this.rulerMs + credit : 0;
        this.best('pioneer', this.pioneerMs);
        this.best('holder', this.holderMs);
        this.best('ruler', this.rulerMs);
        if (this.fromSpawn) this.best('settler', w.mass);
        this.prev = { at: f.at, mass: w.mass, top, first };
        return mask(this.p);
    }
}
const capabilities = ['consumption.own', 'lifecycle', 'ownership', 'rank.fresh', 'source.expandingland.live', 'world.interval', 'world.mass'];
const labels: Record<Key, string> = {
    pioneer: 'Best uninterrupted time at 1,000+ mass', hunter: 'Cells of 100+ mass consumed', settler: 'Best mass of a life observed from its spawn',
    holder: 'Best uninterrupted Top 3 time', ruler: 'Best uninterrupted #1 time at 10,000+ mass'
};
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-10', revision: 2, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new ExpandingLand10(initial), restore, project: f => f,
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, timed = k === 'pioneer' || k === 'holder' || k === 'ruler';
        return [{ id: k, label: labels[k], current: timed ? Math.floor(p[k] / 1000) : p[k], target: timed ? limits[k] / 1000 : limits[k],
            done: p[k] >= limits[k], unit: timed ? 'seconds' : k === 'settler' ? 'mass' : 'count' }];
    },
    migrate: c => restore(c.data)
}));
})();
