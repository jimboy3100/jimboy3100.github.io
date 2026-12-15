'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Art of Survival (category 01-17 r4, #238 DC-C05: the run going on now is shown after the durable bests, never stored; the checks marked C05), revision 3 (#223 dt-burst R-BURST: the update after a settled stall, its interval longer than its at difference by the stalled update's handling time, and equal-time updates of a burst of queued updates keep the run and credit nothing; the checks marked R-BURST), revision 2 (settled-stall review R17-1: a settled stall no longer ends the run): positive and negative fixtures for all five trials, then raw committed
 * observations through the real builder, scheduler and ledger. Run from the repository root: node LMexpress/challenges/days/01-17/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly survival: number; readonly escapes: number; readonly untouched: number; readonly fragmented: number; readonly master: number };
/* the fixture options of the driver's send() */
interface SendOpts {
    readonly cont?: boolean; readonly count?: number; readonly mass?: number; readonly x?: number; readonly dt?: number; readonly interval?: number;
    readonly rank?: number | null; readonly fresh?: boolean; readonly population?: number; readonly mode?: string; readonly gap?: boolean;
    readonly units?: number; readonly party?: boolean; readonly missing?: boolean; readonly noSource?: boolean; readonly loss?: number;
    readonly unknown?: boolean; readonly revision?: number; readonly cells?: readonly TrophyCellDelta[]; readonly ids?: readonly string[];
    readonly xs?: readonly number[];
}
interface Task { fn: () => void; ms: number; off: boolean }
(async()=>{
 const {C,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};') as () => { C: TrophySdkGlobal; A: LmTrophyAdapterApi })();
 const day=await C.loadDay('01-17',4,async()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(C)));
 const desc=JSON.parse(read('description.json')) as TrophyKitDescription;
 let checks=0;
 const eq=(actual: unknown,expected: unknown,label: string)=>{assert.equal(actual,expected,label);checks++;};
 const enemy=(x=1500,id='enemy',change: TrophyCellDelta['change']='update',m=2000): TrophyCellDelta=>({id,type:'player',owner:null,x,y:0,r:Math.sqrt(m*100),mass:m,change});
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let seq=0,at=0,stream=1,last: TrophyDayFrame | null=null;
  function send({cont=true,count=1,mass=1000,x=0,dt=1000,interval,rank=null,fresh=true,population=20,mode=':ffa',gap=false,units=1,party=false,missing=false,noSource=false,loss=0,unknown=false,revision=1,cells=[],ids,xs}: SendOpts={}){
   if(gap)stream++;at+=dt;
   const own=Array.from({length:count},(_,i)=>({id:ids?.[i]||'own'+i,mass:Math.floor(mass/count),x:xs?.[i]??x,y:i,r:Math.sqrt(mass/count*100)}));
   last={kind:'frame',version:1,stream:'s'+stream,life:'life',localLife:'life',ownedLives:units===1?['life']:['life','unit'],seq:++seq,at,eligible:true,continuity:cont,spawnConfirmed:seq===1,
     world:{mass,count,intervalMs:interval??(seq===1||gap?0:dt),cells:own.map(o=>({id:o.id,owner:'life',mass:o.mass}))},
     rank:{owner:'life',rank,fresh,population,epoch:1},
     consumption:loss?[{kind:'loss',by:unknown?'unknown':'cell',mass:loss}]:[],
     combat:loss?[{kind:unknown?'unknown-loss':'loss',victim:'lost',eater:'enemy',victimOwner:'life',eaterOwner:unknown?null:'remote',mass:loss}]:[],
     observed:{...(noSource?{}:{source:{revision,game:'agario',mode,protocol:'p1',cellsMax:16,features:[],border:null}}),units:[{life:'life',earning:true,state:'alive',input:true,cells:count,mass}],party:{mode,token:party,relayClaims:0,membership:'unknown'},ownCells:own,cells,incomplete:missing?[{family:'observe.cell-deltas',reason:'missing'}]:[]}};
   return m.acceptMask(last);
  }
  function boundary(reason: TrophyDayBoundary['reason'],more: { readonly complete?: boolean }={}){return m.acceptMask({kind:'boundary',version:1,stream:'s'+stream,life:'life',localLife:'life',ownedLives:['life'],seq:++seq,at,reason,...more});}
  /* R17-1: the accounting settles the stall complete, then the late update arrives on a new stream with no interval
   * (world.interval is 0 after a gap) and an unknown rank until the new stream's first board */
  function stall(ms=600,complete=true,o: SendOpts={}){boundary('combat-settled',{complete});return send({gap:true,dt:ms,fresh:false,...o});}
  return {m,send,boundary,stall,p:()=>m.checkpoint().data as Progress,repeat:()=>m.acceptMask(last!)};
 }
 type Driver = ReturnType<typeof driver>;
 eq(day.requiredCapabilities.map(x=>x.id).join(','),desc.capabilities.join(','),'capability metadata');
 eq(desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'five trophy tiers');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'official FFA negotiation');
 let d=driver();d.send();for(let i=0;i<599;i++)d.send();eq(d.p().survival,599000,'survival near miss');eq(d.send()&1,1,'10 minutes exact');eq(d.repeat(),0,'duplicate frame');
 d=driver();d.send({rank:5});for(let i=0;i<1799;i++)d.send();eq(d.p().master,1799000,'30 minute near miss');eq(d.send()&16,16,'same run Top 5 and 30 minutes');
 d=driver();d.send({rank:5,fresh:false});for(let i=0;i<1800;i++)d.send();eq(d.p().master,0,'stale rank does not count');eq(d.send({rank:5})&16,16,'rank reached after 30 minutes in same run');
 d=driver();d.send({rank:5});for(let i=0;i<900;i++)d.send();d.send({gap:true});for(let i=0;i<1800;i++)d.send();eq(d.p().master,900000,'cannot stitch rank across gap');
 d=driver();d.send();for(let i=0;i<599;i++)d.send();d=driver(d.m.checkpoint());d.send();d.send();eq(d.p().survival,599000,'reload does not stitch time');
 d=driver();d.send();d.send({dt:5000,interval:1000});eq(d.p().survival,0,'stall');
 d=driver();d.send();d.send({revision:2});eq(d.p().survival,0,'source revision change');
 // R17-1 (revision 2): a stall the accounting settled complete keeps the run; the stalled time is never credited.
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.stall(2500);for(let i=0;i<298;i++)d.send();eq(d.p().survival,598000,'R17-1 a settled stall is not credited');d.send();eq(d.p().survival,599000,'R17-1 still one second short');eq(d.send()&1,1,'R17-1 ten minutes across a settled stall');
 d=driver();d.send({rank:5});for(const ms of [300,900,1800,3800,600,1200]){for(let i=0;i<300;i++)d.send();d.stall(ms);}eq(d.p().master,1800000,'R17-1 thirty minutes with Top 5 across six settled stalls (0.3-3.8 s)');
 d=driver();d.send({mass:3000});for(let i=0;i<150;i++)d.send({mass:3000});d.stall(1500,true,{mass:3000});for(let i=0;i<150;i++)d.send({mass:3000});eq(d.p().untouched,300000,'R17-1 untouchable across a settled stall');
 d=driver();d.send({mass:3000});for(let i=0;i<150;i++)d.send({mass:3000});d.stall(1500,true,{mass:3000,loss:100});for(let i=0;i<150;i++)d.send({mass:3000});eq(d.p().untouched,150000,'R17-1 a hostile loss in the late update ends the hold');
 d=driver();d.send({cells:[enemy()]});d.stall(800,true,{x:-1500,cells:[enemy()]});eq(d.p().escapes,1,'R17-1 an escape across a settled stall');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.stall(600,false);for(let i=0;i<300;i++)d.send();eq(d.p().survival,300000,'R17-1 an incomplete settlement ends the run');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.boundary('combat-settled',{complete:true});d.send({gap:true,cont:false,dt:300,interval:0});d.send({dt:300});for(let i=0;i<300;i++)d.send();eq(d.p().survival,300000,'R17-1 an incomplete update right after a settled stall ends the run');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.stall(600);d.send({missing:true});for(let i=0;i<300;i++)d.send();eq(d.p().survival,300000,'R17-1 an incomplete update after a stall ends the run');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.boundary('gap');d.send({gap:true,dt:600});for(let i=0;i<300;i++)d.send();eq(d.p().survival,300000,'R17-1 a gap the accounting did not settle ends the run');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.stall(600,true,{revision:2});for(let i=0;i<300;i++)d.send({revision:2});eq(d.p().survival,300000,'R17-1 a source revision change across a stall ends the run');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.stall(600,true,{interval:600});for(let i=0;i<300;i++)d.send();eq(d.p().survival,300000,'R17-1 a credited interval across a stall is no settled stall');
 // R-BURST (revision 3): the collector's real stamps (see day.ts r3). Revision 2 ended the run at the update after each stall.
 d=driver();d.send({rank:5});for(let i=0;i<300;i++)d.send();d.stall(2500);d.send({dt:400,interval:400.6});for(let i=0;i<4;i++)d.send({dt:0,interval:0});for(let i=0;i<298;i++)d.send();
 eq(d.p().survival,598400,'R-BURST the update after a settled stall (interval 0.6 ms longer than its at difference) and a burst after it keep the run, no stalled time credited');d.send();eq(d.send()&1,1,'R-BURST ... ten minutes across the stall');
 d=driver();d.send({mass:3000});for(let i=0;i<150;i++)d.send({mass:3000});d.stall(1500,true,{mass:3000});d.send({mass:3000,dt:400,interval:400.6});d.send({mass:3000,dt:0,interval:0});for(let i=0;i<149;i++)d.send({mass:3000});eq(d.p().untouched,299400,'R-BURST the untouchable hold across a settled stall and its burst');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();for(let i=0;i<5;i++)d.send({dt:0,interval:0});eq(d.p().survival,300000,'R-BURST equal-time updates without a stall keep the run and credit nothing');d.send();eq(d.p().survival,301000,'R-BURST ... the run goes on');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.send({dt:500,interval:1000});eq(d.p().survival,300500,'R-BURST the credit is the smaller of interval and at difference');
 d=driver();d.send();for(let i=0;i<300;i++)d.send();d.send({dt:1000,interval:0});for(let i=0;i<300;i++)d.send();eq(d.p().survival,300000,'R-BURST an interval of 0 with a positive at difference still ends the run');
 {const c=d.m.checkpoint();eq(JSON.stringify(day.create({...c,revision:2}).checkpoint().data),JSON.stringify(c.data),'R-BURST a revision 2 checkpoint is migrated as it is');}
 eq(desc.trials.map(t=>t.title).join('|'),'Survivor|Close Calls|Untouchable|Escape Artist|Unbreakable','slot names (no copy of Day 1 Against All Odds)');
 d=driver();d.send({mass:3000});for(let i=0;i<299;i++)d.send({mass:3000});eq(d.p().untouched,299000,'untouchable near miss');eq(d.send({mass:3500})&4,4,'untouchable at five minutes');
 for(const bad of [{mass:2999},{mass:3000,loss:100},{mass:3000,loss:100,unknown:true},{mass:3000,gap:true},{mass:3000,missing:true},{mass:3000,party:true},{mass:3000,dt:5000,interval:1000}]){
  d=driver();d.send({mass:3000});for(let i=0;i<200;i++)d.send({mass:3000});d.send(bad);for(let i=0;i<150;i++)d.send({mass:3000});eq(d.p().untouched,200000,'untouchable break '+JSON.stringify(bad));
 }
 d=driver();d.send({mass:3000});for(let i=0;i<200;i++)d.send({mass:3000});d=driver(d.m.checkpoint());d.send({mass:3000});for(let i=0;i<150;i++)d.send({mass:3000});eq(d.p().untouched,200000,'reload does not stitch the hold');
 d=driver();d.send({rank:5,population:9});for(let i=0;i<1800;i++)d.send();eq(d.p().master,0,'Top 5 of fewer than ten ranked players does not count');
 d=driver();d.send({missing:true,noSource:true});eq(d.p().survival,0,'an absent source view with its gap resets without a fault');d.send();d.send();eq(d.p().survival,1000,'and the next frames count again');
 function escape(d: Driver,count=1,id='enemy'){const ex=count>=8?1200:1500;d.send({count,cells:[enemy(ex,id)]});return d.send({count,x:-1500,cells:[enemy(ex,id)]});}
 d=driver();for(let i=0;i<5;i++){escape(d,1,'enemy'+i);for(let j=0;j<5;j++)d.send();}
 eq(d.p().escapes,5,'five danger escapes');eq(d.p().fragmented,0,'single cell not fragmented');
 d=driver();for(let i=0;i<3;i++){escape(d,8,'enemy'+i);for(let j=0;j<5;j++)d.send({count:8});}
 eq(d.p().fragmented,3,'eight-cell escapes');
 d=driver();d.send({cells:[enemy()]});d.send({x:-1500,cells:[enemy(1500,'enemy','removed')]});eq(d.p().escapes,0,'disappearance');
 d=driver();d.send({cells:[enemy()]});d.send({cells:[enemy(4000)]});eq(d.p().escapes,0,'enemy retreats but player stationary');
 d=driver();d.send({count:8,cells:[enemy(1200)]});d.send({count:8,x:-1500,cells:[enemy(1200)],ids:['replacement']});eq(d.p().fragmented,0,'replaced own cell');
 d=driver();d.send({count:8,xs:[-1500,0,0,0,0,0,0,0],cells:[enemy(1200)]});d.send({count:8,x:-1500,cells:[enemy(1200)]});eq(d.p().fragmented,0,'one fragment did not move away');
 d=driver();d.send({cells:[enemy()]});d.send({x:-1500,cells:[enemy()],party:true});eq(d.p().escapes,0,'party invalidates');
 d=driver();d.send({cells:[enemy()]});d.send({x:-1500,cells:[enemy()],units:2});eq(d.p().escapes,0,'multibox invalidates');
 d=driver();d.send({cells:[enemy()]});d.send({x:-1500,cells:[enemy()],missing:true});eq(d.p().escapes,0,'missing view');
 d=driver();d.send({cells:[enemy()],mode:':experimental'});d.send({x:-1500,cells:[enemy()],mode:':experimental'});eq(d.p().escapes,0,'wrong mode');
 d=driver();escape(d);escape(d);eq(d.p().escapes,1,'cooldown');
 d=driver();d.send({cells:[enemy()]});for(let i=0;i<5;i++)d.send();d.send({x:-1500,cells:[enemy()]});eq(d.p().escapes,0,'expired encounter');
 d=driver();d.send({cells:[enemy()]});d=driver(d.m.checkpoint());d.send({x:-1500,cells:[enemy()]});eq(d.p().escapes,0,'pending escape not restored');
 assert.throws(()=>day.create({...d.m.checkpoint(),data:{...d.p(),escapes:6}}));checks++;
 // C05 (revision 4): the run going on now after the durable bests (display only, never stored or a stage).
 const rows=(x: { readonly m: TrophyDayMachine },s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit).join(',');
 d=driver();d.send({rank:5});for(let i=0;i<120;i++)d.send();
 eq(rows(d,1),'survival=120/600:seconds,survival-run=120/600:seconds','C05 slot 1 in a run: its credited time');
 eq(rows(d,5),'master=120/1800:seconds,master-run=120/1800:seconds,master-top=1/1:count','C05 slot 5 in a run: its time and the Top 5 reached');
 eq(Object.keys(d.p()).sort().join(','),'escapes,fragmented,master,survival,untouched','C05 the attempt rows are never stored (checkpoint keys unchanged)');
 d.stall(900);eq(rows(d,1),'survival=120/600:seconds,survival-run=120/600:seconds','C05 a settled stall keeps the run, its time not credited');
 d.send({gap:true});for(let i=0;i<10;i++)d.send();
 eq(rows(d,1),'survival=120/600:seconds,survival-run=10/600:seconds','C05 a gap ends the run: the current run restarts, the best stays');
 eq(rows(d,5),'master=120/1800:seconds,master-run=10/1800:seconds,master-top=0/1:count','C05 ... and the Top 5 of the old run does not carry over');
 d=driver();d.send();for(let i=0;i<30;i++)d.send();eq(rows(d,5),'master=0/1800:seconds,master-run=30/1800:seconds,master-top=0/1:count','C05 slot 5 before any Top 5: the run is shown, the durable best stays 0');
 d=driver();d.send({mass:3000});for(let i=0;i<100;i++)d.send({mass:3000});eq(rows(d,3),'untouched=100/300:seconds,untouched-run=100/300:seconds','C05 slot 3 in a hold at 3,000+');
 d.send({mass:3000,loss:100});eq(rows(d,3),'untouched=100/300:seconds,untouched-run=0/300:seconds','C05 a hostile loss ends the hold: it restarts');
 for(let i=0;i<20;i++)d.send({mass:3000});d.send({mass:2999});eq(rows(d,3),'untouched=100/300:seconds,untouched-run=0/300:seconds','C05 an update under 3,000 ends the hold: it restarts');
 d=driver();d.send();for(let i=0;i<600;i++)d.send();eq(rows(d,1),'survival=600/600!:seconds','C05 a completed slot shows only its durable row');
 eq(rows(d,2),'escapes=0/5:count','C05 slot 2 (escapes of at most 5 s) has no attempt row');
 {const c=d.m.checkpoint();eq(JSON.stringify(day.create({...c,revision:3}).checkpoint().data),JSON.stringify(c.data),'C05 a revision 3 checkpoint is migrated as it is');
  const r3day=await C.loadDay('01-17',3,async()=>(new Function('DailyTrophies',read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(C));
  assert.throws(()=>r3day.create(c));checks++;}
 // Raw committed observations through the actual builder, scheduler and ledger. Monthly identity too.
 const tasks: Task[]=[],days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>(),clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
 const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000;
 async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
 const platform: TrophyPlatform={session:'test17',mono:()=>clock,wall:()=>Date.UTC(2027,1,17,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},categoryDate:date=>'01-'+date.slice(3),resolveDay:async date=>date==='01-17'?day:null,onAward(){},onChange(){}};
 const b=C.evidenceBuilder({version:1,descriptor:A.descriptor,session:'S17',mono:()=>clock,status:()=>({scope:'local',mode:A.mode,eligible:true,reason:''}),cellsMax:16,rankFreshMs:3000,splitMs:1000,popMs:500});
 const att=await C.create(platform).attach(b.adapter);await att.ready;await flush();
 let packet=0;
 const head=<K extends string, R extends object>(kind: K,rest: R={} as R)=>({kind,t:clock,connection:1,epoch:1,life:1,packet,...rest});
 b.observe(head('life.start',{joined:false}));
 b.observe({kind:'source',game:'agario',protocol:'synthetic',mode:':ffa',cellsMax:16,features:['virus','split','merge'],border:null});
 b.observe({kind:'party',mode:':ffa',token:false,relayClaims:0});
 function world({mass=1000,count=1,x=0,deltas=[],rank=0,dt=1000,loss=0,late=false}: { readonly mass?: number; readonly count?: number; readonly x?: number; readonly deltas?: readonly number[]; readonly rank?: number; readonly dt?: number; readonly loss?: number; readonly late?: boolean }={}){
  clock+=dt;packet++;
  const own: number[]=[],positions: number[]=[];
  for(let i=0;i<count;i++){const m=Math.floor(mass/count)+(i===0?mass%count:0);own.push(i+1,m);positions.push(i+1,x,i,Math.sqrt(m*100),m);}
  if(loss){b.observe(head('loss',{by:'cell',mass:loss}));b.observe({kind:'eat.detail',packet,victim:2,eater:999,victimRole:'own',eaterRole:'player',mass:loss,eaterMass:5000,ordinary:false});}
  b.observe({kind:'cells',packet,cells:own,units:[],remoteUnproven:false,unexplained:false});
  b.observe({kind:'units',packet,keys:[''],data:[1,1,count,mass]});
  b.observe({kind:'own.cells',packet,cells:positions});
  b.observe({kind:'cell.deltas',packet,deltas,overflow:false});
  if(rank)b.observe(head('board',{rank,listed:10}));
  b.observe(head('world',{mass,count,intervalMs:late?0:dt}));
 }
 world();await flush();
 for(let i=0;i<5;i++){
  const id=200+i;world({deltas:[id,1,1,0,1500,0,Math.sqrt(200000),2000]});await flush();
  world({x:-1500,deltas:[id,2,1,0,1500,0,Math.sqrt(200000),2000]});await flush();
  for(let j=0;j<5;j++){world();await flush();}
 }
 // Use 1,000 + 3,000 cells so the loss is the exact prior victim mass.
 // The builder's raw cells format below supplies the per-cell mass explicitly for the initial frame.
 clock+=1000;packet++;
 b.observe({kind:'cells',packet,cells:[1,1000,2,3000],units:[],remoteUnproven:false,unexplained:false});
 b.observe({kind:'units',packet,keys:[''],data:[1,1,2,4000]});
 b.observe({kind:'own.cells',packet,cells:[1,0,0,Math.sqrt(100000),1000,2,0,1,Math.sqrt(300000),3000]});
 b.observe({kind:'cell.deltas',packet,deltas:[],overflow:false});
 b.observe(head('world',{mass:4000,count:2,intervalMs:1000}));await flush();
 world({mass:1000,loss:3000});await flush();world({mass:4000});await flush();
 for(let i=0;i<3;i++){
  const id=300+i;world({count:8,deltas:[id,1,1,0,1200,0,Math.sqrt(200000),2000]});await flush();
  world({count:8,x:-1500,deltas:[id,2,1,0,1200,0,Math.sqrt(200000),2000]});await flush();
  for(let j=0;j<5;j++){world({count:8});await flush();}
 }
 /* R17-1: collector stalls (an update more than 250 ms late) in the 30-minute run, before the late update as live-game.ts sends them */
 let stalls=0;
 for(let i=0;i<1806;i++){
  if(i%300===150){clock+=700+300*stalls;stalls++;b.observe(head('gap',{reason:'stall'}));world({count:8,mass:3000,late:true});await flush();continue;}
  world({count:8,mass:3000,rank:i===0?5:0});await flush();
 }
 const diag=att.diagnostics(),det=att.detach();await flush();await det;
 const saved=days.get('local|2027|02-17')?.group?.checkpoint?.data as Progress | undefined;
 eq(diag.counters.gaps,6,'R17-1 six collector stalls in the run');
 eq(saved?.survival,600000,'raw monthly SDK survival');
 eq(saved?.escapes,5,'raw SDK escapes');
 eq(saved?.untouched,300000,'raw SDK untouchable');
 eq(saved?.fragmented,3,'raw SDK fragmented');
 eq(saved?.master,1800000,'raw SDK master');
 eq([...awards.values()].map(a=>a.slot).sort().join(','),'1,2,3,4,5','raw SDK all five awards');
 eq([...awards.values()].reduce((s,a)=>s+a.trophies,0),15,'raw SDK 15 trophies');
 eq(diag.counters.malformed,0,'raw SDK malformed');eq(diag.counters.faults,0,'raw SDK faults');
 console.log('Day 17 r4: '+checks+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
