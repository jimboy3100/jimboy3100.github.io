/* Day 15, revision 1: Pure Skill (staged, #223 B3, owner decision D10). Lives played without Legend Mod's helpers,
 * from assistance.none (contract 1.8.0): the collector's audited helper list, where a helper counts while its effect
 * applies and a setting alone does not. complete: false is "not proven unassisted", never progress. Decision B3-10. */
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
    constructor(initial:Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return {...this.p}; }
    resetContinuity(): void {
        this.active = false; this.previousAt = null; this.wasTop = false;
        this.run = empty(); this.attack = null;
        // Retain the life identity: a repeated spawn flag cannot reopen a disqualified life.
    }
    acceptMask(f: Frame): number {
        const a = f.assistance, w = f.world, combat = f.combat, events = f.splitInteractions, rank = f.rank;
        const newLife = this.life !== f.life;
        if (newLife) {
            this.resetContinuity(); this.life = f.life;
            this.active = f.spawnConfirmed === true;
        }
        // An ineligible or discontinuous frame ends the run; the life cannot be reopened (its spawn is past).
        if (!f.eligible || !f.continuity) this.active = false;
        if (!this.active || !a || a.complete !== true || a.unassistedSinceSpawn !== true ||
            f.ownedLives.length !== 1 || f.ownedLives[0] !== f.localLife) {
            this.resetContinuity(); return mask(this.p);
        }
        if (!w || !Number.isSafeInteger(w.mass) || w.mass < 0 || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            w.intervalMs === undefined || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
            !combat || !events || !rank) throw Error('Missing or invalid January 15 evidence');
        const prev = this.previousAt, dt = prev === null ? 0 : f.at - prev;
        if (prev !== null && (dt < 0 || dt > 1000 || w.intervalMs > dt + 0.000001 || (dt > 0 && w.intervalMs === 0))) {
            this.resetContinuity(); return mask(this.p);
        }
        const top = rank.fresh === true && rank.owner === f.localLife && rank.rank !== null && rank.rank >= 1 && rank.rank <= 3 && rank.population >= POPULATION;
        const enemies = combat.filter(e => e.kind === 'enemy' && e.eaterOwner === f.localLife && A.independent(f,e.victimOwner));
        // Last committed death packet may contain captures, but cannot credit alive time or mass.
        this.run.cells = Math.min(limits.cells, this.run.cells + enemies.length);
        if (w.count > 0) {
            this.run.mass = Math.min(limits.mass, Math.max(this.run.mass, w.mass));
            if (prev !== null) this.run.survival = Math.min(limits.survival, this.run.survival + w.intervalMs);
            this.run.rank = top && this.wasTop && prev !== null ? Math.min(limits.rank,this.run.rank + w.intervalMs) : 0;
        } else this.run.rank = 0;
        // Count a confirmed manual split once, only if a later commit proves a capture
        // by one of its newly born children within 1 second. A new split or loss cancels.
        const splits = events.filter(e => e.kind === 'split');
        if (splits.length || combat.some(e => e.kind !== 'enemy') || events.some(e => e.kind === 'unknown-loss' || e.kind === 'loss' || e.kind === 'virus')) this.attack = null;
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
        this.previousAt = f.at; this.wasTop = top && w.count > 0;
        if (!w.count) this.resetContinuity();
        return mask(this.p);
    }
}
const capabilities = ['assistance.none','combat.eats','interference','lifecycle','ownership','rank.fresh','source.agario.live','split.confirmed','world.interval','world.mass'];
const labels: Record<Key,string> = {survival:'Best unassisted survival',cells:'Most enemy cells in one life',attacks:'Most split attacks in one life',mass:'Best unassisted mass',rank:'Best continuous Top 3 time'};
DailyTrophies.registerDay(A.defineGroupedDay<Progress,Frame>({
    date:'01-15',revision:1,schema:1,capabilities,create:initial=>new January15(initial),restore,
    project:f=>f,objectives:(p,slot)=>{
        const k=keys[slot-1]!, timed=k==='survival'||k==='rank';
        return [{id:k,label:labels[k],current:timed?Math.floor(p[k]/1000):p[k],target:timed?limits[k]/1000:limits[k],done:p[k]===limits[k],unit:k==='mass'?'mass':timed?'seconds':'count'}];
    }
}));
})();
