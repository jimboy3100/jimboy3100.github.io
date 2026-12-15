'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Pure Skill (category 01-15 r5, #238 MATRIX F7: an own natural merge no longer cancels a running split attack; another split, a loss or a virus still does; the checks marked F7), revision 4 (#238 DC-C05: the current unassisted life is shown after the durable bests, never stored; the checks marked C05), revision 3 (#223 dt-burst R-BURST: the update after a settled stall, its interval longer than its at difference by the stalled update's handling time, and equal-time updates of a burst of queued updates keep the life and credit nothing; the checks marked R-BURST), revision 2 (settled-stall review R15-1: a settled stall no longer ends the life): positive and negative fixtures for all five trials, negotiation against the actual
 * adapter, then committed records through the actual adapter, scheduler and monthly ledger.
 * Run from the repository root: node LMexpress/challenges/days/01-15/r5/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly survival: number; readonly cells: number; readonly attacks: number; readonly mass: number; readonly rank: number };
/* a frame's fields a fixture overrides (assistance: undefined is the absent family) */
type FrameExtra = { readonly [K in keyof TrophyDayFrame]?: TrophyDayFrame[K] | undefined };
/* an evidence record of the collector without the header fields rec() fills in */
type Rec = LmLiveEvidenceInputV2 extends infer E ? E extends LmLiveEvidenceInputV2 ? Omit<E, 't' | 'conn' | 'life' | 'epoch' | 'packet'> & { readonly packet?: number } : never : never;
interface Task { fn: () => void; ms: number; off: boolean }
(async()=>{
 const core=read('../../../sdk/src/core/trophy-core.js');
 const sdk=(new Function(core+'\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
 // loadDay awaits loadScript(), so a synchronous load is accepted at run time (the declaration names a promise)
 const day=await (sdk.loadDay as (date: string, revision: number, loadScript: () => unknown) => Promise<TrophyGroupedDay>)('01-15',5,()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
 let n=0;
 function eq(a: unknown,b: unknown,label?: string){assert.equal(a,b,label);n++;}
 const meta=JSON.parse(read('description.json')) as TrophyKitDescription;
 eq(day.requiredCapabilities.map(x=>x.id).join(','),meta.capabilities.join(','),'capability metadata');
 eq(meta.trials.reduce((s,t,i)=>s+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'five trophy tiers');
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let life=0,seq=0,at=0,stream=1;
  function frame(extra: FrameExtra={},dt=1000){
   if(extra.spawnConfirmed)life++;
   at+=dt;const local='life'+life;
   return m.acceptMask({kind:'frame',version:1,stream:'stream'+stream,life:local,localLife:local,ownedLives:[local],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:false,world:{mass:100,count:1,intervalMs:1000},combat:[],splitInteractions:[],rank:{owner:local,rank:3,fresh:true,population:100,epoch:1},assistance:{complete:true,unassistedSinceSpawn:true},...extra} as TrophyDayFrame);
  }
  function eat(i: number,child='own'): TrophyCombatEat{return {kind:'enemy',victim:'v'+i,victimOwner:'enemy'+i,eater:child,eaterOwner:'life'+life,mass:100};}
  function split(i: number): TrophySplitInteraction{return {kind:'split',owner:'life'+life,action:'a'+i,children:['c'+i],beforeCount:1,beforeMass:1000};}
  function boundary(reason: TrophyDayBoundary['reason'],more: { readonly complete?: boolean }={}){const local='life'+life;return m.acceptMask({kind:'boundary',version:1,stream:'stream'+stream,life:local,localLife:local,ownedLives:[local],seq:++seq,at,reason,...more});}
  /* R15-1: the accounting settles the stall complete, then the late update arrives on a new stream with no interval
   * (world.interval is 0 after a gap) and an unknown rank until the new stream's first board */
  function stall(ms=600,complete=true,extra={}){boundary('combat-settled',{complete});stream++;return frame({world:{mass:100,count:1,intervalMs:0},rank:{owner:null,rank:null,fresh:false,population:0,epoch:9},...extra},ms);}
  return {m,frame,eat,split,boundary,stall,p:()=>m.checkpoint().data as Progress};
 }
 let d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<179;i++)d.frame();eq(d.p().survival,179000);eq(d.p().rank,120000);eq(d.frame()&1,1);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<119;i++)d.frame();eq(d.p().rank,119000);eq(d.frame()&16,16);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<10;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,10);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<5;i++){d.frame({splitInteractions:[d.split(i)]});d.frame({combat:[d.eat(i,'c'+i)]});}eq(d.p().attacks,5);
 d=driver();d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});eq(d.p().mass,10000);
 d=driver();d.frame({spawnConfirmed:true,assistance:undefined,world:{mass:20000,count:1,intervalMs:0}});d.frame({world:{mass:20000,count:1,intervalMs:1000}});eq(d.p().mass,0);
 d=driver();d.frame({spawnConfirmed:true});d.frame({assistance:{complete:true,unassistedSinceSpawn:false}});d.frame({world:{mass:20000,count:1,intervalMs:1000}});eq(d.p().mass,100);d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});eq(d.p().mass,10000);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<6;i++)d.frame({combat:[d.eat(i)]});d.frame({spawnConfirmed:true});for(let i=0;i<6;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,6);
 d=driver();d.frame({spawnConfirmed:true});d.frame({splitInteractions:[d.split(1)],combat:[d.eat(1,'c1')]});eq(d.p().attacks,0);d.frame({splitInteractions:[d.split(2)]});d.frame({combat:[d.eat(2,'other')]});eq(d.p().attacks,0);
 d=driver();d.frame({spawnConfirmed:true});d.frame({splitInteractions:[d.split(1)]});d.frame();d.frame({combat:[d.eat(1,'c1')]});eq(d.p().attacks,0);
 d=driver();d.frame({spawnConfirmed:true});d.frame({splitInteractions:[d.split(1)]});d.frame({continuity:false});d.frame({combat:[d.eat(1,'c1')]});eq(d.p().attacks,0);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.frame({rank:{owner:'life1',rank:3,fresh:false,population:100,epoch:2}});for(let i=0;i<60;i++)d.frame();eq(d.p().rank,60000);
 d=driver();d.frame({spawnConfirmed:true,ownedLives:['life1','other'],world:{mass:10000,count:1,intervalMs:0}});eq(d.p().mass,0);
 d=driver();d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});const cp=d.m.checkpoint();d=driver(cp);eq(d.p().mass,10000);assert.throws(()=>day.create({...cp,data:{...(cp.data as Progress),cells:11}}));n++;
 d=driver();d.frame({spawnConfirmed:true});d.frame({world:{mass:100,count:1,intervalMs:999.75}});d.frame({world:{mass:100,count:1,intervalMs:999.75}});eq(d.p().survival,1999);
 d=driver();d.frame({spawnConfirmed:true});d.frame({assistance:{complete:false,unassistedSinceSpawn:true},world:{mass:10000,count:1,intervalMs:1000}});eq(d.p().mass,100);
 // Boundaries below the thresholds, population, eligibility and the assistance proof.
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<9;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,9,'nine cells');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<4;i++){d.frame({splitInteractions:[d.split(i)]});d.frame({combat:[d.eat(i,'c'+i)]});}eq(d.p().attacks,4,'four attacks');
 d=driver();d.frame({spawnConfirmed:true,world:{mass:9999,count:1,intervalMs:0}});eq(d.p().mass,9999,'mass near miss');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<130;i++)d.frame({rank:{owner:'life1',rank:3,fresh:true,population:9,epoch:1}});eq(d.p().rank,0,'Top 3 of nine ranked players');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<130;i++)d.frame({rank:{owner:'life1',rank:4,fresh:true,population:100,epoch:1}});eq(d.p().rank,0,'rank 4 is not Top 3');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.frame({eligible:false});for(let i=0;i<150;i++)d.frame({combat:[d.eat(i)]});eq(d.p().survival,60000,'an ineligible frame ends the life for this day');eq(d.p().cells,0,'and nothing after it counts');
 d=driver();d.frame({spawnConfirmed:true});d.frame({assistance:{complete:false,unassistedSinceSpawn:false}});for(let i=0;i<10;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,0,'unknown assistance is never progress');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<5;i++)d.frame({combat:[d.eat(i)]});d.frame({assistance:{complete:true,unassistedSinceSpawn:false}});d.frame({combat:[d.eat(9)]});eq(d.p().cells,5,'a helper in effect keeps earlier progress and ends the life');
 d=driver();d.frame({spawnConfirmed:false});for(let i=0;i<10;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,0,'a life joined without a confirmed spawn');
 // R15-1 (revision 2): a stall the accounting settled complete keeps the life; the stalled time is never credited.
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<90;i++)d.frame();d.stall(2500);for(let i=0;i<89;i++)d.frame();eq(d.p().survival,179000,'R15-1 a settled stall is not credited');d.frame();eq(d.p().survival,180000,'R15-1 a settled stall keeps the unassisted life');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<4;i++)d.frame({combat:[d.eat(i)]});for(const ms of [300,900,3800]){d.stall(ms,true,{combat:[d.eat(10+ms)]});d.frame({combat:[d.eat(20+ms)]});}eq(d.p().cells,10,'R15-1 cells across three settled stalls (0.3-3.8 s)');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<3;i++){d.frame({splitInteractions:[d.split(i)]});d.frame({combat:[d.eat(i,'c'+i)]});}d.stall(600);for(let i=3;i<5;i++){d.frame({splitInteractions:[d.split(i)]});d.frame({combat:[d.eat(i,'c'+i)]});}eq(d.p().attacks,5,'R15-1 split attacks across a settled stall');
 d=driver();d.frame({spawnConfirmed:true,world:{mass:5000,count:1,intervalMs:0}});d.stall(1200,true,{world:{mass:6000,count:1,intervalMs:0}});d.frame({world:{mass:10000,count:1,intervalMs:1000}});eq(d.p().mass,10000,'R15-1 the unassisted giant across a settled stall');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(900);d.frame({rank:{owner:null,rank:null,fresh:false,population:0,epoch:9}});for(let i=0;i<59;i++)d.frame();eq(d.p().rank,119000,'R15-1 the rank wait after a stall ends no hold and is not credited');d.frame();eq(d.p().rank,120000,'R15-1 the Top 3 hold across a settled stall');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(900);d.frame({rank:{owner:'life1',rank:4,fresh:true,population:100,epoch:3}});for(let i=0;i<60;i++)d.frame();eq(d.p().rank,60000,'R15-1 a fresh rank 4 after the stall ends the hold');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.frame({rank:{owner:'life1',rank:null,fresh:false,population:0,epoch:2}});for(let i=0;i<60;i++)d.frame();eq(d.p().rank,60000,'R15-1 a stale rank without a stall still ends the hold');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(600,false);for(let i=0;i<150;i++)d.frame({combat:[d.eat(i)]});eq(d.p().survival,60000,'R15-1 an incomplete settlement ends the life');eq(d.p().cells,0,'R15-1 and nothing after it counts');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.boundary('combat-settled',{complete:true});d.frame({continuity:false,world:{mass:100,count:1,intervalMs:0}},300);d.frame({world:{mass:100,count:1,intervalMs:300}},300);for(let i=0;i<150;i++)d.frame();eq(d.p().survival,60000,'R15-1 an incomplete update right after a settled stall ends the life');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(600);d.frame({continuity:false});for(let i=0;i<150;i++)d.frame();eq(d.p().survival,60000,'R15-1 an incomplete update after a stall ends the life');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.boundary('gap');d.frame({world:{mass:100,count:1,intervalMs:0}},600);for(let i=0;i<150;i++)d.frame();eq(d.p().survival,60000,'R15-1 a gap the accounting did not settle ends the life');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(600,true,{assistance:{complete:false,unassistedSinceSpawn:true}});for(let i=0;i<150;i++)d.frame();eq(d.p().survival,60000,'R15-1 an unproven update after a stall ends the life');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(600,true,{world:{mass:100,count:1,intervalMs:600}});for(let i=0;i<150;i++)d.frame();eq(d.p().survival,60000,'R15-1 a credited interval across a stall is no settled stall');
 // R-BURST (revision 3): the collector's real stamps (see day.ts r3). Revision 2 ended the life at the update after each stall.
 const iv=(ms: number)=>({world:{mass:100,count:1,intervalMs:ms}});
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<90;i++)d.frame();d.stall(2500);d.frame(iv(400.6),400);for(let i=0;i<4;i++)d.frame(iv(0),0);for(let i=0;i<89;i++)d.frame();
 eq(d.p().survival,179400,'R-BURST the update after a settled stall (interval 0.6 ms longer than its at difference) and a burst after it keep the life, no stalled time credited');eq(d.frame()&1,1,'R-BURST ... the unassisted life completes');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.stall(900);d.frame({...iv(400.6),rank:{owner:null,rank:null,fresh:false,population:0,epoch:9}},400);d.frame(iv(0),0);for(let i=0;i<59;i++)d.frame();eq(d.p().rank,119000,'R-BURST the Top 3 hold across a settled stall, its rank wait and a burst (none of them credited)');d.frame();eq(d.p().rank,120000,'R-BURST ... completes');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();for(let i=0;i<5;i++)d.frame(iv(0),0);eq(d.p().survival,60000,'R-BURST equal-time updates without a stall keep the life and credit nothing');d.frame();eq(d.p().survival,61000,'R-BURST ... the life goes on');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.frame(iv(1000),500);eq(d.p().survival,60500,'R-BURST the credit is the smaller of interval and at difference');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.frame(iv(0),1000);for(let i=0;i<150;i++)d.frame();eq(d.p().survival,60000,'R-BURST an interval of 0 with a positive at difference still ends the life');
 eq(JSON.stringify(day.create({...cp,revision:2}).checkpoint().data),JSON.stringify(cp.data),'R-BURST a revision 2 checkpoint is migrated as it is');
 eq(JSON.stringify(day.create({...cp,revision:3}).checkpoint().data),JSON.stringify(cp.data),'C05 a revision 3 checkpoint is migrated as it is');
 // C05 (revision 4): the current unassisted life after the durable bests (display only, never stored or a stage).
 const rows=(x: { readonly m: TrophyDayMachine },s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit).join(',');
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<3;i++)d.frame({combat:[d.eat(i)]});d.frame({splitInteractions:[d.split(9)]});d.frame({combat:[d.eat(9,'c9')]});d.frame({world:{mass:4000,count:1,intervalMs:1000}});
 eq(rows(d,1),'survival=6/180:seconds,survival-life=6/180:seconds','C05 slot 1 in a life: its survival');
 eq(rows(d,2),'cells=4/10:count,cells-life=4/10:count','C05 slot 2 in a life: its enemy cells');
 eq(rows(d,3),'attacks=1/5:count,attacks-life=1/5:count','C05 slot 3 in a life: its split attacks');
 eq(rows(d,4),'mass=4000/10000:mass,mass-life=4000/10000:mass','C05 slot 4 in a life: its best mass');
 eq(rows(d,5),'rank=6/120:seconds,rank-life=6/120:seconds','C05 slot 5 in a life: its current Top 3 hold');
 eq(Object.keys(d.p()).sort().join(','),'attacks,cells,mass,rank,survival','C05 the attempt rows are never stored (checkpoint keys unchanged)');
 d.stall(900);eq(rows(d,1),'survival=6/180:seconds,survival-life=6/180:seconds','C05 a settled stall keeps the life, its time not credited');
 d.frame({rank:{owner:'life1',rank:4,fresh:true,population:100,epoch:3}});eq(rows(d,5),'rank=6/120:seconds,rank-life=0/120:seconds','C05 a fresh rank 4 restarts the Top 3 hold');
 eq(rows(d,1),'survival=7/180:seconds,survival-life=7/180:seconds','C05 ... while the life goes on');
 d.frame({spawnConfirmed:true});d.frame();d.frame();
 eq(rows(d,1),'survival=7/180:seconds,survival-life=2/180:seconds','C05 a new life restarts its rows, the best stays');
 eq(rows(d,2),'cells=4/10:count,cells-life=0/10:count','C05 ... its enemy cells');
 eq(rows(d,4),'mass=4000/10000:mass,mass-life=100/10000:mass','C05 ... its mass');
 d.frame({eligible:false});eq(rows(d,1),'survival=7/180:seconds,survival-life=0/180:seconds','C05 an ineligible update ends the life: its rows restart');
 d.frame({combat:[d.eat(20)]});d.frame();eq(rows(d,2),'cells=4/10:count,cells-life=0/10:count','C05 ... and the ended life shows nothing after it (it cannot be reopened)');
 eq(rows(d,1),'survival=7/180:seconds,survival-life=0/180:seconds','C05 ... nor survival');
 d=driver();d.frame({spawnConfirmed:true});d.frame();eq(rows(d,1),'survival=1/180:seconds,survival-life=1/180:seconds','C05 a life of one second');d.frame({assistance:{complete:true,unassistedSinceSpawn:false}});eq(rows(d,1),'survival=1/180:seconds,survival-life=0/180:seconds','C05 a helper in effect ends the life: its rows restart');
 d=driver();d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});eq(rows(d,4),'mass=10000/10000!:mass','C05 a completed slot shows only its durable row');
 {const r3day=await (sdk.loadDay as (date: string, revision: number, loadScript: () => unknown) => Promise<TrophyGroupedDay>)('01-15',3,()=>(new Function('DailyTrophies',read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
  assert.throws(()=>r3day.create(day.create(null).checkpoint()));n++;}
 // F7 (revision 5): an own natural merge between the split and the capture no longer cancels the split attack; another split, a loss or a virus still does.
 eq(JSON.stringify(day.create({...cp,revision:4}).checkpoint().data),JSON.stringify(cp.data),'F7 a revision 4 checkpoint is migrated as it is');
 {const r4day=await (sdk.loadDay as (date: string, revision: number, loadScript: () => unknown) => Promise<TrophyGroupedDay>)('01-15',4,()=>(new Function('DailyTrophies',read('../r4/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
  assert.throws(()=>r4day.create(day.create(null).checkpoint()));n++;
  const merge: TrophyCombatEat={kind:'merge',victim:'m1',victimOwner:'life1',eater:'m2',eaterOwner:'life1',mass:50};
  const attackWith=(dd: { frame(extra?: FrameExtra, dt?: number): number; split(i: number): TrophySplitInteraction; eat(i: number, c: string): TrophyCombatEat; p(): Progress },between: FrameExtra | null)=>{dd.frame({spawnConfirmed:true});dd.frame({splitInteractions:[dd.split(1)]},300);if(between)dd.frame(between,300);dd.frame({combat:[dd.eat(1,'c1')]},300);return dd.p().attacks;};
  const r4driver=()=>{const m=r4day.create(null);let seq=0,at=0;const local='life1';
   const frame=(extra: FrameExtra={},dt=1000)=>m.acceptMask({kind:'frame',version:1,stream:'stream1',life:local,localLife:local,ownedLives:[local],seq:++seq,at:at+=dt,eligible:true,continuity:true,spawnConfirmed:false,world:{mass:100,count:1,intervalMs:Math.min(dt,1000)},combat:[],splitInteractions:[],rank:{owner:local,rank:3,fresh:true,population:100,epoch:1},assistance:{complete:true,unassistedSinceSpawn:true},...extra} as TrophyDayFrame);
   return {frame,split:(i: number): TrophySplitInteraction=>({kind:'split',owner:local,action:'a'+i,children:['c'+i],beforeCount:1,beforeMass:1000}),eat:(i: number,c: string): TrophyCombatEat=>({kind:'enemy',victim:'v'+i,victimOwner:'enemy'+i,eater:c,eaterOwner:local,mass:100}),p:()=>m.checkpoint().data as Progress};};
  const fd=()=>{const x=driver();return {frame:(e: FrameExtra={},dt=1000)=>x.frame({...e,world:{mass:100,count:1,intervalMs:Math.min(dt,1000)},...(e.world?{world:e.world}:{})},dt),split:x.split,eat:x.eat,p:x.p};};
  eq(attackWith(r4driver(),{combat:[merge]}),0,'F7 fail-first: revision 4 cancels the split attack at an own natural merge');
  eq(attackWith(r4driver(),null),1,'F7 control: revision 4 credits the same split attack without the merge');
  eq(attackWith(fd(),{combat:[merge]}),1,'F7 revision 5: an own natural merge between the split and the capture keeps the split attack');
  eq(attackWith(fd(),null),1,'F7 control: the split attack without anything between');
  eq(attackWith(fd(),{splitInteractions:[{kind:'split',owner:'life1',action:'a2',children:['c2'],beforeCount:2,beforeMass:1000}]}),0,'F7 another split still cancels');
  eq(attackWith(fd(),{combat:[{kind:'loss',victim:'o1',victimOwner:'life1',eater:'x1',eaterOwner:'enemyX',mass:50}]}),0,'F7 a loss still cancels');
  eq(attackWith(fd(),{combat:[{kind:'unknown-loss',victim:'o2',victimOwner:'life1',eater:'x2',eaterOwner:null,mass:50}]}),0,'F7 an unknown loss still cancels');
  eq(attackWith(fd(),{splitInteractions:[{kind:'virus',eaterOwner:'life1',eater:'c0',virus:'vv',beforeMass:500,ordinaryNearby:false}]}),0,'F7 a virus still cancels');
 }
 eq(meta.trials.map(t=>t.title).join('|'),'Back to Basics|Trust Your Instincts|Natural Predator|Unassisted Giant|Pure Legend','slot names');
 const adapter=(new Function(core+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn LMTrophyAdapter;') as () => LmTrophyAdapterApi)();
 eq(sdk.negotiate(day.requiredCapabilities,adapter.descriptor,'agario.ffa').ok,true,'the adapter descriptor offers assistance.none (1.8.0)');
 const bare=adapter.createLegendModAdapter({session:'bare-test',mono:()=>0,status:()=>({scope:'u',mode:'agario.ffa',eligible:true,reason:''})});
 eq(sdk.negotiate(day.requiredCapabilities,bare.adapter.descriptor,'agario.ffa').ok,false,'a handle without the collector probe does not offer it');
 const handle=adapter.createLegendModAdapter({session:'pure-test',mono:()=>0,status:()=>({scope:'u',mode:'agario.ffa',eligible:true,reason:''}),assistance:()=>({complete:true,unassistedSinceSpawn:false})});
 eq(sdk.negotiate(day.requiredCapabilities,handle.adapter.descriptor,'agario.ffa').ok,true,'the collector probe negotiates FFA');
 eq(sdk.negotiate(day.requiredCapabilities,handle.adapter.descriptor,'agario.party').ok,false,'Party refused');
 // Committed records through the actual adapter, scheduler and monthly ledger (May 15 uses 01-15): slots 1, 2, 4 and 5.
 const tasks: Task[]=[],days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>(),clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
 const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000,clean=true;
 async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
 const platform: TrophyPlatform={session:'test15',mono:()=>clock,wall:()=>Date.UTC(2027,4,15,12),categoryDate:date=>'01-'+date.slice(3),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-15'?day:null,onAward(){},onChange(){}};
 const h=adapter.createLegendModAdapter({session:'S15',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''}),assistance:()=>({complete:true,unassistedSinceSpawn:clean})});
 const att=await sdk.create(platform).attach(h.adapter);await att.ready;await flush();
 let pk=0,enemy=5000;
 const rec=(o: Rec)=>h.record({t:clock,conn:1,life:1,epoch:1,packet:0,...o});
 rec({kind:'life.start',joined:false});
 async function world({mass=1000,eats=0,rank=0,stall=0}={}){
  clock+=1000;const packet=++pk;
  if(rank)rec({kind:'rank',rank,listed:10});
  for(let i=0;i<eats;i++){const victim=++enemy;rec({kind:'eat',packet,target:'cell',id:victim,eater:1000,mass:100});h.detail({kind:'x.eat',packet,victim,eater:1000,victimRole:'player',eaterRole:'own',mass:100,eaterMass:mass,ordinary:false});}
  h.detail({kind:'x.world',packet,cells:[1000,mass],units:[],multibox:false,unexplained:false});
  /* R15-1: a collector stall (an update more than 250 ms late) before the late update, as live-game.ts sends it */
  if(stall){clock+=stall;rec({kind:'gap',reason:'stall'});}
  rec({kind:'world',packet,mass,cells:1,dt:stall?0:1000,fed:false});await flush();
 }
 await world();
 for(let i=0;i<10;i++)await world({eats:1,stall:i===5?700:0});
 for(let i=0;i<170;i++)await world({stall:i%60===30?400*(1+i/60|0):0});
 for(let i=0;i<126;i++)await world({mass:10000,rank:2,stall:i===60?1500:0});
 clean=false;for(let i=0;i<5;i++)await world({mass:12000,eats:1});
 const diag=att.diagnostics(),det=att.detach();await flush();await det;
 const saved=days.get('local|2027|05-15')?.group?.checkpoint?.data as Progress | undefined;
 eq(diag.counters.gaps,5,'R15-1 five collector stalls in the life');eq(saved?.survival,180000,'raw survival (R15-1: across five settled stalls)');eq(saved?.cells,10,'raw cells (nothing after the helper)');eq(saved?.mass,10000,'raw mass (12,000 came with a helper)');eq(saved?.rank,120000,'raw Top 3 hold');
 eq([...awards.values()].map(a=>a.slot).sort().join(','),'1,2,4,5','raw awards of slots 1, 2, 4 and 5 (slot 3 by the fixtures above)');
 eq(diag.counters.malformed,0,'raw malformed');eq(diag.counters.faults,0,'raw faults');
 console.log('Day 15 r5: '+n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
