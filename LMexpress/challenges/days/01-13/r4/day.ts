/* Day 13, revision 4 (#238 DC-R04). Revisions 1 to 3 are kept as released, superseded. Revision 3's slot 4 attempt
 * rows read the four longest runs (in an arbitrary order among equal runs) for the hold and for the players who
 * acted in it, while the award reads every group of four (`actedHold`): with five units holding 2,500 and four of
 * them acting, the rows could say 3 of 4 acted although the award needed no further request. Revision 4 shows the
 * group of four the award is closest to (`bestGroup`: the most members with a request inside the group's hold,
 * then the longest hold; at most 15 groups of the six-unit roster): its hold in seconds and its members with a
 * request. A group of four that all acted shows exactly the hold `actedHold` awards at 60 s. Display only: every
 * rule, threshold, key and schema 1 unchanged; revision 1 to 3 progress is migrated as it is.
 */
/* Day 13, revision 3 (#238 DC-C04, DC-C05). Revisions 1 and 2 are kept as released, superseded. Revision 2
 * keyed the three- and four-player holds on the set of ALL units at the mass threshold, so a surplus unit
 * crossing the threshold (a fourth unit reaching 500 while the same three held, or falling back) restarted a
 * valid hold of the same three. Revision 3 changes:
 * - slots 1 and 4: each living unit keeps its own run of credited time at the threshold (bounded: at most six
 *   units, the roster) and, for slot 4, the run position of its last focused split/eject request. A hold is the
 *   k-th longest run (k = 3 or 4): k units that all stayed at the threshold for that long, the same living roster
 *   throughout (a roster change still ends every attempt). A surplus unit crossing the threshold neither starts
 *   nor ends the hold; a required unit dropping ends the hold unless k others held as long; a replacement unit
 *   starts its own run at 0. Slot 4 needs four of the holding units to each have a request inside that hold
 *   (the four whose runs make the hold), not a request of an unrelated unit;
 * - every other rule, threshold, key and schema 1 unchanged (slot 5's six-player hold already needs the whole
 *   roster); revision 1 and 2 progress means the same here and is migrated as it is;
 * - objectives: the running attempts are shown after the durable rows (contract 1.12.0 `attempt`): the hold's
 *   credited seconds and the units at the threshold, the first request of a pair, the units with two requests,
 *   the units that acted in the hold. Display only: never stored, never a completed stage.
 */
/* Day 13, revision 2 (#223 dt-burst, INVENTORY.md R-BURST). Revision 1 is kept as released, superseded;
 * revision 1's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 1 needed a positive interval no longer than the at difference, so an equal-time update restarted the
 * three-, four- and six-player holds and the action pairs (Day 13 ends its attempts at every stall by design, R13-1). Revision 2 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 13, revision 1: Multibox Mastery. API 3 grouped day (staged, #223 B3): three to six local units of one roster.
 * Focused split/eject requests prove control, never a successful split, capture or transfer. */
(function () {
'use strict';
type Key = 'triple' | 'switches' | 'quad' | 'balance' | 'six';
type Progress = Record<Key, number>;
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['triple','switches','quad','balance','six'];
const goals: Progress = {triple:1,switches:3,quad:1,balance:1,six:1};
const labels = ['Three-player survival','Two-player action pairs','Four-player action run','Balanced mass hold','Six-player mastery'];
const empty = (): Progress => ({triple:0,switches:0,quad:0,balance:0,six:0});
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 13 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 13 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > goals[k]) throw Error('Invalid January 13 counter');
        p[k] = v;
    }
    return p;
}
type Hold = { ids: string; ms: number; acted: Set<string> };
const hold = (): Hold => ({ids:'',ms:0,acted:new Set<string>()});
/* r3: one unit's uninterrupted run at a threshold: credited ms, and the run position (ms) of its last focused
 * request inside the run (-1: none) */
type Run = { ms: number; act: number };
function mass(n: number): boolean { return Number.isFinite(n) && n >= 0 && n <= 1e9; }
/* r3: the k-th longest run (-1 when fewer than k units hold) */
function kth(runs: ReadonlyMap<string, Run>, k: number): number {
    const v = [...runs.values()].map(r => r.ms).sort((a, b) => b - a);
    return v.length >= k ? v[k - 1]! : -1;
}
/* r3 (slot 4): the longest hold of k units that each sent a request inside it (-1: none). The hold of a group is
 * its shortest run m; a request at run position a of a unit with run ms is inside it when a > ms - m (after the
 * group's first update, as in revision 2). At most six units: at most 15 groups of four. */
function actedHold(runs: ReadonlyMap<string, Run>, k: number): number {
    const r = [...runs.values()].filter(x => x.act >= 0);
    let best = -1;
    const pick = (from: number, group: readonly Run[]): void => {
        if (group.length === k) {
            const m = Math.min(...group.map(x => x.ms));
            if (m > best && group.every(x => x.act > x.ms - m)) best = m;
            return;
        }
        for (let i = from; i < r.length; i++) pick(i + 1, [...group, r[i]!]);
    };
    pick(0, []);
    return best;
}
/* r4 (DC-R04, display only): the group of k runs the award is closest to: the most members with a request inside
 * the group's hold (as `actedHold` counts it), then the longest hold. {hold: -1, acted: 0} when fewer than k units
 * hold. At most six units: at most 15 groups of four. */
function bestGroup(runs: ReadonlyMap<string, Run>, k: number): { hold: number; acted: number } {
    const r = [...runs.values()];
    let best = { hold: -1, acted: 0 };
    const pick = (from: number, group: readonly Run[]): void => {
        if (group.length === k) {
            const m = Math.min(...group.map(x => x.ms));
            const acted = group.filter(x => x.act >= 0 && x.act > x.ms - m).length;
            if (acted > best.acted || (acted === best.acted && m > best.hold)) best = { hold: m, acted };
            return;
        }
        for (let i = from; i < r.length; i++) pick(i + 1, [...group, r[i]!]);
    };
    pick(0, []);
    return best;
}
class January13 {
    private p: Progress;
    private previous: {at:number; roster:string; focus:string} | null = null;
    private pair: {life:string; at:number} | null = null;
    private quadAt: number | null = null;
    private quad = new Map<string,number>();
    private six = hold();
    /* r3: per-unit runs at 500 (slot 1) and at 2,500 (slot 4); cleared with every other attempt */
    private runs500 = new Map<string,Run>();
    private runs2500 = new Map<string,Run>();
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return {...this.p}; }
    resetContinuity(): void {
        this.previous = this.pair = this.quadAt = null;
        this.quad.clear(); this.six = hold(); this.runs500.clear(); this.runs2500.clear();
    }
    private mask(): number { return keys.reduce((m,k,i) => m | (this.p[k] >= goals[k] ? 1 << i : 0),0); }
    private duration(h: Hold, units: readonly TrophyLocalUnit[], minimum: number, enough: boolean, dt:number, action:string): void {
        const ids = enough && units.length >= minimum ? units.map(u=>u.life).sort().join('|') : '';
        if (!ids || h.ids !== ids) { h.ids = ids; h.ms = 0; h.acted.clear(); }
        else { h.ms = Math.min(120000,h.ms + dt); if (action && units.some(u=>u.life===action)) h.acted.add(action); }
    }
    /* r3: every living unit at the threshold continues its run (an adjacent update with it at the threshold
     * before) or starts one at 0; a unit below the threshold has none. A request counts for the acting unit only
     * when its run continues. */
    private track(runs: Map<string,Run>, alive: readonly TrophyLocalUnit[], minimum: number, adjacent: boolean, dt: number, action: string): void {
        const next = new Map<string,Run>();
        for (const u of alive) {
            if (u.mass < minimum) continue;
            const old = adjacent ? runs.get(u.life) : undefined;
            const r: Run = old ? {ms: old.ms + dt, act: old.act} : {ms: 0, act: -1};
            if (old && action === u.life) r.act = r.ms;
            next.set(u.life, r);
        }
        runs.clear();
        for (const [k, v] of next) runs.set(k, v);
    }
    acceptMask(f: TrophyDayFrame): number {
        const w=f.world, o=f.observed, units=o?.units, inputs=o?.inputs, party=o?.party;
        // Incomplete observation families are normal during a stall or reconnect, not evaluator faults.
        if (!f.eligible || !f.continuity || (o && o.incomplete.length)) {
            this.resetContinuity(); return this.mask();
        }
        if (!w || !o || !units || !inputs || !party || units.length>6 || inputs.length>32 ||
            !mass(w.mass) || typeof w.intervalMs!=='number' || !Number.isFinite(w.intervalMs) || w.intervalMs<0 || w.intervalMs>1000)
            throw Error('Missing or invalid January 13 evidence');
        const ids = new Set<string>();
        for (const u of units) {
            if (!A.identity(u.life) || ids.has(u.life) || !mass(u.mass) ||
                !Number.isSafeInteger(u.cells) || u.cells<0 || u.cells>16 ||
                typeof u.earning!=='boolean' || typeof u.input!=='boolean') throw Error('Invalid local unit');
            ids.add(u.life);
        }
        const alive=units.filter(u=>u.state==='alive' && u.cells>0 && u.mass>0);
        const focus=alive.filter(u=>u.input);
        const main=units.filter(u=>u.earning);
        if (!A.validOwnership(f) ||
            party.token || party.relayClaims!==0 || party.membership==='claimed' ||
            main.length!==1 || main[0]?.life!==f.localLife || main[0]?.state!=='alive' ||
            main[0]?.mass!==w.mass || main[0]?.cells!==w.count ||
            alive.length<2 || alive.length!==units.length || focus.length!==1 ||
            alive.length!==f.ownedLives.length || alive.some(u=>!f.ownedLives.includes(u.life))) {
            this.resetContinuity(); return this.mask();
        }
        const roster=alive.map(u=>u.life).sort().join('|'), focused=focus[0]!.life;
        const old=this.previous, dt=old ? f.at-old.at : 0;
        // r2 (R-BURST): a positive interval or an equal-time update continues; the credit is the smaller of interval and at difference
        const adjacent=!!old && old.roster===roster && dt>=0 && dt<=1000 && (w.intervalMs>0 || dt===0);
        if (!adjacent) this.resetContinuity();
        // One qualifying action per focused life per commit; never interpret an intent as a capture or split.
        const action=adjacent && inputs.some(i=>i.life===focused && (i.action==='split'||i.action==='eject') &&
            Number.isFinite(i.t) && i.t>old!.at && i.t<=f.at) ? focused : '';
        const credit=adjacent?Math.min(w.intervalMs,dt):0;
        // Slot 1 (#223 B3-3): three units, so it is not Day 12's two-unit hold again. r3: the third-longest run at 500.
        if (!this.p.triple) {
            this.track(this.runs500,alive,500,adjacent,credit,'');
            if (kth(this.runs500,3)>=120000) this.p.triple=1;
        }
        if (this.p.switches<3) {
            if (this.pair && f.at-this.pair.at>15000) this.pair=null;
            if (action && alive.some(u=>u.life===action && u.mass>=500)) {
                if (this.pair && this.pair.life!==action && alive.some(u=>u.life===this.pair?.life && u.mass>=500)) {
                    this.p.switches++; this.pair=null;
                } else this.pair={life:action,at:f.at};
            }
        }
        if (!this.p.quad && alive.length>=4) {
            if (this.quadAt!==null && f.at-this.quadAt>300000) {this.quadAt=null;this.quad.clear();}
            if (action && alive.some(u=>u.life===action && u.mass>=500)) {
                if (this.quadAt===null) this.quadAt=f.at;
                this.quad.set(action,Math.min(2,(this.quad.get(action)||0)+1));
                if ([...this.quad.values()].filter(n=>n===2).length>=4) this.p.quad=1;
            }
        }
        // Slot 4, r3: four of the units holding 2,500 for 60 s, each with a request inside that hold.
        if (!this.p.balance) {
            this.track(this.runs2500,alive,2500,adjacent,credit,action);
            if (actedHold(this.runs2500,4)>=60000) this.p.balance=1;
        }
        if (!this.p.six) {
            const enough=alive.length===6 && alive.every(u=>u.mass>=1000) && alive.reduce((m,u)=>m+u.mass,0)>=20000;
            this.duration(this.six,alive,6,enough,credit,action);
            if (this.six.ms>=90000 && this.six.acted.size===6) this.p.six=1;
        }
        this.previous={at:f.at,roster,focus:focused};
        return this.mask();
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({id, label, current, target, done: false, unit});
        const secs = (ms: number): number => Math.floor(Math.max(0, ms) / 1000);
        switch (slot) {
            case 1: return this.p.triple ? [] : [
                row('triple-now', 'Players at 500 mass now', this.runs500.size, 3, 'count'),
                row('triple-hold', 'Current three-player hold', secs(kth(this.runs500, 3)), 120, 'seconds')];
            case 2: return this.p.switches >= 3 ? [] : [
                row('pair-open', 'Pair started, waiting for another player', this.pair ? 1 : 0, 1, 'count')];
            case 3: return this.p.quad ? [] : [
                row('quad-twice', 'Players with two requests in this run', [...this.quad.values()].filter(n => n === 2).length, 4, 'count')];
            case 4: {
                if (this.p.balance) return [];
                // r4 (DC-R04): the hold and the requests of one group of four, the one the award is closest to
                const g = bestGroup(this.runs2500, 4);
                return [
                    row('balance-now', 'Players at 2,500 mass now', this.runs2500.size, 4, 'count'),
                    row('balance-hold', 'Current four-player hold', secs(g.hold), 60, 'seconds'),
                    row('balance-acted', 'Holding players with a request in it', g.hold < 0 ? 0 : g.acted, 4, 'count')];
            }
            default: return this.p.six ? [] : [
                row('six-hold', 'Current six-player hold', this.six.ids ? secs(this.six.ms) : 0, 90, 'seconds'),
                row('six-acted', 'Players with a request in this hold', this.six.ids ? this.six.acted.size : 0, 6, 'count')];
        }
    }
}
const capabilities=['lifecycle','observe.input','observe.party','observe.units','ownership','source.agario.live','world.interval','world.mass'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-13',revision:4,schema:1,capabilities,create:initial=>new January13(initial),restore,project:f=>f,
    // revision 1 to 3 progress means the same in revision 4 (published while January 13 is live): it carries over
    migrate:c=>restore(c.data),
    objectives:(p,slot)=>{const k=keys[slot-1]!,current=p[k],target=goals[k];return [{id:k,label:labels[slot-1]!,current,target,done:current>=target,unit:'count'}];},
    attempt:(m,slot)=>(m as January13).attempt(slot)
}));
})();
