/* Day 22, revision 4 (#238 MATRIX F10). Revision 3 is kept as released, superseded. Slot 2 (Surgical Strike) asks
 * for no new own cell and no loss "in the update of the capture and the five seconds after it". Revision 3 emptied
 * the clean window at an update with a birth or a loss before crediting the captures whose five seconds had already
 * passed by that update, so a split in the first update after a capture's 5 s mark wiped a capture that had
 * completed its window. Revision 4 first credits every capture whose 5 s passed (the same `>= 5000 ms` boundary),
 * then a birth or a loss wipes only the captures still inside their window (and gives this update's captures none).
 * Every other rule, threshold, key, attempt row and schema 1 unchanged; a revision 3 checkpoint (and one of
 * revisions 1 and 2) is migrated as it is. */
/* Day 22, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. Revision 3 shows the attempt
 * running now after each unfinished trial's durable row (contract 1.12.0 `attempt`), read only:
 * - slot 3: the precision captures of 300 or more in the last 30 seconds (up to the last update);
 * - slot 4: the different own cells with a precision capture in the last 30 seconds (up to the last update);
 * - slot 5: the precision captures and the enemy mass of the run without a hostile loss (the fresh top three that
 *   ends the trial is a single update).
 * Slot 1 counts every precision capture at its update and has no attempt row. Slot 2's clean check lasts 5 s after
 * each capture and is not shown: it would only flash. No new field: the rows read the windows, the run and the
 * time of the last update, never stale entries. They are never stored, never a completed stage, and restart at 0
 * wherever the rules end the attempt (any break other than a settled stall, a death, own-unit feeding, a hostile
 * loss for slot 5, a credited window). Rules, thresholds, keys and schema 1 are unchanged; a revision 2 checkpoint
 * is migrated as it is, and a revision 1 checkpoint still is.
 */
/* Monthly category 01-22, revision 2: PRO GAMING: The Art of Precision (#223 batch B4; owner decision D2:
 * PRO GAMING becomes Day 22 and keeps only what is really precision, the ratio captures). A grouped day
 * (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Staged, not
 * published (manifest.json is the core owner's). The PRO GAMING candidate stays unchanged in its folder
 * sdk/candidates/01-06-r1; its split-execution trials (Double Impact, The Sixteen) are not carried: split
 * execution is Days 2-4 and 16-to-few recombination Days 1 and 18. Tests: days/01-22/r2/tests.js. Revision 1
 * (days/01-22/r1) is kept unchanged; its awards count for revision 2.
 *
 * Revision 2 (settled-stall review R22-1): a stall of the connection that combat.accounting settled complete no
 * longer ends the running attempts. A stall loses no update (the collector only saw an update arrive late, and every
 * loss of the stretch was delivered), so the update right after the settled boundary continues them; the windows
 * keep running through the stall. Any other break ends them as in revision 1. Revision 1 ended them at every stall;
 * the collector's stall limit is 250 ms at the official 40 ms update rate, so The Professional's run without a
 * hostile loss (20 precision captures and 15,000 enemy mass) broke on a real connection. Thresholds and checkpoint
 * unchanged; a revision 1 checkpoint is migrated as it is (its progress means the same).
 *
 * A precision capture is a `combat.eats` `enemy` record (an independent player's cell, proven by the
 * protocol) of at least 100 mass whose victim weighs 40% to 60% (inclusive) of the eating cell's own
 * committed mass before the update, read from the same eat in `observe.consumption` (same victim and eater
 * incarnations, `eaterMass` known). Never an interpolated drawing size: an eat without a known eater mass,
 * or an update whose consumption observations are incomplete, gives no precision credit. Windows are on
 * the monotonic commit clock of one continuous stream; updates more than 2 s apart, a gap, a reset,
 * ineligibility, a death or own-unit feeding end every running attempt. Hostile loss is every `loss`,
 * `unknown-loss` and unexplained own cell removal. Durable progress is the five counters only. */
(function () {
'use strict';
type Key = 'calculated' | 'surgical' | 'selection' | 'chaos' | 'pro';
type Progress = Record<Key, number>;
interface Shot { readonly at: number; readonly eater: string; readonly mass: number }
interface Run { precise: number; enemy: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['calculated', 'surgical', 'selection', 'chaos', 'pro'];
const target: Readonly<Progress> = { calculated: 15, surgical: 10, selection: 5, chaos: 3, pro: 1 };
const labels = ['Precision captures', 'Clean precision captures', 'Four-target selections', 'Four-cell precision chains', 'Professional runs'];
const RATIO_MIN = 0.4, RATIO_MAX = 0.6, MIN_VICTIM = 100, SELECT_VICTIM = 300;
const CLEAN_MS = 5000, CHAIN_MS = 30000, CHAIN_CAPTURES = 4, CHAIN_EATERS = 4;
const PRO_PRECISE = 20, PRO_ENEMY = 15000, PRO_RANK = 3, LISTED_MIN = 10, MAX_GAP_MS = 2000, WINDOW_MAX = 64;
const empty = (): Progress => ({ calculated: 0, surgical: 0, selection: 0, chaos: 0, pro: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 22 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 22 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 22 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January22 {
    private p: Progress;
    private prevAt: number | null = null;
    private clean: number[] = [];
    private select: number[] = [];
    private chain: Shot[] = [];
    private run: Run | null = null;
    /* R22-1: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty = false;
    private settled = false;
    private lastSeq = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.prevAt = null; this.clean = []; this.select = []; this.chain = []; this.run = null; this.settled = false; }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R22-1). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prevAt !== null) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update and every loss of the stretch so far was delivered */
    settle(): number { this.dirty = false; return mask(this.p); }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, con = f.consumption, r = f.rank, o = f.observed;
        if (!w || !w.cells || w.births === undefined || !combat || !con || !r || !o || !o.eats || !Array.isArray(o.incomplete)) throw Error('Missing January 22 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || w.cells.length !== w.count ||
            !Number.isSafeInteger(w.births) || w.births < 0 || w.births > 16 || combat.length > 4096 || con.length > 4096 ||
            o.eats.length > 4096 || o.incomplete.length > 64 || typeof r.fresh !== 'boolean' ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || !Number.isSafeInteger(r.listed) || (r.listed as number) < 0) throw Error('Invalid January 22 world');
        // Validate the whole frame before any state changes.
        const ids = new Set<string>(), victims = new Set<string>(), eaterMass = new Map<string, number>();
        let unsafe = !A.validOwnership(f), lost = false, enemy = 0, known = true;
        for (const c of w.cells) {
            if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0) throw Error('Invalid own cell');
            if (c.owner !== f.localLife) unsafe = true;
            ids.add(c.id);
        }
        for (const g of o.incomplete as readonly TrophyFamilyGap[]) { if (!g || typeof g.family !== 'string') throw Error('Invalid January 22 family gap'); if (g.family === 'observe.consumption') known = false; }
        for (const e of o.eats) {
            if (!A.identity(e.victim) || (e.eater !== null && !A.identity(e.eater)) || !validMass(e.mass) || (e.eaterMass !== null && !validMass(e.eaterMass))) throw Error('Invalid January 22 observed eat');
            if (e.eater !== null && e.eaterMass !== null && e.eaterMass > 0) eaterMass.set(e.victim + '\n' + e.eater, e.eaterMass);
        }
        const shots: Shot[] = [];
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 22 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) { unsafe = true; continue; }
                enemy += e.mass;
                const em = eaterMass.get(e.victim + '\n' + e.eater);
                if (known && em !== undefined && e.mass >= MIN_VICTIM && e.mass >= RATIO_MIN * em && e.mass <= RATIO_MAX * em) shots.push({ at: f.at, eater: e.eater, mass: e.mass });
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
                lost = true;
            } else if (e.kind === 'unknown-loss') lost = true;
            else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
            } else throw Error('Unknown January 22 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 22 consumption');
            if (c.kind === 'eat') { if (c.target === 'ownUnit') unsafe = true; }
            else if (c.kind === 'own.removed') lost = true;
            else if (c.kind !== 'loss' && c.kind !== 'merge' && c.kind !== 'own.added') throw Error('Unknown January 22 consumption');
        }
        this.dirty = true;
        // R22-1: the update right after a settled stall's boundary (no message between them) continues the attempts
        const resumed = this.settled && this.prevAt !== null && f.seq === this.lastSeq + 2;
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !resumed) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        if (unsafe || w.count === 0 || (this.prevAt !== null && !resumed && f.at - this.prevAt > MAX_GAP_MS)) this.drop();
        if (unsafe || w.count === 0) return mask(this.p);
        const now = f.at;
        // Slot 1: every precision capture.
        for (let i = 0; i < shots.length; i++) this.add('calculated');
        // Slot 2: no own birth and no hostile loss in the capture's update and the five seconds after it.
        // r4 (F10): a capture whose 5 s passed by this update is credited first; a birth or loss here wipes only the
        // captures still inside their 5 s (and this update's own).
        while (this.clean.length && now - this.clean[0]! >= CLEAN_MS) { this.clean.shift(); this.add('surgical'); }
        if (lost || w.births > 0) this.clean = [];
        else for (const s of shots) if (this.clean.length < WINDOW_MAX) this.clean.push(s.at);
        // Slot 3: four precision captures of at least 300 within 30 s; slot 4: four distinct own eaters within 30 s.
        for (const s of shots) {
            if (s.mass >= SELECT_VICTIM) {
                this.select.push(s.at);
                while (this.select.length && (now - this.select[0]! > CHAIN_MS || this.select.length > WINDOW_MAX)) this.select.shift();
                if (this.select.length >= CHAIN_CAPTURES) { this.add('selection'); this.select = []; }
            }
            this.chain.push(s);
            while (this.chain.length && (now - this.chain[0]!.at > CHAIN_MS || this.chain.length > WINDOW_MAX)) this.chain.shift();
            if (new Set(this.chain.map(x => x.eater)).size >= CHAIN_EATERS) { this.add('chaos'); this.chain = []; }
        }
        // Slot 5: one run without hostile loss, ending in the fresh top three.
        if (lost) this.run = null;
        else {
            if (!this.run) this.run = { precise: 0, enemy: 0 };
            this.run.precise += shots.length; this.run.enemy += enemy;
            if (this.run.precise >= PRO_PRECISE && this.run.enemy >= PRO_ENEMY && r.fresh && r.owner === f.localLife &&
                r.rank !== null && r.rank <= PRO_RANK && (r.listed as number) >= LISTED_MIN) this.p.pro = 1;
        }
        this.prevAt = now;
        return mask(this.p);
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule. The windows hold
     * at most WINDOW_MAX entries. */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        const at = this.prevAt, r = this.run;
        switch (slot) {
            case 3: {
                if (this.p.selection >= target.selection) return [];
                let n = 0;
                if (at !== null) for (const t of this.select) if (at - t <= CHAIN_MS) n++;
                return [row('selection-window', 'Precise 300+ captures in the last 30 seconds', n, CHAIN_CAPTURES, 'count')];
            }
            case 4: {
                if (this.p.chaos >= target.chaos) return [];
                const eaters: string[] = [];
                if (at !== null) for (const s of this.chain) if (at - s.at <= CHAIN_MS && eaters.indexOf(s.eater) < 0) eaters.push(s.eater);
                return [row('chaos-cells', 'Own cells with a precise capture in the last 30 seconds', eaters.length, CHAIN_EATERS, 'count')];
            }
            case 5: return this.p.pro >= target.pro ? [] : [
                row('pro-precise', 'Precision captures in this run without a loss', r ? r.precise : 0, PRO_PRECISE, 'count'),
                row('pro-enemy', 'Enemy mass in this run without a loss', r ? Math.floor(r.enemy) : 0, PRO_ENEMY, 'mass')];
            default: return [];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'observe.consumption', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-22', revision: 4, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January22(initial), restore, project: f => f,
    settle: m => (m as January22).settle(),
    // revision 1 to 3 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    attempt: (m, slot) => (m as January22).attempt(slot),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    }
}));
})();
