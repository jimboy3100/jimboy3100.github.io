/* Day 11, revision 2: The Master Strategist (staged, #223 B3, owner decision D6). Personal achievements
 * while Full Map covers all 15 tiles and Legend Voice sends audio (observe.strategy-local, contract 1.7.0).
 * Revision 1 (remote guidance, sdk/candidates/01-11-r1) cannot be proven and was never published: no award
 * depends on nicknames, remote identities or on what speech caused. Thresholds: decision B3-7. */
(function () {
'use strict';
const A=DailyTrophies.authoring;
const limits={captures:15,heavy:5,mass:10000,top:300000,crown:180000} as const;
const CAPTURE=200,HEAVY=1000,TOP_RANK=5,CROWN_MASS=20000,POPULATION=10,AUDIO_MS=30000;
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
 private lastSample=-1;
 private lastAudio=-1;
 private topMs=0;
 private crownMs=0;
 private wasTop=false;
 private wasCrown=false;
 constructor(initial:unknown=empty()){this.p=restore(initial);}
 snapshot():Progress{return {...this.p};}
 resetContinuity():void{
  this.lastAt=null;this.lastSample=-1;this.lastAudio=-1;this.topMs=0;this.crownMs=0;this.wasTop=false;this.wasCrown=false;
 }
 acceptMask(f:TrophyDayFrame):number{
  const s=f.observed?.localStrategy,w=f.world,r=f.rank,u=f.observed?.units;
  if(!f.eligible||!f.continuity||!w||!r||!f.combat||!s||!u||f.observed?.incomplete.length||
   f.ownedLives.length!==1||u.length!==1||u[0]?.life!==f.localLife||u[0].earning!==true||u[0].state!=='alive'||u[0].input!==true||
   u[0].cells!==w.count||u[0].mass!==w.mass||!Number.isSafeInteger(w.mass)||w.mass<0||!Number.isInteger(w.count)||w.count<1||w.count>16||
   !s.mapReady||!s.voiceConnected||typeof s.audioActive!=='boolean'||!Number.isFinite(s.sampleAt)||s.sampleAt<0||s.sampleAt>f.at||f.at-s.sampleAt>1000||
   typeof w.intervalMs!=='number'||!Number.isFinite(w.intervalMs)||w.intervalMs<0||w.intervalMs>1000){
   this.resetContinuity();return mask(this.p);
  }
  const dt=this.lastAt===null?0:f.at-this.lastAt;
  const adjacent=dt>0&&dt<=1000&&w.intervalMs>0&&w.intervalMs<=dt;
  if(!adjacent||s.sampleAt<this.lastSample)this.resetContinuity();
  // A sample seen for the first time on this frame cannot qualify earlier events on that frame.
  const active=adjacent&&this.lastAudio>=0&&this.lastAudio<f.at&&f.at-this.lastAudio<=AUDIO_MS;
  const ranked=r.fresh===true&&r.owner===f.localLife&&r.rank!==null&&Number.isInteger(r.rank)&&r.rank>=1&&r.population>=POPULATION;
  const top=active&&ranked&&r.rank!==null&&r.rank<=TOP_RANK;
  const crown=top&&r.rank===1&&w.mass>=CROWN_MASS;
  if(active){
   for(const e of f.combat){
    if(e.kind==='enemy'&&e.eaterOwner===f.localLife&&A.independent(f,e.victimOwner)&&Number.isFinite(e.mass)&&e.mass>=CAPTURE){
     this.p.captures=Math.min(limits.captures,this.p.captures+1);
     if(e.mass>=HEAVY)this.p.heavy=Math.min(limits.heavy,this.p.heavy+1);
    }
   }
   this.p.mass=Math.min(limits.mass,Math.max(this.p.mass,w.mass));
  }
  this.topMs=top&&this.wasTop&&adjacent?Math.min(limits.top,this.topMs+w.intervalMs):0;
  this.crownMs=crown&&this.wasCrown&&adjacent?Math.min(limits.crown,this.crownMs+w.intervalMs):0;
  this.p.top=Math.max(this.p.top,this.topMs);
  this.p.crown=Math.max(this.p.crown,this.crownMs);
  if(s.sampleAt>this.lastSample){this.lastSample=s.sampleAt;if(s.audioActive)this.lastAudio=s.sampleAt;}
  this.wasTop=top;this.wasCrown=crown;this.lastAt=f.at;
  return mask(this.p);
 }
}
const capabilities=['combat.eats','lifecycle','observe.strategy-local','observe.units','ownership','rank.fresh','source.agario.live','world.interval','world.mass'];
const labels:Record<Key,string>={captures:'Player cells of 200+ mass consumed',heavy:'Player cells of 1,000+ mass consumed',mass:'Best mass',top:'Best continuous Top 5 time',crown:'Best continuous #1 time at 20,000+ mass'};
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
 date:'01-11',revision:2,schema:1,capabilities,create:p=>new Strategist11(p),restore,project:f=>f,
 objectives:(p,slot)=>{
  const k=keys[slot-1]!,timed=k==='top'||k==='crown';
  return [{id:k,label:labels[k],current:timed?Math.floor(p[k]/1000):p[k],target:timed?limits[k]/1000:limits[k],done:p[k]>=limits[k],unit:k==='mass'?'mass':timed?'seconds':'count'}];
 }
}));
})();
