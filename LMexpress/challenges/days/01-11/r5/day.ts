/* Day 11, revision 5 (#238 DC-C05). Revision 4 is kept as released, superseded. Revision 5 shows the attempt
 * running now after the durable best of an unfinished timed trial (contract 1.12.0 `attempt`), display only: never
 * stored, never a completed stage. The durable row is the best hold so far, so a second attempt after a good first
 * one showed nothing until it passed the old best:
 * - slot 4: the current continuous Top 5 hold (topMs), in seconds;
 * - slot 5: the current continuous #1 hold at 20,000+ mass (crownMs), in seconds.
 * Each restarts at 0 wherever the rules restart the hold (a settled stall and the wait for the strategy sample keep
 * it without credit, as the rules do). Slots 1 to 3 show none: slots 1 and 2 count one capture per eat, and slot 3's
 * best mass already rises with the current mass. Rules, thresholds, keys and schema 1 unchanged; a revision 4
 * checkpoint (and, as before, one of revisions 2 and 3) is migrated as it is.
 */
/* Day 11, revision 4 (#223 dt-burst, INVENTORY.md R-BURST). Revisions 2 and 3 are kept as released, superseded;
 * revision 3's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 3 needed a positive interval no longer than the at difference, so it ended the Top 5 and #1 holds at the
 * second update after every settled stall and at every equal-time update. Revision 4 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - the voice window: an audio sample of an earlier update qualifies this one when it is at most 30 s old; revision 3
 *   also required it to be older than this update, which an earlier sample of the same clock instant is not
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 11, revision 3: The Master Strategist (staged, #223 B3, owner decision D6; settled-stall review R11-1). Personal
 * achievements while Full Map covers all 15 tiles and Legend Voice sends audio (observe.strategy-local, contract 1.7.0).
 * Revision 1 (remote guidance, sdk/candidates/01-11-r1) cannot be proven and was never published: no award
 * depends on nicknames, remote identities or on what speech caused. Thresholds: decision B3-7.
 * Revision 3 (R11-1): a stall of the connection that combat.accounting settled complete no longer ends the Top 5 and
 * #1 holds or the voice window. A stall loses no update (the collector only saw an update arrive late), so the update
 * right after the settled boundary (no message between them) continues the previous one; the stalled interval is never
 * credited (world.interval is 0 after a gap). Until the new stream's first board the rank is unknown (rank.fresh is bound
 * to the stream), which ends no hold and is never credited. The runtime restarts the strategy sampler at every gap, so
 * Full Map and voice are unproven for about a second after the stall: from the update right after the settled boundary,
 * updates whose only missing evidence is the strategy sample keep the holds for at most STRATEGY_WAIT_MS without credit
 * (no time, captures or mass), a fresh board that ends a hold still ends it, and the first update with a sample again
 * credits no time either. Any other break (an incomplete settlement, a fault, an incomplete or ineligible update, a
 * sample without Full Map or voice, a wait longer than STRATEGY_WAIT_MS) ends the holds as in revision 2. Revision 2
 * ended them at every stall; the collector's stall limit is 250 ms at the official 40 ms update rate, so the 5 minute
 * Top 5 and 3 minute #1 holds broke on a real connection. Thresholds and checkpoint unchanged; a revision 2 checkpoint
 * is migrated as it is (its progress means the same). */
(function () {
'use strict';
const A=DailyTrophies.authoring;
const limits={captures:15,heavy:5,mass:10000,top:300000,crown:180000} as const;
const CAPTURE=200,HEAVY=1000,TOP_RANK=5,CROWN_MASS=20000,POPULATION=10,AUDIO_MS=30000;
/* R11-1: the longest wait for the restarted strategy sampler after a settled stall (its 500 ms tick takes a baseline,
 * then a sample at the next tick; Full Map tiles must be at most 1 s old again) */
const STRATEGY_WAIT_MS=3000;
type Key=keyof typeof limits;
type Progress=Record<Key,number>;
const keys=Object.keys(limits) as Key[];
const empty=():Progress=>({captures:0,heavy:0,mass:0,top:0,crown:0});
function restore(raw:unknown):Progress {
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==keys.length)throw Error('Invalid Day 11 checkpoint');
 const p=empty();
 for(const k of keys){
  const v=(raw as Record<string,unknown>)[k];
  if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>limits[k]||((k==='captures'||k==='heavy'||k==='mass')&&!Number.isSafeInteger(v)))throw Error('Invalid Day 11 counter '+k);
  p[k]=v;
 }
 return p;
}
const mask=(p:Progress):number=>keys.reduce((m,k,i)=>m|(p[k]>=limits[k]?1<<i:0),0);
class Strategist11 {
 private p:Progress;
 private lastAt:number|null=null;
 private lastSeq=0;
 private lastSample=-1;
 private lastAudio=-1;
 private topMs=0;
 private crownMs=0;
 private wasTop=false;
 private wasCrown=false;
 /* R11-1: frames accepted since the last complete settlement; settled: the last break was a settled stall;
  * blind: no fresh board since that stall (the rank is unknown, not lost); waitFrom: the update right after the
  * stall while the strategy sample is awaited (null: no wait); waited: the last update had no sample */
 private dirty=false;
 private settled=false;
 private blind=false;
 private waitFrom:number|null=null;
 private waited=false;
 constructor(initial:unknown=empty()){this.p=restore(initial);}
 snapshot():Progress{return {...this.p};}
 private drop():void{
  this.lastAt=null;this.lastSample=-1;this.lastAudio=-1;this.topMs=0;this.crownMs=0;this.wasTop=false;this.wasCrown=false;
  this.settled=false;this.blind=false;this.waitFrom=null;this.waited=false;
 }
 /* A break right after a complete settlement (a stall) continues; any other break drops (R11-1). */
 resetContinuity():void{
  if(this.dirty)this.drop();else if(this.lastAt!==null)this.settled=true;
  this.dirty=false;
 }
 /* combat.accounting: every update of the stretch so far was delivered whole */
 settle():number{this.dirty=false;return mask(this.p);}
 acceptMask(f:TrophyDayFrame):number{
  this.dirty=true;
  const s=f.observed?.localStrategy,w=f.world,r=f.rank,u=f.observed?.units,inc=f.observed?.incomplete;
  // only the strategy sample may be missing, and only while it is awaited after a settled stall (checked below)
  const unsampled=!s&&!!inc&&inc.length>0&&inc.every(g=>g.family==='observe.strategy-local');
  if(!f.eligible||!f.continuity||!w||!r||!f.combat||!u||!inc||(!s&&!unsampled)||(s&&inc.length>0)||
   f.ownedLives.length!==1||u.length!==1||u[0]?.life!==f.localLife||u[0].earning!==true||u[0].state!=='alive'||u[0].input!==true||
   u[0].cells!==w.count||u[0].mass!==w.mass||!Number.isSafeInteger(w.mass)||w.mass<0||!Number.isInteger(w.count)||w.count<1||w.count>16||
   (s&&(!s.mapReady||!s.voiceConnected||typeof s.audioActive!=='boolean'||!Number.isFinite(s.sampleAt)||s.sampleAt<0||s.sampleAt>f.at||f.at-s.sampleAt>1000))||
   typeof w.intervalMs!=='number'||!Number.isFinite(w.intervalMs)||w.intervalMs<0||w.intervalMs>1000){
   this.drop();return mask(this.p);
  }
  // anything between the settled boundary and this update (an incomplete update) is no continuation
  if(this.settled&&!(this.lastAt!==null&&f.seq===this.lastSeq+2))this.drop();
  const prev=this.lastAt,dt=prev===null?0:f.at-prev;
  // R11-1: the update right after a settled stall's boundary continues the last one; its interval is 0
  const resumed=this.settled&&prev!==null&&f.seq===this.lastSeq+2;
  this.settled=false;
  if(resumed){this.blind=true;this.waitFrom=f.at;}
  // r4 (R-BURST): a positive interval or an equal-time update continues; the credit is the smaller of interval and at difference
  const adjacent=resumed?dt>=0&&w.intervalMs===0:dt>=0&&dt<=1000&&(w.intervalMs>0||dt===0);
  if(prev!==null&&!adjacent)this.drop();
  if(s&&s.sampleAt<this.lastSample)this.drop();
  // chained: this update continues an accepted one (else it starts a new chain and credits nothing)
  const chained=this.lastAt!==null;
  const ranked=r.fresh===true&&r.owner===f.localLife&&r.rank!==null&&Number.isInteger(r.rank)&&r.rank>=1&&r.population>=POPULATION;
  if(!s){
   // R11-1: the strategy sample is awaited after a settled stall; nothing is credited and a fresh board can still end a hold
   if(!chained||this.waitFrom===null||f.at-this.waitFrom>STRATEGY_WAIT_MS){this.drop();return mask(this.p);}
   if(r.fresh===true){
    this.blind=false;
    if(!(ranked&&r.rank!==null&&r.rank<=TOP_RANK)){this.wasTop=false;this.topMs=0;}
    if(!(ranked&&r.rank===1&&w.mass>=CROWN_MASS)){this.wasCrown=false;this.crownMs=0;}
   }
   if(this.wasCrown&&w.mass<CROWN_MASS){this.wasCrown=false;this.crownMs=0;}
   this.waited=true;this.lastAt=f.at;this.lastSeq=f.seq;
   return mask(this.p);
  }
  // the update right after the stall, or the first one with a sample again, credits no time
  const credit=resumed||this.waited?0:Math.min(w.intervalMs,dt);
  this.waitFrom=null;this.waited=false;
  // A sample seen for the first time on this frame cannot qualify earlier events on that frame.
  // r4: lastAudio is a sample of an earlier update (updated below), so it never qualifies events before it
  const active=chained&&this.lastAudio>=0&&this.lastAudio<=f.at&&f.at-this.lastAudio<=AUDIO_MS;
  const top=active&&ranked&&r.rank!==null&&r.rank<=TOP_RANK;
  const crown=top&&r.rank===1&&w.mass>=CROWN_MASS;
  // the unknown rank after a settled stall keeps the holds without credit; a fresh board ends the wait
  const blind=active&&this.blind&&r.fresh!==true;
  if(r.fresh===true)this.blind=false;
  const keepTop=blind&&this.wasTop,keepCrown=blind&&this.wasCrown&&w.mass>=CROWN_MASS;
  if(active){
   for(const e of f.combat){
    if(e.kind==='enemy'&&e.eaterOwner===f.localLife&&A.independent(f,e.victimOwner)&&Number.isFinite(e.mass)&&e.mass>=CAPTURE){
     this.p.captures=Math.min(limits.captures,this.p.captures+1);
     if(e.mass>=HEAVY)this.p.heavy=Math.min(limits.heavy,this.p.heavy+1);
    }
   }
   this.p.mass=Math.min(limits.mass,Math.max(this.p.mass,w.mass));
  }
  this.topMs=top&&this.wasTop&&chained?Math.min(limits.top,this.topMs+credit):keepTop?this.topMs:0;
  this.crownMs=crown&&this.wasCrown&&chained?Math.min(limits.crown,this.crownMs+credit):keepCrown?this.crownMs:0;
  this.p.top=Math.max(this.p.top,this.topMs);
  this.p.crown=Math.max(this.p.crown,this.crownMs);
  if(s.sampleAt>this.lastSample){this.lastSample=s.sampleAt;if(s.audioActive)this.lastAudio=s.sampleAt;}
  this.wasTop=top||keepTop;this.wasCrown=crown||keepCrown;this.lastAt=f.at;this.lastSeq=f.seq;
  return mask(this.p);
 }
 /* r5 (DC-C05): the hold going on now, read only; nothing here is stored or changes a rule */
 attempt(slot:TrophySlot):TrophyObjective[]{
  const row=(id:string,label:string,ms:number,k:Key):TrophyObjective[]=>this.p[k]>=limits[k]?[]:
   [{id,label,current:Math.floor(Math.max(0,ms)/1000),target:limits[k]/1000,done:false,unit:'seconds'}];
  if(slot===4)return row('top-now','Current Top 5 hold',this.topMs,'top');
  if(slot===5)return row('crown-now','Current #1 hold at 20,000+ mass',this.crownMs,'crown');
  return [];
 }
}
const capabilities=['combat.accounting','combat.eats','lifecycle','observe.strategy-local','observe.units','ownership','rank.fresh','source.agario.live','world.interval','world.mass'];
const labels:Record<Key,string>={captures:'Player cells of 200+ mass consumed',heavy:'Player cells of 1,000+ mass consumed',mass:'Best mass',top:'Best continuous Top 5 time',crown:'Best continuous #1 time at 20,000+ mass'};
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
 date:'01-11',revision:5,schema:1,capabilities,create:p=>new Strategist11(p),restore,project:f=>f,settle:m=>(m as Strategist11).settle(),
 // revision 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
 // r5: revision 3 and 4 progress means the same in revision 5 (rules unchanged): it carries over too
 migrate:c=>restore(c.data),
 attempt:(m,slot)=>(m as Strategist11).attempt(slot),
 objectives:(p,slot)=>{
  const k=keys[slot-1]!,timed=k==='top'||k==='crown';
  return [{id:k,label:labels[k],current:timed?Math.floor(p[k]/1000):p[k],target:timed?limits[k]/1000:limits[k],done:p[k]>=limits[k],unit:k==='mass'?'mass':timed?'seconds':'count'}];
 }
}));
})();
