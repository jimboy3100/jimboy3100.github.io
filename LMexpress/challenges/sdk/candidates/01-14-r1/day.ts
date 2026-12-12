/* January 14, revision 1: unpublished API 3 candidate.
 * The proposed theme capability is intentionally not offered by the current SDK. */
(function () {
'use strict';
type Key = 'light' | 'hunter' | 'recovery' | 'dawn' | 'nightmare';
type Progress = Record<Key, number>;
type Theme = { readonly active: boolean; readonly generation: number; readonly clockMs: number };
type Frame = TrophyDayFrame & { readonly dyingLight?: Theme };
type Previous = { at: number; clock: number; generation: number; mass: number };
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['light','hunter','recovery','dawn','nightmare'];
const labels = ["The Last Light","Zombie Hunter","Against All Odds","Until Dawn","The Nightmare Run"];
const empty = (): Progress => ({light:0,hunter:0,recovery:0,dawn:0,nightmare:0});
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 14 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid checkpoint keys');
    for (const k of keys) {
        const v = r[k]; if (v !== 0 && v !== 1) throw Error('Invalid checkpoint value'); p[k] = v;
    }
    return p;
}
function mask(p: Progress): number { return keys.reduce((m,k,i) => m | (p[k] ? 1 << i : 0), 0); }
const mass = (n: number): boolean => Number.isFinite(n) && n >= 0 && n <= 1e9;
const cycle = 600000, night = 240000, dawn = 540000;
const dark = (clock: number): boolean => clock % cycle >= night && clock % cycle < dawn;
const sameCycle = (a: number,b: number): boolean => Math.floor(a/cycle) === Math.floor(b/cycle);
class January14 {
    private p: Progress;
    private previous: Previous | null = null;
    private full = false;
    private elapsed = 0;
    private victims = new Set<string>();
    private peak = 0;
    private ranked = false;
    private recover = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return {...this.p}; }
    private clearNight(): void {
        this.full = false; this.elapsed = this.peak = this.recover = 0;
        this.ranked = false; this.victims.clear();
    }
    resetContinuity(): void { this.previous = null; this.clearNight(); }
    acceptMask(f: Frame): number {
        const t = f.dyingLight, w = f.world, r = f.rank, o = f.observed;
        // An adapter that does not supply the proposed capability cannot earn progress.
        if (!t || t.active !== true) { this.resetContinuity(); return mask(this.p); }
        if (!Number.isSafeInteger(t.generation) || t.generation < 0 ||
            !Number.isFinite(t.clockMs) || t.clockMs < 0 || t.clockMs > Number.MAX_SAFE_INTEGER ||
            !w || !r || !o || !o.units || !o.party || !f.combat || !f.consumption ||
            !mass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            typeof w.intervalMs !== 'number' || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
            f.combat.length > 4096 || f.consumption.length > 4096) throw Error('Invalid January 14 evidence');
        const u = o.units[0];
        if (!f.eligible || !f.continuity || !A.validOwnership(f) || f.ownedLives.length !== 1 ||
            o.incomplete.length || o.units.length !== 1 || !u || !u.earning ||
            u.life !== f.localLife || u.state !== 'alive' || u.cells !== w.count || w.count === 0 ||
            o.party.token || o.party.relayClaims !== 0 || o.party.membership === 'claimed') {
            this.resetContinuity(); return mask(this.p);
        }
        let loss = 0, unsafe = false;
        const captures: string[] = [], seen = new Set<string>();
        for (const e of f.combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || seen.has(e.victim) || !mass(e.mass) || e.mass === 0) throw Error('Invalid combat');
            seen.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f,e.victimOwner)) unsafe = true;
                else if (e.mass >= 100) captures.push(e.victim);
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f,e.eaterOwner)) unsafe = true;
                else loss += e.mass;
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
            } else if (e.kind === 'unknown-loss') unsafe = true;
            else throw Error('Unknown combat kind');
        }
        for (const c of f.consumption) {
            if (!mass(c.mass)) throw Error('Invalid consumption');
            if (c.kind === 'eat' && (c.target === 'ejected' || c.target === 'ownUnit')) unsafe = true;
            if (c.kind === 'loss' && (c.by === 'unknown' || c.by === 'ownUnit')) unsafe = true;
        }
        if (unsafe) { this.resetContinuity(); return mask(this.p); }
        const old = this.previous, clock = t.clockMs, dt = old ? f.at-old.at : 0, dc = old ? clock-old.clock : 0;
        const adjacent = !f.spawnConfirmed && !!old && old.generation === t.generation &&
            dt > 0 && dt <= 1000 && dc > 0 && dc <= 1000 && Math.abs(dc-dt) <= 100 &&
            w.intervalMs > 0 && w.intervalMs <= dt + 1 && sameCycle(old.clock,clock);
        const nowDark = dark(clock), wasDark = !!old && dark(old.clock);
        if (!adjacent) this.clearNight();
        if (adjacent && old && !wasDark && nowDark && old.clock % cycle >= 180000 && clock % cycle >= night) {
            this.clearNight(); this.full = true;
        }
        if (nowDark) {
            this.peak = Math.max(this.peak,w.mass);
            if (r.fresh && r.owner === f.localLife && Number.isSafeInteger(r.rank) && r.rank !== null &&
                r.rank >= 1 && r.rank <= 10 && typeof r.listed === 'number' && r.listed >= 10 && r.population >= 10) this.ranked = true;
            // Events in an update crossing nightfall or following a gap have ambiguous phase.
            if (adjacent && old && wasDark) {
                this.elapsed = Math.min(dawn-night,this.elapsed+Math.min(w.intervalMs,dc,dt));
                if (this.full && this.elapsed >= 60000) this.p.light = 1;
                for (const id of captures) if (this.victims.size < 5) this.victims.add(id);
                if (this.victims.size >= 5) this.p.hunter = 1;
                if (old.mass >= 1000 && loss >= old.mass*0.7 && w.mass <= old.mass*0.3)
                    this.recover = Math.max(this.recover,old.mass);
                if (this.recover > 0 && w.mass >= this.recover) { this.p.recovery = 1; this.recover = 0; }
            }
        } else {
            if (adjacent && old && wasDark && this.full && clock % cycle >= dawn) {
                this.p.dawn = 1;
                if (this.peak >= 2000 && this.ranked && this.victims.size >= 5) this.p.nightmare = 1;
            }
            this.clearNight();
        }
        this.previous = {at:f.at,clock,generation:t.generation,mass:w.mass};
        return mask(this.p);
    }
}
const capabilities = ["combat.eats","consumption.own","lifecycle","observe.party","observe.units","ownership","rank.fresh","source.agario.live","theme.dyinglight.cycle","world.interval","world.mass"];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,Frame>({
    date:'01-14',revision:1,schema:1,capabilities,revisions:{'rank.fresh':2},
    create: initial => new January14(initial),restore,project:f=>f as Frame,
    objectives:(p,slot)=>{
        const k=keys[slot-1]!,current=p[k];
        return [{id:k,label:labels[slot-1]!,current,target:1,done:current===1,unit:'count'}];
    }
}));
})();
