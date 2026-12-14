/* Day 15, revision 5 (#238 MATRIX F7). Revision 4 is kept as released, superseded. Slot 3's text says a split attack
 * is cancelled by "another split, loss or virus" between the split and the capture; revision 4 cancelled it at any
 * combat entry other than an enemy capture, so an own natural merge (of older own cells) in that second also cancelled
 * it. Revision 5 cancels only at another split, a combat `loss` or `unknown-loss`, or a split interaction loss,
 * unknown loss or virus, as before; a `merge` no longer cancels. The split's own update must still carry nothing else
 * (no combat entry, one interaction). Every other rule, threshold, key, attempt row and schema 1 unchanged; a revision
 * 4 checkpoint (and one of revisions 1 to 3) is migrated as it is. */
/* Day 15, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. The current unassisted life is shown
 * after each unfinished trial's durable best (contract 1.12.0 `attempt`), display only: never stored, never a
 * completed stage. Each slot shows this life's value of its own goal, the same run value the rule credits, and only
 * while the life still counts (an observed spawn, proven unassisted, not ended): slot 1 the survival time, slot 2 the
 * enemy cells, slot 3 the split attacks, slot 4 the best mass, slot 5 the current Top 3 hold. Every row restarts at 0
 * wherever the rules end the life's run (any break that is no settled stall, a helper, a death, a new life); a running
 * split attack (at most 1 s) is not shown. Rules, thresholds, keys and schema 1 unchanged; a revision 3 checkpoint
 * (and one of revisions 1 and 2) is migrated as it is. */
/* Day 15, revision 3 (#223 dt-burst, INVENTORY.md R-BURST). Revisions 1 and 2 are kept as released, superseded;
 * revision 2's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 2 refused an interval longer than the at difference, so the second update after every settled stall
 * ended the run, and with it the whole life (a life cannot be reopened). Revision 3 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 15, revision 2: Pure Skill (#223 B3, owner decision D10; settled-stall review R15-1). Lives played without Legend
 * Mod's helpers, from assistance.none (contract 1.8.0): the collector's audited helper list, where a helper counts while
 * its effect applies and a setting alone does not. complete: false is "not proven unassisted", never progress. Decision
 * B3-10.
 * Revision 2 (R15-1): a stall of the connection that combat.accounting settled complete no longer ends the life. A stall
 * loses no update (the collector only saw an update arrive late), so the update right after the settled boundary
 * continues the previous one: the life stays eligible and its survival, cells, split attacks, mass and Top 3 hold go on.
 * The stalled interval is never credited (world.interval is 0 after a gap); until the new stream's first board the rank
 * is unknown (rank.fresh is bound to the stream), which ends no Top 3 hold and is never credited. Any other break (an
 * incomplete settlement, a fault, an incomplete, ineligible or unproven update) ends the life's eligibility as in
 * revision 1. Revision 1 ended it at every stall; the collector's stall limit is 250 ms at the official 40 ms update
 * rate, so the long unassisted lives of slots 1, 4 and 5 broke on a real connection. Thresholds and checkpoint
 * unchanged; a revision 1 checkpoint is migrated as it is (its progress means the same). */
(function () {
'use strict';
const A = DailyTrophies.authoring;
const limits = Object.freeze({ survival:180000, cells:10, attacks:5, mass:10000, rank:120000 });
const POPULATION = 10;
type Key = keyof typeof limits;
type Progress = Record<Key, number>;
type Frame = TrophyDayFrame;
const keys = Object.keys(limits) as Key[];
function empty(): Progress { return { survival:0, cells:0, attacks:0, mass:0, rank:0 }; }
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length) throw Error('Invalid January 15 checkpoint');
    const p = empty();
    for (const k of keys) {
        const v = (raw as Record<string, unknown>)[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k]) throw Error('Invalid '+k);
        p[k] = v;
    }
    return p;
}
function mask(p: Progress): number { return keys.reduce((m,k,i) => m | (p[k] === limits[k] ? 1 << i : 0), 0); }
class January15 {
    private p: Progress;
    private active = false;
    private life = '';
    private previousAt: number | null = null;
    private wasTop = false;
    private run = empty();
    private attack: { at:number; children:readonly string[] } | null = null;
    /* R15-1: frames accepted since the last complete settlement; settled: the last break was a settled stall;
     * blind: no fresh board since that stall (the rank is unknown, not lost) */
    private dirty = false;
    private settled = false;
    private blind = false;
    private previousSeq = 0;
    constructor(initial:Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return {...this.p}; }
    private drop(): void {
        this.active = false; this.previousAt = null; this.wasTop = false;
        this.run = empty(); this.attack = null; this.settled = false; this.blind = false;
        // Retain the life identity: a repeated spawn flag cannot reopen a disqualified life.
    }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R15-1). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.previousAt !== null) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle(): number { this.dirty = false; return mask(this.p); }
    acceptMask(f: Frame): number {
        const a = f.assistance, w = f.world, combat = f.combat, events = f.splitInteractions, rank = f.rank;
        this.dirty = true;
        const newLife = this.life !== f.life;
        if (newLife) {
            this.drop(); this.life = f.life;
            this.active = f.spawnConfirmed === true;
        }
        // An ineligible or discontinuous frame ends the run; the life cannot be reopened (its spawn is past).
        if (!f.eligible || !f.continuity) this.active = false;
        if (!this.active || !a || a.complete !== true || a.unassistedSinceSpawn !== true ||
            f.ownedLives.length !== 1 || f.ownedLives[0] !== f.localLife) {
            this.drop(); return mask(this.p);
        }
        if (!w || !Number.isSafeInteger(w.mass) || w.mass < 0 || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            w.intervalMs === undefined || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
            !combat || !events || !rank) throw Error('Missing or invalid January 15 evidence');
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !(this.previousAt !== null && f.seq === this.previousSeq + 2)) this.drop();
        const prev = this.previousAt, dt = prev === null ? 0 : f.at - prev;
        // R15-1: the update right after a settled stall's boundary (no message between them) continues the last one;
        // its interval is 0, so nothing of the stall is credited.
        const resumed = this.settled && prev !== null && f.seq === this.previousSeq + 2;
        this.settled = false;
        if (resumed) this.blind = true;
        if (prev !== null && (resumed ? dt < 0 || w.intervalMs !== 0 :
            // r3 (R-BURST): an interval longer than the at difference continues; the credit is the smaller of the two
            dt < 0 || dt > 1000 || (dt > 0 && w.intervalMs === 0))) {
            this.drop(); return mask(this.p);
        }
        const top = rank.fresh === true && rank.owner === f.localLife && rank.rank !== null && rank.rank >= 1 && rank.rank <= 3 && rank.population >= POPULATION;
        // the unknown rank after a settled stall keeps the hold without credit; a fresh board ends the wait
        const blind = this.blind && rank.fresh !== true;
        if (rank.fresh === true) this.blind = false;
        const enemies = combat.filter(e => e.kind === 'enemy' && e.eaterOwner === f.localLife && A.independent(f,e.victimOwner));
        // Last committed death packet may contain captures, but cannot credit alive time or mass.
        this.run.cells = Math.min(limits.cells, this.run.cells + enemies.length);
        if (w.count > 0) {
            this.run.mass = Math.min(limits.mass, Math.max(this.run.mass, w.mass));
            const credit = Math.min(w.intervalMs, dt);
            if (prev !== null) this.run.survival = Math.min(limits.survival, this.run.survival + credit);
            this.run.rank = top && this.wasTop && prev !== null ? Math.min(limits.rank,this.run.rank + credit) : blind && this.wasTop ? this.run.rank : 0;
        } else this.run.rank = 0;
        // Count a confirmed manual split once, only if a later commit proves a capture
        // by one of its newly born children within 1 second. A new split or loss cancels.
        // r5 (F7): only another split, a loss (combat 'loss' or 'unknown-loss') or a virus cancels; an own natural merge does not.
        const splits = events.filter(e => e.kind === 'split');
        if (splits.length || combat.some(e => e.kind === 'loss' || e.kind === 'unknown-loss') || events.some(e => e.kind === 'unknown-loss' || e.kind === 'loss' || e.kind === 'virus')) this.attack = null;
        else if (this.attack) {
            const elapsed = f.at - this.attack.at;
            if (elapsed > 1000) this.attack = null;
            else if (elapsed > 0 && enemies.some(e => this.attack!.children.includes(e.eater))) {
                this.run.attacks = Math.min(limits.attacks,this.run.attacks+1); this.attack = null;
            }
        }
        if (splits.length === 1 && combat.length === 0 && events.length === 1 && w.count > 0) {
            const s = splits[0];
            if (s.kind === 'split' && s.owner === f.localLife && s.children.length > 0 && s.children.length <= 16)
                this.attack = { at:f.at, children:s.children.slice() };
        }
        for (const k of keys) this.p[k] = Math.max(this.p[k],Math.floor(this.run[k]));
        this.previousAt = f.at; this.previousSeq = f.seq; this.wasTop = (top || (blind && this.wasTop)) && w.count > 0;
        if (!w.count) this.drop();
        return mask(this.p);
    }
    /* r4 (DC-C05): the current unassisted life, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const k = keys[slot-1]!;
        if (this.p[k] === limits[k]) return [];
        const v = this.active ? this.run[k] : 0, timed = k === 'survival' || k === 'rank';
        return [{id:k+'-life',label:lifeLabels[k],current:timed?Math.floor(v/1000):v,target:timed?limits[k]/1000:limits[k],done:false,unit:k==='mass'?'mass':timed?'seconds':'count'}];
    }
}
const capabilities = ['assistance.none','combat.accounting','combat.eats','interference','lifecycle','ownership','rank.fresh','source.agario.live','split.confirmed','world.interval','world.mass'];
const labels: Record<Key,string> = {survival:'Best unassisted survival',cells:'Most enemy cells in one life',attacks:'Most split attacks in one life',mass:'Best unassisted mass',rank:'Best continuous Top 3 time'};
/* r4 (DC-C05): the labels of the current life's rows */
const lifeLabels: Record<Key,string> = {survival:'Survival this life',cells:'Enemy cells this life',attacks:'Split attacks this life',mass:'Best mass this life',rank:'Current Top 3 hold this life'};
DailyTrophies.registerDay(A.defineGroupedDay<Progress,Frame>({
    date:'01-15',revision:5,schema:1,capabilities,create:initial=>new January15(initial),restore,settle:m=>(m as January15).settle(),
    // revision 1 to 4 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate:c=>restore(c.data),
    project:f=>f,objectives:(p,slot)=>{
        const k=keys[slot-1]!, timed=k==='survival'||k==='rank';
        return [{id:k,label:labels[k],current:timed?Math.floor(p[k]/1000):p[k],target:timed?limits[k]/1000:limits[k],done:p[k]===limits[k],unit:k==='mass'?'mass':timed?'seconds':'count'}];
    },
    attempt:(m,slot)=>(m as January15).attempt(slot)
}));
})();
