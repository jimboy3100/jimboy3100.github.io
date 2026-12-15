'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Multibox Mastery (category 01-13 r2, #223 dt-burst R-BURST: equal-time updates of a burst of queued updates keep the
 * holds and credit nothing, the credit is the smaller of interval and at difference; the checks marked R-BURST): positive
 * and negative fixtures for all five trials, then the real Legend Mod adapter and award runtime. Run from the repository
 * root: node LMexpress/challenges/days/01-13/r2/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* loadDay awaits its loader: a synchronous loader (its result undefined) loads the same, but loadScript is typed async */
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly triple: number; readonly switches: number; readonly quad: number; readonly balance: number; readonly six: number };
interface FrameOptions {
    n?: number; masses?: readonly number[]; focus?: number; action?: boolean; dt?: number; credit?: number; party?: boolean; missing?: boolean; continuous?: boolean;
    eligible?: boolean; replace?: number; dead?: number; skip?: number; wrong?: boolean; stale?: boolean; duplicate?: boolean;
}
/* a unit the fixture edits before it sends the frame */
type Unit = { -readonly [K in keyof TrophyLocalUnit]: TrophyLocalUnit[K] };
interface Task { fn: () => void; ms: number; off: boolean }
const {sdk,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {sdk:DailyTrophies,A:LMTrophyAdapter};') as () => { sdk: TrophySdkGlobal; A: LmTrophyAdapterApi })();
let passes=0;
const eq=(name: string,a: unknown,b: unknown)=>{assert.deepEqual(a,b,name);passes++;};
(async()=>{
 const day=await sdk.loadDay('01-13',2,()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => unknown)(__cov.proxy(sdk)) as Promise<unknown>);
 const meta=JSON.parse(read('description.json')) as TrophyKitDescription;
 eq('metadata',meta.capabilities,day.requiredCapabilities.map(c=>c.id));
 eq('15 trophies',meta.trials.map(t=>t.trophies).reduce((a,b)=>a+b),15);
 eq('FFA negotiates',sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true);
 eq('Party refused',sdk.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false);
 function driver(checkpoint: TrophyGroupCheckpoint | null=null){
  const m=day.create(checkpoint);let at=0,seq=0;
  const frame=({n=2,masses=Array(n).fill(4000),focus=0,action=false,dt=1000,credit=dt,party=false,missing=false,continuous=true,eligible=true,replace=-1,dead=-1,skip=0,wrong=false,stale=false,duplicate=false}: FrameOptions={})=>{
   const prev=at;at+=dt;seq+=skip+1;
   const units=masses.map((mass,i): Unit=>({life:'life'+(i===replace?'new'+i:i),earning:i===0,state:i===dead?'dead':'alive',input:i===focus,cells:i===dead?0:1,mass}));
   if(duplicate)units[1].life=units[0].life;
   const local=units[0].life;
   const inputs: TrophyInputIntent[]=action?[{life:units[wrong?(focus+1)%n:focus].life,action:'split',t:stale?prev:at}]:[];
   return m.acceptMask({kind:'frame',version:1,stream:'stream',life:local,localLife:local,ownedLives:units.map(u=>u.life),seq,at,eligible,continuity:continuous,spawnConfirmed:seq===1,world:{mass:masses[0],count:1,intervalMs:credit},observed:{units,inputs,incomplete:missing?[{family:'observe.input',reason:'missing'}]:[],party:{mode:':ffa',token:party,relayClaims:0,membership:'unknown'}}});
  };
  return {m,frame,p:()=>m.checkpoint().data as Progress};
 }
 eq('five trials, slots and trophies 1-5',meta.apiVersion===3&&meta.trials.length===5&&meta.trials.every((t,i)=>t.slot===i+1&&t.trophies===i+1),true);
 eq('slot 1 is Triple Threat, not Day 12 Double Trouble',meta.trials[0].title,'Triple Threat');
 let d=driver();d.frame({n:3});for(let i=0;i<119;i++)d.frame({n:3});eq('119 seconds insufficient',d.p().triple,0);d.frame({n:3});eq('120 seconds qualifies',d.p().triple,1);
 d=driver();d.frame();for(let i=0;i<130;i++)d.frame();eq('two units never qualify',d.p().triple,0);
 d=driver();d.frame({n:4,masses:[4000,4000,4000,499]});for(let i=0;i<120;i++)d.frame({n:4,masses:[4000,4000,4000,499]});eq('three of four at 500 qualify',d.p().triple,1);
 for(const bad of [{n:3,party:true},{n:3,missing:true},{n:3,continuous:false},{n:3,eligible:false},{n:3,replace:1},{n:3,dead:1},{n:2},{n:3,masses:[4000,4000,499]},{n:3,credit:0},{n:3,dt:2000,credit:1000},{n:3,skip:1}]){
  d=driver();d.frame({n:3});for(let i=0;i<119;i++)d.frame({n:3});d.frame(bad);d.frame({n:3});eq('hold interrupted '+JSON.stringify(bad),d.p().triple,0);
 }
 // R-BURST (revision 2): the collector's real stamps (see day.ts r2). Revision 1 ended the hold at each of these.
 const triple=()=>{const x=driver();x.frame({n:3});for(let i=0;i<119;i++)x.frame({n:3});return x;};
 d=triple();d.frame({n:3,dt:0,credit:0.6});for(let i=0;i<4;i++)d.frame({n:3,dt:0,credit:0});
 eq('R-BURST equal-time updates of a burst keep the hold and credit nothing',d.p().triple,0);d.frame({n:3});eq('R-BURST ... which completes one second later',d.p().triple,1);
 d=triple();d.frame({n:3,dt:500,credit:1000});eq('R-BURST the credit is the smaller of interval and at difference',d.p().triple,0);
 d.frame({n:3,dt:500,credit:1000});eq('R-BURST ... 2 x 0.5 s complete it',d.p().triple,1);
 d=triple();d.frame({n:3,dt:400,credit:400.6});d.frame({n:3,dt:600});eq('R-BURST an interval longer than the at difference continues',d.p().triple,1);
 d=driver();d.frame({n:4});for(let i=0;i<30;i++)d.frame({n:4,focus:i%4,action:i<4});for(let i=0;i<5;i++)d.frame({n:4,dt:0,credit:0});for(let i=0;i<30;i++)d.frame({n:4});eq('R-BURST equal-time updates keep the balance hold',d.p().balance,1);
 d=driver();d.frame();for(let i=0;i<6;i++)d.frame({focus:i%2,action:true});eq('three distinct action pairs',d.p().switches,3);
 d=driver();d.frame();for(let i=0;i<10;i++)d.frame({action:true});eq('same focus never pairs',d.p().switches,0);
 d=driver();d.frame();d.frame({action:true});for(let i=0;i<15;i++)d.frame();d.frame({focus:1,action:true});eq('pair timeout',d.p().switches,0);
 for(const bad of [{wrong:true},{stale:true},{missing:true},{replace:1},{dead:1}]){
  d=driver();d.frame();d.frame({action:true});d.frame({focus:1,action:true,...bad});eq('bad action '+JSON.stringify(bad),d.p().switches,0);
 }
 d=driver();d.frame({n:4});for(let i=0;i<8;i++)d.frame({n:4,focus:i%4,action:true});eq('quad four players twice',d.p().quad,1);
 d=driver();d.frame({n:4});for(let i=0;i<8;i++)d.frame({n:4,focus:i%3,action:true});eq('quad needs fourth',d.p().quad,0);
 d=driver();d.frame({n:4});for(let i=0;i<60;i++)d.frame({n:4,focus:i%4,action:i<4});eq('four mass and control',d.p().balance,1);
 d=driver();d.frame({n:4});for(let i=0;i<60;i++)d.frame({n:4});eq('passive balance not enough',d.p().balance,0);
 d=driver();d.frame({n:6});for(let i=0;i<90;i++)d.frame({n:6,focus:i%6,action:i<6});eq('six mastery',d.p().six,1);
 const cp=d.m.checkpoint();d=driver(cp);eq('durable six',d.p().six,1);
 d=driver();d.frame({n:6});for(let i=0;i<90;i++)d.frame({n:6,focus:i%5,action:i<5});eq('six needs all six controlled',d.p().six,0);
 d=driver();d.frame({n:6,masses:Array(6).fill(3000)});for(let i=0;i<90;i++)d.frame({n:6,masses:Array(6).fill(3000),focus:i%6,action:i<6});eq('six needs combined mass',d.p().six,0);
 d=driver();d.frame({n:6,masses:[4000,4000,4000,4000,4000,999]});for(let i=0;i<90;i++)d.frame({n:6,masses:[4000,4000,4000,4000,4000,999],focus:i%6,action:i<6});eq('six needs individual minimum',d.p().six,0);
 eq('R-BURST a revision 1 checkpoint is migrated as it is',day.create({...cp,revision:1}).checkpoint().data,cp.data);
 assert.throws(()=>day.create({...cp,data:{...(cp.data as Progress),six:2}}));passes++;
 d=driver();assert.throws(()=>d.frame({duplicate:true}));passes++;
 d=driver();d.frame();d.frame({action:true});d.frame({missing:true,focus:1,action:true});d.frame({focus:1,action:true});eq('incomplete family cannot carry a pair across a gap',d.p().switches,0);
 // Synthetic records through the actual adapter, runtime and ledger.
 const tasks: Task[]=[],days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>();
 const clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
 const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000;
 async function flush(){
  for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}
  throw Error('Scheduler did not settle');
 }
 const platform: TrophyPlatform={session:'test13',mono:()=>clock,wall:()=>Date.UTC(2027,0,13,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-13'?day:null,onAward(){},onChange(){}};
 const h=A.createLegendModAdapter({session:'S13',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
 const att=await sdk.create(platform).attach(h.adapter);await att.ready;await flush();
 let packet=0;
 const rec=(o: Partial<LmLiveEvidenceInputV2>)=>h.record({t:clock,conn:1,life:1,epoch:1,packet:0,...o} as LmLiveEvidenceInputV2);
 rec({kind:'life.start',joined:false});
 const other='u2.g1.l1';
 async function world(focus: number,action: boolean){
  const n=++packet;clock+=40;
  if(action)h.detail({kind:'x.input',t:clock-1,action:'eject',unit:focus?other:'',x:0,y:0});
  h.detail({kind:'x.units',packet:n,keys:['',other],data:[1,focus?0:1,1,4000,1,focus?1:0,1,4000]});
  h.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
  h.detail({kind:'x.world',packet:n,cells:[1,4000],units:[other],multibox:true,unexplained:false});
  rec({kind:'world',packet:n,mass:4000,cells:1,dt:40,fed:false});await flush();
 }
 await world(0,false);
 for(let i=0;i<6;i++)await world(i%2,true);
 const diag=att.diagnostics();
 const det=att.detach();await flush();await det;
 eq('adapter -> SDK -> durable action pairs',([...days.values()][0]?.group?.checkpoint?.data as Progress | undefined)?.switches,3);
 eq('adapter -> SDK -> slot two trophy',[...awards.values()].filter(a=>a.slot===2).length,1);
 eq('adapter malformed',diag.counters.malformed,0);
 eq('adapter evaluator faults',diag.counters.faults,0);
 console.log('January 13: '+passes+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});