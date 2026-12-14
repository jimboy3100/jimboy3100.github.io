/* Day 01, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. The attempt running now is shown
 * after each unfinished trial's durable rows (contract 1.12.0 `attempt`), read only, never stored, never a stage:
 * - slot 1 (while fewer than two growth lives): the enemy mass and the mass of this life while it is a growth life
 *   (an observed spawn at 250 or less, not yet credited, not ended by a break or a death);
 * - slot 2 (while fewer than five clean attacks): the cells and the mass of the running clean attack (the entries
 *   of the last 90 s, as the rule counts them); the slot's six durable rows leave room for two;
 * - slot 3: the merges and the fragments' enemy mass of the running 16-to-one cycle;
 * - slot 4: the mass lost in the running attack, then the mass and the enemy mass since the lowest point of the
 *   recovery (no rows while no attack is running: the target depends on the attack's baseline);
 * - slot 5 (while fewer than three climbs): whether this observed life was confirmed outside the top ten and has
 *   not climbed yet (one row: the slot's seven durable rows leave room for one; the rank times already show).
 * Rules, thresholds, keys and schema 1 are unchanged; a revision 2 checkpoint (and, as before, revision 1) is
 * migrated as it is. */
/* January 1, revision 2 (#223 reachability R1-1). Revision 1 (kept as released, superseded) asked one UTC
 * day for what a top player does in a week: 150,000 and 250,000 enemy mass, ten climbs to first place,
 * 20 minutes first at 10,000+, five 16-to-one cycles up to 12,000 and five recoveries up to 15,000, and slot 1
 * (one trophy) asked for five lives to 5,000 and three to 10,000. Revision 2 keeps the five trials and their
 * rules and fits the thresholds to the tiers (slot 1 casual ... slot 5 excellent):
 * - slot 1: two lives from 250 or less to 3,000 with 1,000 enemy mass each; 10,000 enemy mass, 30 enemy cells
 *   (the 10,000-mass lives are no longer asked; the key growth5k counts the 3,000 lives);
 * - slot 2: 60 cells of 100+, 8 of 1,000+, 1 of 3,000+, 25,000 combat mass, five clean attacks, 2:1 efficiency;
 * - slot 3: three cycles at 3,000 / 5,000 / 8,000 (85 / 85 / 90 %, 300 / 600 / 1,000 enemy mass);
 * - slot 4: three recoveries at 3,000 / 5,000 / 8,000 (losing 50 / 55 / 60 %, back to 110 %);
 * - slot 5: 30 / 15 / 5 minutes in the top ten / top three / first at 10,000+, three climbs, a 20,000 peak,
 *   75,000 enemy mass and 300 enemy cells.
 * A stall (an update that arrived late, nothing lost) that combat.accounting settled complete no longer ends
 * the life's growth, climb, fragmentation or recovery attempt (R-SIM: the collector's stall limit is 250 ms
 * at the official 40 ms rate); the interval across it is never credited; any other break ends them as in r1.
 * Revision 1 text follows. */
/* January 1, revision 1: a grouped day (API 3) of the Daily Trophy SDK (#140). Published with the
 * owner's approval of 2026-12-08 (challenges/manifest.json); live-game.js loads it through the SDK
 * on 01-01 (UTC) only. Certification of the Legend Mod adapter's offers against official Agar.io
 * captures is pending (sdk/adapters/legend-mod/README.md). Tests: developers/tests/trophy-sdk.js.
 *
 * Adapted from the portable candidate of branch review/trophies-jan01-03-portable-20261208 (commit
 * 7366acb3852d, january-01-r1/src): the rule code below the authoring line is the candidate's
 * january01.ts and day.ts verbatim except that the module imports and exports are gone; its
 * contract imports are the SDK authoring library (DailyTrophies.authoring, the same functions) and
 * the candidate's projection view types, copied below. Predicates, thresholds, ownership rules and
 * artwork are unchanged. One classic script, no global: it only registers the day.
 *
 * One change, owner decision 2026-12-08 (#140): slot 5's `climbs` counted rank 1 after a fresh rank
 * above 10, but Agar.io lists only 10 rows and never sends a rank above them, so it could not
 * complete. The day now requires rank.fresh revision 2 and also counts the revision's "outside the
 * listed rows" marker as a confirmed rank outside the top ten: alive, fresh, at least 10 listed
 * rows and none of them the player's. The climb itself is unchanged (rank 1, fresh, at least 10
 * ranked, one per observed life); a death and a new life still clear the outside state, so a spawn
 * or a death is never a climb. Every other rule is unchanged. */
(function () {
'use strict';
type Eat = TrophyCombatEat;
interface Ownership { readonly localLife:string; readonly ownedLives:readonly string[] }
interface WorldCombatView extends Ownership {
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
  readonly rankListed: number;       // rank.fresh revision 2: rows of the fresh board (0: not fresh)
  readonly rankOutside: boolean;     // rank.fresh revision 2: alive and not among the listed rows
}
type Frame = WorldCombatView;
const { slotsFromMask, validOwnership, independent } = DailyTrophies.authoring;
/* January 1, revision 1. Pure live-game achievement candidate.
 * Host must validate provenance, eligibility, date, and ordered committed frames.
 * No network, DOM, timers, storage or game mutation in this module. */
type Slot = 1 | 2 | 3 | 4 | 5;
interface Progress {
  growth5k: number; growth10k: number; peak: number;
  enemyCells: number; enemyMass: number;
  cells100: number; cells1000: number; cells3000: number; combatMass: number;
  hostileLoss: number; clean: number;
  fragment: number; recovery: number;
  top10Ms: number; top3Ms: number; firstMs: number; climbs: number;
}
const emptyProgress = (): Progress => ({growth5k:0,growth10k:0,peak:0,enemyCells:0,enemyMass:0,cells100:0,cells1000:0,cells3000:0,combatMass:0,hostileLoss:0,clean:0,fragment:0,recovery:0,top10Ms:0,top3Ms:0,firstMs:0,climbs:0});
const FRAG = [[3000,.85,300],[5000,.85,600],[8000,.9,1000]] as const;
const REC = [[3000,.50,1.10],[5000,.55,1.10],[8000,.60,1.10]] as const;
const GROWTH_MASS = 3000, GROWTH_ENEMY = 1000;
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
function restoreProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 1 checkpoint');
  const r = raw as Record<string, unknown>, p=emptyProgress();
  if(Object.keys(r).length!==keys.length)throw Error('Unexpected checkpoint fields');
  for(const k of keys){const v=r[k]; if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>caps[k]||(!['peak','enemyMass','combatMass','hostileLoss','top10Ms','top3Ms','firstMs'].includes(k)&&!Number.isSafeInteger(v)))throw Error('Invalid checkpoint field '+k);p[k]=v;}
  if(p.cells3000>p.cells1000||p.cells1000>p.cells100||p.cells100>p.enemyCells||p.combatMass>p.enemyMass||p.firstMs>p.top3Ms||p.top3Ms>p.top10Ms)throw Error('Inconsistent checkpoint');
  return p;
}
interface ObjectiveProgress {readonly id:string;readonly value:number;readonly target:number;readonly unit:string}
function objectives(p:Readonly<Progress>, slot:Slot):readonly ObjectiveProgress[]{
  const o=(id:string,value:number,target:number,unit='count'):ObjectiveProgress=>({id,value,target,unit});
  switch(slot){
    case 1:return [o('growth-lives',p.growth5k,2),o('enemy-mass',p.enemyMass,10000,'mass'),o('enemy-cells',p.enemyCells,30)];
    case 2:return [o('cells-100',p.cells100,60),o('cells-1000',p.cells1000,8),o('cells-3000',p.cells3000,1),o('combat-mass',p.combatMass,25000,'mass'),o('clean-attacks',p.clean,5),o('combat-efficiency',p.combatMass/Math.max(1,p.hostileLoss),2,'ratio')];
    case 3:return [o('fragmentation-cycles',p.fragment,3)];
    case 4:return [o('recovery-cycles',p.recovery,3)];
    case 5:return [o('top-ten',p.top10Ms,1800000,'ms'),o('top-three',p.top3Ms,900000,'ms'),o('first-place',p.firstMs,300000,'ms'),o('climbs',p.climbs,3),o('peak',p.peak,20000,'mass'),o('enemy-mass',p.enemyMass,75000,'mass'),o('enemy-cells',p.enemyCells,300)];
  }
}
interface FrameFacts {mass:number; enemyMass:number; loss:number; hasLoss:boolean; unknown:boolean; owned:boolean}
// All structural checks run before any state changes. Ownership and mass facts are
// computed in the same pass, even if a later record makes the frame unusable.
function validate(f:Frame):FrameFacts {
  if (!f.life || !f.segment || !Number.isSafeInteger(f.seq) || f.seq<0 || !Number.isFinite(f.at) || f.at<0 || !Number.isSafeInteger(f.population) || f.population<0 || !Number.isSafeInteger(f.rankEpoch) || (f.rank!==null&&(!Number.isSafeInteger(f.rank)||f.rank<1)) || !Number.isSafeInteger(f.rankListed) || f.rankListed<0 || typeof f.rankOutside!=='boolean') throw Error('Invalid frame header');
  if(!Number.isSafeInteger(f.ownBirths)||f.ownBirths<0||f.ownBirths>4096)throw Error('Invalid births');
  if(f.own.length>16 || f.eats.length>4096) throw Error('Frame bounds');
  let owned=validOwnership(f)&&f.life===f.localLife&&(!f.rankFresh||f.rank===null||f.rankOwner===f.localLife);
  let mass=0,enemyMass=0,loss=0,hasLoss=false,unknown=false;
  const ids=f.own.length>1?new Set<string>():null;
  for(const c of f.own){if(!c.id||ids?.has(c.id)||!Number.isFinite(c.mass)||c.mass<=0)throw Error('Invalid owned entity');ids?.add(c.id);mass+=c.mass;if(c.owner!==f.localLife)owned=false;}
  const victims=f.eats.length>1?new Set<string>():null;
  for(const e of f.eats){
    if(!e.victim||!e.eater||e.victim===e.eater||victims?.has(e.victim)||!Number.isFinite(e.mass)||e.mass<=0||e.mass>1e9)throw Error('Invalid eat');victims?.add(e.victim);
    switch(e.kind){
      case 'enemy':enemyMass+=e.mass;if(owned&&(e.eaterOwner!==f.localLife||!independent(f,e.victimOwner)))owned=false;break;
      case 'loss':loss+=e.mass;hasLoss=true;if(owned&&(e.victimOwner!==f.localLife||!independent(f,e.eaterOwner)))owned=false;break;
      case 'merge':if(e.victimOwner!==f.localLife||e.eaterOwner!==f.localLife)owned=false;break;
      case 'unknown-loss':unknown=hasLoss=true;if(e.victimOwner!==f.localLife||e.eaterOwner!==null)owned=false;break;
      default:throw Error('Invalid eat');
    }
  }
  if(mass>1e9||!Number.isFinite(mass))throw Error('Invalid mass');
  return {mass,enemyMass,loss,hasLoss,unknown,owned};
}
interface Previous {seq:number;segment:string;at:number;mass:number;count:number;continuity:boolean;rankFresh:boolean;population:number;rank:number|null;rankEpoch:number}
function completionMask(p:Progress):number{
  let mask=0;
  if(p.growth5k>=2&&p.enemyMass>=10_000&&p.enemyCells>=30)mask|=1;
  if(p.cells100>=60&&p.cells1000>=8&&p.cells3000>=1&&p.combatMass>=25_000&&p.clean>=5&&p.combatMass>=2*p.hostileLoss)mask|=2;
  if(p.fragment>=3)mask|=4;
  if(p.recovery>=3)mask|=8;
  if(p.top10Ms>=1_800_000&&p.top3Ms>=900_000&&p.firstMs>=300_000&&p.climbs>=3&&p.peak>=20_000&&p.enemyMass>=75_000&&p.enemyCells>=300)mask|=16;
  return mask;
}
function satisfied(p:Readonly<Progress>):Slot[]{return slotsFromMask(completionMask(p))}
class January01 {
  private p: Progress;
  // Positive efficiency credits are provisional until the host certifies the
  // accounting segment has a complete loss record. Known losses are durable.
  private combat = {cells100:0,cells1000:0,cells3000:0,combatMass:0,clean:0};
  private combatOpen=false;
  private prev: Previous | null=null;
  private lastSeq=-1;
  private life: Life|null=null;
  private clean: {at:number;mass:number}[]=[];
  private frag: Frag|null=null;
  private rec: Recovery|null=null;
  /* r2: frames accepted since the last complete settlement; resumed: the last break was a settled stall */
  private dirty=false;
  private resumed=false;
  constructor(initial:unknown=emptyProgress()) {this.p=restoreProgress(initial)}
  snapshot():Progress{return {...this.p}}
  pendingCombat():Readonly<typeof this.combat>{return {...this.combat}}
  private add(k:keyof Progress,n:number):void{this.p[k]=Math.min(caps[k],this.p[k]+n)}
  // Call only at an explicit host-certified end of an accounting segment.
  // A fault, unexplained loss, or missing final evidence must use false.
  closeCombatSegment(complete:boolean):Slot[]{
    if(complete)this.dirty=false;
    if(complete&&this.combatOpen){for(const k of ['cells100','cells1000','cells3000','combatMass','clean'] as const)this.add(k,this.combat[k]);}
    this.combat={cells100:0,cells1000:0,cells3000:0,combatMass:0,clean:0};this.combatOpen=false;this.clean=[];
    return satisfied(this.p);
  }
  // Called on connection, day, visibility, eligibility or packet fault boundary.
  // r2: a break right after a complete settlement (a stall) keeps the life's attempts; any other break ends them.
  resetContinuity():void{if(!this.dirty&&this.prev){this.resumed=true;this.closeCombatSegment(false);return}this.resumed=false;this.closeCombatSegment(false);this.prev=null;this.clean=[];this.frag=null;this.rec=null;if(this.life){this.life.startSmall=false;this.life.outside=false}}
  accept(f:Frame):Slot[]{return slotsFromMask(this.acceptMask(f))}
  acceptMask(f:Frame):number{
    let facts:FrameFacts;try{facts=validate(f)}catch(err){this.resetContinuity();throw err}
    if(f.seq<=this.lastSeq)return 0;
    this.lastSeq=f.seq;
    // R-STALL: only the update right after the settled boundary (no message between them: seq + 2) continues;
    // anything else after it (an incomplete or ineligible update) ends the attempts as any other break.
    const resumed=this.resumed&&!!this.prev&&f.seq===this.prev.seq+2;
    if(this.resumed&&!resumed){this.resumed=false;this.dirty=true;this.resetContinuity();}
    this.resumed=false;this.dirty=true;
    if(!f.eligible || !f.continuity || !facts.owned){this.resetContinuity();return 0}
    const old=this.prev;
    const newLife=this.life?.id!==f.life;
    if(newLife){this.resetContinuity();this.life={id:f.life,observedSpawn:f.spawnConfirmed,startSmall:f.spawnConfirmed&&facts.mass<=250&&f.own.length>0,growthEnemy:0,five:false,ten:false,outside:false,climb:false}}
    const L=this.life!;
    const dt=old?f.at-old.at:0;
    const continuous=!!old&&!newLife&&old.segment===f.segment&&dt>=0&&dt<=MAX_GAP_MS&&f.continuity&&old.continuity;
    // r2: the first update after a settled stall continues the attempts (linked) but credits no rank time.
    const linked=continuous||(resumed&&!!old&&!newLife&&dt>=0&&f.continuity);
    if(!linked&&!newLife)this.resetContinuity();
    const m=facts.mass, alive=f.own.length>0;
    if(!this.combatOpen && (newLife ? f.spawnConfirmed : linked)) this.combatOpen=true;
    const prevMass=linked&&old?old.mass:0;
    const {hasLoss,unknown,loss,enemyMass}=facts;
    for(const e of f.eats){
      if(e.kind==='loss'||e.kind==='unknown-loss')this.add('hostileLoss',e.mass);
      else if(e.kind==='enemy'){this.add('enemyCells',1);this.add('enemyMass',e.mass);if(this.combatOpen&&e.mass>=100){this.combat.cells100++;this.combat.combatMass+=e.mass;if(e.mass>=1000)this.combat.cells1000++;if(e.mass>=3000)this.combat.cells3000++;}}
    }
    this.p.peak=Math.max(this.p.peak,m);
    if(linked)L.growthEnemy+=enemyMass;
    if(alive&&L.startSmall&&!L.five&&m>=GROWTH_MASS&&L.growthEnemy>=GROWTH_ENEMY){L.five=true;this.add('growth5k',1)}
    if(alive&&L.observedSpawn&&!L.ten&&m>=10000){L.ten=true;this.add('growth10k',1)}
    // Clean sequences are non-overlapping. Same-packet loss conservatively
    // disqualifies all candidate clean eats in that packet.
    if(!linked||hasLoss||!alive)this.clean=[];
    if(linked&&this.combatOpen&&!hasLoss&&alive){
      for(const e of f.eats){if(e.kind!=='enemy'||e.mass<100)continue;
        let expired=0;while(expired<this.clean.length&&f.at-this.clean[expired].at>90_000)expired++;
        if(expired)this.clean.splice(0,expired);
        this.clean.push({at:f.at,mass:e.mass});
        if(this.clean.length>=5){let sum=0;for(const x of this.clean)sum+=x.mass;if(sum>=2000){this.combat.clean++;this.clean.length=0;}}
      }
    }
    // Fragment stage: every disappearance must be explained by an actual own merge.
    const stage=FRAG[this.p.fragment];
    if(this.frag&&stage){
      const F=this.frag;
      let ok=linked&&alive&&!hasLoss&&f.ownBirths===0;
      if(ok){for(const e of f.eats){if(e.kind==='enemy'&&F.ids.size>1&&F.ids.has(e.eater))F.eaten+=e.mass;if(e.kind!=='merge')continue;if(!F.ids.has(e.eater)||!F.ids.delete(e.victim)){ok=false;break}F.merges++}}
      if(ok&&f.own.length!==F.ids.size)ok=false;
      if(ok)for(const c of f.own)if(!F.ids.has(c.id)){ok=false;break}
      if(!ok)this.frag=null;
      else{if(f.own.length===1){if(F.merges===15&&m>=F.baseline*stage[1]&&F.eaten>=stage[2])this.p.fragment++;this.frag=null;}}
    }
    const nextFrag=FRAG[this.p.fragment];
    if(!this.frag&&nextFrag&&alive&&!hasLoss&&f.continuity&&f.own.length===16&&m>=nextFrag[0]&&(!old||!linked||old.count!==16))this.frag={baseline:m,ids:new Set(f.own.map(c=>c.id)),eaten:0,merges:0};
    // Recovery baseline is the mass immediately before the first hostile loss.
    // Each attack window is bounded; recovery itself can last the remainder of the life.
    const R=REC[this.p.recovery];
    if(!linked||!alive||unknown)this.rec=null;
    if(R&&linked&&alive&&!unknown){
      if(!this.rec&&loss>0&&prevMass>=R[0])this.rec={baseline:prevMass,at:f.at,lost:0,low:null,eaten:0};
      const C=this.rec;
      if(C){if(C.low===null){C.lost+=loss;if(f.at-C.at>ATTACK_MS)this.rec=null;else if(C.lost>=C.baseline*R[1]&&m<=C.baseline*(1-R[1])+1e-7){C.low=m;C.eaten=0;}}
      else{if(m<C.low){C.low=m;C.eaten=0;}else C.eaten+=enemyMass;if(m>=C.baseline*R[2]-1e-7&&C.eaten>=.4*(m-C.low)){this.p.recovery++;this.rec=null;}}}
    }
    // Conservative rank accounting: two adjacent committed observations must agree,
    // with an unchanged rankEpoch proving no intermediate rank/eligibility transition.
    const rankOK=alive&&f.rankFresh&&f.rank!==null&&f.population>=10;
    if(rankOK&&f.rank!>10)L.outside=true;
    // Owner decision 2026-12-08: alive and fresh, not among at least ten listed rows = below rank 10.
    if(alive&&f.rankFresh&&f.rankOutside&&f.rankListed>=10)L.outside=true;
    if(rankOK&&L.observedSpawn&&f.rank===1&&L.outside&&!L.climb){L.climb=true;this.add('climbs',1)}
    if(continuous&&old&&rankOK&&old.count&&old.rankFresh&&old.population>=10&&old.rank===f.rank&&old.rankEpoch===f.rankEpoch){
      const rank=f.rank!;if(rank<=10)this.add('top10Ms',dt);if(rank<=3)this.add('top3Ms',dt);if(rank===1&&m>=10000&&prevMass>=10000)this.add('firstMs',dt);
    }
    this.prev={seq:f.seq,segment:f.segment,at:f.at,mass:m,count:f.own.length,continuity:f.continuity,rankFresh:f.rankFresh,population:f.population,rank:f.rank,rankEpoch:f.rankEpoch};
    // A final death packet is not automatically a certified accounting end.
    // Host explicitly settles after processing it and before resetContinuity.
    if(!alive){this.prev=null;this.frag=null;this.rec=null;this.clean=[];L.startSmall=false;L.outside=false;}
    return completionMask(this.p);
  }
  /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
  attempt(slot:Slot):TrophyObjective[]{
    if(completionMask(this.p)&(1<<(slot-1)))return [];
    const row=(id:string,label:string,current:number,target:number,unit:string):TrophyObjective=>({id,label,current:Math.floor(Math.max(0,current)),target:Math.ceil(target-1e-7),done:false,unit});
    const L=this.life, P=this.prev;
    switch(slot){
      case 1:{
        if(this.p.growth5k>=2)return [];
        const on=!!L&&!!P&&L.observedSpawn&&L.startSmall&&!L.five;
        return [row('growth-enemy','Enemy mass this growth life',on?L.growthEnemy:0,GROWTH_ENEMY,'mass'),
          row('growth-mass','Mass this growth life',on?P.mass:0,GROWTH_MASS,'mass')];
      }
      case 2:{
        if(this.p.clean>=5)return [];
        // the entries the next clean eat keeps (the rule expires entries over 90 s before it)
        let cells=0,mass=0;
        if(P)for(const x of this.clean)if(P.at-x.at<=90_000){cells++;mass+=x.mass;}
        return [row('clean-cells','Cells in the current clean attack',cells,5,'count'),
          row('clean-mass','Mass in the current clean attack',mass,2000,'mass')];
      }
      case 3:{
        const stage=FRAG[this.p.fragment];
        if(!stage)return [];
        const F=this.frag;
        return [row('cycle-merges','Merges in the current cycle',F?F.merges:0,15,'count'),
          row('cycle-enemy','Fragments\' enemy mass in the current cycle',F?F.eaten:0,stage[2],'mass')];
      }
      case 4:{
        const R=REC[this.p.recovery],C=this.rec;
        if(!R||!C||!P)return [];
        const back=C.low!==null;
        return [row('attack-lost','Mass lost in the current attack',C.lost,C.baseline*R[1],'mass'),
          row('recovery-mass','Mass in the current recovery',back?P.mass:0,C.baseline*R[2],'mass'),
          row('recovery-enemy','Enemy mass since the lowest point',back?C.eaten:0,back?.4*Math.max(0,P.mass-C.low!):0,'mass')];
      }
      default:{
        if(this.p.climbs>=3)return [];
        const on=!!L&&L.observedSpawn&&L.outside&&!L.climb;
        return [row('climb-outside','Outside the top ten this life',on?1:0,1,'count')];
      }
    }
  }
}
DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay<Progress, Frame>({date:'01-01',revision:3,schema:1,
 capabilities:['source.agario.live','ownership','lifecycle','world.cells','combat.accounting','combat.eats','merge.natural','rank.fresh'],
 revisions:{'rank.fresh':2},
 // revision 1 and 2 progress means the same in revision 3: it carries over as it is
 migrate:c=>restoreProgress(c.data),
 create:initial=>new January01(initial),restore:restoreProgress,
 project(f){const w=f.world,r=f.rank;if(!w||!w.cells||w.births===undefined||!r||!f.combat||r.listed===undefined||r.outside===undefined)throw Error('Missing world/combat/rank evidence');
 return {life:f.life,segment:f.stream,seq:f.seq,at:f.at,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuity:f.continuity,spawnConfirmed:f.spawnConfirmed,ownBirths:w.births,own:w.cells,eats:f.combat,rankOwner:r.owner,rank:r.rank,rankFresh:r.fresh,population:r.population,rankEpoch:r.epoch,rankListed:r.listed,rankOutside:r.outside}},
 objectives:(p,s)=>objectives(p,s).map(o=>({id:o.id,label:o.id.replace(/-/g," "),current:o.value,target:o.target,done:o.value>=o.target,unit:o.unit})),
 settle:(m,complete)=>(m as January01).closeCombatSegment(complete).reduce((mask,slot)=>mask|(1<<(slot-1)),0),
 attempt:(m,slot)=>(m as January01).attempt(slot),
}));
})();