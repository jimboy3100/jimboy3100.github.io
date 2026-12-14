/* Day 14, revision 5 (#238 DC-C05). Revision 4 is kept as released, superseded. The night running now is shown after
 * each unfinished trial's durable row (contract 1.12.0 `attempt`), display only: never stored, never a completed stage,
 * and every row restarts at 0 wherever the rules end the night (a break that is no settled stall, the day, a new life).
 * - slot 1: the night time credited since an observed nightfall (the same credit the rule reads, stalls not credited);
 * - slot 2: the captures of this night;
 * - slot 3: the deep night held so far on the theme clock (from 8:00, while the hold the rule credits at dawn stands);
 * - slot 4: the night survived so far on the theme clock since an observed nightfall (dawn follows the theme clock,
 *   stalls included, as the rule does);
 * - slot 5: the night survived so far (as slot 4), the peak mass of this night without ejected mass and the captures
 *   of this night, all of a night that began at an observed nightfall; the fresh top ten is not shown (three rows).
 * Rules, thresholds, keys and schema 1 unchanged; a revision 4 checkpoint (and one of revisions 1 to 3) is migrated as
 * it is. */
/* Day 14, revision 4 (#223 dt-burst, INVENTORY.md R-BURST). Revisions 1 to 3 are kept as released, superseded;
 * revision 3's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 3 needed a positive interval (at most 1 ms longer than the at difference) and a positive commit and theme
 * clock step, so an equal-time update, or an update after a settled stall handled more slowly than 1 ms, ended the night. Revision 4 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall; the theme clock must still
 *   not have gone back and must keep within 100 ms of the commit clock;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 14, revision 3: Survive the Darkness (#223 B3, owner decision D9; reachability R14-1, R14-2). Consumes the local
 * Dying Light scenery cycle (observe.dyinglight, contract 1.6.0): a local visual cycle, never a server game mode.
 * Slot 3 is Deep Night (decision B3-9): Day 1's Against All Odds and the comebacks of Day 26 are not repeated.
 * Revision 2 (R14-1): eating ejected mass no longer ends the night (revision 1 did, silently, which its text never
 * said); the ejected mass eaten during the night is taken off the mass the night's mass goals read (Deep Night's
 * 1,500, The Nightmare Run's 2,000), so feeding still earns nothing. Rules and checkpoint otherwise unchanged.
 * Revision 3 (R14-2): a stall of the connection that combat.accounting settled complete no longer ends the night. A
 * stall loses no update (the collector only saw an update arrive late), so the update right after the settled
 * boundary continues the previous one: the night, its captures, Deep Night's hold and the full night go on. The
 * stalled interval is never credited (world.interval is 0 after a gap, and the night's credit is the smallest of
 * interval, theme clock and commit clock). The theme clock must still have advanced with the commit clock (within
 * 100 ms), in the same generation and cycle. Any other break (an incomplete settlement, a fault, an incomplete,
 * ineligible or unattributable update, a death) ends the night as in revision 2. Revision 2 ended the night at
 * every stall; the collector's stall limit is 250 ms at the official 40 ms update rate, so the five-minute night of
 * slots 4 and 5 broke on a real connection. Rules, thresholds and checkpoint otherwise unchanged; a revision 1 or 2
 * checkpoint is migrated as it is (its progress means the same). */
(function () {
'use strict';
type Key = 'light' | 'hunter' | 'deep' | 'dawn' | 'nightmare';
type Progress = Record<Key, number>;
type Frame = TrophyDayFrame;
type Previous = { at: number; seq: number; clock: number; generation: number; mass: number };
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['light','hunter','deep','dawn','nightmare'];
const labels = ["The Last Light","Zombie Hunter","Deep Night","Until Dawn","The Nightmare Run"];
const empty = (): Progress => ({light:0,hunter:0,deep:0,dawn:0,nightmare:0});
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
const cycle = 600000, night = 240000, deepNight = 480000, dawn = 540000, DEEP_MASS = 1500;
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
    /* ejected mass eaten during this night: never mass of the night's goals (R14-1) */
    private fed = 0;
    /* Deep Night: the deep phase was entered with DEEP_MASS+ and no hostile loss since */
    private deep = false;
    /* frames accepted since the last complete settlement; settled: the last break was a settled stall (R14-2) */
    private dirty = false;
    private settled = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return {...this.p}; }
    private clearNight(): void {
        this.full = false; this.deep = false; this.elapsed = this.peak = this.fed = 0;
        this.ranked = false; this.victims.clear();
    }
    private drop(): void { this.previous = null; this.settled = false; this.clearNight(); }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R14-2). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.previous) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle(): number { this.dirty = false; return mask(this.p); }
    acceptMask(f: Frame): number {
        const t = f.observed?.dyingLight, w = f.world, r = f.rank, o = f.observed;
        // An adapter that does not supply the proposed capability cannot earn progress.
        this.dirty = true;
        if (!t || t.active !== true) { this.drop(); return mask(this.p); }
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
            this.drop(); return mask(this.p);
        }
        let loss = 0, ejected = 0, unsafe = false;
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
            if (c.kind === 'eat' && c.target === 'ownUnit') unsafe = true;
            if (c.kind === 'eat' && c.target === 'ejected') ejected += c.mass;
            if (c.kind === 'loss' && (c.by === 'unknown' || c.by === 'ownUnit')) unsafe = true;
        }
        if (unsafe) { this.drop(); return mask(this.p); }
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !(this.previous && f.seq === this.previous.seq + 2)) this.drop();
        const old = this.previous, clock = t.clockMs, dt = old ? f.at-old.at : 0, dc = old ? clock-old.clock : 0;
        // R14-2: the update right after a settled stall's boundary (no message between them) continues the last
        // one; its interval is 0, so nothing of the stall is credited.
        const resumed = this.settled && !!old && f.seq === old.seq + 2;
        this.settled = false;
        const adjacent = !f.spawnConfirmed && !!old && old.generation === t.generation &&
            dt >= 0 && dc >= 0 && Math.abs(dc-dt) <= 100 && sameCycle(old.clock,clock) &&
            // r4 (R-BURST): a positive interval or an equal-time update continues (the credit below is the smallest step)
            (resumed ? dt > 0 && dc > 0 && w.intervalMs === 0 : dt <= 1000 && dc <= 1000 && (w.intervalMs > 0 || dt === 0));
        const nowDark = dark(clock), wasDark = !!old && dark(old.clock);
        if (!adjacent) this.clearNight();
        if (adjacent && old && !wasDark && nowDark && old.clock % cycle >= 180000 && clock % cycle >= night) {
            this.clearNight(); this.full = true;
        }
        this.fed += ejected;
        const own = Math.max(0,w.mass-this.fed);
        if (nowDark) {
            this.peak = Math.max(this.peak,own);
            if (r.fresh && r.owner === f.localLife && Number.isSafeInteger(r.rank) && r.rank !== null &&
                r.rank >= 1 && r.rank <= 10 && typeof r.listed === 'number' && r.listed >= 10 && r.population >= 10) this.ranked = true;
            // Events in an update crossing nightfall or following a gap have ambiguous phase.
            if (adjacent && old && wasDark) {
                this.elapsed = Math.min(dawn-night,this.elapsed+Math.min(w.intervalMs,dc,dt));
                if (this.full && this.elapsed >= 60000) this.p.light = 1;
                for (const id of captures) if (this.victims.size < 5) this.victims.add(id);
                if (this.victims.size >= 5) this.p.hunter = 1;
                // Deep Night: the observed entry into deep night at DEEP_MASS+ starts the hold; a hostile loss or
                // an update under DEEP_MASS ends it; it is credited at the observed dawn.
                const phase = clock % cycle;
                if (old.clock % cycle < deepNight && phase >= deepNight) this.deep = old.mass >= DEEP_MASS && own >= DEEP_MASS && loss === 0;
                else if (this.deep && (loss > 0 || own < DEEP_MASS)) this.deep = false;
            }
        } else {
            if (adjacent && old && wasDark && clock % cycle >= dawn && this.deep && loss === 0 && own >= DEEP_MASS) this.p.deep = 1;
            if (adjacent && old && wasDark && this.full && clock % cycle >= dawn) {
                this.p.dawn = 1;
                if (this.peak >= 2000 && this.ranked && this.victims.size >= 5) this.p.nightmare = 1;
            }
            this.clearNight();
        }
        this.previous = {at:f.at,seq:f.seq,clock,generation:t.generation,mass:own};
        return mask(this.p);
    }
    /* r5 (DC-C05): the night running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({id, label, current, target, done: false, unit});
        const secs = (ms: number): number => Math.floor(Math.max(0, ms) / 1000);
        const phase = this.previous ? this.previous.clock % cycle : 0;
        // the night since an observed nightfall on the theme clock (full is cleared at every end of the night)
        const nightNow = this.full && this.previous && dark(this.previous.clock) ? secs(phase - night) : 0;
        switch (slot) {
            case 1: return this.p.light ? [] : [
                row('light-night', 'Night time survived', this.full ? secs(Math.min(this.elapsed, 60000)) : 0, 60, 'seconds')];
            case 2: return this.p.hunter ? [] : [
                row('hunter-night', 'Captures this night', this.victims.size, 5, 'count')];
            case 3: return this.p.deep ? [] : [
                row('deep-held', 'Deep night held at 1,500+ mass', this.deep && this.previous ? secs(Math.min(phase, dawn) - deepNight) : 0, 60, 'seconds')];
            case 4: return this.p.dawn ? [] : [
                row('dawn-night', 'Night survived so far', nightNow, 300, 'seconds')];
            default: return this.p.nightmare ? [] : [
                row('nightmare-night', 'Night survived so far', nightNow, 300, 'seconds'),
                row('nightmare-peak', 'Peak mass this night', this.full ? Math.floor(this.peak) : 0, 2000, 'mass'),
                row('nightmare-captures', 'Captures this night', this.full ? this.victims.size : 0, 5, 'count')];
        }
    }
}
const capabilities = ["combat.accounting","combat.eats","consumption.own","lifecycle","observe.dyinglight","observe.party","observe.units","ownership","rank.fresh","source.agario.live","world.interval","world.mass"];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,Frame>({
    date:'01-14',revision:5,schema:1,capabilities,revisions:{'rank.fresh':2},
    create: initial => new January14(initial),restore,project:f=>f,settle:m=>(m as January14).settle(),
    // revision 1 to 4 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate:c=>restore(c.data),
    objectives:(p,slot)=>{
        const k=keys[slot-1]!,current=p[k];
        return [{id:k,label:labels[slot-1]!,current,target:1,done:current===1,unit:'count'}];
    },
    attempt:(m,slot)=>(m as January14).attempt(slot)
}));
})();
