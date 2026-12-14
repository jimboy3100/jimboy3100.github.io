/* Day 17, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. The run going on now is shown after
 * the durable best of slots 1, 3 and 5 (contract 1.12.0 `attempt`), display only: never stored, never a completed stage,
 * so a run below an earlier best is visible too:
 * - slot 1: the current uninterrupted run's credited survival time;
 * - slot 3: the current untouched hold at 3,000+ mass;
 * - slot 5: the current run's credited survival time and whether a fresh Top 5 was reached in this run.
 * Every row restarts at 0 wherever the rules end the run (any break that is no settled stall, a source revision change;
 * a hostile loss or an update under 3,000 for the hold). Slots 2 and 4 are escapes of 0.5 to 5 s: no rows. Rules,
 * thresholds, keys and schema 1 unchanged; a revision 3 checkpoint (and one of revisions 1 and 2) is migrated as it is. */
/* Day 17, revision 3 (#223 dt-burst, INVENTORY.md R-BURST). Revisions 1 and 2 are kept as released, superseded;
 * revision 2's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 2 refused an interval longer than the at difference, so it ended the run, the Top 5 mark and the hold at
 * the second update after every settled stall. Revision 3 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 17, revision 2: The Art of Survival (#223 B3, owner decision D12; settled-stall review R17-1). Pure
 * committed-evidence rules. Slot 3 is Untouchable (#223 B3-6): the comeback ideas belong to Day 26.
 * Revision 2 (R17-1): a stall of the connection that combat.accounting settled complete no longer ends the run. A
 * stall loses no update (the collector only saw an update arrive late), so the update right after the settled
 * boundary continues the previous one: the survival time, the Top 5 mark, the untouched hold and a running escape go
 * on. The stalled interval is never credited (world.interval is 0 after a gap). Any other break (an incomplete
 * settlement, a fault, an incomplete, ineligible or unattributable update, a source revision change) ends the run as
 * in revision 1. Revision 1 ended it at every stall; the collector's stall limit is 250 ms at the official 40 ms
 * update rate, so the 10-minute, 5-minute and 30-minute runs of slots 1, 3 and 5 broke on a real connection.
 * Thresholds and checkpoint unchanged; a revision 1 checkpoint is migrated as it is (its progress means the same). */
(function () {
'use strict';
const A = DailyTrophies.authoring;
const limits = {survival:600000, escapes:5, untouched:300000, fragmented:3, master:1800000} as const;
const UNTOUCHED_MASS = 3000, TOP_POPULATION = 10;
type Key = keyof typeof limits;
type Progress = Record<Key, number>;
const keys = Object.keys(limits) as Key[];
const empty = (): Progress => ({survival:0,escapes:0,untouched:0,fragmented:0,master:0});
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length) throw Error('Invalid Day 17 checkpoint');
    const p = empty();
    for (const k of keys) {
        const n = (raw as Record<string,unknown>)[k];
        if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > limits[k]) throw Error('Invalid '+k);
        p[k] = n;
    }
    return p;
}
const mask = (p:Progress):number => keys.reduce((m,k,i)=>m|(p[k]===limits[k]?1<<i:0),0);
const mass = (n:unknown):n is number => typeof n==='number' && Number.isSafeInteger(n) && n>=0 && n<=1e9;
type Point = {id:string;x:number;y:number;r:number;mass:number};
function point(c:TrophyCellDelta):Point|null {
    const {x,y,r,mass:m}=c;
    return x!==undefined&&y!==undefined&&r!==undefined&&Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(r)&&r>0&&mass(m)?{id:c.id,x,y,r,mass:m}:null;
}
const dist=(a:{x:number;y:number},b:{x:number;y:number}):number=>Math.hypot(a.x-b.x,a.y-b.y);
function nearest(own:readonly TrophyCellState[], e:{x:number;y:number;r:number}):{cell:TrophyCellState;gap:number;distance:number} {
    let cell=own[0]!, d=dist(cell,e), gap=d-cell.r-e.r;
    for(let i=1;i<own.length;i++) {
        const c=own[i]!, n=dist(c,e), g=n-c.r-e.r;
        if(g<gap){cell=c;d=n;gap=g;}
    }
    return {cell,gap,distance:d};
}
type Escape={enemy:Point;start:number;own:ReadonlyMap<string,{distance:number;radius:number}>;gap:number;radius:number;solo:boolean;fragmented:boolean};
class Survival17 {
    private p:Progress;
    private previous:{at:number;revision:number;mass:number}|null=null;
    private elapsed=0;
    private top=false;
    private clean=0;
    private escape:Escape|null=null;
    private cooldown=0;
    /* R17-1: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty=false;
    private settled=false;
    private previousSeq=0;
    constructor(initial:unknown=empty()){this.p=restore(initial);}
    snapshot():Progress{return {...this.p};}
    private drop():void {
        this.previous=null;this.elapsed=0;this.top=false;this.clean=0;this.escape=null;this.cooldown=0;this.settled=false;
    }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R17-1). */
    resetContinuity():void {
        if(this.dirty)this.drop();else if(this.previous)this.settled=true;
        this.dirty=false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle():number{this.dirty=false;return mask(this.p);}
    private best(k:Key,n:number):void{this.p[k]=Math.max(this.p[k],Math.min(limits[k],Math.floor(n)));}
    acceptMask(f:TrophyDayFrame):number {
        const w=f.world,o=f.observed,combat=f.combat,c=f.consumption,rank=f.rank;
        // An incomplete family (absent source or party view, empty lists) is a break of the run, not a fault (#223 B3-5).
        this.dirty=true;
        if(!f.eligible||!f.continuity||(o&&o.incomplete.length)){this.drop();return mask(this.p);}
        if(!w||!w.cells||w.intervalMs===undefined||!o||!o.source||!o.units||!o.ownCells||!o.cells||!o.party||!combat||!c||!rank)
            throw Error('Missing Day 17 evidence');
        const src=o.source,party=o.party,own=o.ownCells,dt=w.intervalMs;
        if(!mass(w.mass)||!Number.isInteger(w.count)||w.count<0||w.count>64||w.cells.length!==w.count||own.length!==w.count||
            !Number.isFinite(dt)||dt<0||dt>1000||!Number.isInteger(src.cellsMax)||src.cellsMax<1||src.cellsMax>64||
            !Number.isInteger(src.revision)||src.revision<1||o.cells.length>512||combat.length>256||c.length>4096||o.units.length>64)
            throw Error('Invalid Day 17 evidence bounds');
        const ids=new Set(w.cells.map(x=>x.id)), positions=new Set(own.map(x=>x.id));
        if(ids.size!==w.count||positions.size!==w.count||w.cells.some(x=>x.owner!==f.localLife||!mass(x.mass))||
            own.some(x=>!ids.has(x.id)||!Number.isFinite(x.x)||!Number.isFinite(x.y)||!Number.isFinite(x.r)||x.r<=0||!mass(x.mass))||
            combat.some(x=>!mass(x.mass))||c.some(x=>!mass(x.mass)))
            throw Error('Invalid Day 17 cell or mass evidence');
        const hostile=combat.reduce((n,x)=>n+(x.kind==='loss'&&x.victimOwner===f.localLife&&A.independent(f,x.eaterOwner)?x.mass:0),0);
        const unknown=combat.some(x=>x.kind==='unknown-loss'||(x.kind==='loss'&&(x.victimOwner!==f.localLife||!A.independent(f,x.eaterOwner))))||
            c.some(x=>x.kind==='own.removed'||(x.kind==='loss'&&(x.by==='unknown'||x.by==='ownUnit'))||(x.kind==='eat'&&x.target==='ownUnit'));
        const loss=c.filter(x=>x.kind==='loss'&&x.by==='cell').reduce((n,x)=>n+x.mass,0);
        if(!f.eligible||!f.continuity||!A.validOwnership(f)||f.ownedLives.length!==1||o.units.length!==1||
            o.units[0]!.life!==f.localLife||!o.units[0]!.earning||o.units[0]!.state!=='alive'||party.token||party.relayClaims!==0||party.membership==='claimed'||
            src.game!=='agario'||(src.mode!==':ffa'&&src.mode!=='agario.ffa')||o.incomplete.length||w.count===0||w.count>src.cellsMax||unknown||loss!==hostile){
            this.drop();return mask(this.p);
        }
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if(this.settled&&!(this.previous&&f.seq===this.previousSeq+2))this.drop();
        let prev=this.previous;
        const delta=prev?f.at-prev.at:0;
        // R17-1: the update right after a settled stall's boundary (no message between them) continues the last one;
        // its interval is 0, so nothing of the stall is credited.
        const resumed=this.settled&&!!prev&&f.seq===this.previousSeq+2;
        this.settled=false;
        if(prev&&(delta<0||prev.revision!==src.revision||(resumed?dt!==0:delta>1000||(delta>0&&dt===0)))){
            this.drop();prev=null;
        }
        // r3 (R-BURST): an interval longer than the at difference continues; the credit is the smaller of the two
        const credit=prev?Math.min(dt,delta):0;
        if(prev) this.elapsed=Math.min(limits.master,this.elapsed+credit);
        if(rank.fresh&&rank.owner===f.localLife&&rank.rank!==null&&Number.isInteger(rank.rank)&&rank.rank>=1&&rank.rank<=5&&rank.population>=TOP_POPULATION)this.top=true;
        this.best('survival',this.elapsed);
        if(this.top)this.best('master',this.elapsed);
        // Untouchable: an uninterrupted hold at 3,000+ mass (both ends) without any own cell lost to another cell.
        this.clean=prev&&hostile===0&&w.mass>=UNTOUCHED_MASS&&prev.mass>=UNTOUCHED_MASS?this.clean+credit:0;
        this.best('untouched',this.clean);
        this.previous={at:f.at,revision:src.revision,mass:w.mass};this.previousSeq=f.seq;
        if(this.p.escapes<limits.escapes||this.p.fragmented<limits.fragmented)
            this.updateEscape(f,own,o.cells,w.mass,c.some(x=>x.kind==='loss'||x.kind==='merge'||x.kind==='own.added'),ids);
        return mask(this.p);
    }
    private updateEscape(f:TrophyDayFrame,own:readonly TrophyCellState[],deltas:readonly TrophyCellDelta[],total:number,broken:boolean,ids:ReadonlySet<string>):void {
        const e=this.escape;
        if(e){
            if(broken||own.length!==e.own.size||own.some(c=>!e.own.has(c.id))||f.at-e.start>5000||
                deltas.some(d=>d.id===e.enemy.id&&(d.change==='removed'||d.change==='eaten'))){this.escape=null;return;}
            const d=deltas.find(d=>d.id===e.enemy.id&&d.type==='player'&&(d.change==='add'||d.change==='update')&&d.owner===null);
            const enemy=d?point(d):null;
            if(enemy&&f.at-e.start>=500){
                const current=nearest(own,enemy), fromStart=nearest(own,e.enemy);
                // All surviving original cells must have moved away from the original threat;
                // enemy retreat or disappearance by itself cannot satisfy this predicate.
                if(current.gap>=e.gap+2*e.radius&&fromStart.gap>=e.gap+e.radius&&
                    own.every(c=>{const initial=e.own.get(c.id)!;return dist(c,e.enemy)>=initial.distance+initial.radius&&dist(c,enemy)>=3*(c.r+enemy.r);})){
                    if(e.solo)this.best('escapes',this.p.escapes+1);
                    if(e.fragmented)this.best('fragmented',this.p.fragmented+1);
                    this.escape=null;this.cooldown=f.at+5000;
                }
            }
            return;
        }
        if(broken||f.at<this.cooldown)return;
        let candidate:Escape|null=null;
        for(const d of deltas){
            if(d.type!=='player'||d.owner!==null||ids.has(d.id)||(d.change!=='add'&&d.change!=='update'))continue;
            const enemy=point(d);if(!enemy)continue;
            const n=nearest(own,enemy);
            const solo=this.p.escapes<limits.escapes&&enemy.mass>=total*1.5;
            const fragmented=this.p.fragmented<limits.fragmented&&own.length>=8&&enemy.mass>=n.cell.mass*1.5;
            if((!solo&&!fragmented)||n.gap<0||n.distance>2.5*(n.cell.r+enemy.r))continue;
            if(!candidate||n.gap<candidate.gap)candidate={enemy,start:f.at,own:new Map(own.map(c=>[c.id,{distance:dist(c,enemy),radius:c.r}])),gap:n.gap,radius:n.cell.r,solo,fragmented};
        }
        this.escape=candidate;
    }
    /* r4 (DC-C05): the run going on now, read only; nothing here is stored or changes a rule */
    attempt(slot:TrophySlot):TrophyObjective[] {
        const row=(id:string,label:string,current:number,target:number,unit:string):TrophyObjective=>({id,label,current,target,done:false,unit});
        const secs=(ms:number):number=>Math.floor(Math.max(0,ms)/1000);
        switch(slot){
            case 1: return this.p.survival===limits.survival?[]:[
                row('survival-run','Current run',secs(Math.min(this.elapsed,limits.survival)),limits.survival/1000,'seconds')];
            case 3: return this.p.untouched===limits.untouched?[]:[
                row('untouched-run','Current hold at 3,000+ mass',secs(Math.min(this.clean,limits.untouched)),limits.untouched/1000,'seconds')];
            case 5: return this.p.master===limits.master?[]:[
                row('master-run','Current run',secs(this.elapsed),limits.master/1000,'seconds'),
                row('master-top','Top 5 reached in this run',this.top?1:0,1,'count')];
            default: return [];
        }
    }
}
const capabilities=['combat.accounting','combat.eats','consumption.own','lifecycle','observe.cell-deltas','observe.own-cells','observe.party','observe.source','observe.units','ownership','rank.fresh','source.agario.live','world.cells','world.interval','world.mass'];
const labels:Record<Key,string>={survival:'Best uninterrupted survival',escapes:'Verified danger escapes',untouched:'Best untouched time at 3,000+ mass',fragmented:'Verified eight-cell escapes',master:'Best continuous survival with Top 5 reached'};
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-17',revision:4,schema:1,capabilities,create:initial=>new Survival17(initial),restore,project:f=>f,
    settle:m=>(m as Survival17).settle(),
    // revision 1 to 3 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate:c=>restore(c.data),
    objectives:(p,slot)=>{
        const k=keys[slot-1]!, timed=k==='survival'||k==='master'||k==='untouched';
        return [{id:k,label:labels[k],current:timed?Math.floor(p[k]/1000):p[k],target:timed?limits[k]/1000:limits[k],done:p[k]===limits[k],unit:timed?'seconds':'count'}];
    },
    attempt:(m,slot)=>(m as Survival17).attempt(slot)
}));
})();
