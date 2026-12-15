/* The Art of Virus Warfare (category 01-16 r3, #238 DC-C05: the running pop recovery and cap run are shown after the durable rows, never stored; the checks marked C05; revision 2, R16-1: Virus Farmer at 5 subsequent viruses): positive and negative fixtures for all five trials, then the
 * real Legend Mod adapter and SDK award runtime. Run from the repository root: node LMexpress/challenges/days/01-16/r3/tests.js */
'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly hunter: number; readonly recovery: number; readonly shield: number; readonly capacity: number; readonly farm: number; readonly predator: number };
/* the fixture options of the driver's send() */
interface SendOpts {
    readonly count?: number; readonly mass?: number; readonly viruses?: number; readonly births?: number; readonly merges?: number; readonly dt?: number;
    readonly interval?: number; readonly sourceRevision?: number; readonly cellsMax?: number; readonly mode?: string; readonly gap?: boolean;
    readonly eligible?: boolean; readonly continuity?: boolean; readonly units?: number; readonly missing?: boolean; readonly party?: boolean;
    readonly claims?: number; readonly events?: readonly TrophyConsumption[]; readonly combat?: readonly TrophyCombatEat[];
    readonly interactions?: readonly TrophySplitInteraction[]; readonly cells?: readonly TrophyCellDelta[]; readonly x?: number;
    readonly eats?: readonly TrophyObservedEat[]; readonly unitMass?: number; readonly life?: string; readonly skip?: number; readonly missingOwn?: boolean;
}
/* an evidence record of the collector without the header fields rec() fills in; the fixtures leave out the fields the
 * adapter does not read (an eat's or a merge's wire ids) */
type Rec = LmLiveEvidenceInputV2 extends infer E ? E extends LmLiveEvidenceInputV2 ? Pick<E, 'kind'> & Partial<Omit<E, 'kind' | 't' | 'conn' | 'life' | 'epoch'>> : never : never;
interface Task { fn: () => void; ms: number; off: boolean }
(async()=>{
 const {C,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};') as () => { C: TrophySdkGlobal; A: LmTrophyAdapterApi })();
 const day=await C.loadDay('01-16',3,async()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(C)));
 const desc=JSON.parse(read('description.json')) as TrophyKitDescription;
 let n=0;
 const eq=(actual: unknown,expected: unknown,label: string)=>{assert.deepEqual(actual,expected,label);n++;};
 const eat=(id: string): TrophyObservedEat=>({victim:id,eater:'own0',victimType:'virus',eaterType:'player',victimOwner:null,eaterOwner:'life',mass:100,eaterMass:1000});
 const delta=(id: string,type: TrophyCellDelta['type'],x: number,r: number,mass: number,change: TrophyCellDelta['change']='update'): TrophyCellDelta=>({id,type,x,y:0,r,mass,change,owner:null});
 const pop=(i: number,beforeMass=4000): Extract<TrophySplitInteraction, { kind: 'virus' }>=>({kind:'virus',eaterOwner:'remote'+i,eater:'enemy'+i,virus:'remoteVirus'+i,beforeMass,ordinaryNearby:true});
 const capture=(i: number,mass=2400): TrophyCombatEat=>({kind:'enemy',victimOwner:'remote'+i,eaterOwner:'life',victim:'enemy'+i,eater:'own0',mass});
 const loss: TrophyConsumption={kind:'loss',by:'cell',mass:100};
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let seq=0,at=0,stream=1,last: TrophyDayFrame | null=null,vid=0;
  function send({count=1,mass=1000,viruses=0,births=0,merges=0,dt=1000,interval,sourceRevision=1,cellsMax=16,mode=':ffa',gap=false,eligible=true,continuity=true,units=1,missing=false,party=false,claims=0,events=[],combat=[],interactions=[],cells=[],x=0,eats,unitMass=mass,life='life',skip=0,missingOwn=false}: SendOpts={}){
   if(gap)stream++;at+=dt;seq+=skip+1;
   const own=Array.from({length:count},(_,i)=>({id:'own'+i,mass:Math.floor(mass/count)+(i===0?mass%count:0),x,y:0,r:Math.sqrt((mass/count)*100)}));
   const observedEats=eats||Array.from({length:viruses},()=>eat('v'+(++vid)));
   last={kind:'frame',version:1,stream:'s'+stream,life,localLife:life,ownedLives:units===1?[life]:[life,'unit'],seq,at,eligible,continuity,spawnConfirmed:seq===1,
     world:{mass,count,births,intervalMs:interval??(seq===1||gap?0:dt),cells:own.map(o=>({id:o.id,owner:life,mass:o.mass}))},
     consumption:[...Array.from({length:viruses},(): TrophyConsumption=>({kind:'eat',target:'virus',mass:100})),...Array.from({length:merges},(): TrophyConsumption=>({kind:'merge',mass:100})),...events],
     combat:[...Array.from({length:merges},(_,i): TrophyCombatEat=>({kind:'merge',victim:'merge'+i,eater:'own0',victimOwner:life,eaterOwner:life,mass:100})),...combat],splitInteractions:interactions,
     observed:{source:{revision:sourceRevision,game:'agario',mode,protocol:'p1',cellsMax,features:['virus','split','merge'],border:null},units:[{life,earning:true,state:'alive',input:true,cells:count,mass:unitMass}],ownCells:missingOwn?[]:own,cells,eats:observedEats,party:{mode,token:party,relayClaims:claims,membership:claims?'claimed':'unknown'},incomplete:missing?[{family:'observe.cell-deltas',reason:'missing'}]:[]}};
   return m.acceptMask(last);
  }
  return {m,send,p:()=>m.checkpoint().data as Progress,repeat:()=>m.acceptMask(last!)};
 }
 type Driver = ReturnType<typeof driver>;
 eq(day.requiredCapabilities.map(x=>x.id),desc.capabilities,'capabilities');
 eq(desc.trials.reduce((sum,t,i)=>sum+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'trophies');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'FFA capability negotiation');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false,'Party capability refusal');
 let d=driver();d.send({viruses:14});eq(d.p().hunter,14,'hunter');eq(d.repeat(),0,'duplicate sequence');eq(d.send({viruses:1})&1,1,'hunter complete');d.send({viruses:5});eq(d.p().hunter,15,'hunter bounded');
 const savedHunter=d.m.checkpoint();d=driver(savedHunter);eq(d.p().hunter,15,'hunter persists');
 for(const bad of [{missing:true},{units:2},{mode:':experimental'},{party:true},{claims:1},{eligible:false},{continuity:false},{unitMass:999},{eats:[eat('same'),eat('same')]}] as SendOpts[]){
  d=driver();d.send({viruses:5,...bad});eq(d.p().hunter,0,'invalid hunter '+JSON.stringify(bad));
 }
 d=driver();d.send({viruses:1,eats:[eat('same'),eat('same')]});eq(d.p().hunter,0,'duplicate raw eat with same count');
 d=driver();d.send({viruses:1,eats:[eat('same')]});d.send({viruses:1,eats:[eat('same')]});eq(d.p().hunter,1,'duplicate virus across commits cannot advance hunter');
 d=driver();d.send({viruses:1,missing:true,missingOwn:true});eq(d.p().hunter,0,'missing own cells resets instead of faulting');
 d=driver();d.send({count:16});d.send({count:16,viruses:1,eats:[eat('same')]});d.send({count:16,viruses:1,eats:[eat('same')]});eq(d.p().capacity,1,'duplicate virus cannot advance cap run');
 function recover(d: Driver,opts: SendOpts={}){d.send({count:8,births:7,viruses:1,mass:2000,...opts});d.send({count:4,merges:4,mass:2000});return d.send({count:1,merges:3,mass:2000});}
 d=driver();d.send();recover(d);recover(d);eq(d.p().recovery,2,'two complete recoveries');eq(recover(d)&2,2,'third recovery awards');
 for(const bad of [{viruses:0},{births:6},{count:7},{interactions:[{kind:'split',owner:'life',action:'a',children:['own1'],beforeMass:1000,beforeCount:1}]},{events:[loss]}] as SendOpts[]){
  d=driver();d.send();recover(d,bad);eq(d.p().recovery,0,'invalid pop '+JSON.stringify(bad));
 }
 for(const bad of [{gap:true},{skip:1},{missing:true},{events:[loss]},{births:1},{merges:6},{sourceRevision:2},{life:'new'}] as SendOpts[]){
  d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000});d.send({count:1,merges:7,mass:2000,...bad});eq(d.p().recovery,0,'broken recovery '+JSON.stringify(bad));
 }
 d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000});d=driver(d.m.checkpoint());d.send({count:1,merges:7,mass:2000});eq(d.p().recovery,0,'restore cannot stitch recovery');
 // Own r ~316, enemy r=450 and mass 2025. Virus lies between the cells.
 function cover(d: Driver,opts: SendOpts={}){d.send({cells:[delta('enemy','player',1800,450,2025),delta('virus','virus',900,100,100)]});return d.send({x:-800,cells:[delta('enemy','player',1800,450,2025)],...opts});}
 d=driver();d.send();for(let i=0;i<5;i++){cover(d);for(let j=0;j<5;j++)d.send();}eq(d.p().shield,5,'five shield escapes');
 for(const bad of [{x:0},{cells:[delta('enemy','player',1800,450,2025,'removed')]},{cells:[delta('different','player',1800,450,2025)]},{events:[loss]},{gap:true},{dt:4000,interval:0},{cells:[delta('enemy','player',1800,450,2025),delta('virus','virus',900,100,100,'removed')]}] as SendOpts[]){
  d=driver();d.send();cover(d,bad);eq(d.p().shield,0,'invalid cover '+JSON.stringify(bad));
 }
 d=driver();d.send();cover(d);cover(d);eq(d.p().shield,1,'shield cooldown');
 d=driver();d.send();d.send({cells:[delta('enemy','player',1800,440,1999),delta('virus','virus',900,100,100)]});d.send({x:-800,cells:[delta('enemy','player',1800,440,1999)]});eq(d.p().shield,0,'double mass threshold');
 d=driver();d.send();d.send({cells:[delta('enemy','player',1800,450,2025)]});d.send({x:-800,cells:[delta('enemy','player',1800,450,2025)]});eq(d.p().shield,0,'no virus cover');
 d=driver();d.send({count:12,cellsMax:12,viruses:1});eq(d.p().capacity,0,'entry not subsequent');d.send({count:12,cellsMax:12,viruses:4,mass:15000});eq(d.p().capacity,4,'server profile');eq(d.send({count:12,cellsMax:12,viruses:1,mass:15000})&8,8,'farm complete');
 d=driver();d.send({count:16});d.send({count:16,viruses:4,mass:15000});eq(d.p().farm,0,'R16-1 four viruses at 15,000 are not enough');d.send({count:16,viruses:1,mass:14999});eq(d.p().farm,0,'mass threshold');d.send({count:16,mass:15000});eq(d.p().farm,1,'same run mass reached');
 for(const bad of [{count:15},{births:1},{merges:1},{events:[loss]},{gap:true},{sourceRevision:2}] as SendOpts[]){
  d=driver();d.send({count:16});d.send({count:16,viruses:4,mass:15000});d.send({count:16,viruses:1,mass:15000,...bad});d.send({count:16,mass:15000});eq(d.p().farm,0,'farm interruption '+JSON.stringify(bad));
 }
 d=driver();d.send({count:16});d.send({count:16,viruses:5,mass:14999});d=driver(d.m.checkpoint());d.send({count:16,mass:15000});d.send({count:16,mass:15000});eq(d.p().farm,0,'restore cannot stitch farm');
 d=driver();for(let i=0;i<5;i++){d.send({interactions:[pop(i)]});d.send({combat:[capture(i)]});}eq(d.p().predator,5,'five matched predator captures');
 d=driver();for(let i=0;i<5;i++){d.send({interactions:[pop(0)]});d.send({combat:[capture(0)]});}eq(d.p().predator,1,'same captured incarnation cannot repeat');
 for(const bad of [{combat:[capture(1)]},{combat:[capture(0,1999)]},{combat:[capture(0,3201)]},{combat:[capture(0)],interactions:[pop(0)]},{combat:[capture(0)],gap:true},{combat:[capture(0)],dt:11000,interval:0}] as SendOpts[]){
  d=driver();d.send({interactions:[pop(0)]});d.send(bad);eq(d.p().predator,0,'invalid predator '+JSON.stringify(bad));
 }
 d=driver();d.send({interactions:[pop(0)],combat:[capture(0)]});d.send({combat:[capture(0)]});eq(d.p().predator,0,'same packet cannot create later opportunity');
 d=driver();d.send({interactions:[pop(0)]});d.send({interactions:[pop(0),{...pop(0),virus:'other'}]});d.send({combat:[capture(0)]});eq(d.p().predator,0,'multiple same-packet contacts ambiguous');
 d=driver();d.send({interactions:[pop(0)]});d.send({interactions:[{...pop(0),ordinaryNearby:false}]});d.send({combat:[capture(0)]});eq(d.p().predator,0,'new uncertain contact invalidates old');
 d=driver();d.send({interactions:[pop(0)]});for(let i=0;i<9;i++)d.send();d.send({combat:[capture(0,2000)]});eq(d.p().predator,1,'exact ten-second and half-mass threshold');
 d=driver();d.send({interactions:[pop(0)]});for(let i=0;i<10;i++)d.send();d.send({combat:[capture(0)]});eq(d.p().predator,0,'expired opportunity');
 d=driver();d.send({interactions:[pop(0)]});d=driver(d.m.checkpoint());d.send({combat:[capture(0)]});eq(d.p().predator,0,'restore cannot stitch predator');
 assert.throws(()=>day.create({...savedHunter,data:{...(savedHunter.data as Progress),hunter:16}}));n++;
 assert.throws(()=>day.create({...savedHunter,data:{...(savedHunter.data as Progress),farm:1}}));n++;
 assert.throws(()=>day.create({...savedHunter,schema:1}));n++;
 d=driver();d.send({cells:[delta('virus','virus',900,100,100)]});for(let i=0;i<8;i++)d.send();d.send({cells:[delta('enemy','player',1800,450,2025)]});d.send({x:-800,cells:[delta('enemy','player',1800,450,2025)]});eq(d.p().shield,1,'unchanged stationary virus remains visible');
 d=driver();d.send({cells:[delta('virus','virus',900,100,100)]});d.send({cells:[delta('virus','virus',900,100,100,'removed')]});d.send({cells:[delta('enemy','player',1800,450,2025)]});d.send({x:-800,cells:[delta('enemy','player',1800,450,2025)]});eq(d.p().shield,0,'removed virus is not cover');
 d=driver();d.send({cells:[delta('virus','virus',900,100,100)]});d.send({gap:true});d.send({cells:[delta('enemy','player',1800,450,2025)]});d.send({x:-800,cells:[delta('enemy','player',1800,450,2025)]});eq(d.p().shield,0,'cache cleared on gap');
 d=driver();d.send({cells:[delta('enemy','player',1800,450,2025),delta('virus','virus',900,100,100)]});d.send({x:0,cells:[delta('enemy','player',4000,450,2025)]});eq(d.p().shield,0,'enemy retreat alone is not local escape');
 d=driver();d.send({interactions:[pop(0)]});d.send({dt:0,combat:[capture(0)]});eq(d.p().predator,1,'later sequence at same receipt time');
 d=driver();d.send({interactions:[pop(0)]});d.send({cells:[delta('enemy0','player',1800,450,2025,'removed')]});d.send({combat:[capture(0)]});eq(d.p().predator,0,'lost remote identity invalidates opportunity');
 d=driver();d.send({viruses:1,missing:true,missingOwn:true});d.send({viruses:1});eq(d.p().hunter,1,'recover after incomplete observation without fault');
 // C05 (revision 3): the running pop recovery (slot 2) and cap run (slot 4) after the durable rows (display only).
 const rows=(x: { readonly m: TrophyDayMachine },s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit);
 const split: TrophySplitInteraction={kind:'split',owner:'life',action:'a',children:['own1'],beforeMass:1000,beforeCount:1};
 d=driver();d.send();eq(rows(d,2),['recovery=0/3:count','pop-recovery=0/1:count','pop-merged=0/7:count'],'C05 slot 2 without a pop');
 d.send({count:9,births:8,viruses:1,mass:2000});eq(rows(d,2),['recovery=0/3:count','pop-recovery=1/1:count','pop-merged=0/8:count'],'C05 slot 2 right after a pop to nine cells');
 d.send({count:5,merges:4,mass:2000});eq(rows(d,2),['recovery=0/3:count','pop-recovery=1/1:count','pop-merged=4/8:count'],'C05 slot 2 during the recovery: cells merged back');
 eq(Object.keys(d.p()).sort(),['capacity','farm','hunter','predator','recovery','shield'],'C05 the attempt rows are never stored (checkpoint keys unchanged)');
 d.send({count:4,merges:1,mass:2000,interactions:[split]});eq(rows(d,2),['recovery=0/3:count','pop-recovery=0/1:count','pop-merged=0/7:count'],'C05 a manual split ends the recovery: its rows restart');
 d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000});d.send({count:4,merges:4,mass:2000,gap:true});eq(rows(d,2),['recovery=0/3:count','pop-recovery=0/1:count','pop-merged=0/7:count'],'C05 a gap ends the recovery: its rows restart');
 d=driver();d.send();recover(d);recover(d);recover(d);eq(rows(d,2),['recovery=3/3!:count'],'C05 a completed slot shows only its durable row');
 d=driver();d.send({count:16});d.send({count:16,viruses:3,mass:14000});
 eq(rows(d,4),['capacity=3/5:count','farm=0/1:count','cap-run-viruses=3/5:count','cap-run-mass=14000/15000:mass'],'C05 slot 4 in a cap run: its extra viruses and mass');
 d.send({count:16,mass:14500});eq(rows(d,4),['capacity=3/5:count','farm=0/1:count','cap-run-viruses=3/5:count','cap-run-mass=14500/15000:mass'],'C05 ... the run goes on at the cap');
 d.send({count:15,mass:14500});eq(rows(d,4),['capacity=3/5:count','farm=0/1:count','cap-run-viruses=0/5:count','cap-run-mass=0/15000:mass'],'C05 leaving the cap ends the run: its rows restart, the best stays');
 d=driver();d.send({count:16});d.send({count:16,viruses:2,mass:14000});d.send({count:16,mass:14000,events:[loss]});eq(rows(d,4),['capacity=2/5:count','farm=0/1:count','cap-run-viruses=0/5:count','cap-run-mass=0/15000:mass'],'C05 a loss ends the cap run: its rows restart');
 d=driver();d.send({count:16});d.send({count:16,viruses:5,mass:15000});eq(rows(d,4),['capacity=5/5!:count','farm=1/1!:count'],'C05 a completed slot 4 shows only its durable rows');
 eq(rows(d,1),['hunter=5/15:count'],'C05 slot 1 has no attempt row');
 eq(day.create({...savedHunter,revision:2}).checkpoint().data,savedHunter.data,'C05 a revision 2 checkpoint is migrated as it is');
 eq(day.create({...savedHunter,revision:1}).checkpoint().data,{hunter:0,recovery:0,shield:0,capacity:0,farm:0,predator:0},'C05 a revision 1 checkpoint still starts from the initial state (as in revision 2)');
 {const r2day=await C.loadDay('01-16',2,async()=>(new Function('DailyTrophies',read('../r2/day.js')) as (C: TrophySdkGlobal) => void)(C));
  assert.throws(()=>r2day.create(day.create(null).checkpoint()));n++;}

 // Drive actual Legend Mod adapter and SDK award runtime with synthetic collector records.
 const tasks: Task[]=[],days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>(),clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
 const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000,wall=Date.UTC(2027,1,16,12);
 async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
 const platform: TrophyPlatform={session:'test16',mono:()=>clock,wall:()=>wall,categoryDate:date=>'01-'+date.slice(3),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-16'?day:null,onAward(){},onChange(){}};
 const h=A.createLegendModAdapter({session:'S16',mono:()=>clock,status:()=>({scope:'local',mode:A.mode,eligible:true,reason:''})});
 const att=await C.create(platform).attach(h.adapter);await att.ready;await flush();
 let packet=0,inc=1000,ids=[1],worldMass=3000;
 const rec=(o: Rec)=>h.record({t:clock,conn:1,epoch:1,life:1,packet:0,...o} as LmLiveEvidenceInputV2);
 rec({kind:'life.start',joined:false});
 async function world({mass=worldMass,count=ids.length,virus=0,enemyPop=0,captureEnemy=0,deltas=[],x=0,dt=1000}: { readonly mass?: number; readonly count?: number; readonly virus?: number; readonly enemyPop?: number; readonly captureEnemy?: number; readonly deltas?: readonly number[]; readonly x?: number; readonly dt?: number }={}){
  clock+=dt;packet++;
  const eats: number[]=[],detail: Omit<LmTrophyEatDetail, 'kind' | 'packet'>[]=[],own: number[]=[],positions: number[]=[];
  for(let i=0;i<virus;i++){const id=++inc;rec({kind:'eat',packet,target:'virus',mass:100});detail.push({victim:id,eater:ids[0],victimRole:'virus',eaterRole:'own',mass:100,eaterMass:worldMass,ordinary:true});eats.push(id,ids[0],2,1,0,1,100,worldMass,500,0,x,0);}
  if(enemyPop){const id=++inc;detail.push({victim:id,eater:enemyPop,victimRole:'virus',eaterRole:'player',mass:100,eaterMass:4000,ordinary:true});eats.push(id,enemyPop,2,1,0,0,100,4000,500,0,1800,0);}
  if(captureEnemy){rec({kind:'eat',packet,target:'cell',mass:2400});detail.push({victim:captureEnemy,eater:ids[0],victimRole:'player',eaterRole:'own',mass:2400,eaterMass:worldMass,ordinary:false});eats.push(captureEnemy,ids[0],1,1,0,1,2400,worldMass,1800,0,x,0);}
  while(ids.length>count){const id=ids.pop()!,m=Math.floor(worldMass/(ids.length+1));rec({kind:'merge',packet,mass:m});detail.push({victim:id,eater:ids[0],victimRole:'own',eaterRole:'own',mass:m,eaterMass:worldMass,ordinary:false});eats.push(id,ids[0],1,1,1,1,m,worldMass,x,0,x,0);}
  while(ids.length<count){ids.push(++inc);rec({kind:'own.added',packet,mass:Math.floor(mass/count)});}
  for(let i=0;i<count;i++){const m=Math.floor(mass/count)+(i===0?mass%count:0);own.push(ids[i],m);positions.push(ids[i],x,0,Math.sqrt(m*100),m);}
  for(const record of detail)h.detail({kind:'x.eat',packet,...record});
  h.detail({kind:'x.source',game:'agario',protocol:'synthetic',mode:':ffa',cellsMax:16,features:['virus','split','merge'],border:null});
  h.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
  h.detail({kind:'x.world',packet,cells:own,units:[],multibox:false,unexplained:false});
  h.detail({kind:'x.units',packet,keys:[''],data:[1,1,count,mass]});
  h.detail({kind:'x.own.cells',packet,cells:positions});
  h.detail({kind:'x.cell.deltas',packet,deltas,overflow:false});
  h.detail({kind:'x.eats',packet,eats,overflow:false});
  rec({kind:'world',packet,mass,cells:count,dt,fed:false});worldMass=mass;await flush();
 }
 await world();
 for(let i=0;i<15;i++)await world({virus:1,mass:3000+i*100});
 for(let i=0;i<5;i++){
  const enemy=++inc,v=++inc;
  await world({mass:3000,deltas:[enemy,1,1,0,3000,0,800,6400,v,1,2,0,1500,0,100,100]});
  await world({mass:3000,x:-1500,deltas:[enemy,2,1,0,3000,0,800,6400]});
  for(let j=0;j<5;j++)await world();
 }
 for(let i=0;i<3;i++){await world({mass:6000,count:8,virus:1});await world({count:4});await world({count:1});}
 for(let i=0;i<5;i++){const enemy=++inc;await world({enemyPop:enemy});await world({captureEnemy:enemy});}
 await world({mass:14000,count:16,virus:1});
 for(let i=0;i<5;i++)await world({mass:15000,virus:1});
 const diag=att.diagnostics();const det=att.detach();await flush();await det;
 const saved=[...days.values()][0];
 eq(saved?.group?.checkpoint?.data,{hunter:15,recovery:3,shield:5,capacity:5,farm:1,predator:5},'actual adapter durable counters');
 eq([...awards.values()].map(a=>a.slot).sort(),[1,2,3,4,5],'all five slots awarded exactly once');
 eq([...awards.values()].reduce((sum,a)=>sum+a.slot,0),15,'total trophies');
 eq(saved?.date,'02-16','monthly category preserves actual February date');
 eq(saved?.group?.checkpoint?.date,'01-16','monthly category checkpoint identity');
 eq(diag.counters.malformed,0,'adapter malformed');
 eq(diag.counters.faults,0,'adapter faults');
 // Reload completed February ledger: no duplicate awards, then start a new March category day.
 const second=await C.create(platform).attach(h.adapter);await second.ready;await flush();
 const secondDetach=second.detach();await flush();await secondDetach;
 eq(awards.size,5,'same date reload cannot duplicate awards');
 wall=Date.UTC(2027,2,16,12);
 const third=await C.create(platform).attach(h.adapter);await third.ready;await flush();
 rec({kind:'life.start',joined:true});await world({virus:1});
 const thirdDetach=third.detach();await flush();await thirdDetach;
 eq(awards.size,5,'new month begins with no duplicate awards');
 eq(([...days.values()].find(x=>x.date==='03-16')?.group?.checkpoint?.data as Progress | undefined)?.hunter,1,'new month gets independent progress');
 eq(([...days.values()].find(x=>x.date==='02-16')?.group?.checkpoint?.data as Progress | undefined)?.hunter,15,'previous month remains intact');
 console.log('Day 16 r3: '+n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
