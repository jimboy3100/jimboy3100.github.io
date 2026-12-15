/* Day 24, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. The attempt running now is shown
 * after the durable rows (contract 1.12.0 `attempt`), display only: never stored, never a completed stage:
 * - slot 4: the giants of 5,000+ eaten in this life (the life count the rule keeps; a new life starts it at 0);
 * - slot 5: the watched giants of 10,000+ first seen while the player was under 5,000, and after the kill of one
 *   the seconds used of the minute for the fresh top three (0 again when the minute ends or at a break).
 * Slots 1 to 3 get no row: each count rises at the kill of a watched giant, in its own update. Rules, thresholds,
 * keys and schema 1 are unchanged; a revision 1, 2 or 3 checkpoint is migrated as it is (its progress means the
 * same).
 */
/* Monthly category 01-24, revision 3: The Giant Killer (#223 batch B4; reachability R24-1, R24-2). A grouped day
 * (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests:
 * days/01-24/r3/tests.js.
 * Revision 3 (R24-2): a stall of the connection that combat.accounting settled complete no longer ends the watches.
 * A stall loses no update (the collector only saw an update arrive late; the cell deltas of the late update follow
 * the last one), so the update right after the settled boundary continues every watch and King Slayer's minute;
 * their time limits keep running through the stall. Any other break ends them as in revision 2. Revision 2 ended
 * them at every stall; the collector's stall limit is 250 ms at the official 40 ms update rate, so the minutes of
 * growth a kill of a watched giant takes (slots 3-5) broke on a real connection. Thresholds and checkpoint
 * unchanged; a revision 1 or 2 checkpoint is migrated as it is (its progress means the same).
 * Revision 2 (R24-1): the absolute giants of slots 3-5 are sizes official servers have in a watchable cell (David and
 * Goliath 3,000 from under 2,000, Titan Slayer three of 5,000 in one life, King Slayer 10,000 from under 5,000 within
 * the watch); the giant, the watch, the 60% rule, slots 1-2 and the checkpoint are unchanged.
 *
 * A giant is one exact remote cell incarnation, watched from the committed update that added it to the view
 * (`observe.cell-deltas` `add` of a `player` cell not owned by the earning life), with its committed mass
 * and the player's committed total mass at that update. Never a name, skin or colour: a cell that leaves
 * the view and comes back is a new incarnation and starts again. The watch ends when the cell is removed or
 * eaten by anyone else, when an update shows it below 60% of its previous mass (a split or a loss the day
 * cannot verify), when its mass is unknown, after 10 minutes, at a gap, a reset, ineligibility or a death,
 * and whenever the cell-delta observations of an update are incomplete. At most 64 cells are watched (the
 * oldest giants are kept; a cell that cannot be admitted is never watched later). A kill is a
 * `combat.eats` `enemy` record of a watched cell (an independent player's cell, proven by the protocol) whose
 * pre-eat mass is at least 60% of its last observed mass. Durable progress is the five counters only. */
(function () {
'use strict';
type Key = 'fearless' | 'hunter' | 'david' | 'slayer' | 'king';
type Progress = Record<Key, number>;
interface Giant { readonly initial: number; readonly own: number; readonly at: number; last: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['fearless', 'hunter', 'david', 'slayer', 'king'];
const target: Readonly<Progress> = { fearless: 5, hunter: 5, david: 3, slayer: 1, king: 1 };
const labels = ['Cells of 125% of your mass', 'Cells of twice your mass', 'Giants of 3,000 from under 2,000', 'Lives with three giants of 5,000', 'King slayings'];
const FEARLESS = 1.25, HUNTER = 2, DAVID_OWN = 2000, DAVID_GIANT = 3000, SLAYER_GIANT = 5000, SLAYER_KILLS = 3;
const KING_OWN = 5000, KING_GIANT = 10000, FINISH_MS = 60000, KING_RANK = 3, LISTED_MIN = 10;
const KEEP = 0.6, WATCH_MS = 600000, WATCH_MAX = 64, MAX_GAP_MS = 2000;
const empty = (): Progress => ({ fearless: 0, hunter: 0, david: 0, slayer: 0, king: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 24 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 24 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 24 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
const giant = (initial: number, own: number): boolean => initial >= FEARLESS * own || (own < DAVID_OWN && initial >= DAVID_GIANT) ||
    initial >= SLAYER_GIANT || (own < KING_OWN && initial >= KING_GIANT);
class January24 {
    private p: Progress;
    private watch = new Map<string, Giant>();
    private prevAt: number | null = null;
    private king: number | null = null;
    private life = '';
    private slain = 0;
    /* R24-2: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty = false;
    private settled = false;
    private lastSeq = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.watch.clear(); this.prevAt = null; this.king = null; this.settled = false; }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R24-2). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prevAt !== null) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle(): number { this.dirty = false; return mask(this.p); }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, r = f.rank, o = f.observed;
        if (!w || !combat || !r || !o || !o.cells || !Array.isArray(o.incomplete)) throw Error('Missing January 24 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || combat.length > 4096 ||
            o.cells.length > 8192 || o.incomplete.length > 64 || typeof r.fresh !== 'boolean' ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || !Number.isSafeInteger(r.listed) || (r.listed as number) < 0) throw Error('Invalid January 24 world');
        // Validate the whole frame before any state changes.
        const victims = new Set<string>(), kills: TrophyCombatEat[] = [];
        let unsafe = !A.validOwnership(f), deltasKnown = true;
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 24 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else kills.push(e);
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
            } else if (e.kind !== 'unknown-loss') throw Error('Unknown January 24 combat kind');
        }
        for (const c of o.cells) {
            if (!A.identity(c.id) || (c.change !== 'add' && c.change !== 'update' && c.change !== 'removed' && c.change !== 'eaten') ||
                (c.mass !== undefined && !validMass(c.mass))) throw Error('Invalid January 24 cell delta');
        }
        for (const g of o.incomplete as readonly TrophyFamilyGap[]) { if (!g || typeof g.family !== 'string') throw Error('Invalid January 24 family gap'); if (g.family === 'observe.cell-deltas') deltasKnown = false; }
        this.dirty = true;
        // R24-2: the update right after a settled stall's boundary (no message between them) continues the watches
        const resumed = this.settled && this.prevAt !== null && f.seq === this.lastSeq + 2;
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !resumed) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        if (f.life !== this.life) { this.drop(); this.life = f.life; this.slain = 0; }
        if (unsafe || w.count === 0 || (this.prevAt !== null && !resumed && f.at - this.prevAt > MAX_GAP_MS)) this.drop();
        if (unsafe || w.count === 0) return mask(this.p);
        const now = f.at;
        for (const [id, g] of this.watch) if (now - g.at > WATCH_MS) this.watch.delete(id);
        // Kills first: only a cell watched since an earlier update counts.
        for (const e of kills) {
            const g = this.watch.get(e.victim);
            if (!g) continue;
            this.watch.delete(e.victim);
            if (e.mass < KEEP * g.last) continue;
            if (g.initial >= FEARLESS * g.own) this.add('fearless');
            if (g.initial >= HUNTER * g.own) this.add('hunter');
            if (g.own < DAVID_OWN && g.initial >= DAVID_GIANT) this.add('david');
            if (g.initial >= SLAYER_GIANT && ++this.slain >= SLAYER_KILLS) this.p.slayer = 1;
            // King Slayer: any time within the watch (revision 1 also required 5 minutes)
            if (g.own < KING_OWN && g.initial >= KING_GIANT) this.king = now;
        }
        if (!deltasKnown) this.watch.clear();
        else {
            for (const c of o.cells) {
                const g = this.watch.get(c.id);
                if (g) {
                    if (c.change !== 'update' || c.mass === undefined || c.mass < KEEP * g.last) this.watch.delete(c.id);
                    else g.last = c.mass;
                } else if (c.change === 'add' && c.type === 'player' && c.owner !== f.localLife && c.mass !== undefined &&
                    this.watch.size < WATCH_MAX && w.mass > 0 && giant(c.mass, w.mass)) {
                    this.watch.set(c.id, { initial: c.mass, own: w.mass, at: now, last: c.mass });
                }
            }
        }
        // King Slayer: the fresh top three within a minute of the kill, in the same continuous stream.
        if (this.king !== null) {
            if (now - this.king > FINISH_MS) this.king = null;
            else if (r.fresh && r.owner === f.localLife && r.rank !== null && r.rank <= KING_RANK && (r.listed as number) >= LISTED_MIN) { this.p.king = 1; this.king = null; }
        }
        this.prevAt = now;
        return mask(this.p);
    }
    /* r4 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule. The watch holds at
     * most 64 cells, and every entry was inside its 10 minutes at the last accepted update. */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, goal: number, unit: string): TrophyObjective =>
            ({ id, label, current, target: goal, done: false, unit });
        if (slot === 4) return this.p.slayer >= target.slayer ? [] : [
            row('slayer-life', 'Giants of 5,000+ eaten this life', this.slain, SLAYER_KILLS, 'count')];
        if (slot !== 5 || this.p.king >= target.king) return [];
        let kings = 0;
        for (const g of this.watch.values()) if (g.own < KING_OWN && g.initial >= KING_GIANT) kings++;
        return [
            row('king-watch', 'Giants of 10,000+ seen while under 5,000', kings, 1, 'count'),
            row('king-minute', 'Time used of the minute for the top three',
                this.king !== null && this.prevAt !== null ? Math.floor(Math.max(0, this.prevAt - this.king) / 1000) : 0, FINISH_MS / 1000, 'seconds')];
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'observe.cell-deltas', 'ownership', 'rank.fresh', 'source.agario.live', 'world.mass'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-24', revision: 4, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January24(initial), restore, project: f => f,
    settle: m => (m as January24).settle(),
    // revision 1, 2 and 3 progress means the same here (keys unchanged; the giants of r1 were bigger): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    },
    attempt: (m, slot) => (m as January24).attempt(slot)
}));
})();
