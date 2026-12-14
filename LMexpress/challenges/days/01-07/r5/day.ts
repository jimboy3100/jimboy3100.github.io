/* Day 07, revision 5 (#238 DC-C05). Revision 4 is kept as released, superseded. The attempt running now is shown
 * after each unfinished trial's durable row (contract 1.12.0 `attempt`), read only, never stored, never a stage
 * (the durable rows of slots 1, 2 and 4 show the best record, so a weaker running attempt was invisible):
 * - slots 1 and 2: the heavy and the small spiked cells of this life, while it is a whole life (an observed spawn
 *   in the Experimental profile; the count survives a break and restarts with a new life, as the rule's);
 * - slot 3: no attempt row (a single observed eat, nothing runs);
 * - slot 4: the credited seconds of the running survival run;
 * - slot 5: the credited seconds of the running first-place run and its heavy spiked cells.
 * Rules, thresholds, keys, caps and schema 1 are unchanged; a revision 4 checkpoint (and, as before, revisions 1
 * to 3) is migrated as it is. */
/* January 7, revision 4 (#223 dt-burst, INVENTORY.md R-BURST): Masters of Experimental. Revisions 1 to 3 are kept as
 * released, superseded; revision 3's text follows this paragraph. The collector stamps a world update with the time
 * its handling began (live-game.ts hooks.begin) and the stall gap, and with it the settlement, with the time it was
 * pushed in hooks.commit, after the update was applied; a transaction's at is the largest stamp sent so far. So the
 * update right after a settled stall carries the gap's stamp, and the next update's interval (from the stalled
 * update's begin) is longer than its at difference by that handling time: revision 3 required both to be equal and
 * ended Controlled Chaos and King of Experimental at the second update after every settled stall. Revision 4 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both are 0
 *   (a queued update handled within the clock resolution, often in the burst after a stall); the credited time is
 *   the smaller of the interval and the at difference, so an equal-time update credits nothing and no time is
 *   credited twice or across the stall (the update right after the settled boundary still credits none);
 * - rules, thresholds, keys, caps and schema 1 otherwise unchanged; a revision 1 to 3 checkpoint is migrated as it is.
 */
/* January 7, revision 3 (#223 stall-modes, INVENTORY.md R7-2): Masters of Experimental. Revisions 1 and 2 are kept
 * as released, superseded; revision 2's text follows this paragraph. Revision 3 changes:
 * - it requires combat.accounting (and combat.eats, which the accounting requires): the Legend Mod adapter offers
 *   them in agario.experimental since adapter 11. A stall (one world update more than 250 ms late at the official
 *   40 ms rate, #223 R-SIM) that the accounting settled complete no longer ends Controlled Chaos or King of
 *   Experimental: a stall loses no update, and the settlement certifies that no own cell left the segment unseen.
 *   Only the update right after the settled boundary (no message between them: its seq is the previous accepted
 *   update's seq + 2) continues them; anything between the boundary and the next update (an incomplete update)
 *   ends them, as any other break (R-STALL with the hole fix). The interval across the stall is never credited
 *   (world.interval is 0 after a gap; an update right after the boundary with an interval is no continuation).
 *   After the stall the rank is unknown until the new stream's first board (rank.fresh is bound to the stream):
 *   that wait keeps the first-place run without credit and counts no heavy eat for it; a fresh rank other than
 *   first, a stale or short board, a fresh first place of another epoch outside that wait, or any other break ends
 *   the run as in revision 2;
 * - with combat accounting requested, an update in which an own cell left without an eat record (an unexplained own
 *   removal) or in which a spiked cell ate an own cell is incomplete: like every incomplete update since revision 2
 *   it is not seen by the day (its eats are not counted) and it ends the survival and first-place attempts;
 * - thresholds, keys, caps and schema 1 unchanged; a revision 1 or 2 checkpoint is migrated as it is.
 */
/* January 7, revision 2 (#223 reachability R7-1): Masters of Experimental. Revision 1 (kept as released,
 * superseded) is the text below this paragraph; revision 2 changes:
 * - the two collection trials count per life token: a gap, a stall (the collector's stall limit is 250 ms at the
 *   official 40 ms update rate, #223 R-SIM) or any other break of the stream ends no life's count; only the
 *   eats the day positively sees are counted, so an unobserved stretch can only under-count. A new life, or an
 *   update the day sees outside the Experimental profile, with a second local life, an unknown loss, an
 *   unexplained own removal or an incomplete family, still ends the life's count as in revision 1;
 * - Mothercell Country asks for 10 heavy spiked cells instead of 25 (the restore cap stays 25): about ten
 *   mothercells are on an Experimental map at a time and each pops the cell that eats it, so 25 in one life was
 *   a strong player's run, not the casual first trial;
 * - Controlled Chaos and King of Experimental are unchanged: Experimental offers no combat accounting
 *   (the adapter leaves combat.accounting out there), so no stall can be shown to be settled and every break
 *   still ends those attempts, which restart on the next qualifying update.
 * Checkpoint keys and schema unchanged; a revision 1 checkpoint is migrated as it is (each of its records is
 * one that revision 2 also counts).
 */
/* January 7, revision 1: Masters of Experimental, a grouped day (API 3) of the Daily Trophy SDK.
 * Experimental only (INVENTORY.md L7, B2-4): the day requires source.agario.experimental (contract
 * 1.9.0), which the Legend Mod adapter offers in its agario.experimental mode only, so the day never
 * negotiates, and is never tracked, in FFA; observe.source must still report the Experimental 16-cell
 * profile. Spiked-cell mass classes are objective definitions, NOT a species: the protocol reports
 * viruses and mothercells alike as spiked cells, so "heavy" (above 220 mass) and "small" (1 to 200)
 * are what is measured and the 201-220 band counts in neither.
 *
 * Changes from the candidate (B2-4): source.agario.experimental required; King of Experimental needs a
 * full ten-row leaderboard (population 10, as Days 1 and 5) instead of three players. Checkpoint
 * schema 1 (the counters are unchanged). Tests: days/01-07/r3/tests.js. */
(function () {
'use strict';
type Progress = { heavy:number; ordinary:number; giant:number; survivalMs:number; king:number };
type Prior = { seq:number; at:number; count:number; first:boolean; epoch:number; sourceRevision:number };
type Survival = { mass:number; elapsed:number };
const A = DailyTrophies.authoring;
const limits:Readonly<Progress> = Object.freeze({heavy:25,ordinary:30,giant:500,survivalMs:120000,king:1});
/* r2 goals (limits stay the checkpoint caps) */
const goals:Readonly<Progress> = Object.freeze({heavy:10,ordinary:30,giant:500,survivalMs:120000,king:1});
const keys = Object.keys(limits) as (keyof Progress)[];
const targets:readonly string[] = ['food','virus','ejected','cell','ownUnit'];
const lossKinds:readonly string[] = ['cell','virus','ownUnit','unknown'];
const empty = ():Progress => ({heavy:0,ordinary:0,giant:0,survivalMs:0,king:0});
function restore(raw:unknown):Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid Experimental checkpoint');
    const r = raw as Record<string,unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid Experimental checkpoint keys');
    for (const k of keys) {
        const n = r[k];
        if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > limits[k]) throw Error('Invalid Experimental counter '+k);
        p[k] = n;
    }
    return p;
}
function mask(p:Progress):number {
    return keys.reduce((m,k,i) => m | (p[k] >= goals[k] ? 1 << i : 0),0);
}
function finiteMass(n:number):boolean { return Number.isSafeInteger(n) && n >= 0 && n <= 1e9; }
class January07 {
    private p:Progress;
    private life = '';
    private wholeLife = false;
    private heavy = 0;
    private ordinary = 0;
    private prev:Prior|null = null;
    private survival:Survival|null = null;
    private firstMs = 0;
    private firstHeavy = 0;
    /* r3: frames accepted since the last complete settlement; resumed: the last break was a settled stall;
     * blind: since that stall no fresh board yet (the rank is unknown, which ends no first-place run) */
    private dirty = false;
    private resumed = false;
    private blind = false;
    constructor(initial:Progress = empty()) { this.p = restore(initial); }
    snapshot():Progress { return {...this.p}; }
    /* r2: a break of the stream ends the running survival and first-place attempts, not the life's counts */
    private drop():void {
        this.prev = null; this.survival = null; this.firstMs = 0; this.firstHeavy = 0; this.resumed = false; this.blind = false;
    }
    /* r3: a break right after a complete settlement (a stall) keeps them; any other break drops them */
    resetContinuity():void {
        if (this.dirty) this.drop(); else if (this.prev) { this.resumed = true; this.blind = true; }
        this.dirty = false;
    }
    /* the host's complete settlement of the accounting segment (combat-settled, complete, same stream and life) */
    settle():number { this.dirty = false; return mask(this.p); }
    private endLife():void { this.wholeLife = false; this.heavy = 0; this.ordinary = 0; }
    private best(k:keyof Progress,n:number):void { this.p[k] = Math.max(this.p[k],Math.min(limits[k],Math.floor(n))); }
    acceptMask(f:TrophyDayFrame):number {
        const w = f.world, r = f.rank, o = f.observed, c = f.consumption;
        if (!w || !r || !o || !o.source || !c || w.intervalMs === undefined) throw Error('Missing Experimental evidence');
        const src = o.source, interval = w.intervalMs;
        if (!finiteMass(w.mass) || !Number.isInteger(w.count) || w.count < 0 || w.count > 16 ||
            (w.count === 0) !== (w.mass === 0) || !Number.isFinite(interval) || interval < 0 || interval > 1000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isInteger(r.population) || r.population < 0 ||
            !Number.isSafeInteger(src.revision) || src.revision < 1 || typeof r.fresh !== 'boolean' || (r.rank !== null && (!Number.isInteger(r.rank) || r.rank < 1 || r.rank > r.population)) ||
            !Array.isArray(c) || c.length > 4096 || !Array.isArray(o.incomplete)) throw Error('Invalid Experimental evidence');
        let heavy = 0, ordinary = 0, giant = 0, spikes = 0, uncertain = false;
        // consumption.own is the SDK's packet-committed, earning-life consumption family.
        // Validate every record before mutating any attempt or durable progress.
        for (const ev of c as readonly TrophyConsumption[]) {
            if (!finiteMass(ev.mass)) throw Error('Invalid consumption mass');
            switch(ev.kind) {
                case 'eat':
                    if (!targets.includes(ev.target)) throw Error('Invalid consumption target');
                    if (ev.target === 'virus' && ev.mass > 0) {
                        spikes++;
                        if (ev.mass > 220) heavy++;
                        if (ev.mass <= 200) ordinary++;
                        giant = Math.max(giant,ev.mass);
                    }
                    break;
                case 'loss':
                    if (!lossKinds.includes(ev.by)) throw Error('Invalid loss category');
                    if (ev.by === 'unknown' || ev.by === 'ownUnit') uncertain = true;
                    break;
                case 'merge': case 'own.added': break;
                case 'own.removed': uncertain = true; break;
                default: throw Error('Invalid consumption kind');
            }
        }
        const experimental = src.game === 'agario' && (src.mode === ':experimental' || src.mode === 'agario.experimental') && src.cellsMax === 16;
        const eligible = experimental && f.eligible && f.continuity && A.validOwnership(f) &&
            f.ownedLives.length === 1 && o.incomplete.length === 0 && !uncertain && w.count > 0;
        this.dirty = true;
        if (this.life !== f.life) {
            this.drop(); this.endLife(); this.life = f.life;
            this.wholeLife = eligible && f.spawnConfirmed;
        }
        if (!eligible) { this.drop(); this.endLife(); return mask(this.p); }
        // R7-2 (hole fix): only the update right after the settled boundary continues; anything between them drops
        if (this.resumed && !(this.prev && f.seq === this.prev.seq + 2)) this.drop();
        const resumed = this.resumed;
        this.resumed = false;
        const old = this.prev, dt = old ? f.at-old.at : 0;
        // r3: the update right after a settled stall continues with no interval (none is credited across a stall)
        // r4 (R-BURST): a positive interval, or an equal-time update (interval and at difference 0); the credit is the
        // smaller of the interval and the at difference (the stalled update's handling time is no credit)
        const adjacent = !!old && dt >= 0 && old.sourceRevision === src.revision &&
            (resumed ? interval === 0 : dt <= 1000 && (interval > 0 || dt === 0));
        const credit = adjacent && !resumed ? Math.min(interval, dt) : 0;
        if (old && !adjacent) this.drop();
        // One-life records start with an observed spawn; r2: they count every eat seen in that life (per life token).
        if (this.wholeLife) {
            this.heavy = Math.min(limits.heavy,this.heavy+heavy);
            this.ordinary = Math.min(limits.ordinary,this.ordinary+ordinary);
            this.best('heavy',this.heavy); this.best('ordinary',this.ordinary);
        }
        // A single positively observed eat needs no preceding frame; it is not guessed from mass gain.
        this.best('giant',giant);
        if (!adjacent) this.survival = null;
        if (this.survival && adjacent) {
            if (w.mass < this.survival.mass*.75) this.survival = null;
            else {
                this.survival.elapsed += credit;
                this.best('survivalMs',this.survival.elapsed);
                if (this.p.survivalMs >= limits.survivalMs) this.survival = null;
            }
        }
        // Same committed update: a spiked cell consumed and count crossed to 16.
        // No assertion that a particular virus caused the split; the contract does not prove that.
        if (!this.survival && this.p.survivalMs < limits.survivalMs && adjacent && old &&
            old.count < 16 && w.count === 16 && spikes > 0) this.survival = {mass:w.mass,elapsed:0};
        const first = r.fresh && r.owner === f.localLife && r.rank === 1 && r.population >= 10;
        // R7-2: until the first fresh board after a settled stall the rank is unknown: the run is kept, nothing credited
        const bridging = this.blind && adjacent && !!old;
        if (bridging && !r.fresh) { /* the rank is unknown: keep the run, credit nothing */ }
        else if (!first || !adjacent || !old || !(bridging || (old.first && old.epoch === r.epoch))) {
            this.firstMs = 0; this.firstHeavy = 0;
        } else if (!bridging) {
            this.firstMs = Math.min(300000,this.firstMs+credit);
            this.firstHeavy = Math.min(5,this.firstHeavy+heavy);
            if (this.firstMs >= 300000 && this.firstHeavy >= 5) this.best('king',1);
        }
        if (r.fresh) this.blind = false;
        this.prev = {seq:f.seq,at:f.at,count:w.count,first,epoch:r.epoch,sourceRevision:src.revision};
        return mask(this.p);
    }
    /* r5 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot:TrophySlot):TrophyObjective[] {
        const k = keys[slot-1]!;
        if (this.p[k] >= goals[k]) return [];
        const row = (id:string,label:string,current:number,target:number,unit:string):TrophyObjective => ({id,label,current,target,done:false,unit});
        const secs = (ms:number):number => Math.floor(Math.max(0,ms)/1000);
        switch (slot) {
            case 1: return [row('heavy-life','Heavy spiked cells this life',this.wholeLife ? this.heavy : 0,goals.heavy,'count')];
            case 2: return [row('small-life','Small spiked cells this life',this.wholeLife ? this.ordinary : 0,goals.ordinary,'count')];
            case 3: return [];
            case 4: return [row('survival-run','Current survival run',this.survival ? secs(this.survival.elapsed) : 0,goals.survivalMs/1000,'seconds')];
            default: return [row('king-run','Current first-place run',secs(this.firstMs),300,'seconds'),
                row('king-heavy','Heavy spiked cells in this run',this.firstHeavy,5,'count')];
        }
    }
}
const capabilities = ['combat.accounting','combat.eats','consumption.own','lifecycle','observe.source','ownership','rank.fresh','source.agario.experimental','source.agario.live','world.interval','world.mass'];
const labels = ['Heavy spiked cells in one life','Small spiked cells in one life','Largest consumed spiked cell mass','Best continuous survival','Qualifying first-place run'];
const units = ['count','count','mass','seconds','count'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-07',revision:5,schema:1,capabilities,
    create:initial=>new January07(initial),restore,project:f=>f,
    // DC-C05: revision 4 progress means the same in revision 5: it carries over as it is;
    // R-BURST: revision 1 to 3 records are records of revision 4 too; R7-2: revision 1 and 2 records are records of revision 3 too (same keys, caps and goals as revision 2): they carry over
    migrate:c=>restore(c.data),
    settle:m=>(m as January07).settle(),
    objectives:(p,s)=>{
        const k=keys[s-1]!, scale=k==='survivalMs'?1000:1, current=Math.floor(Math.min(p[k],goals[k])/scale), target=goals[k]/scale;
        return [{id:k==='survivalMs'?'survival-seconds':k,label:labels[s-1]!,current,target,done:current>=target,unit:units[s-1]!}];
    },
    attempt:(m,slot)=>(m as January07).attempt(slot)
}));
})();
