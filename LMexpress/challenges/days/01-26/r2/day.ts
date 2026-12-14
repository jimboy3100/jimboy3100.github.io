/* Day 26, revision 2 (#238 DC-C05). Revision 1 is kept as released, superseded. The attempt running now is shown
 * after the durable rows (contract 1.12.0 `attempt`), display only: never stored, never a completed stage. Rows are
 * shown only while the life is observed (the last update was accepted and the player alive); a row of a fall is
 * shown only while that fall can still count for the slot:
 * - slots 1 to 4: a fall in progress, the mass lost to players so far against the share that confirms it (25%;
 *   slot 4: 50%, from first place; slot 3: from the Top 3), while losses still count or the share was reached;
 * - slot 1: a confirmed fall waiting to come back to the Top 10;
 * - slot 2: the seconds since a confirmed fall, while the Top 5 within 3 minutes is still open;
 * - slot 3: the seconds since a confirmed fall from the Top 3, while the Top 3 within 5 minutes is still open;
 * - slot 4: a confirmed half-mass fall from first place waiting for first place;
 * - slot 5: the returns to first place of this life (out of 2), a confirmed Top 3 fall waiting for first place,
 *   and after the second return the seconds of the running first-place hold.
 * The confirmation of a fall (outside the Top 10 within 30 s) and the returns themselves happen in one update and
 * get no row of their own. Rules, thresholds, keys and schema 1 are unchanged; a revision 1 checkpoint is migrated
 * as it is (its progress means the same).
 */
/* Monthly category 01-26, revision 1: The Comeback King (#223 batch B5; owner decision D12: the comeback
 * candidates sdk/candidates/01-17-r2 and 01-18-r1 are this day's input). A grouped day (API 3) of the
 * Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Staged, not published
 * (manifest.json is the core owner's). Tests: days/01-26/r1/tests.js.
 *
 * Ranks are fresh leaderboard ranks of at least ten listed rows; "outside" is the rank.fresh revision 2
 * marker (alive, fresh, ten or more listed rows, none of them the player's). A fall starts at the first
 * confirmed hostile loss (an independent player cell ate an own cell) in an update whose adjacent previous
 * update had a fresh rank of 10 or better: that rank and that mass are its start. It is confirmed when,
 * within 10 s of the first loss, confirmed hostile losses reach 25% of the start mass, the mass drops to
 * 75% of it or less, and a later update within 30 s of the first loss is confirmed outside. Losses of an
 * unknown eater never count, so voluntary ejection or a disconnect is no fall. A fall in progress ends at
 * any break; a confirmed fall stays with its life (a gap only loses observations) and ends with the life
 * or when the next fall starts. Returns are fresh ranks after the confirmation, in the same life; each
 * slot credits a fall once. Durable progress: the five counters. */
(function () {
'use strict';
type Key = 'second' | 'business' | 'returned' | 'unfinished' | 'legend';
type Progress = Record<Key, number>;
interface Prev { readonly at: number; readonly mass: number; readonly rank: number; readonly epoch: number }
interface Pending { readonly from: number; readonly base: number; readonly start: number; lost: number; low: number }
interface Fall { readonly from: number; readonly deep: boolean; readonly at: number; top10: boolean; top5: boolean; top3: boolean; first: boolean; unfinished: boolean }
interface Life { readonly id: string; fall: Fall | null; returns: number; armedAt: number; holdMs: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['second', 'business', 'returned', 'unfinished', 'legend'];
const target: Readonly<Progress> = { second: 3, business: 3, returned: 2, unfinished: 1, legend: 1 };
const LOSS_WINDOW_MS = 10000, CONFIRM_MS = 30000, BUSINESS_MS = 180000, RETURN_MS = 300000, HOLD_MS = 180000, MAX_GAP_MS = 2000;
const FALL_SHARE = 0.25, DEEP_SHARE = 0.5;
const empty = (): Progress => ({ second: 0, business: 0, returned: 0, unfinished: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 26 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 26 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 26 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January26 {
    private p: Progress;
    private prev: Prev | null = null;
    private pending: Pending | null = null;
    private life: Life | null = null;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    /* A break ends a fall in progress and a running hold; a confirmed fall stays with its life. */
    resetContinuity(): void { this.prev = null; this.pending = null; if (this.life) this.life.holdMs = 0; }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, combat = f.combat;
        if (!w || w.intervalMs === undefined || !r || r.listed === undefined || r.outside === undefined || !combat) throw Error('Missing January 26 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 60000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 || !Number.isSafeInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || combat.length > 4096) throw Error('Invalid January 26 evidence');
        const victims = new Set<string>();
        let unsafe = !A.validOwnership(f), lost = 0;
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0)
                throw Error('Invalid January 26 combat');
            victims.add(e.victim);
            if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
                else lost += e.mass;
            } else if (e.kind === 'enemy') { if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true; }
            else if (e.kind === 'unknown-loss') { if (e.victimOwner !== f.localLife || e.eaterOwner !== null) unsafe = true; }
            else if (e.kind === 'merge') { if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true; }
            else throw Error('Unknown January 26 combat kind');
        }
        if (r.fresh && r.rank !== null && r.owner !== f.localLife) unsafe = true;
        if (!this.life || this.life.id !== f.life) {
            this.prev = null; this.pending = null;
            this.life = { id: f.life, fall: null, returns: 0, armedAt: -1, holdMs: 0 };
        }
        const L = this.life;
        if (unsafe) { this.resetContinuity(); return mask(this.p); }
        const old = this.prev, dt = old ? f.at - old.at : 0;
        const adjacent = !!old && dt >= 0 && dt <= MAX_GAP_MS;
        if (old && !adjacent) this.resetContinuity();
        if (w.count === 0) { this.prev = null; this.pending = null; L.fall = null; L.holdMs = 0; return mask(this.p); }
        const rank = r.fresh && r.rank !== null && r.listed >= 10 && r.rank <= r.listed ? r.rank : 0;
        const outside = r.fresh && r.outside && r.listed >= 10 && r.rank === null;
        // A fall starts at a confirmed hostile loss right after a fresh Top 10 update.
        if (!this.pending && adjacent && old && old.rank >= 1 && old.rank <= 10 && lost > 0) {
            this.pending = { from: old.rank, base: old.mass, start: f.at, lost: 0, low: old.mass };
            L.fall = null;
        }
        const q = this.pending;
        if (q) {
            if (f.at - q.start <= LOSS_WINDOW_MS) { q.lost += lost; q.low = Math.min(q.low, w.mass); }
            if (f.at - q.start > CONFIRM_MS) this.pending = null;
            else if (outside && f.at > q.start && q.lost >= q.base * FALL_SHARE && q.low <= q.base * (1 - FALL_SHARE)) {
                L.fall = { from: q.from, deep: q.lost >= q.base * DEEP_SHARE && q.low <= q.base * (1 - DEEP_SHARE), at: f.at,
                    top10: false, top5: false, top3: false, first: false, unfinished: false };
                this.pending = null;
            }
        }
        const F = L.fall;
        if (F && rank >= 1 && f.at > F.at) {
            if (!F.top10 && F.from <= 10 && rank <= 10) { F.top10 = true; this.add('second'); }
            if (!F.top5 && rank <= 5 && f.at - F.at <= BUSINESS_MS) { F.top5 = true; this.add('business'); }
            if (!F.top3 && F.from <= 3 && rank <= 3 && f.at - F.at <= RETURN_MS) { F.top3 = true; this.add('returned'); }
            if (!F.unfinished && F.from === 1 && F.deep && rank === 1) { F.unfinished = true; this.add('unfinished'); }
            if (!F.first && F.from <= 3 && rank === 1) {
                F.first = true; L.returns++;
                if (L.returns === 2) { L.armedAt = f.at; L.holdMs = 0; }
            }
        }
        // Slot 5: after the second return to first place, hold first place for three consecutive minutes.
        if (L.returns >= 2) {
            if (rank !== 1) L.holdMs = 0;
            else if (adjacent && old && old.at >= L.armedAt && old.rank === 1 && old.epoch === r.epoch && w.intervalMs > 0 && w.intervalMs <= dt) L.holdMs += w.intervalMs;
            if (L.holdMs >= HOLD_MS) this.p.legend = 1;
        }
        this.prev = { at: f.at, mass: w.mass, rank, epoch: r.epoch };
        return mask(this.p);
    }
    /* r2 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule. `prev` is the last
     * accepted update of a living player (null after a break, a death or an unsafe update). */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, goal: number, unit: string): TrophyObjective =>
            ({ id, label, current, target: goal, done: false, unit });
        const k = keys[slot - 1]!, L = this.life, last = this.prev;
        if (this.p[k] >= target[k] || !L || !last) return [];
        const now = last.at, F = L.fall, out: TrophyObjective[] = [];
        // A fall in progress that can still be confirmed with this share (losses count for its first 10 s).
        const q = this.pending, open = (share: number): boolean => !!q && now - q.start <= CONFIRM_MS &&
            (now - q.start <= LOSS_WINDOW_MS || (q.lost >= q.base * share && q.low <= q.base * (1 - share)));
        const loss = (id: string, share: number): void => {
            if (q && open(share)) out.push(row(id, 'Mass lost to players in this fall', Math.floor(q.lost), Math.ceil(q.base * share), 'mass'));
        };
        const secs = (ms: number): number => Math.floor(Math.max(0, ms) / 1000);
        switch (slot) {
            case 1:
                loss('second-loss', FALL_SHARE);
                if (F && !F.top10) out.push(row('second-fall', 'Fall confirmed, back in the Top 10 needed', 1, 1, 'count'));
                break;
            case 2:
                loss('business-loss', FALL_SHARE);
                if (F && !F.top5 && now - F.at <= BUSINESS_MS) out.push(row('business-time', 'Time since the fall (Top 5 within 3 minutes)', secs(now - F.at), BUSINESS_MS / 1000, 'seconds'));
                break;
            case 3:
                if (q && q.from <= 3) loss('returned-loss', FALL_SHARE);
                if (F && F.from <= 3 && !F.top3 && now - F.at <= RETURN_MS) out.push(row('returned-time', 'Time since the fall (Top 3 within 5 minutes)', secs(now - F.at), RETURN_MS / 1000, 'seconds'));
                break;
            case 4:
                if (q && q.from === 1) loss('unfinished-loss', DEEP_SHARE);
                if (F && F.from === 1 && F.deep && !F.unfinished) out.push(row('unfinished-fall', 'Half-mass fall confirmed, first place needed', 1, 1, 'count'));
                break;
            default:
                out.push(row('legend-returns', 'Returns to first place this life', Math.min(2, L.returns), 2, 'count'));
                if (L.returns < 2 && F && F.from <= 3 && !F.first) out.push(row('legend-fall', 'Fall from the Top 3 confirmed, first place needed', 1, 1, 'count'));
                out.push(row('legend-hold', 'Current first-place hold', L.returns >= 2 ? secs(L.holdMs) : 0, HOLD_MS / 1000, 'seconds'));
        }
        return out;
    }
}
const capabilities = ['combat.eats', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.interval', 'world.mass'];
const labels: readonly string[] = ['Falls out of the Top 10 and back in', 'Falls out of the Top 10, Top 5 within 3 minutes',
    'Falls from the Top 3, back within 5 minutes', 'Half-mass falls from first place, first again', 'Comeback legend lives'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-26', revision: 2, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January26(initial), restore, project: f => f,
    // revision 1 progress means the same here (rules, thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    },
    attempt: (m, slot) => (m as January26).attempt(slot)
}));
})();
