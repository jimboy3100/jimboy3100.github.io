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
 * Staged package (#223 B2), NOT published: manifest.json lists it only after the owner's certification
 * on official Experimental captures (INVENTORY.md D15). From the candidate sdk/candidates/01-07-r1
 * (3c742d2ea1), which stays as the candidate record. Pure API 3 rules: no game changes, timers,
 * storage, network, DOM or extra collector.
 *
 * Experimental only (INVENTORY.md L7, B2-4): the day requires source.agario.experimental (contract
 * 1.9.0), which the Legend Mod adapter offers in its agario.experimental mode only, so the day never
 * negotiates, and is never tracked, in FFA; observe.source must still report the Experimental 16-cell
 * profile. Spiked-cell mass classes are objective definitions, NOT a species: the protocol reports
 * viruses and mothercells alike as spiked cells, so "heavy" (above 220 mass) and "small" (1 to 200)
 * are what is measured and the 201-220 band counts in neither.
 *
 * Changes from the candidate (B2-4): source.agario.experimental required; King of Experimental needs a
 * full ten-row leaderboard (population 10, as Days 1 and 5) instead of three players. Checkpoint
 * schema 1 (the counters are unchanged). Tests: days/01-07/r1/tests.js. */
(function () {
'use strict';
type Progress = { heavy:number; ordinary:number; giant:number; survivalMs:number; king:number };
type Prior = { at:number; count:number; first:boolean; epoch:number; sourceRevision:number };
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
    constructor(initial:Progress = empty()) { this.p = restore(initial); }
    snapshot():Progress { return {...this.p}; }
    /* r2: a break of the stream ends the running survival and first-place attempts, not the life's counts */
    resetContinuity():void {
        this.prev = null; this.survival = null; this.firstMs = 0; this.firstHeavy = 0;
    }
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
        if (this.life !== f.life) {
            this.resetContinuity(); this.endLife(); this.life = f.life;
            this.wholeLife = eligible && f.spawnConfirmed;
        }
        if (!eligible) { this.resetContinuity(); this.endLife(); return mask(this.p); }
        const old = this.prev, dt = old ? f.at-old.at : 0;
        const adjacent = !!old && dt >= 0 && dt <= 1000 && Math.abs(interval-dt) <= .001 && old.sourceRevision === src.revision;
        if (old && !adjacent) this.resetContinuity();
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
                this.survival.elapsed += interval;
                this.best('survivalMs',this.survival.elapsed);
                if (this.p.survivalMs >= limits.survivalMs) this.survival = null;
            }
        }
        // Same committed update: a spiked cell consumed and count crossed to 16.
        // No assertion that a particular virus caused the split; the contract does not prove that.
        if (!this.survival && this.p.survivalMs < limits.survivalMs && adjacent && old &&
            old.count < 16 && w.count === 16 && spikes > 0) this.survival = {mass:w.mass,elapsed:0};
        const first = r.fresh && r.owner === f.localLife && r.rank === 1 && r.population >= 10;
        if (!first || !adjacent || !old || !old.first || old.epoch !== r.epoch) {
            this.firstMs = 0; this.firstHeavy = 0;
        } else {
            this.firstMs = Math.min(300000,this.firstMs+interval);
            this.firstHeavy = Math.min(5,this.firstHeavy+heavy);
            if (this.firstMs >= 300000 && this.firstHeavy >= 5) this.best('king',1);
        }
        this.prev = {at:f.at,count:w.count,first,epoch:r.epoch,sourceRevision:src.revision};
        return mask(this.p);
    }
}
const capabilities = ['consumption.own','lifecycle','observe.source','ownership','rank.fresh','source.agario.experimental','source.agario.live','world.interval','world.mass'];
const labels = ['Heavy spiked cells in one life','Small spiked cells in one life','Largest consumed spiked cell mass','Best continuous survival','Qualifying first-place run'];
const units = ['count','count','mass','seconds','count'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-07',revision:2,schema:1,capabilities,
    create:initial=>new January07(initial),restore,project:f=>f,
    // revision 1 records are records of revision 2 too (same keys and caps; a lower slot 1 goal): they carry over (SDK 1.11.1)
    migrate:c=>restore(c.data),
    objectives:(p,s)=>{
        const k=keys[s-1]!, scale=k==='survivalMs'?1000:1, current=Math.floor(Math.min(p[k],goals[k])/scale), target=goals[k]/scale;
        return [{id:k==='survivalMs'?'survival-seconds':k,label:labels[s-1]!,current,target,done:current>=target,unit:units[s-1]!}];
    }
}));
})();
