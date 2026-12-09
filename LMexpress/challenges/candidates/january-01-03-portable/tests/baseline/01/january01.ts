import {Ownership,validOwnership,independent} from './ownership';
/* January 1, revision 1. Pure live-game achievement candidate.
 * Host must validate provenance, eligibility, date, and ordered committed frames.
 * No network, DOM, timers, storage or game mutation in this module. */
export type Slot = 1 | 2 | 3 | 4 | 5;
export type Eat = Readonly<{ victim: string; eater: string; victimOwner:string; eaterOwner:string|null; kind: 'enemy' | 'loss' | 'merge' | 'unknown-loss'; mass: number }>;
export interface Frame extends Ownership {
  readonly life: string;             // globally unique within a day, not nickname
  readonly segment: string;          // changes on faults, gaps, resets or assistance
  readonly seq: number;              // strictly increasing across all frames of this evaluator
  readonly at: number;               // monotonic milliseconds, same process
  readonly eligible: boolean;
  readonly spawnConfirmed: boolean;  // first observed frame of a genuinely new life
  readonly ownBirths: number;         // all new owned entities in this committed packet
  readonly own: readonly Readonly<{ id: string; mass: number; owner:string }>[];
  readonly eats: readonly Eat[];     // ordered, committed, already deduplicated
  readonly continuity: boolean;      // false if loss/ownership evidence incomplete
  readonly rankOwner: string|null;
  readonly rank: number | null;      // null = unknown, NOT outside top ten
  readonly rankFresh: boolean;
  readonly population: number;
  readonly rankEpoch: number;        // changes on any rank/freshness/population transition
}
export interface Progress {
  growth5k: number; growth10k: number; peak: number;
  enemyCells: number; enemyMass: number;
  cells100: number; cells1000: number; cells3000: number; combatMass: number;
  hostileLoss: number; clean: number;
  fragment: number; recovery: number;
  top10Ms: number; top3Ms: number; firstMs: number; climbs: number;
}
export const emptyProgress = (): Progress => ({growth5k:0,growth10k:0,peak:0,enemyCells:0,enemyMass:0,cells100:0,cells1000:0,cells3000:0,combatMass:0,hostileLoss:0,clean:0,fragment:0,recovery:0,top10Ms:0,top3Ms:0,firstMs:0,climbs:0});
export const FRAG = [[4000,.85,500],[6000,.85,1000],[8000,.9,1500],[10000,.9,2000],[12000,.9,3000]] as const;
export const REC = [[3000,.50,1.10],[5000,.60,1.10],[8000,.65,1.10],[10000,.70,1.20],[15000,.75,1.20]] as const;
const ATTACK_MS = 15_000, MAX_GAP_MS = 2000;
interface Frag { baseline:number; ids:Set<string>; eaten:number; merges:number }
interface Recovery { baseline:number; at:number; lost:number; low:number|null; eaten:number }
interface Life { id:string; observedSpawn:boolean; startSmall:boolean; growthEnemy:number; five:boolean; ten:boolean; outside:boolean; climb:boolean }
// Only durable statistics are restored. No generic award ledger is owned here.
const caps: Readonly<Progress> = {
  growth5k:5,growth10k:3,peak:1e9,enemyCells:1e9,enemyMass:1e12,
  cells100:1e9,cells1000:1e9,cells3000:1e9,combatMass:1e12,
  hostileLoss:1e12,clean:15,fragment:5,recovery:5,
  top10Ms:86400000,top3Ms:86400000,firstMs:86400000,climbs:10
};
const keys = Object.keys(caps) as (keyof Progress)[];
export function restoreProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 1 checkpoint');
  const r = raw as Record<string, unknown>, p=emptyProgress();
  if(Object.keys(r).length!==keys.length)throw Error('Unexpected checkpoint fields');
  for(const k of keys){const v=r[k]; if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>caps[k]||(!['peak','enemyMass','combatMass','hostileLoss','top10Ms','top3Ms','firstMs'].includes(k)&&!Number.isSafeInteger(v)))throw Error('Invalid checkpoint field '+k);p[k]=v;}
  if(p.cells3000>p.cells1000||p.cells1000>p.cells100||p.cells100>p.enemyCells||p.combatMass>p.enemyMass||p.firstMs>p.top3Ms||p.top3Ms>p.top10Ms)throw Error('Inconsistent checkpoint');
  return p;
}
export interface ObjectiveProgress {readonly id:string;readonly value:number;readonly target:number;readonly unit:string}
export function objectives(p:Readonly<Progress>, slot:Slot):readonly ObjectiveProgress[]{
  const o=(id:string,value:number,target:number,unit='count'):ObjectiveProgress=>({id,value,target,unit});
  switch(slot){
    case 1:return [o('growth-lives',p.growth5k,5),o('10k-lives',p.growth10k,3),o('enemy-mass',p.enemyMass,50000,'mass'),o('enemy-cells',p.enemyCells,100)];
    case 2:return [o('cells-100',p.cells100,200),o('cells-1000',p.cells1000,25),o('cells-3000',p.cells3000,5),o('combat-mass',p.combatMass,150000,'mass'),o('clean-attacks',p.clean,15),o('combat-efficiency',p.combatMass/Math.max(1,p.hostileLoss),3,'ratio')];
    case 3:return [o('fragmentation-cycles',p.fragment,5)];
    case 4:return [o('recovery-cycles',p.recovery,5)];
    case 5:return [o('top-ten',p.top10Ms,5400000,'ms'),o('top-three',p.top3Ms,2700000,'ms'),o('first-place',p.firstMs,1200000,'ms'),o('climbs',p.climbs,10),o('peak',p.peak,25000,'mass'),o('enemy-mass',p.enemyMass,250000,'mass'),o('enemy-cells',p.enemyCells,500)];
  }
}
const total = (f: Frame) => f.own.reduce((a,b)=>a+b.mass,0);
const ownSet = (f: Frame) => new Set(f.own.map(c=>c.id));
function ownershipOK(f:Frame):boolean {
  if(!validOwnership(f)||f.life!==f.localLife||f.own.some(c=>c.owner!==f.localLife))return false;
  if(f.rankFresh&&f.rank!==null&&f.rankOwner!==f.localLife)return false;
  return f.eats.every(e=>{
    switch(e.kind){
      case 'enemy':return e.eaterOwner===f.localLife&&independent(f,e.victimOwner);
      case 'loss':return e.victimOwner===f.localLife&&independent(f,e.eaterOwner);
      case 'merge':return e.victimOwner===f.localLife&&e.eaterOwner===f.localLife;
      case 'unknown-loss':return e.victimOwner===f.localLife&&e.eaterOwner===null;
      default:return false;
    }
  });
}
function validate(f:Frame):void {
  if (!f.life || !f.segment || !Number.isSafeInteger(f.seq) || f.seq<0 || !Number.isFinite(f.at) || f.at<0 || !Number.isSafeInteger(f.population) || f.population<0 || !Number.isSafeInteger(f.rankEpoch) || (f.rank!==null&&(!Number.isSafeInteger(f.rank)||f.rank<1))) throw Error('Invalid frame header');
  if(!Number.isSafeInteger(f.ownBirths)||f.ownBirths<0||f.ownBirths>4096)throw Error('Invalid births');
  if(f.own.length>16 || f.eats.length>4096) throw Error('Frame bounds');
  const ids=new Set<string>(), victims=new Set<string>();
  for(const c of f.own){if(!c.id||ids.has(c.id)||!Number.isFinite(c.mass)||c.mass<=0)throw Error('Invalid owned entity');ids.add(c.id)}
  for(const e of f.eats){if(!e.victim||!e.eater||e.victim===e.eater||victims.has(e.victim)||!['enemy','loss','merge','unknown-loss'].includes(e.kind)||!Number.isFinite(e.mass)||e.mass<=0)throw Error('Invalid eat');victims.add(e.victim)}
  if(total(f)>1e9 || !Number.isFinite(total(f)) || f.eats.some(e=>e.mass>1e9))throw Error('Invalid mass');
}
export function satisfied(p:Progress):Slot[]{
  const out:Slot[]=[];
  if(p.growth5k>=5&&p.growth10k>=3&&p.enemyMass>=50_000&&p.enemyCells>=100)out.push(1);
  if(p.cells100>=200&&p.cells1000>=25&&p.cells3000>=5&&p.combatMass>=150_000&&p.clean>=15&&p.combatMass>=3*p.hostileLoss)out.push(2);
  if(p.fragment>=5)out.push(3);
  if(p.recovery>=5)out.push(4);
  if(p.top10Ms>=5_400_000&&p.top3Ms>=2_700_000&&p.firstMs>=1_200_000&&p.climbs>=10&&p.peak>=25_000&&p.enemyMass>=250_000&&p.enemyCells>=500)out.push(5);
  return out;
}
export class January01 {
  private p: Progress;
  // Positive efficiency credits are provisional until the host certifies the
  // accounting segment has a complete loss record. Known losses are durable.
  private combat = {cells100:0,cells1000:0,cells3000:0,combatMass:0,clean:0};
  private combatOpen=false;
  private prev: Frame | null=null;
  private lastSeq=-1;
  private life: Life|null=null;
  private clean: {at:number;mass:number}[]=[];
  private frag: Frag|null=null;
  private rec: Recovery|null=null;
  constructor(initial:unknown=emptyProgress()) {this.p=restoreProgress(initial)}
  snapshot():Progress{return {...this.p}}
  pendingCombat():Readonly<typeof this.combat>{return {...this.combat}}
  private add(k:keyof Progress,n:number):void{this.p[k]=Math.min(caps[k],this.p[k]+n)}
  // Call only at an explicit host-certified end of an accounting segment.
  // A fault, unexplained loss, or missing final evidence must use false.
  closeCombatSegment(complete:boolean):Slot[]{
    if(complete&&this.combatOpen){for(const k of ['cells100','cells1000','cells3000','combatMass','clean'] as const)this.add(k,this.combat[k]);}
    this.combat={cells100:0,cells1000:0,cells3000:0,combatMass:0,clean:0};this.combatOpen=false;this.clean=[];
    return satisfied(this.p);
  }
  // Called on connection, day, visibility, eligibility or packet fault boundary.
  resetContinuity():void{this.closeCombatSegment(false);this.prev=null;this.clean=[];this.frag=null;this.rec=null;if(this.life){this.life.startSmall=false;this.life.outside=false}}
  accept(f:Frame):Slot[]{
    try{validate(f)}catch(err){this.resetContinuity();throw err}
    if(f.seq<=this.lastSeq)return [];
    this.lastSeq=f.seq;
    if(!f.eligible || !f.continuity || !ownershipOK(f)){this.resetContinuity();return []}
    const old=this.prev;
    const newLife=this.life?.id!==f.life;
    if(newLife){this.resetContinuity();this.life={id:f.life,observedSpawn:f.spawnConfirmed,startSmall:f.spawnConfirmed&&total(f)<=250&&f.own.length>0,growthEnemy:0,five:false,ten:false,outside:false,climb:false}}
    const L=this.life!;
    const dt=old?f.at-old.at:0;
    const continuous=!!old&&!newLife&&old.segment===f.segment&&dt>=0&&dt<=MAX_GAP_MS&&f.continuity&&old.continuity;
    if(!continuous&&!newLife)this.resetContinuity();
    const m=total(f), alive=f.own.length>0;
    if(!this.combatOpen && (newLife ? f.spawnConfirmed : continuous)) this.combatOpen=true;
    const prevMass=continuous&&old?total(old):0;
    const hasLoss=f.eats.some(e=>e.kind==='loss'||e.kind==='unknown-loss');
    const unknown=f.eats.some(e=>e.kind==='unknown-loss');
    const loss=f.eats.filter(e=>e.kind==='loss').reduce((n,e)=>n+e.mass,0);
    const enemy=f.eats.filter(e=>e.kind==='enemy');
    const enemyMass=enemy.reduce((n,e)=>n+e.mass,0);
    // Only host-verified events are accepted. Losses with unknown eater are charged
    // conservatively for efficiency, but never qualify a comeback.
    for(const e of f.eats){if(e.kind==='loss'||e.kind==='unknown-loss')this.add('hostileLoss',e.mass);}
    for(const e of enemy){this.add('enemyCells',1);this.add('enemyMass',e.mass);if(this.combatOpen&&e.mass>=100){this.combat.cells100++;this.combat.combatMass+=e.mass;if(e.mass>=1000)this.combat.cells1000++;if(e.mass>=3000)this.combat.cells3000++;}}
    this.p.peak=Math.max(this.p.peak,m);
    if(continuous)L.growthEnemy+=enemyMass;
    if(alive&&L.startSmall&&!L.five&&m>=5000&&L.growthEnemy>=2000){L.five=true;this.add('growth5k',1)}
    if(alive&&L.observedSpawn&&!L.ten&&m>=10000){L.ten=true;this.add('growth10k',1)}
    // Clean sequences are non-overlapping. Same-packet loss conservatively
    // disqualifies all candidate clean eats in that packet.
    if(!continuous||hasLoss||!alive)this.clean=[];
    if(continuous&&this.combatOpen&&!hasLoss&&alive){
      for(const e of enemy){if(e.mass<100)continue;this.clean=this.clean.filter(x=>f.at-x.at<=90_000);this.clean.push({at:f.at,mass:e.mass});if(this.clean.length>=5&&this.clean.reduce((n,x)=>n+x.mass,0)>=2000){this.combat.clean++;this.clean=[]}}
    }
    // Fragment stage: every disappearance must be explained by an actual own merge.
    const stage=FRAG[this.p.fragment];
    if(this.frag&&stage){
      const F=this.frag, now=ownSet(f);
      let ok=continuous&&alive&&!hasLoss&&f.ownBirths===0;
      if(ok){for(const e of f.eats){if(e.kind==='enemy'&&F.ids.size>1&&F.ids.has(e.eater))F.eaten+=e.mass;if(e.kind!=='merge')continue;if(!F.ids.has(e.eater)||!F.ids.delete(e.victim)){ok=false;break}F.merges++}}
      if(ok&&(now.size!==F.ids.size||[...now].some(id=>!F.ids.has(id))))ok=false;
      if(!ok)this.frag=null;
      else{if(now.size===1){if(F.merges===15&&m>=F.baseline*stage[1]&&F.eaten>=stage[2])this.p.fragment++;this.frag=null;}}
    }
    const nextFrag=FRAG[this.p.fragment];
    if(!this.frag&&nextFrag&&alive&&!hasLoss&&f.continuity&&f.own.length===16&&m>=nextFrag[0]&&(!old||!continuous||old.own.length!==16))this.frag={baseline:m,ids:ownSet(f),eaten:0,merges:0};
    // Recovery baseline is the mass immediately before the first hostile loss.
    // Each attack window is bounded; recovery itself can last the remainder of the life.
    const R=REC[this.p.recovery];
    if(!continuous||!alive||unknown)this.rec=null;
    if(R&&continuous&&alive&&!unknown){
      if(!this.rec&&loss>0&&prevMass>=R[0])this.rec={baseline:prevMass,at:f.at,lost:0,low:null,eaten:0};
      const C=this.rec;
      if(C){if(C.low===null){C.lost+=loss;if(f.at-C.at>ATTACK_MS)this.rec=null;else if(C.lost>=C.baseline*R[1]&&m<=C.baseline*(1-R[1])+1e-7){C.low=m;C.eaten=0;}}
      else{if(m<C.low){C.low=m;C.eaten=0;}else C.eaten+=enemyMass;if(m>=C.baseline*R[2]-1e-7&&C.eaten>=.4*(m-C.low)){this.p.recovery++;this.rec=null;}}}
    }
    // Conservative rank accounting: two adjacent committed observations must agree,
    // with an unchanged rankEpoch proving no intermediate rank/eligibility transition.
    const rankOK=alive&&f.rankFresh&&f.rank!==null&&f.population>=10;
    if(rankOK&&f.rank!>10)L.outside=true;
    if(rankOK&&L.observedSpawn&&f.rank===1&&L.outside&&!L.climb){L.climb=true;this.add('climbs',1)}
    if(continuous&&old&&rankOK&&old.own.length&&old.rankFresh&&old.population>=10&&old.rank===f.rank&&old.rankEpoch===f.rankEpoch){
      const rank=f.rank!;if(rank<=10)this.add('top10Ms',dt);if(rank<=3)this.add('top3Ms',dt);if(rank===1&&m>=10000&&prevMass>=10000)this.add('firstMs',dt);
    }
    this.prev=Object.freeze({...f,own:f.own.map(c=>Object.freeze({...c})),eats:[]});
    // A final death packet is not automatically a certified accounting end.
    // Host explicitly settles after processing it and before resetContinuity.
    if(!alive){this.prev=null;this.frag=null;this.rec=null;this.clean=[];L.startSmall=false;L.outside=false;}
    return satisfied(this.p);
  }
}
