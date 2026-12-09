import {Ownership,validOwnership,independent} from './ownership';
/* External candidate, not an SDK registration. Passive, packet-committed evidence only.
 * IDs are lineage tokens, not raw wire IDs. A continuing parent gets a fresh token on split.
 * All event intervals bound physical server occurrence on one monotonic timeline.
 */
export type Slot=1|2|3|4|5;
export interface Time { readonly lo:number; readonly hi:number }
export type Event = Time & (
 | {readonly kind:'begin';readonly attacker:string;readonly donor:string;readonly enemyOwner:string;readonly target:string;readonly root:string;readonly initialMass:number;readonly targetMass:number}
 | {readonly kind:'donor-split';readonly owner:string;readonly parent:string;readonly children:readonly [string,string]}
 | {readonly kind:'jump';readonly owner:string;readonly action:string;readonly cell:string;readonly totalBefore:number;readonly cellMass:number}
 | {readonly kind:'transfer';readonly victimOwner:string;readonly eaterOwner:string;readonly victim:string;readonly eater:string;readonly action:string;readonly mass:number;readonly inJump:boolean}
 | {readonly kind:'kill';readonly eaterOwner:string;readonly victim:string;readonly owner:string;readonly eater:string;readonly action:string;readonly mass:number;readonly eaterMass:number;readonly inJump:boolean}
 | {readonly kind:'interference'} // hostile losses, unknown events, other gains, merges, splits, pops, disappearance or motion uncertainty
);
// localLife is supplied independently by the trusted local connection/own-cell registry,
// never derived from begin, nickname, skin, team, observer or enemy evidence.
export interface Frame extends Ownership {readonly stream:string;readonly seq:number;readonly eligible:boolean;readonly continuous:boolean;readonly events:readonly Event[];readonly alive:readonly string[];readonly donorLeaves:readonly string[]}
export interface Progress {total:number;fast:number;giant:number;clean:number;triple:number;huge:number}
const CAP=1_000_000_000;
const KEYS=['total','fast','giant','clean','triple','huge'] as const;
export const emptyProgress=():Progress=>({total:0,fast:0,giant:0,clean:0,triple:0,huge:0});
export function restoreProgress(raw:unknown):Progress {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid checkpoint');
 const r=raw as Record<string,unknown>,p=emptyProgress();
 if(Object.keys(r).length!==KEYS.length)throw Error('Invalid fields');
 for(const k of KEYS){const v=r[k];if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>CAP)throw Error('Invalid '+k);p[k]=v;}
 if(KEYS.some(k=>p[k]>p.total)||p.clean!==p.total)throw Error('Inconsistent counters');return p;
}
export const limits=Object.freeze({fragment:350,response:300,normal:1000,fast:750,minEnemy:2000});
export function objectives(p:Readonly<Progress>,slot:Slot){
 const o=(id:keyof Progress,label:string,target:number)=>({id,label,current:p[id],target,done:p[id]>=target});
 switch(slot){case 1:return[o('total','Verified tricksplits',10)];case 2:return[o('fast','Tricksplits within 750 ms',15)];case 3:return[o('giant','Targets 5,000+ and twice starting mass',10)];case 4:return[o('clean','Flawless tricksplits',25)];case 5:return[o('total','Verified tricksplits',60),o('triple','Targets at least triple starting mass',15),o('huge','Targets 10,000+',10)];}
}
export function satisfied(p:Readonly<Progress>):Slot[]{return ([1,2,3,4,5] as Slot[]).filter(s=>objectives(p,s).every(o=>o.done));}
const id=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=160;
const mass=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e9;
const time=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
const list=(x:unknown,max:number):x is string[]=>Array.isArray(x)&&x.length<=max&&x.every(id)&&new Set(x).size===x.length;
function validate(f:Frame):void{
 if(!id(f.localLife)||!id(f.stream)||!Number.isSafeInteger(f.seq)||f.seq<1||typeof f.eligible!=='boolean'||typeof f.continuous!=='boolean'||!list(f.alive,16)||!list(f.donorLeaves,16)||!Array.isArray(f.events)||f.events.length>256)throw Error('Invalid frame');
 for(const e of f.events){if(!e||!time(e.lo)||!time(e.hi)||e.hi<e.lo)throw Error('Invalid time');
  switch(e.kind){
   case 'begin':if(![e.attacker,e.donor,e.enemyOwner,e.target,e.root].every(id)||new Set([e.attacker,e.donor,e.enemyOwner]).size!==3||e.target===e.root||!mass(e.initialMass)||!mass(e.targetMass))throw Error('Invalid begin');break;
   case 'donor-split':if(!id(e.owner)||!id(e.parent)||!list(e.children,2)||e.children.length!==2||e.children.includes(e.parent))throw Error('Invalid split');break;
   case 'jump':if(!id(e.owner)||!id(e.action)||!id(e.cell)||!mass(e.totalBefore)||!mass(e.cellMass)||e.cellMass>e.totalBefore)throw Error('Invalid jump');break;
   case 'transfer':if(![e.victimOwner,e.eaterOwner,e.victim,e.eater,e.action].every(id)||e.victim===e.eater||!mass(e.mass)||typeof e.inJump!=='boolean')throw Error('Invalid transfer');break;
   case 'kill':if(![e.eaterOwner,e.victim,e.owner,e.eater,e.action].every(id)||e.victim===e.eater||!mass(e.mass)||!mass(e.eaterMass)||typeof e.inJump!=='boolean')throw Error('Invalid kill');break;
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
const within=(start:Time,end:Time,max:number)=>end.hi-start.lo<=max;
export class January03{
 private p:Progress;private a:Attempt|null=null;private stream:string|null=null;private localLife:string|null=null;private lastSeq=0;private lastTime:Time|null=null;
 constructor(initial:unknown=emptyProgress()){this.p=restoreProgress(initial)}
 snapshot():Progress{return {...this.p}}
 private reset(){this.a=null;this.lastTime=null}
 accept(f:Frame):Slot[]{
  try{validate(f)}catch(err){this.reset();throw err}
  // seq is global for this evaluator instance, across life and connection transitions.
  if(f.seq<=this.lastSeq)return satisfied(this.p);
  if(this.stream!==f.stream||this.localLife!==f.localLife){this.reset();this.stream=f.stream;this.localLife=f.localLife;}
  const gap=this.lastSeq!==0&&f.seq!==this.lastSeq+1;this.lastSeq=f.seq;
  if(!f.eligible||!f.continuous||gap||!validOwnership(f)){this.reset();return satisfied(this.p)}
  // A complete atomic frame is validated before any durable progress is credited.
  for(const e of f.events){
   // Overlapping intervals are allowed only because the adapter guarantees chronological order.
   if(this.lastTime&&(e.lo<this.lastTime.lo||e.hi<this.lastTime.hi)){this.reset();return satisfied(this.p)}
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
     if(e.owner!==a.donor||depth===undefined||depth>=4||e.children.some(c=>a.seen.has(c)||c===a.jump?.cell)||a.splitCount>=15){this.a=null;break}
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
     if(e.eaterOwner!==f.localLife||e.eaterOwner!==a.attacker||!a.first||!j||e.action!==j.action||e.eater!==j.cell||!e.inJump||e.victim!==a.target||e.owner!==a.enemyOwner||!independent(f,e.owner)||a.splitCount!==15||a.transfers<2||a.leaves.size<1||a.transfers+a.leaves.size!==16||[...a.leaves.values()].some(d=>d!==4)||e.mass<limits.minEnemy||e.mass<=Math.max(a.initialMass,j.before)||e.eaterMass<=e.mass||e.eaterMass>j.mass+a.transferred+a.transfers+2||!within(a.first,e,limits.normal)){this.a=null;break}
     a.kill={mass:e.mass,duration:e.hi-a.first.lo};break;
    }
   }
  }
  const a=this.a;
  if(a){
   // The adapter provides a complete post-commit donor leaf inventory and both life identities.
   // A retained donor fragment must survive the very packet containing the enemy eat.
   const expected=[...a.leaves.keys()];
   if(a.attacker!==f.localLife||!independent(f,a.enemyOwner)||!f.alive.includes(a.attacker)||!f.alive.includes(a.donor)||expected.length!==f.donorLeaves.length||expected.some(x=>!f.donorLeaves.includes(x))){this.a=null;return satisfied(this.p)}
   if(a.kill){const m=a.kill.mass,base=Math.max(a.initialMass,a.jump!.before);
    const add=(k:keyof Progress)=>{this.p[k]=Math.min(CAP,this.p[k]+1)};
    add('total');add('clean');if(a.kill.duration<=limits.fast)add('fast');if(m>=5000&&m>=2*base)add('giant');if(m>=3*base)add('triple');if(m>=10000)add('huge');this.a=null;
   }
  }
  return satisfied(this.p);
 }
}
