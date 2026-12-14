/* Day 10, revision 5 (#238 DC-C05). Revision 4 is kept as released, superseded. Revision 5 shows the attempt
 * running now after the durable best of an unfinished timed trial (contract 1.12.0 `attempt`), display only: never
 * stored, never a completed stage. The durable row is the best run so far, so a second attempt after a good first
 * one showed nothing until it passed the old best:
 * - slot 1: the current uninterrupted run at 1,000+ mass (pioneerMs), in seconds;
 * - slot 4: the current uninterrupted Top 3 hold (holderMs), in seconds;
 * - slot 5: the current uninterrupted #1 hold at 10,000+ mass (rulerMs), in seconds.
 * Each restarts at 0 wherever the rules restart the run (a settled stall keeps it, as the rules do). Slots 2 and 3
 * show none: slot 2 counts one cell per eat, and slot 3's best mass of a life observed from its spawn already rises
 * with the current mass. Rules, thresholds, keys and schema 1 unchanged; a revision 4 checkpoint (and, as before,
 * one of revisions 1 to 3) is migrated as it is.
 */
/* Day 10, revision 4 (#223 dt-burst, INVENTORY.md R-BURST). Revisions 1 to 3 are kept as released, superseded;
 * revision 3's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 3 needed a positive interval no longer than the at difference, so it ended Pioneer, Landholder and Ruler of
 * the Land at the second update after every settled stall and at every equal-time update. Revision 4 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 10, revision 3 (#223 stall-modes, INVENTORY.md R10-2): Expanding Land. Revisions 1 and 2 are kept as released,
 * superseded; revision 2's text follows this paragraph. Revision 3 requires combat.accounting (and combat.eats, which
 * the accounting requires): the Legend Mod adapter offers them in expandingland.ffa since adapter 11. A stall (one world
 * update more than 250 ms late, #223 R-SIM) that the accounting settled complete no longer ends the timed runs (slots
 * 1, 4 and 5): a stall loses no update, and the settlement certifies that no own cell left the segment unseen. Only
 * the update right after the settled boundary (no message between them: its seq is the previous accepted update's
 * seq + 2) continues them; anything between the boundary and the next update (an incomplete update) ends them, as any
 * other break (R-STALL with the hole fix). The interval across the stall is never credited (world.interval is 0 after a
 * gap; an update right after the boundary with an interval is no continuation). Until the new stream's first board
 * (opcode 49, once a second) the rank is unknown: that wait keeps the Top 3 and #1 runs without credit (the #1 run
 * still needs 10,000 mass); a fresh rank out of them, or any other break, ends them as in revision 2. With the
 * accounting requested an update in which an own cell left without an eat record, or a spiked cell ate an own cell,
 * is incomplete and ends the timed runs. A cell of a server bot (or the rare potion loot cell, which the protocol shows
 * as an ordinary cell) is a remote cell for the accounting, as for the consumed-cell trial. Thresholds, keys and
 * schema 1 unchanged; a revision 1 or 2 checkpoint is migrated as it is. */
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
    private prev: { seq: number; at: number; mass: number; top: boolean; first: boolean } | null = null;
    /* the current uninterrupted run of each timed slot; whether this life was observed from its confirmed spawn */
    private pioneerMs = 0;
    private holderMs = 0;
    private rulerMs = 0;
    private fromSpawn = false;
    /* r3: frames accepted since the last complete settlement; resumed: the last break was a settled stall; blind:
     * since that stall no fresh board yet (the rank is unknown, which ends no run) */
    private dirty = false;
    private resumed = false;
    private blind = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.prev = null; this.pioneerMs = this.holderMs = this.rulerMs = 0; this.resumed = false; this.blind = false; }
    /* R10-2: a break right after a complete settlement (a stall) keeps the runs; any other break drops them */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prev) { this.resumed = true; this.blind = true; }
        this.dirty = false;
    }
    settle(): number { this.dirty = false; return mask(this.p); }
    private best(k: Key, n: number): void { this.p[k] = Math.max(this.p[k], Math.min(limits[k], Math.floor(n))); }
    acceptMask(f: TrophyDayFrame): number {
        this.dirty = true;
        const w = f.world, r = f.rank, c = f.consumption;
        const owned = A.validOwnership(f) && f.ownedLives.length === 1 && f.ownedLives[0] === f.localLife;
        // R10-1: a new life is observed from its spawn only when its first frame is an eligible confirmed spawn
        if (f.life !== this.life) { this.drop(); this.life = f.life; this.fromSpawn = f.eligible && owned && f.spawnConfirmed === true; }
        if (!owned) this.fromSpawn = false;
        if (!f.eligible || !f.continuity || !owned) { this.drop(); return mask(this.p); }
        if (!w || !r || !c || !mass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            typeof w.intervalMs !== 'number' || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
            c.length > 4096 || c.some(x => !mass(x.mass))) throw Error('Missing or invalid Day 10 evidence');
        // Cells consumed in this committed update: other players' or server bots' cells (category only), never own units,
        // food, viruses or ejected mass. A death packet's eats still count: they happened before the death.
        let eaten = 0;
        for (const x of c) if (x.kind === 'eat' && x.target === 'cell' && x.mass >= HUNT_MASS) eaten++;
        if (eaten) this.best('hunter', this.p.hunter + eaten);
        if (w.count === 0) { this.drop(); return mask(this.p); }
        // R10-2 (hole fix): only the update right after the settled boundary continues; anything between them drops
        if (this.resumed && !(this.prev && f.seq === this.prev.seq + 2)) this.drop();
        const resumed = this.resumed;
        this.resumed = false;
        const old = this.prev, dt = old ? f.at - old.at : 0;
        // r3: the update right after a settled stall continues with no interval (none is credited across a stall)
        // r4 (R-BURST): a positive interval or an equal-time update continues; the credit is the smaller of interval and at difference
        const adjacent = !!old && !f.spawnConfirmed && (resumed ? dt > 0 && w.intervalMs === 0 : dt >= 0 && dt <= 1000 && (w.intervalMs > 0 || dt === 0));
        if (!adjacent) this.pioneerMs = this.holderMs = this.rulerMs = 0;
        const credit = adjacent ? Math.min(w.intervalMs, dt) : 0;
        // Rank needs a fresh leaderboard of at least ten rows that names the earning life (server bots are rows too).
        const listed = r.fresh === true && r.owner === f.localLife && r.rank !== null && Number.isSafeInteger(r.rank) &&
            r.rank >= 1 && typeof r.listed === 'number' && r.listed >= LISTED && r.rank <= r.listed;
        const top = listed && (r.rank as number) <= 3, first = listed && r.rank === 1 && w.mass >= RULER_MASS;
        // R10-2: until the first fresh board after a settled stall the rank is unknown: the runs are kept, nothing credited
        const bridging = this.blind && adjacent, unknown = bridging && r.fresh !== true;
        this.pioneerMs = w.mass >= PIONEER_MASS && !!old && old.mass >= PIONEER_MASS ? this.pioneerMs + credit : 0;
        if (unknown) { if (w.mass < RULER_MASS) this.rulerMs = 0; }
        else if (bridging) { if (!top) this.holderMs = 0; if (!first) this.rulerMs = 0; }
        else {
            this.holderMs = top && !!old && old.top ? this.holderMs + credit : 0;
            this.rulerMs = first && !!old && old.first ? this.rulerMs + credit : 0;
        }
        if (r.fresh === true) this.blind = false;
        this.best('pioneer', this.pioneerMs);
        this.best('holder', this.holderMs);
        this.best('ruler', this.rulerMs);
        if (this.fromSpawn) this.best('settler', w.mass);
        this.prev = { seq: f.seq, at: f.at, mass: w.mass, top, first };
        return mask(this.p);
    }
    /* r5 (DC-C05): the run going on now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, ms: number, k: Key): TrophyObjective[] => this.p[k] >= limits[k] ? [] :
            [{ id, label, current: Math.floor(Math.max(0, ms) / 1000), target: limits[k] / 1000, done: false, unit: 'seconds' }];
        switch (slot) {
            case 1: return row('pioneer-now', 'Current run at 1,000+ mass', this.pioneerMs, 'pioneer');
            case 4: return row('holder-now', 'Current Top 3 hold', this.holderMs, 'holder');
            case 5: return row('ruler-now', 'Current #1 hold at 10,000+ mass', this.rulerMs, 'ruler');
            default: return [];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'consumption.own', 'lifecycle', 'ownership', 'rank.fresh', 'source.expandingland.live', 'world.interval', 'world.mass'];
const labels: Record<Key, string> = {
    pioneer: 'Best uninterrupted time at 1,000+ mass', hunter: 'Cells of 100+ mass consumed', settler: 'Best mass of a life observed from its spawn',
    holder: 'Best uninterrupted Top 3 time', ruler: 'Best uninterrupted #1 time at 10,000+ mass'
};
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-10', revision: 5, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new ExpandingLand10(initial), restore, project: f => f,
    settle: m => (m as ExpandingLand10).settle(),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, timed = k === 'pioneer' || k === 'holder' || k === 'ruler';
        return [{ id: k, label: labels[k], current: timed ? Math.floor(p[k] / 1000) : p[k], target: timed ? limits[k] / 1000 : limits[k],
            done: p[k] >= limits[k], unit: timed ? 'seconds' : k === 'settler' ? 'mass' : 'count' }];
    },
    // R-BURST: revision 1 to 3 progress means the same in revision 4; R10-2: revision 1 and 2 progress means the same here (thresholds, keys and schema unchanged): it carries over
    // r5: revision 4 progress means the same in revision 5 (rules unchanged): it carries over too
    migrate: c => restore(c.data),
    attempt: (m, slot) => (m as ExpandingLand10).attempt(slot)
}));
})();
