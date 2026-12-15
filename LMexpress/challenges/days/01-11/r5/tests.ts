'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Master Strategist (category 01-11 r5, #238 DC-C05: the current Top 5 and #1 holds are shown after their durable
 * best, never stored; the checks marked C05, with the migration of a revision 4 checkpoint and its refusal by revision 4;
 * every rule check of revision 4 kept). Revision 4 (#223 dt-burst R-BURST: the update after a settled stall, its interval longer
 * than its at difference by the stalled update's handling time, and equal-time updates of a burst of queued updates continue
 * the holds; the credit is the smaller of interval and at difference; an audio sample of the same clock instant as an earlier
 * update qualifies the next one; the checks marked R-BURST). Revision 3 (settled-stall review R11-1: a settled stall no longer ends the holds or the
 * voice window): positive and negative fixtures for all five trials, settled stalls against unsettled gaps, the strategy
 * wait after a stall, the revision 2 migration, then raw committed observations through the real builder, scheduler and
 * ledger with collector stalls. Run from the repository root: node LMexpress/challenges/days/01-11/r5/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly captures: number; readonly heavy: number; readonly mass: number; readonly top: number; readonly crown: number };
interface StepOptions {
    dt?: number; interval?: number; mass?: number; rank?: number; fresh?: boolean; unknown?: boolean; population?: number; audio?: boolean; age?: number;
    events?: readonly TrophyCombatEat[]; sampleAt?: number; missing?: boolean; map?: boolean; voice?: boolean; units?: readonly TrophyLocalUnit[];
    header?: Partial<TrophyDayFrame>;
}
interface WorldOptions { mass?: number; rank?: number; eats?: number; eatMass?: number; audio?: boolean; stall?: number; sample?: boolean }
interface Task { fn: () => void; ms: number; off: boolean }
(async()=>{
 const {C,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};') as () => { C: TrophySdkGlobal; A: LmTrophyAdapterApi })();
 const day=await C.loadDay('01-11',5,async()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(C)));
 const desc=JSON.parse(read('description.json')) as TrophyKitDescription;
 let checks=0;
 const eq=(actual: unknown,expected: unknown,label: string)=>{assert.deepEqual(actual,expected,label);checks++;};
 eq(day.requiredCapabilities.map(x=>x.id).join(','),desc.capabilities.join(','),'capability metadata');
 eq(desc.revision,5,'revision 5 (DC-C05 attempt rows, after R-BURST and R11-1 settled stalls)');
 eq(desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'five trophy tiers');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'official FFA negotiation (combat.accounting with observe.strategy-local)');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false,'Party not negotiated');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,'agario.experimental').ok,true,'Experimental matches statically since adapter 11; the collector tracks a day without source.agario.experimental only in FFA');
 eq(day.requiredCapabilities.find(x=>x.id==='observe.strategy-local')!.minimumRevision,1,'strategy-local revision 1 (contract 1.7.0)');
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let seq=0,at=0,id=0,stream=1;
  function step(o: StepOptions={}){
   const {dt=1000,interval=Math.min(dt,1000),mass=1000,rank=9,fresh=true,unknown=false,population=10,audio=true,age=0,events=[],sampleAt,missing=false,map=true,voice=true,units,header={}}=o;
   at+=dt;const local='local',unit: TrophyLocalUnit={life:local,earning:true,state:'alive',input:true,cells:1,mass};
   const s: TrophyLocalStrategyView={sampleAt:sampleAt===undefined?at-age:sampleAt,mapReady:map,voiceConnected:voice,audioActive:audio};
   const obs: TrophyObservedView={incomplete:missing?[{family:'observe.strategy-local',reason:'missing'}]:[],units:units||[unit],...(missing?{}:{localStrategy:s})};
   const r: TrophyRankView=unknown?{fresh:false,rank:null,owner:null,population:0,epoch:9}:{fresh,rank,owner:local,population,epoch:1};
   const f: TrophyDayFrame={kind:'frame',version:1,stream:'stream'+stream,life:local,localLife:local,ownedLives:[local],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:seq===1,world:{mass,count:1,intervalMs:interval},combat:events,rank:r,observed:obs,...header};
   return m.acceptMask(f);
  }
  function boundary(reason: TrophyDayBoundary['reason'],more: Partial<TrophyDayBoundary>={}){return m.acceptMask({kind:'boundary',version:1,stream:'stream'+stream,life:'local',localLife:'local',ownedLives:['local'],seq:++seq,at,reason,...more});}
  /* R11-1: the accounting settles the stall complete, then the late update arrives on a new stream with no interval
   * (world.interval is 0 after a gap) and an unknown rank until the new stream's first board */
  function stall(ms=600,complete=true,o: StepOptions={}){boundary('combat-settled',{complete});stream++;return step({dt:ms,interval:0,unknown:true,...o});}
  const cap=(mass=200,v='e'+(++id)): TrophyCombatEat=>({kind:'enemy',eater:'own',eaterOwner:'local',victim:v,victimOwner:v+'life',mass});
  return {m,step,boundary,stall,cap,p:()=>m.checkpoint().data as Progress};
 }
 // Slot 1: 15 player cells of 200+.
 let d=driver();d.step();for(let i=0;i<14;i++)d.step({events:[d.cap()]});eq(d.p().captures,14,'scout near miss');eq(d.step({events:[d.cap()]})&1,1,'scout at 15');
 d=driver();d.step();d.step({events:[d.cap(199),d.cap(200)]});eq(d.p().captures,1,'199 mass does not count, 200 does');
 // Slot 2: 5 player cells of 1,000+.
 d=driver();d.step();for(let i=0;i<4;i++)d.step({events:[d.cap(1000)]});eq(d.p().heavy,4,'heavy near miss');eq(d.step({events:[d.cap(1000)]})&2,2,'heavy at 5');
 d=driver();d.step();d.step({events:[d.cap(999)]});eq(d.p().heavy,0,'999 mass is not heavy');
 // Slot 3: 10,000 mass.
 d=driver();d.step({mass:10000});eq(d.p().mass,0,'first sample not retroactive');d.step({mass:9999});eq(d.p().mass,9999,'mass near miss');eq(d.step({mass:10000})&4,4,'mass at 10,000');
 // Slot 4: fresh Top 5 of ten or more for 300 s.
 d=driver();d.step({rank:5});for(let i=0;i<300;i++)d.step({rank:5});eq(d.p().top,299000,'Top 5 near miss');eq(d.step({rank:5})&8,8,'Top 5 at 300 s');
 d=driver();d.step({rank:6});for(let i=0;i<302;i++)d.step({rank:6});eq(d.p().top,0,'rank 6 is not Top 5');
 d=driver();d.step({rank:3,population:9});for(let i=0;i<302;i++)d.step({rank:3,population:9});eq(d.p().top,0,'fewer than ten ranked players');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.step({rank:5,fresh:false});for(let i=0;i<150;i++)d.step({rank:5});eq(d.p().top,149000,'stale rank does not combine holds');
 // Slot 5: fresh #1 at 20,000+ for 180 s.
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<180;i++)d.step({rank:1,mass:20000});eq(d.p().crown,179000,'crown near miss');eq(d.step({rank:1,mass:20000})&16,16,'crown at 180 s');
 d=driver();d.step({rank:1,mass:19999});for(let i=0;i<182;i++)d.step({rank:1,mass:19999});eq(d.p().crown,0,'19,999 mass is no crown');
 d=driver();d.step({rank:2,mass:30000});for(let i=0;i<182;i++)d.step({rank:2,mass:30000});eq(d.p().crown,0,'rank 2 is no crown');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<101;i++)d.step({rank:1,mass:20000});d.step({fresh:false,rank:1,mass:20000});for(let i=0;i<100;i++)d.step({rank:1,mass:20000});eq(d.p().crown,100000,'rank gap does not combine crowns');
 // Full Map and voice conditions break every slot.
 d=driver();d.step({audio:false});d.step({audio:false,events:[d.cap()]});eq(d.p().captures,0,'silence gives no credit');
 d=driver();d.step();d.step({events:[d.cap()],map:false});d.step({events:[d.cap()],audio:false});eq(d.p().captures,0,'Full Map drop resets the audio window');
 d=driver();d.step();d.step({voice:false,events:[d.cap()]});eq(d.p().captures,0,'voice disconnected');
 d=driver();d.step();d.step({missing:true,events:[d.cap()]});eq(d.p().captures,0,'missing family');
 d=driver();d.step();d.step({age:1001,events:[d.cap()]});eq(d.p().captures,0,'stale sample');
 d=driver();d.step();d.step({age:-1,events:[d.cap()]});eq(d.p().captures,0,'future sample');
 d=driver();d.step();d.step({dt:2000,events:[d.cap()]});eq(d.p().captures,0,'packet gap');
 d=driver();d.step();for(let i=0;i<30;i++)d.step({audio:false});d.step({audio:false,events:[d.cap()]});eq(d.p().captures,0,'audio window expires after 30 s');
 d=driver();d.step();for(let i=0;i<29;i++)d.step({audio:false});d.step({audio:false,events:[d.cap()]});eq(d.p().captures,1,'audio within 30 s still counts');
 d=driver();d.step();d.step({sampleAt:1000,dt:1000});for(let i=0;i<29;i++)d.step({audio:false});d.step({audio:false,events:[d.cap()]});eq(d.p().captures,0,'a repeated sample does not refresh audio');
 d=driver();d.step({rank:5});for(let i=0;i<100;i++)d.step({rank:5});d.step({rank:5,map:false});for(let i=0;i<250;i++)d.step({rank:5});eq(d.p().top<300000,true,'Full Map drop breaks the Top 5 hold');
 d=driver();d.step();d.step({header:{ownedLives:['local','p2']},events:[d.cap()]});eq(d.p().captures,0,'Multibox');
 d=driver();d.step();d.step({units:[{life:'local',earning:true,state:'alive',input:true,cells:1,mass:1000},{life:'inactive',state:'dead',earning:false,input:false,cells:0,mass:0}],events:[d.cap()]});eq(d.p().captures,0,'second local unit');
 d=driver();d.step();d.step({events:[{...d.cap(),victimOwner:'local'}]});eq(d.p().captures,0,'own cell is no capture');
 d=driver();d.step();d.step({header:{eligible:false},events:[d.cap()]});eq(d.p().captures,0,'ineligible frame');
 // R11-1 (revision 3): a stall the accounting settled complete keeps the holds and the voice window; nothing of it is credited.
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(900);for(let i=0;i<150;i++)d.step({rank:5});eq(d.p().top,299000,'R11-1 a settled stall is not credited');eq(d.step({rank:5})&8,8,'R11-1 the Top 5 hold across a settled stall');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<90;i++)d.step({rank:1,mass:20000});d.stall(2500,true,{mass:20000});for(let i=0;i<90;i++)d.step({rank:1,mass:20000});eq(d.p().crown,179000,'R11-1 crown near miss across a stall');eq(d.step({rank:1,mass:20000})&16,16,'R11-1 the #1 hold across a settled stall');
 // the runtime restarts the sampler at the gap: the late update and the next ones lack the sample, then the first sampled update credits nothing
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(700,true,{missing:true});d.step({rank:5,missing:true,dt:500});d.step({rank:5,dt:500});for(let i=0;i<150;i++)d.step({rank:5});eq(d.p().top,299000,'R11-1 the strategy wait and the first sampled update are not credited');eq(d.step({rank:5})&8,8,'R11-1 the Top 5 hold across a stall and the strategy wait');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<90;i++)d.step({rank:1,mass:20000});d.stall(700,true,{mass:20000,missing:true});d.step({rank:1,mass:20000,missing:true});d.step({rank:1,mass:20000,missing:true});d.step({rank:1,mass:20000,missing:true});d.step({rank:1,mass:20000});for(let i=0;i<91;i++)d.step({rank:1,mass:20000});eq(d.p().crown,180000,'R11-1 a 3 s strategy wait keeps the #1 hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(700,true,{missing:true});for(let i=0;i<4;i++)d.step({rank:5,missing:true});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top,158000,'R11-1 a strategy wait over 3 s ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.step({rank:5,missing:true});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top,158000,'R11-1 a missing sample without a stall still ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(700,true,{missing:true});d.step({rank:6,missing:true});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top<300000,true,'R11-1 a fresh rank 6 during the strategy wait ends the hold');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<90;i++)d.step({rank:1,mass:20000});d.stall(700,true,{mass:20000,missing:true});d.step({rank:1,mass:19000,missing:true});for(let i=0;i<100;i++)d.step({rank:1,mass:20000});eq(d.p().crown,99000,'R11-1 mass under 20,000 during the strategy wait ends the #1 hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(700,true,{missing:true});d.step({rank:5,map:false});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top<300000,true,'R11-1 a sample without Full Map after the stall ends the hold');
 d=driver();d.step();for(let i=0;i<4;i++)d.step({events:[d.cap()]});d.stall(700,true,{missing:true,events:[d.cap()]});d.step({missing:true,events:[d.cap()]});eq(d.p().captures,4,'R11-1 captures while the sample is awaited are not counted');d.step({events:[d.cap()]});eq(d.p().captures,5,'R11-1 and count again with the sample');
 d=driver();d.step();for(let i=0;i<4;i++)d.step({events:[d.cap()]});for(const ms of [300,900,3800]){d.stall(ms,true,{events:[d.cap()]});d.step({events:[d.cap()]});}eq(d.p().captures,10,'R11-1 captures across three settled stalls (0.3-3.8 s) with the sample present');
 d=driver();d.step();for(let i=0;i<20;i++)d.step({audio:false});d.stall(5000,true,{audio:false,missing:true});d.step({audio:false});d.step({audio:false,events:[d.cap()]});eq(d.p().captures,1,'R11-1 the voice window survives a settled stall (real time, 27 s)');
 d=driver();d.step();for(let i=0;i<25;i++)d.step({audio:false});d.stall(5000,true,{audio:false});d.step({audio:false,events:[d.cap()]});eq(d.p().captures,0,'R11-1 and still expires 30 s after the last audio');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(900);d.step({rank:6});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top,159000,'R11-1 a fresh rank 6 after the stall ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(900);d.step({unknown:true});for(let i=0;i<150;i++)d.step({rank:5});eq(d.p().top,299000,'R11-1 the rank wait after a stall ends no hold and is not credited');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(600,false);for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top,159000,'R11-1 an incomplete settlement ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.boundary('combat-settled',{complete:true});d.step({rank:5,dt:300,interval:0,header:{continuity:false}});d.step({rank:5,dt:300,interval:300});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top<300000,true,'R11-1 an incomplete update right after a settled stall ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(600);d.step({rank:5,header:{continuity:false}});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top<300000,true,'R11-1 an incomplete update after a stall ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.boundary('gap');d.step({rank:5,dt:600,interval:0});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top,159000,'R11-1 a gap the accounting did not settle ends the hold');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(600,true,{interval:600});for(let i=0;i<160;i++)d.step({rank:5});eq(d.p().top<300000,true,'R11-1 a credited interval across a stall is no settled stall');
 // R-BURST (revision 4): the collector's real stamps (see day.ts r4). Revision 3 ended the holds at each of these.
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(900);d.step({rank:5,dt:400,interval:400.6});for(let i=0;i<149;i++)d.step({rank:5});
 eq(d.p().top,298400,'R-BURST the update after a settled stall with an interval 0.6 ms longer than its at difference continues the Top 5 hold (149 + 0 + 0.4 + 149 s)');
 d.step({rank:5});eq(d.step({rank:5})&8,8,'R-BURST ... which completes 2 s later');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.stall(900);d.step({rank:5,dt:0,interval:0.6});for(let i=0;i<4;i++)d.step({rank:5,dt:0,interval:0});for(let i=0;i<150;i++)d.step({rank:5});
 eq(d.p().top,299000,'R-BURST after a settled stall a burst of queued updates (the gap\'s stamp, then equal stamps) continues the hold and credits nothing');
 eq(d.step({rank:5})&8,8,'R-BURST ... which completes one second later');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});for(let i=0;i<5;i++)d.step({rank:5,dt:0,interval:0});for(let i=0;i<150;i++)d.step({rank:5});
 eq(d.p().top,299000,'R-BURST equal-time updates without a stall keep the hold (the audio sample of the same instant included) and credit nothing');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<90;i++)d.step({rank:1,mass:20000});d.stall(900,true,{mass:20000});d.step({rank:1,mass:20000,dt:0,interval:0.6});d.step({rank:1,mass:20000,dt:0,interval:0});for(let i=0;i<90;i++)d.step({rank:1,mass:20000});
 eq(d.p().crown,179000,'R-BURST the #1 hold across a settled stall and its burst (89 + 0 + 90 s)');eq(d.step({rank:1,mass:20000})&16,16,'R-BURST ... completes one second later');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});for(let i=0;i<300;i++)d.step({rank:5,dt:500,interval:1000});
 eq(d.p().top,299000,'R-BURST the credit is the smaller of interval and at difference (149 s + 300 x 0.5 s)');
 d=driver();d.step({rank:5});for(let i=0;i<150;i++)d.step({rank:5});d.step({rank:5,interval:0});for(let i=0;i<160;i++)d.step({rank:5});
 eq(d.p().top,159000,'R-BURST an interval of 0 with a positive at difference still ends the hold');
 const r3data={captures:15,heavy:3,mass:9000,top:300000,crown:90000};
 eq(day.create({version:1,date:'01-11',revision:3,schema:1,data:r3data}).checkpoint().data,r3data,'R-BURST a revision 3 checkpoint is migrated as it is');
 // Checkpoints: cumulative counters persist, holds and the audio window do not; revision 2 progress carries over.
 d=driver();d.step();d.step({events:[d.cap()]});let cp=d.m.checkpoint();d=driver(cp);eq(d.p().captures,1,'checkpoint cumulative');d.step({audio:false,events:[d.cap()]});eq(d.p().captures,1,'audio window not persisted');
 let rejected=false;try{day.create({...cp,data:{...(cp.data as Progress),captures:16}})}catch{rejected=true;}eq(rejected,true,'checkpoint bounds');
 rejected=false;try{day.create({...cp,data:{...(cp.data as Progress),extra:1}})}catch{rejected=true;}eq(rejected,true,'checkpoint keys');
 const r2data={captures:7,heavy:2,mass:8000,top:120000,crown:45000};
 eq(day.create({version:1,date:'01-11',revision:2,schema:1,data:r2data}).checkpoint().data,r2data,'R11-1 a revision 2 checkpoint is migrated as it is');
 // C05 (revision 5): the current hold after the durable best (display only, never stored or a stage).
 const rows=(x: ReturnType<typeof driver>,s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit);
 d=driver();d.step({rank:5});for(let i=0;i<121;i++)d.step({rank:5});
 eq(rows(d,4),['top=120/300:seconds','top-now=120/300:seconds'],'C05 slot 4 during a Top 5 hold: the best and the current hold');
 d.step({rank:6});eq(rows(d,4),['top=120/300:seconds','top-now=0/300:seconds'],'C05 slot 4: a fresh rank 6 restarts the hold');
 for(let i=0;i<30;i++)d.step({rank:5});eq(rows(d,4),['top=120/300:seconds','top-now=29/300:seconds'],'C05 slot 4: the second hold shows below the best');
 d.stall(900);eq(rows(d,4),['top=120/300:seconds','top-now=29/300:seconds'],'C05 slot 4: a settled stall keeps the hold without credit, as the rules do');
 d.boundary('gap');d.step({rank:5,dt:600,interval:0});eq(rows(d,4),['top=120/300:seconds','top-now=0/300:seconds'],'C05 slot 4: an unsettled gap restarts the hold');
 eq(Object.keys(d.p()).sort(),['captures','crown','heavy','mass','top'],'C05 the attempt rows are never stored (checkpoint keys unchanged)');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<61;i++)d.step({rank:1,mass:20000});
 eq(rows(d,5),['crown=60/180:seconds','crown-now=60/180:seconds'],'C05 slot 5 during a #1 hold at 20,000+');
 d.step({rank:1,mass:19999});eq(rows(d,5),['crown=60/180:seconds','crown-now=0/180:seconds'],'C05 slot 5: 19,999 mass restarts the hold');
 eq([rows(d,1),rows(d,2),rows(d,3)],[['captures=0/15:count'],['heavy=0/5:count'],['mass=10000/10000!:mass']],'C05 slots 1 to 3 show no attempt rows');
 d=driver();d.step({rank:1,mass:20000});for(let i=0;i<301;i++)d.step({rank:1,mass:20000});
 eq([rows(d,4),rows(d,5)],[['top=300/300!:seconds'],['crown=180/180!:seconds']],'C05 a completed slot shows only its durable row');
 const r4data={captures:3,heavy:1,mass:12,top:250000,crown:180000};
 eq(day.create({version:1,date:'01-11',revision:4,schema:1,data:r4data}).checkpoint().data,r4data,'C05 a revision 4 checkpoint is migrated as it is');
 const r4day=await C.loadDay('01-11',4,async()=>(new Function('DailyTrophies',read('../r4/day.js')) as (C: TrophySdkGlobal) => void)(C));
 rejected=false;try{r4day.create(day.create(null).checkpoint());}catch{rejected=true;}eq(rejected,true,'C05 revision 4 refuses a revision 5 checkpoint');
 // Raw committed observations through the actual builder, scheduler and ledger (monthly identity: March 11 uses 01-11).
 const tasks: Task[]=[],days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>(),clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
 const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000;
 async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
 const platform: TrophyPlatform={session:'test11',mono:()=>clock,wall:()=>Date.UTC(2027,2,11,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},categoryDate:date=>'01-'+date.slice(3),resolveDay:async date=>date==='01-11'?day:null,onAward(){},onChange(){}};
 const b=C.evidenceBuilder({version:1,descriptor:A.descriptor,session:'S11',mono:()=>clock,status:()=>({scope:'local',mode:A.mode,eligible:true,reason:''}),cellsMax:16,rankFreshMs:3000,splitMs:1000,popMs:500});
 const att=await C.create(platform).attach(b.adapter);await att.ready;await flush();
 let packet=0,victim=100;
 const head=(kind: TrophyObservation['kind'],rest: object={})=>({kind,t:clock,connection:1,epoch:1,life:1,packet,...rest}) as TrophyObservation;
 b.observe(head('life.start',{joined:false}));
 /* R11-1: a collector stall (an update more than 250 ms late) before the late update, as live-game.ts sends it; the
  * runtime restarts the strategy sampler at the gap, so the late update and the next one carry no sample */
 function world({mass=1000,rank=0,eats=0,eatMass=1000,audio=true,stall=0,sample=true}: WorldOptions={}){
  clock+=1000;packet++;
  if(stall){clock+=stall;b.observe(head('gap',{reason:'stall'}));}
  for(let i=0;i<eats;i++){const v=++victim;b.observe(head('eat',{target:'cell',mass:eatMass}));b.observe({kind:'eat.detail',packet,victim:v,eater:1,victimRole:'player',eaterRole:'own',mass:eatMass,eaterMass:mass,ordinary:false});}
  b.observe({kind:'cells',packet,cells:[1,mass],units:[],remoteUnproven:false,unexplained:false});
  b.observe({kind:'units',packet,keys:[''],data:[1,1,1,mass]});
  if(sample)b.observe({kind:'strategy.local',packet,sample:{sampleAt:clock,mapReady:true,voiceConnected:true,audioActive:audio}});
  else b.observe({kind:'incomplete',packet,family:'strategy-local',reason:'unavailable'});
  if(rank)b.observe(head('board',{rank,listed:10}));
  b.observe(head('world',{mass,count:1,intervalMs:stall?0:1000}));
 }
 const late=(i: number)=>i===61||i===121,waiting=(i: number)=>late(i)||late(i-1);
 world();await flush();world();await flush();
 for(let i=0;i<15;i++){world({eats:1});await flush();}
 for(let i=0;i<190;i++){world({mass:20000,rank:late(i)?0:1,audio:i%20===0,stall:late(i)?400+10*i:0,sample:!waiting(i)});await flush();}
 for(let i=0;i<130;i++){world({mass:20000,rank:late(i)?0:4,audio:i%20===0,stall:late(i)?2000:0,sample:!waiting(i)});await flush();}
 const diag=att.diagnostics(),det=att.detach();await flush();await det;
 const saved=days.get('local|2027|03-11')?.group?.checkpoint?.data as Progress | undefined;
 eq(diag.counters.gaps,4,'R11-1 four collector stalls');
 eq(saved?.captures,15,'raw SDK captures');
 eq(saved?.heavy,5,'raw SDK heavy');
 eq(saved?.mass,10000,'raw SDK mass');
 eq(saved?.top,300000,'raw SDK Top 5 hold (#1 counts as Top 5; R11-1: across four settled stalls)');
 eq(saved?.crown,180000,'raw SDK crown (R11-1: across two settled stalls)');
 eq([...awards.values()].map(a=>a.slot).sort().join(','),'1,2,3,4,5','raw SDK all five awards');
 eq([...awards.values()].reduce((s,a)=>s+a.trophies,0),15,'raw SDK 15 trophies');
 eq(diag.counters.malformed,0,'raw SDK malformed');eq(diag.counters.faults,0,'raw SDK faults');
 console.log('Day 11 r5: '+checks+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
