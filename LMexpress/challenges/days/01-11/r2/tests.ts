'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Master Strategist (category 01-11 r2): positive and negative fixtures for all five trials, then raw committed
 * observations through the real builder, scheduler and ledger. Run from the repository root: node LMexpress/challenges/days/01-11/r2/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly captures: number; readonly heavy: number; readonly mass: number; readonly top: number; readonly crown: number };
interface StepOptions {
    dt?: number; interval?: number; mass?: number; rank?: number; fresh?: boolean; unknown?: boolean; population?: number; audio?: boolean; age?: number;
    events?: readonly TrophyCombatEat[]; sampleAt?: number; missing?: boolean; map?: boolean; voice?: boolean; units?: readonly TrophyLocalUnit[];
    header?: Partial<TrophyDayFrame>;
}

interface Task { fn: () => void; ms: number; off: boolean }
(async()=>{
 const {C,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};') as () => { C: TrophySdkGlobal; A: LmTrophyAdapterApi })();
 const day=await C.loadDay('01-11',2,async()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(C)));
 const desc=JSON.parse(read('description.json')) as TrophyKitDescription;
 let checks=0;
 const eq=(actual: unknown,expected: unknown,label: string)=>{assert.equal(actual,expected,label);checks++;};
 eq(day.requiredCapabilities.map(x=>x.id).join(','),desc.capabilities.join(','),'capability metadata');
 eq(desc.revision,2,'revision 2 (r1 remote guidance never published)');
 eq(desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'five trophy tiers');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'official FFA negotiation');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false,'Party not negotiated');
 eq(day.requiredCapabilities.find(x=>x.id==='observe.strategy-local')!.minimumRevision,1,'strategy-local revision 1 (contract 1.7.0)');
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let seq=0,at=0,id=0;
  function step(o: StepOptions={}){
   const {dt=1000,mass=1000,rank=9,fresh=true,population=10,audio=true,age=0,events=[],sampleAt,missing=false,map=true,voice=true,units,header={}}=o;
   at+=dt;const local='local',unit: TrophyLocalUnit={life:local,earning:true,state:'alive',input:true,cells:1,mass};
   const s: TrophyLocalStrategyView={sampleAt:sampleAt===undefined?at-age:sampleAt,mapReady:map,voiceConnected:voice,audioActive:audio};
   const obs: TrophyObservedView={incomplete:missing?[{family:'observe.strategy-local',reason:'missing'}]:[],units:units||[unit],...(missing?{}:{localStrategy:s})};
   const f: TrophyDayFrame={kind:'frame',version:1,stream:'stream',life:local,localLife:local,ownedLives:[local],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:seq===1,world:{mass,count:1,intervalMs:Math.min(dt,1000)},combat:events,rank:{fresh,rank,owner:local,population,epoch:1},observed:obs,...header};
   return m.acceptMask(f);
  }
  const cap=(mass=200,v='e'+(++id)): TrophyCombatEat=>({kind:'enemy',eater:'own',eaterOwner:'local',victim:v,victimOwner:v+'life',mass});
  return {m,step,cap,p:()=>m.checkpoint().data as Progress};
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
 // Checkpoints: cumulative counters persist, holds and the audio window do not.
 d=driver();d.step();d.step({events:[d.cap()]});let cp=d.m.checkpoint();d=driver(cp);eq(d.p().captures,1,'checkpoint cumulative');d.step({audio:false,events:[d.cap()]});eq(d.p().captures,1,'audio window not persisted');
 let rejected=false;try{day.create({...cp,data:{...(cp.data as Progress),captures:16}})}catch{rejected=true;}eq(rejected,true,'checkpoint bounds');
 rejected=false;try{day.create({...cp,data:{...(cp.data as Progress),extra:1}})}catch{rejected=true;}eq(rejected,true,'checkpoint keys');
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
 function world({mass=1000,rank=0,eats=0,eatMass=1000,audio=true}={}){
  clock+=1000;packet++;
  for(let i=0;i<eats;i++){const v=++victim;b.observe(head('eat',{target:'cell',mass:eatMass}));b.observe({kind:'eat.detail',packet,victim:v,eater:1,victimRole:'player',eaterRole:'own',mass:eatMass,eaterMass:mass,ordinary:false});}
  b.observe({kind:'cells',packet,cells:[1,mass],units:[],remoteUnproven:false,unexplained:false});
  b.observe({kind:'units',packet,keys:[''],data:[1,1,1,mass]});
  b.observe({kind:'strategy.local',packet,sample:{sampleAt:clock,mapReady:true,voiceConnected:true,audioActive:audio}});
  if(rank)b.observe(head('board',{rank,listed:10}));
  b.observe(head('world',{mass,count:1,intervalMs:1000}));
 }
 world();await flush();world();await flush();
 for(let i=0;i<15;i++){world({eats:1});await flush();}
 for(let i=0;i<182;i++){world({mass:20000,rank:1,audio:i%20===0});await flush();}
 for(let i=0;i<130;i++){world({mass:20000,rank:4,audio:i%20===0});await flush();}
 const diag=att.diagnostics(),det=att.detach();await flush();await det;
 const saved=days.get('local|2027|03-11')?.group?.checkpoint?.data as Progress | undefined;
 eq(saved?.captures,15,'raw SDK captures');
 eq(saved?.heavy,5,'raw SDK heavy');
 eq(saved?.mass,10000,'raw SDK mass');
 eq(saved?.top,300000,'raw SDK Top 5 hold (#1 counts as Top 5)');
 eq(saved?.crown,180000,'raw SDK crown');
 eq([...awards.values()].map(a=>a.slot).sort().join(','),'1,2,3,4,5','raw SDK all five awards');
 eq([...awards.values()].reduce((s,a)=>s+a.trophies,0),15,'raw SDK 15 trophies');
 eq(diag.counters.malformed,0,'raw SDK malformed');eq(diag.counters.faults,0,'raw SDK faults');
 console.log('Day 11: '+checks+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
