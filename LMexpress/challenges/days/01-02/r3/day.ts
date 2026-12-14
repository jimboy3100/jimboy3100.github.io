/* Day 02, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. The attempt running now is shown
 * after each unfinished trial's durable rows (contract 1.12.0 `attempt`), read only, never stored, never a stage:
 * - slot 5 (while fewer than four triple lives): the popsplits of this observed life, not yet a credited triple
 *   life (the count is the rule's per-life count: it survives a break and restarts with a new life; it shows 0
 *   once the life's cells are gone);
 * - slots 1 to 4 show no attempt row: a popsplit sequence lasts at most about 5 s (1.5 s to the bait, 1.2 s to the
 *   virus, 2 s to the capture), so a row would only flash.
 * Rules, thresholds, keys and schema 1 are unchanged; a revision 2 checkpoint (and, as before, revision 1) is
 * migrated as it is. */
/* January 2, revision 2 (#223 reachability R2-1): a grouped day (API 3) of the Daily Trophy SDK (#140).
 * Revision 2 changes from revision 1 (kept as released, superseded):
 * - a popsplit can start from any number of own cells. From one cell the split's pieces are equal, the
 *   target must be about 1.25x the bait to eat it, and the popped target keeps about half of its mass
 *   (MultiOgar and Ogar pop rules), so no remaining piece can ever eat it directly: double popsplits and
 *   Equal Ground no longer require a one-cell start (a double is exactly two confirmed splits before the
 *   sacrifice, none after it), and Equal Ground compares with the pre-split combined mass;
 * - a stall or any other break ends only the running sequence; the three popsplits of a life are counted per
 *   life token (r1 cleared them at every break: the collector's stall limit is 250 ms at the official 40 ms rate,
 *   so slot 5's lives were broken by ordinary network jitter, #223 R-SIM);
 * - thresholds fitted to how rare the sequence is (a target near an ordinary virus that eats the bait and
 *   touches the virus within 1.2 s): 3 / 3 doubles / 5 / 8 clean and 3 giants / 25 with 8 giants, 12 clean,
 *   three in each of four lives and 15,000 captured mass.
 * Revision 1 text follows. */
/* January 2, revision 1: a grouped day (API 3) of the Daily Trophy SDK (#140). Published with the
 * owner's approval of 2026-12-08 (challenges/manifest.json); live-game.js loads it through the SDK
 * on 01-02 (UTC) only. Certification of the Legend Mod adapter's offers against official Agar.io
 * captures is pending (sdk/adapters/legend-mod/README.md). Tests: developers/tests/trophy-sdk.js.
 *
 * Adapted from the portable candidate of branch review/trophies-jan01-03-portable-20261208 (commit
 * 7366acb3852d, january-02-r1/src): the rule code below the authoring line is the candidate's
 * january02.ts and day.ts verbatim except that the module imports and exports are gone; its
 * contract imports are the SDK authoring library (DailyTrophies.authoring, the same functions) and
 * the candidate's projection view types, copied below. Predicates, thresholds, ownership rules and
 * artwork are unchanged. One classic script, no global: it only registers the day.
 *
 * Owner decision 2026-12-08 (#140): double splits stay uncredited where the evidence is ambiguous.
 * The day counts only split.confirmed splits; two split requests pending together (the usual quick
 * double split) do not say which request made which cell, so the adapter confirms neither and the
 * packet is incomplete: no double popsplit is credited and nothing is inferred. A double whose
 * second request goes out after the first split's cells arrived is two confirmed splits, evaluated
 * as usual.
 * The rules are not relaxed for this (slot 2 keeps its 15 double popsplits). */
(function () {
'use strict';
type SplitInteraction = TrophySplitInteraction;
/* Type boundary: validate() narrows f.events with Array.isArray, which types a readonly array as any[];
 * its loop asserts the declared element type back (a type-only assertion: the emitted code is the
 * candidate's, and every field is still checked at run time). */
interface Ownership { readonly localLife:string; readonly ownedLives:readonly string[] }
interface SplitInteractionView extends Ownership {
  readonly life:string; readonly segment:string; readonly seq:number; readonly at:number;
  readonly eligible:boolean; readonly continuity:boolean; readonly spawnConfirmed:boolean;
  readonly ownMass:number; readonly ownCount:number; readonly events:readonly SplitInteraction[];
}
type Frame = SplitInteractionView;
const { slotsFromMask, validOwnership, independent } = DailyTrophies.authoring;
/* January 2 r1: conservative live popsplit-pattern evaluator, external candidate.
 * All evidence must be immutable, eligible, ordered, deduplicated and packet-committed.
 * No network, DOM, timer, game mutation or trophy ledger. */
type Slot=1|2|3|4|5;
interface Progress { pops:number; substantial:number; doubles:number; nearEqual:number; clean:number; giant:number; capturedMass:number; tripleLives:number }
const caps:Readonly<Progress>={pops:1e6,substantial:1e6,doubles:1e6,nearEqual:1e6,clean:1e6,giant:1e6,capturedMass:1e12,tripleLives:6};
const keys=Object.keys(caps) as (keyof Progress)[];
const emptyProgress=():Progress=>({pops:0,substantial:0,doubles:0,nearEqual:0,clean:0,giant:0,capturedMass:0,tripleLives:0});
function restoreProgress(raw:unknown):Progress {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid checkpoint');
  const r=raw as Record<string,unknown>,p=emptyProgress();
  if(Object.keys(r).length!==keys.length)throw Error('Invalid checkpoint fields');
  for(const k of keys){const v=r[k];if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>caps[k]||(k!=='capturedMass'&&!Number.isSafeInteger(v)))throw Error('Invalid '+k);p[k]=v;}
  if(p.substantial>p.pops||p.doubles>p.substantial||p.nearEqual>p.substantial||p.clean>p.substantial||p.giant>p.substantial||p.tripleLives*3>p.pops)throw Error('Inconsistent checkpoint');
  return p;
}
function completionMask(p:Readonly<Progress>):number{
  let mask=0;
  if(p.pops>=3&&p.substantial>=1)mask|=1;
  if(p.doubles>=3)mask|=2;
  if(p.nearEqual>=5)mask|=4;
  if(p.clean>=8&&p.giant>=3)mask|=8;
  if(p.pops>=25&&p.giant>=8&&p.clean>=12&&p.tripleLives>=4&&p.capturedMass>=15000)mask|=16;
  return mask;
}
function objectives(p:Readonly<Progress>,slot:Slot){
  const o=(id:string,value:number,target:number,unit='count')=>({id,value,target,unit});
  switch(slot){case 1:return [o('popsplits',p.pops,3),o('targets-1000',p.substantial,1)];case 2:return[o('double-popsplits',p.doubles,3)];case 3:return[o('near-equal-popsplits',p.nearEqual,5)];case 4:return[o('clean-popsplits',p.clean,8),o('targets-3000',p.giant,3)];case 5:return[o('popsplits',p.pops,25),o('targets-3000',p.giant,8),o('clean-popsplits',p.clean,12),o('triple-lives',p.tripleLives,4),o('directly-captured-mass',p.capturedMass,15000,'mass')];}
}
interface Attempt { start:number; startMass:number; startCount:number; actions:Set<string>; children:Set<string>; target:string|null; targetOwner:string|null; targetMass:number; doubleAtBait:boolean; baitAt:number; popAt:number|null; capturedAt:number|null; capturedMass:number; dirty:boolean }
const id=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=160;
const mass=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e9;
const integer=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
// bit 0: valid ownership; bit 1: a split can start a new attempt.
function validate(f:Frame):number{
  if(!id(f.life)||!id(f.segment)||!integer(f.seq,0,Number.MAX_SAFE_INTEGER)||!Number.isFinite(f.at)||f.at<0||!integer(f.ownCount,0,16)||!Number.isFinite(f.ownMass)||f.ownMass<0||f.ownMass>1e9||((f.ownCount===0)!==(f.ownMass===0))||typeof f.eligible!=='boolean'||typeof f.continuity!=='boolean'||typeof f.spawnConfirmed!=='boolean'||!Array.isArray(f.events)||f.events.length>4096)throw Error('Invalid frame');
  let owned=validOwnership(f)&&f.life===f.localLife,hasSplit=false;
  const victims=f.events.length>1?new Set<string>():null;let actions:Set<string>|null=null;
  for(const e of f.events as readonly SplitInteraction[]){switch(e.kind){
    case 'split':hasSplit=true;if(f.events.length>1&&!actions)actions=new Set<string>();if(!id(e.action)||actions?.has(e.action)||!Array.isArray(e.children)||e.children.length===0||e.children.length>16||e.children.some((c:unknown)=>!id(c))||new Set(e.children).size!==e.children.length||!mass(e.beforeMass)||!integer(e.beforeCount,1,16))throw Error('Invalid split');actions?.add(e.action);if(e.owner!==f.localLife)owned=false;break;
    case 'loss':if(!id(e.eater)||!id(e.victim)||e.eater===e.victim||!mass(e.mass)||!mass(e.eaterMass)||victims?.has(e.victim))throw Error('Invalid loss');victims?.add(e.victim);if(owned&&(e.victimOwner!==f.localLife||!independent(f,e.eaterOwner)))owned=false;break;
    case 'virus':if(!id(e.eater)||!id(e.virus)||e.eater===e.virus||!mass(e.beforeMass)||typeof e.ordinaryNearby!=='boolean'||victims?.has(e.virus))throw Error('Invalid virus');victims?.add(e.virus);if(owned&&!independent(f,e.eaterOwner))owned=false;break;
    case 'capture':if(!id(e.eater)||!id(e.victim)||e.eater===e.victim||!mass(e.mass)||victims?.has(e.victim))throw Error('Invalid capture');victims?.add(e.victim);if(owned&&(e.eaterOwner!==f.localLife||!independent(f,e.victimOwner)))owned=false;break;
    case 'unknown-loss':owned=false;break;
    default:throw Error('Unknown evidence');
  }}
  return (owned?1:0)|(hasSplit?2:0);
}
class January02 {
  private p:Progress; private attempt:Attempt|null=null; private lastSeq=-1; private prev:{segment:string;at:number}|null=null;
  private life:string|null=null; private observedSpawn=false;private lifePops=0;private lifeCredited=false;
  /* r3 (display only, no rule reads it): this life's cells are gone (an update with no own cell) */
  private lifeOver=false;
  constructor(initial:unknown=emptyProgress()){this.p=restoreProgress(initial)}
  snapshot():Progress{return {...this.p}}
  private add(k:keyof Progress,n:number){this.p[k]=Math.min(caps[k],this.p[k]+n)}
  // r2: a break ends the running attempt only; the life's observed spawn and its popsplit count belong to the
  // life token and are cleared by a new life (r1 cleared them at every break, a 250 ms stall included).
  resetContinuity(){this.attempt=null;this.prev=null}
  private newLife(f:Frame){this.resetContinuity();this.life=f.life;this.observedSpawn=f.spawnConfirmed;this.lifePops=0;this.lifeCredited=false;this.lifeOver=false}
  accept(f:Frame):Slot[]{return slotsFromMask(this.acceptMask(f))}
  acceptMask(f:Frame):number{
    let flags:number;try { flags=validate(f); } catch (error) { this.resetContinuity(); throw error; }
    if(f.seq<=this.lastSeq)return completionMask(this.p);
    this.lastSeq=f.seq;
    const prior=this.prev;
    if(!f.eligible||!f.continuity||!(flags&1)){if(this.life!==f.life){this.newLife(f);this.observedSpawn=false}else this.resetContinuity();return completionMask(this.p)}
    const newLife=this.life!==f.life;
    if(newLife)this.newLife(f);
    else if(prior&&(prior.segment!==f.segment||f.at<prior.at||f.at-prior.at>2000)){this.resetContinuity()}
    if(f.ownCount===0){this.lifeOver=true;this.resetContinuity();return completionMask(this.p)}
    const a=this.attempt;
    if(a&&(a.popAt!==null?f.at-a.popAt>2000:a.target!==null?f.at-a.baitAt>1200:f.at-a.start>1500))this.attempt=null;
    // A validated frame without a split cannot start an idle attempt.
    if(!this.attempt&&!(flags&2)){this.prev={segment:f.segment,at:f.at};return completionMask(this.p)}
    for(const e of f.events){
      let q=this.attempt;
      if(e.kind==='split'){
        if(q&&q.capturedAt!==null){q.dirty=true;continue}
        if(!q){q={start:f.at,startMass:e.beforeMass,startCount:e.beforeCount,actions:new Set(),children:new Set(),target:null,targetOwner:null,targetMass:0,doubleAtBait:false,baitAt:0,popAt:null,capturedAt:null,capturedMass:0,dirty:false};this.attempt=q}
        if(q.actions.has(e.action)||q.actions.size>=4||e.children.some(c=>q!.children.has(c))){this.attempt=null;continue}
        if(q.target!==null)q.doubleAtBait=false;
        if(f.at-q.start>1500){this.attempt=null;continue}
        q.actions.add(e.action);for(const c of e.children)q.children.add(c)
        continue;
      }
      if(!q)continue;
      if(e.kind==='loss'){
        if(q.target===null&&q.children.has(e.victim)&&f.at-q.start<=1500){q.target=e.eater;q.targetOwner=e.eaterOwner;q.targetMass=e.eaterMass;q.baitAt=f.at;q.doubleAtBait=q.actions.size===2;}
        else q.dirty=true;
      }else if(e.kind==='virus'&&q.target===e.eater&&q.popAt===null&&f.at-q.baitAt<=1200){
        // Pre-existing ordinary nearby virus, not a shot inferred from proximity.
        if(e.eaterOwner===q.targetOwner&&e.ordinaryNearby&&e.beforeMass>=q.targetMass*1.05)q.popAt=f.at;else this.attempt=null;
      }else if(e.kind==='capture'&&q.target===e.victim){
        // The very same enemy incarnation must be eaten after its virus contact,
        // at a substantially smaller mass than before the sacrifice. No guessed fragments.
        if(e.victimOwner===q.targetOwner&&q.popAt!==null&&q.capturedAt===null&&f.at-q.popAt<=2000&&e.mass<=q.targetMass*.8){q.capturedAt=f.at;q.capturedMass=e.mass;}
        else this.attempt=null;
      }
    }
    const done=this.attempt;
    if(done&&done.capturedAt!==null){
      // Credit the completed sequence immediately; clean bonus only if net growth
      // is visible in the capture packet. Never use unrelated future growth.
      this.add('pops',1);this.add('capturedMass',done.capturedMass);
      if(done.targetMass>=1000){
        this.add('substantial',1);
        if(done.doubleAtBait)this.add('doubles',1);
        if(done.targetMass>=done.startMass*.5&&done.targetMass<=done.startMass)this.add('nearEqual',1);
        if(!done.dirty&&f.ownMass>=done.startMass)this.add('clean',1);
        if(done.targetMass>=3000)this.add('giant',1);
      }
      if(this.observedSpawn&&!this.lifeCredited){this.lifePops++;if(this.lifePops>=3){this.add('tripleLives',1);this.lifeCredited=true}}
      this.attempt=null;
    }
    this.prev={segment:f.segment,at:f.at};return completionMask(this.p);
  }
  /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
  attemptRows(slot:Slot):TrophyObjective[]{
    if(slot!==5||completionMask(this.p)&16||this.p.tripleLives>=4)return [];
    const on=this.observedSpawn&&!this.lifeCredited&&!this.lifeOver;
    return [{id:'life-pops',label:'Popsplits this life',current:on?this.lifePops:0,target:3,done:false,unit:'count'}];
  }
}
DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay<Progress, Frame>({date:'01-02',revision:3,schema:1,
 capabilities:['source.agario.live','ownership','lifecycle','world.mass','combat.eats','split.confirmed','virus.remote','interference'],
 create:initial=>new January02(initial),restore:restoreProgress,
 // revision 1 and 2 progress means the same in revision 3: it carries over as it is
 migrate:c=>restoreProgress(c.data),
 project(f){const w=f.world;if(!w||!f.splitInteractions)throw Error('Missing split/virus/world evidence');return {life:f.life,segment:f.stream,seq:f.seq,at:f.at,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuity:f.continuity,spawnConfirmed:f.spawnConfirmed,ownMass:w.mass,ownCount:w.count,events:f.splitInteractions}},
 objectives:(p,s)=>objectives(p,s).map(o=>({id:o.id,label:o.id.replace(/-/g," "),current:o.value,target:o.target,done:o.value>=o.target,unit:o.unit})),
 attempt:(m,slot)=>(m as January02).attemptRows(slot),
}));
})();