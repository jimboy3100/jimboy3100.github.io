/* January 3 grouped day candidate, revision 1 (#140). NOT PUBLISHED: it is not in
 * challenges/manifest.json and lives outside challenges/days/; developers/tests/trophy-sdk.js runs it.
 *
 * Adapted from the portable candidate of branch review/trophies-jan01-03-portable-20261208 (commit
 * 7366acb3852d, january-03-r1/src): the rule code below the authoring line is the candidate's
 * january03.ts and day.ts verbatim except that the module imports and exports are gone; its
 * contract imports are the SDK authoring library (DailyTrophies.authoring, the same functions) and
 * the candidate's projection view types, copied below. Predicates, thresholds, ownership rules and
 * artwork are unchanged. One classic script, no global: it only registers the day. */
(function () {
'use strict';
type CooperativeEvent = TrophyCooperativeEvent;
/* Type boundary: validate() narrows f.events with Array.isArray, which types a readonly array as any[];
 * its loop asserts the declared element type back (a type-only assertion: the emitted code is the
 * candidate's, and every field is still checked at run time). */
type EventTime = TrophyTimeBounds;
interface Ownership { readonly localLife:string; readonly ownedLives:readonly string[] }
interface CooperativeMotionView extends Ownership {readonly stream:string;readonly seq:number;readonly eligible:boolean;readonly continuous:boolean;readonly events:readonly CooperativeEvent[];readonly alive:readonly string[];readonly donorLeaves:readonly string[]}
type Frame = CooperativeMotionView;
type Time = EventTime;
const { slotsFromMask, validOwnership, independent } = DailyTrophies.authoring;
/* External candidate, not an SDK registration. Passive, packet-committed evidence only.
 * IDs are lineage tokens, not raw wire IDs. A continuing parent gets a fresh token on split.
 * All event intervals bound physical server occurrence on one monotonic timeline.
 */
type Slot=1|2|3|4|5;
interface Progress {total:number;fast:number;giant:number;clean:number;triple:number;huge:number}
const CAP=1_000_000_000;
const KEYS=['total','fast','giant','clean','triple','huge'] as const;
const emptyProgress=():Progress=>({total:0,fast:0,giant:0,clean:0,triple:0,huge:0});
function restoreProgress(raw:unknown):Progress {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid checkpoint');
 const r=raw as Record<string,unknown>,p=emptyProgress();
 if(Object.keys(r).length!==KEYS.length)throw Error('Invalid fields');
 for(const k of KEYS){const v=r[k];if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>CAP)throw Error('Invalid '+k);p[k]=v;}
 if(KEYS.some(k=>p[k]>p.total)||p.clean!==p.total)throw Error('Inconsistent counters');return p;
}
const limits=Object.freeze({fragment:350,response:300,normal:1000,fast:750,minEnemy:2000});
function objectives(p:Readonly<Progress>,slot:Slot){
 const o=(id:keyof Progress,label:string,target:number)=>({id,label,current:p[id],target,done:p[id]>=target});
 switch(slot){case 1:return[o('total','Verified tricksplits',10)];case 2:return[o('fast','Tricksplits within 750 ms',15)];case 3:return[o('giant','Targets 5,000+ and twice starting mass',10)];case 4:return[o('clean','Flawless tricksplits',25)];case 5:return[o('total','Verified tricksplits',60),o('triple','Targets at least triple starting mass',15),o('huge','Targets 10,000+',10)];}
}
function completionMask(p:Readonly<Progress>):number{
 return (p.total>=10?1:0)|(p.fast>=15?2:0)|(p.giant>=10?4:0)|(p.clean>=25?8:0)|(p.total>=60&&p.triple>=15&&p.huge>=10?16:0);
}
const id=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=160;
const mass=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e9;
const time=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
function list(x:unknown,max:number):x is string[]{
 if(!Array.isArray(x)||x.length>max)return false;
 for(let i=0;i<x.length;i++)if(!id(x[i])||x.indexOf(x[i])!==i)return false;
 return true;
}
function validate(f:Frame):void{
 if(!id(f.localLife)||!id(f.stream)||!Number.isSafeInteger(f.seq)||f.seq<1||typeof f.eligible!=='boolean'||typeof f.continuous!=='boolean'||!list(f.alive,16)||!list(f.donorLeaves,16)||!Array.isArray(f.events)||f.events.length>256)throw Error('Invalid frame');
 for(const e of f.events as readonly CooperativeEvent[]){if(!e||!time(e.lo)||!time(e.hi)||e.hi<e.lo)throw Error('Invalid time');
  switch(e.kind){
   case 'begin':if(!id(e.attacker)||!id(e.donor)||!id(e.enemyOwner)||!id(e.target)||!id(e.root)||e.attacker===e.donor||e.attacker===e.enemyOwner||e.donor===e.enemyOwner||e.target===e.root||!mass(e.initialMass)||!mass(e.targetMass))throw Error('Invalid begin');break;
   case 'donor-split':if(!id(e.owner)||!id(e.parent)||!list(e.children,2)||e.children.length!==2||e.children.includes(e.parent))throw Error('Invalid split');break;
   case 'jump':if(!id(e.owner)||!id(e.action)||!id(e.cell)||!mass(e.totalBefore)||!mass(e.cellMass)||e.cellMass>e.totalBefore)throw Error('Invalid jump');break;
   case 'transfer':if(!id(e.victimOwner)||!id(e.eaterOwner)||!id(e.victim)||!id(e.eater)||!id(e.action)||e.victim===e.eater||!mass(e.mass)||typeof e.inJump!=='boolean')throw Error('Invalid transfer');break;
   case 'kill':if(!id(e.eaterOwner)||!id(e.victim)||!id(e.owner)||!id(e.eater)||!id(e.action)||e.victim===e.eater||!mass(e.mass)||!mass(e.eaterMass)||typeof e.inJump!=='boolean')throw Error('Invalid kill');break;
   case 'interference':break;
   default:throw Error('Unknown evidence');
  }
 }
}
interface Attempt {
 attacker:string;donor:string;enemyOwner:string;target:string;initialMass:number;targetMass:number;begin:Time;
 first:Time|null;splitCount:number;leaves:Map<string,number>;seen:Set<string>;
 jump:{action:string;cell:string;before:number;mass:number}|null;transfers:number;transferred:number;
 kill:{mass:number;duration:number}|null;
}
function terminalLeaves(leaves:Map<string,number>):boolean{for(const d of leaves.values())if(d!==4)return false;return true}
const within=(start:Time,end:Time,max:number)=>end.hi-start.lo<=max;
class January03{
 private p:Progress;private a:Attempt|null=null;private stream:string|null=null;private localLife:string|null=null;private lastSeq=0;private lastTime:Time|null=null;
 constructor(initial:unknown=emptyProgress()){this.p=restoreProgress(initial)}
 snapshot():Progress{return {...this.p}}
 resetContinuity(){this.a=null;this.lastTime=null}
  accept(f:Frame):Slot[]{return slotsFromMask(this.acceptMask(f))}
  acceptMask(f:Frame):number{
  try{validate(f)}catch(err){this.resetContinuity();throw err}
  // seq is global for this evaluator instance, across life and connection transitions.
  if(f.seq<=this.lastSeq)return completionMask(this.p);
  if(this.stream!==f.stream||this.localLife!==f.localLife){this.resetContinuity();this.stream=f.stream;this.localLife=f.localLife;}
  const gap=this.lastSeq!==0&&f.seq!==this.lastSeq+1;this.lastSeq=f.seq;
  if(!f.eligible||!f.continuous||gap||!validOwnership(f)){this.resetContinuity();return completionMask(this.p)}
  // A complete atomic frame is validated before any durable progress is credited.
  for(const e of f.events){
   // Overlapping intervals are allowed only because the adapter guarantees chronological order.
   if(this.lastTime&&(e.lo<this.lastTime.lo||e.hi<this.lastTime.hi)){this.resetContinuity();return completionMask(this.p)}
   this.lastTime={lo:e.lo,hi:e.hi};
   if(e.kind==='interference'){this.a=null;continue}
   if(this.a?.kill){this.a=null;continue} // no extra maneuver event after kill in this transaction
   if(e.kind==='begin'){
    this.a=null;
    if(e.attacker===f.localLife&&independent(f,e.enemyOwner)&&e.targetMass>=limits.minEnemy&&e.targetMass>e.initialMass){this.a={attacker:e.attacker,donor:e.donor,enemyOwner:e.enemyOwner,target:e.target,initialMass:e.initialMass,targetMass:e.targetMass,begin:{lo:e.lo,hi:e.hi},first:null,splitCount:0,leaves:new Map([[e.root,0]]),seen:new Set([e.root,e.target]),jump:null,transfers:0,transferred:0,kill:null};}
    continue;
   }
   const a=this.a;if(!a)continue;
   if(!within(a.begin,e,limits.normal)){this.a=null;continue}
   switch(e.kind){
    case 'donor-split':{
     const depth=a.leaves.get(e.parent);
     if(e.owner!==a.donor||depth===undefined||depth>=4||a.seen.has(e.children[0])||a.seen.has(e.children[1])||e.children[0]===a.jump?.cell||e.children[1]===a.jump?.cell||a.splitCount>=15){this.a=null;break}
     if(!a.first){a.first={lo:e.lo,hi:e.hi};if(!within(a.begin,e,limits.fragment)){this.a=null;break}}
     if(!within(a.first,e,limits.fragment)){this.a=null;break}
     a.leaves.delete(e.parent);for(const child of e.children){a.leaves.set(child,depth+1);a.seen.add(child)}a.splitCount++;break;
    }
    case 'jump':
     if(e.owner!==f.localLife||e.owner!==a.attacker||!a.first||a.jump||a.seen.has(e.cell)||!within(a.first,e,limits.response)||e.totalBefore>=a.targetMass||e.totalBefore>a.initialMass){this.a=null;break}
     a.jump={action:e.action,cell:e.cell,before:e.totalBefore,mass:e.cellMass};break;
    case 'transfer':
     if(e.victimOwner!==a.donor||e.eaterOwner!==f.localLife||e.eaterOwner!==a.attacker||!a.jump||e.eater!==a.jump.cell||e.action!==a.jump.action||!e.inJump||a.leaves.get(e.victim)!==4){this.a=null;break}
     a.leaves.delete(e.victim);a.transfers++;a.transferred+=e.mass;break;
    case 'kill':{
     const j=a.jump;
     // No other positive mass source is permitted. Entire pre-jump attacker mass is a
     // conservative upper bound on what the jumping cell could have without donation.
     // Integer mass rounding: allow at most one mass unit per observed transfer + 2.
     if(e.eaterOwner!==f.localLife||e.eaterOwner!==a.attacker||!a.first||!j||e.action!==j.action||e.eater!==j.cell||!e.inJump||e.victim!==a.target||e.owner!==a.enemyOwner||!independent(f,e.owner)||a.splitCount!==15||a.transfers<2||a.leaves.size<1||a.transfers+a.leaves.size!==16||!terminalLeaves(a.leaves)||e.mass<limits.minEnemy||e.mass<=Math.max(a.initialMass,j.before)||e.eaterMass<=e.mass||e.eaterMass>j.mass+a.transferred+a.transfers+2||!within(a.first,e,limits.normal)){this.a=null;break}
     a.kill={mass:e.mass,duration:e.hi-a.first.lo};break;
    }
   }
  }
  const a=this.a;
  if(a){
   // The adapter provides a complete post-commit donor leaf inventory and both life identities.
   // A retained donor fragment must survive the very packet containing the enemy eat.
   let inventoryOK=a.leaves.size===f.donorLeaves.length;
   if(inventoryOK)for(const leaf of a.leaves.keys())if(!f.donorLeaves.includes(leaf)){inventoryOK=false;break}
   if(a.attacker!==f.localLife||!independent(f,a.enemyOwner)||!f.alive.includes(a.attacker)||!f.alive.includes(a.donor)||!inventoryOK){this.a=null;return completionMask(this.p)}
   if(a.kill){const m=a.kill.mass,base=Math.max(a.initialMass,a.jump!.before);
    const add=(k:keyof Progress)=>{this.p[k]=Math.min(CAP,this.p[k]+1)};
    add('total');add('clean');if(a.kill.duration<=limits.fast)add('fast');if(m>=5000&&m>=2*base)add('giant');if(m>=3*base)add('triple');if(m>=10000)add('huge');this.a=null;
   }
  }
  return completionMask(this.p);
 }
}
DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay<Progress, Frame>({date:'01-03',revision:1,schema:1,
 capabilities:['source.agario.live','ownership','lifecycle','combat.eats','split.confirmed','party.ownership','split.lineage','jump.motion','event.time-bounds','interference','source.agario.party'],
 create:initial=>new January03(initial),restore:restoreProgress,
 project(f){const c=f.cooperativeMotion;if(!c)throw Error('Missing cooperative motion evidence');return {stream:f.stream,seq:f.seq,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuous:f.continuity,events:c.events,alive:c.alive,donorLeaves:c.donorLeaves}},
 objectives:(p,s)=>objectives(p,s).map(o=>({...o,unit:'count'})),
}));
})();