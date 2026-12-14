/* Day 25, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. The attempt running now is shown
 * after the durable rows (contract 1.12.0 `attempt`), display only: never stored, never a completed stage. The life
 * rows are shown only while the life is whole (observed from its confirmed spawn, no break, never a third cell), the
 * only state the rules credit; they are 0 otherwise:
 * - slot 2: the peak mass of this whole two-cell life;
 * - slot 3: the seconds as two cells of 2,000+ summed in the running run (the best kept so far hides a shorter
 *   running run; 0 again wherever the run ends);
 * - slot 4: the enemy mass of this whole two-cell life (the best kept so far hides it);
 * - slot 5: the peak mass and the seconds in a fresh top three of this whole two-cell life.
 * Slot 1 gets no row: each capture counts in its own update. Rules, thresholds, keys and schema 1 are unchanged; a
 * revision 2 or 3 checkpoint is migrated as it is (its progress means the same), a revision 1 checkpoint starts
 * fresh as in revisions 2 and 3.
 */
/* Monthly category 01-25, revision 3: The Minimalist (#223 per-slot reachability, decisions R25 and R25-2). A
 * grouped day (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests:
 * days/01-25/r3/tests.js. Revisions 1 and 2 (days/01-25/r1, r2) are kept unchanged; their awards count for
 * revision 3 (same award keys), and a revision 2 checkpoint is migrated as it is (thresholds and keys unchanged).
 *
 * Revision 3 (R25-2): only the update right after the settled boundary (no message between them: its seq is the
 * previous accepted update's seq + 2) continues the run and the whole life. Revision 2 kept the settled state
 * across a further break with no update accepted, so an incomplete update right after the boundary was bridged
 * by the next update when that came within 2 s; such an update now ends them, as any other break.
 *
 * Revision 2: (1) a stall of the connection that combat.accounting settled complete is no break. A stall
 * loses no update (the collector only saw an update arrive late, and the births of the next update are
 * counted against the last one), so the run and the whole-life observation go on after it; the interval
 * across the stall is never credited (world.interval is 0 after a gap). Any other break ends them as in
 * revision 1. Revision 1 ended them at every stall, and the collector's stall limit is 250 ms at the
 * official 40 ms update rate: the whole two-cell lives of slots 2, 4 and 5 last many minutes. (2) Slot 2
 * asks for one whole two-cell life reaching 3,000 mass (revision 1: three lives reaching 5,000, harder than
 * slot 3, which needs one run with two cells of 2,000 and no whole life).
 *
 * A run is a stretch of adjacent committed updates (at most 2 s apart, or the two updates around a settled
 * stall) in which the earning
 * life always has one or two cells. A third cell ends it: an update with more than two cells, or one whose
 * new incarnations (births) together with the cells of the previous update exceed two (a third cell may
 * have existed inside the packet). A gap, a reset, a death, ineligibility or a frame with foreign
 * ownership ends the run too. A whole life counts only when it was observed from its confirmed spawn
 * without a break and never had a third cell: nothing is assumed about an unobserved part of a life.
 * Ranks are fresh leaderboard ranks of at least ten listed rows, credited between two adjacent updates
 * of the same rank epoch only. Durable progress: three counters and two best values. */
(function () {
'use strict';
type Key = 'captures' | 'lives' | 'pairMs' | 'lifeEnemy' | 'legend';
type Progress = Record<Key, number>;
interface Prev { readonly seq: number; readonly at: number; readonly count: number; readonly within: boolean; readonly pair: boolean; readonly top3: boolean; readonly epoch: number }
interface Life { readonly id: string; whole: boolean; enemy: number; peak: number; top3Ms: number; reached: boolean }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['captures', 'lives', 'pairMs', 'lifeEnemy', 'legend'];
const target: Readonly<Progress> = { captures: 20, lives: 1, pairMs: 120000, lifeEnemy: 20000, legend: 1 };
const CAPTURE_MASS = 100, LIFE_MASS = 3000, PAIR_MASS = 2000, LEGEND_MASS = 20000, LEGEND_TOP3_MS = 300000, MAX_GAP_MS = 2000;
const empty = (): Progress => ({ captures: 0, lives: 0, pairMs: 0, lifeEnemy: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 25 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 25 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 25 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January25 {
    private p: Progress;
    private prev: Prev | null = null;
    private run = 0;
    private life: Life | null = null;
    /* frames accepted since the last complete settlement; resumed: the last break was a settled stall */
    private dirty = false;
    private resumed = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    /* A break ends the run and the whole-life observation of the current life. */
    private drop(): void { this.prev = null; this.run = 0; this.resumed = false; if (this.life) this.life.whole = false; }
    /* A break right after a complete settlement (a stall) continues; any other break drops. */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prev) this.resumed = true;
        this.dirty = false;
    }
    /* combat.accounting: the stretch so far was delivered whole (no update lost) */
    settle(): number { this.dirty = false; return mask(this.p); }
    private best(k: Key, v: number): void { this.p[k] = Math.max(this.p[k], Math.min(target[k], Math.floor(v))); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, combat = f.combat;
        if (!w || !w.cells || w.births === undefined || w.intervalMs === undefined || !r || r.listed === undefined || r.outside === undefined || !combat)
            throw Error('Missing January 25 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || w.cells.length !== w.count ||
            !Number.isSafeInteger(w.births) || w.births < 0 || w.births > 16 || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 60000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 || !Number.isSafeInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || combat.length > 4096) throw Error('Invalid January 25 evidence');
        // Validate the whole frame before any state changes.
        const ids = new Set<string>(), victims = new Set<string>();
        let unsafe = !A.validOwnership(f), enemy = 0, captures = 0, pair = w.count === 2;
        for (const c of w.cells) {
            if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0) throw Error('Invalid own cell');
            if (c.owner !== f.localLife) unsafe = true;
            if (c.mass < PAIR_MASS) pair = false;
            ids.add(c.id);
        }
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0)
                throw Error('Invalid January 25 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else { enemy += e.mass; if (e.mass >= CAPTURE_MASS) captures++; }
            } else if (e.kind === 'loss') { if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true; }
            else if (e.kind === 'unknown-loss') { if (e.victimOwner !== f.localLife || e.eaterOwner !== null) unsafe = true; }
            else if (e.kind === 'merge') { if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true; }
            else throw Error('Unknown January 25 combat kind');
        }
        if (r.fresh && r.rank !== null && r.owner !== f.localLife) unsafe = true;
        if (!this.life || this.life.id !== f.life) {
            this.prev = null; this.run = 0; this.resumed = false;
            this.life = { id: f.life, whole: f.spawnConfirmed, enemy: 0, peak: 0, top3Ms: 0, reached: false };
        }
        const L = this.life;
        this.dirty = true;
        if (unsafe) { this.drop(); return mask(this.p); }
        // R25-2: anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.resumed && !(this.prev && f.seq === this.prev.seq + 2)) this.drop();
        const old = this.prev, dt = old ? f.at - old.at : 0, resumed = this.resumed;
        this.resumed = false;
        const adjacent = !!old && dt >= 0 && (dt <= MAX_GAP_MS || resumed);
        if (old && !adjacent) this.drop();
        const n = w.count;
        if (n === 0) { this.prev = null; this.run = 0; L.whole = false; return mask(this.p); }
        // More than two cells, or births that with the previous cells may have made a third inside the packet.
        const within = n <= 2 && !(adjacent && old && old.count + w.births > 2);
        if (!within) L.whole = false;
        const top3 = r.fresh && r.rank !== null && r.rank <= 3 && r.listed >= 10;
        const steady = adjacent && !!old && old.within && within;
        const credit = steady && old && w.intervalMs > 0 && w.intervalMs <= dt ? w.intervalMs : 0;
        // Slot 1: captures inside a run (both bounding updates of the capture had one or two cells).
        if (steady) this.p.captures = Math.min(target.captures, this.p.captures + captures);
        // Slot 3: time as exactly two cells of 2,000 or more, summed over one run.
        if (!steady) this.run = 0;
        else if (old && old.pair && pair) { this.run += credit; this.best('pairMs', this.run); }
        // Slots 2, 4, 5: a whole life from its confirmed spawn that never had a third cell.
        if (L.whole) {
            L.enemy += enemy; L.peak = Math.max(L.peak, w.mass);
            if (steady && old && old.top3 && top3 && old.epoch === r.epoch) L.top3Ms += credit;
            if (!L.reached && w.mass >= LIFE_MASS) { L.reached = true; this.p.lives = Math.min(target.lives, this.p.lives + 1); }
            this.best('lifeEnemy', L.enemy);
            if (L.peak >= LEGEND_MASS && L.top3Ms >= LEGEND_TOP3_MS) this.p.legend = 1;
        }
        this.prev = { seq: f.seq, at: f.at, count: n, within, pair, top3, epoch: r.epoch };
        return mask(this.p);
    }
    /* r4 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, goal: number, unit: string): TrophyObjective =>
            ({ id, label, current, target: goal, done: false, unit });
        const L = this.life && this.life.whole ? this.life : null;
        switch (slot) {
            case 2: return this.p.lives >= target.lives ? [] : [
                row('life-peak', 'Peak mass of this whole two-cell life', L ? Math.floor(L.peak) : 0, LIFE_MASS, 'mass')];
            case 3: return this.p.pairMs >= target.pairMs ? [] : [
                row('pair-run', 'Time as two cells of 2,000+ in this run', Math.floor(this.run / 1000), target.pairMs / 1000, 'seconds')];
            case 4: return this.p.lifeEnemy >= target.lifeEnemy ? [] : [
                row('enemy-now','Enemy mass of this whole two-cell life', L ? Math.floor(L.enemy) : 0, target.lifeEnemy, 'mass')];
            case 5: return this.p.legend >= target.legend ? [] : [
                row('legend-peak', 'Peak mass of this whole two-cell life', L ? Math.floor(L.peak) : 0, LEGEND_MASS, 'mass'),
                row('legend-top3', 'Time in a fresh top three this life', L ? Math.floor(L.top3Ms / 1000) : 0, LEGEND_TOP3_MS / 1000, 'seconds')];
            default: return [];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells', 'world.interval'];
const labels: readonly (readonly [string, string])[] = [
    ['captures', 'Enemy cells of 100+ mass caught with at most two cells'],
    ['lives', 'Whole two-cell lives reaching 3,000 mass'],
    ['pair-ms', 'Best run time as two cells of 2,000+ each'],
    ['life-enemy', 'Best enemy mass in one whole two-cell life'],
    ['legend', 'Two-cell legend lives']];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-25', revision: 4, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January25(initial), restore, project: f => f,
    // R25-2: revision 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1);
    // revision 1 progress does not (its slot 2 differs) and starts fresh as in revision 2. DC-C05: revision 3
    // progress means the same here too and carries over as it is.
    migrate: c => c.revision === 2 || c.revision === 3 ? restore(c.data) : undefined,
    settle: m => (m as January25).settle(),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, row = labels[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: row[0], label: row[1], current, target: goal, done: current >= goal, unit: k === 'pairMs' ? 'ms' : k === 'lifeEnemy' ? 'mass' : 'count' }];
    },
    attempt: (m, slot) => (m as January25).attempt(slot)
}));
})();
