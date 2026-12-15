'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Multibox Mastery (category 01-13 r4, #238 DC-R04: the four-player attempt rows show the group of four the award reads,
 * not the four longest runs; the checks marked R04). Revision 3's checks (#238 DC-C04: the same qualifying units keep their hold when a surplus unit
 * crosses the mass threshold, slot 4 needs four holding players with a request inside the hold; DC-C05: the running
 * attempts are shown after the durable rows, never stored; the checks marked C04 and C05). Revision 2's checks (#223
 * dt-burst R-BURST: equal-time updates of a burst of queued updates keep the holds and credit nothing, the credit is the
 * smaller of interval and at difference): positive and negative fixtures for all five trials, then the real Legend Mod
 * adapter and award runtime. Run from the repository root: node LMexpress/challenges/days/01-13/r4/tests.js */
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
 const day=await sdk.loadDay('01-13',4,()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => unknown)(__cov.proxy(sdk)) as Promise<unknown>);
 const meta=JSON.parse(read('description.json')) as TrophyKitDescription;
 eq('metadata',meta.capabilities,day.requiredCapabilities.map(c=>c.id));
 eq('15 trophies',meta.trials.map(t=>t.trophies).reduce((a,b)=>a+b),15);
 eq('FFA negotiates',sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true);
 eq('Party refused',sdk.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false);
 function driver(checkpoint: TrophyGroupCheckpoint | null=null,dd=day){
  const m=dd.create(checkpoint);let at=0,seq=0;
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
 eq('C04 a revision 2 checkpoint is migrated as it is',day.create({...cp,revision:2}).checkpoint().data,cp.data);
 // C04 (revision 3): the same qualifying units keep the hold; a surplus unit crossing the threshold changes nothing.
 const four=(i: number,low: number)=>[4000,4000,4000,i%2?600:low];
 d=driver();d.frame({n:4,masses:four(0,499)});for(let i=1;i<=119;i++)d.frame({n:4,masses:four(i,499)});
 eq('C04 a surplus fourth unit crossing 500 every second keeps the three-player hold (119 s)',d.p().triple,0);
 d.frame({n:4,masses:four(120,499)});eq('C04 ... and it completes at 120 s (revision 2: still incomplete at 130 s)',d.p().triple,1);
 d=driver();const above=Array(4).fill(4000);d.frame({n:4,masses:above});for(let i=1;i<=60;i++)d.frame({n:4,masses:above});
 for(let i=61;i<=120;i++)d.frame({n:4,masses:i===61?[4000,4000,4000,499]:[4000,4000,4000,i%2?499:600]});
 eq('C04 four units hold, one drops at 61 s: the other three held 120 s',d.p().triple,1);
 d=driver();const dip=(i: number)=>[4000,i===60?499:4000,4000,499];d.frame({n:4,masses:dip(0)});for(let i=1;i<=125;i++)d.frame({n:4,masses:dip(i)});
 eq('C04 a required unit dropping below 500 ends the hold (no fourth unit held instead)',d.p().triple,0);
 for(let i=126;i<=180;i++)d.frame({n:4,masses:dip(i)});eq('C04 ... the hold restarted after the dip (119 s later: not yet)',d.p().triple,0);
 d.frame({n:4,masses:dip(181)});eq('C04 ... 120 s after the dip it completes',d.p().triple,1);
 d=driver();const late=(i: number)=>[4000,4000,i<30?499:4000,4000];d.frame({n:4,masses:late(0)});for(let i=1;i<=120;i++)d.frame({n:4,masses:late(i)});
 eq('C04 a replacement unit (at 500 from 30 s) starts its own run: three full runs complete at 120 s',d.p().triple,1);
 d=driver();const join=(i: number)=>[4000,4000,i<30?499:4000,i<20?499:4000];d.frame({n:4,masses:join(0)});for(let i=1;i<=139;i++)d.frame({n:4,masses:join(i)});
 eq('C04 units reaching 500 at 20 s and 30 s: the three-player hold is the third-longest run (119 s at 139 s)',d.p().triple,0);
 d.frame({n:4,masses:join(140)});eq('C04 ... 120 s at 140 s, never counted from the earlier units alone',d.p().triple,1);
 d=driver();d.frame({n:4,masses:four(0,499)});for(let i=1;i<=60;i++)d.frame({n:4,masses:four(i,499)});d.frame({n:4,masses:four(61,499),continuous:false});for(let i=62;i<=150;i++)d.frame({n:4,masses:four(i,499)});
 eq('C04 a gap still ends the hold',d.p().triple,0);
 d=driver();d.frame({n:4,masses:four(0,499)});for(let i=1;i<=60;i++)d.frame({n:4,masses:four(i,499)});d.frame({n:4,masses:four(61,499),replace:3});for(let i=62;i<=150;i++)d.frame({n:4,masses:four(i,499)});
 eq('C04 a roster change (a surplus unit replaced) still ends the hold',d.p().triple,0);
 // C04 slot 4: four holding players, each with a request inside the hold.
 const five=(i: number)=>[4000,4000,4000,4000,i%2?2600:2400];
 d=driver();d.frame({n:5,masses:five(0)});for(let i=1;i<=60;i++)d.frame({n:5,masses:five(i),focus:(i-1)%4,action:i<=4});
 eq('C04 a surplus fifth unit crossing 2,500 keeps the four-player hold',d.p().balance,1);
 const under=[4000,4000,4000,4000,2400];
 d=driver();d.frame({n:5,masses:under});for(let i=1;i<=70;i++)d.frame({n:5,masses:under,focus:[0,1,2,4][(i-1)%4],action:i<=4});
 eq('C04 a request of a unit outside the hold does not count for it',d.p().balance,0);
 d.frame({n:5,masses:under,focus:3,action:true});eq('C04 ... the fourth holding player\'s request completes it',d.p().balance,1);
 const ten=(i: number)=>[i<10?2400:4000,4000,4000,4000];
 d=driver();d.frame({n:4,masses:ten(0)});for(let i=1;i<=75;i++)d.frame({n:4,masses:ten(i),focus:i===2?3:i===20?0:i===21?1:i===22?2:0,action:i===2||(i>=20&&i<=22)});
 eq('C04 a request before the four-player hold began does not count',d.p().balance,0);
 d.frame({n:4,masses:ten(76),focus:3,action:true});eq('C04 ... a request inside it does',d.p().balance,1);
 d=driver();d.frame({n:4});for(let i=1;i<=59;i++)d.frame({n:4,focus:(i-1)%4,action:i<=4});eq('C04 the exact boundary: 59 s',d.p().balance,0);d.frame({n:4});eq('C04 ... 60 s',d.p().balance,1);
 d=driver();d.frame({n:5,masses:Array(5).fill(4000)});for(let i=1;i<=60;i++)d.frame({n:5,masses:Array(5).fill(4000),focus:(i-1)%4,action:i<=4,...(i===30?{masses:[4000,4000,4000,2400,4000]}:{})});
 eq('C04 a required unit dropping below 2,500 ends its hold (the fifth unit never acted)',d.p().balance,0);
 // C05: the running attempts after the durable rows (display only, never stored or a stage).
 const rows=(x: ReturnType<typeof driver>,s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit);
 d=driver();d.frame({n:4,masses:four(0,499)});for(let i=1;i<=60;i++)d.frame({n:4,masses:four(i,499)});
 eq('C05 slot 1 during a hold: durable 0/1, the players at 500 now and the credited seconds',rows(d,1),['triple=0/1:count','triple-now=3/3:count','triple-hold=60/120:seconds']);
 eq('C05 the attempt rows are never stored (checkpoint keys unchanged)',Object.keys(d.p()).sort(),['balance','quad','six','switches','triple']);
 d.frame({n:4,masses:four(61,499),continuous:false});eq('C05 a gap shows the hold restarted',rows(d,1),['triple=0/1:count','triple-now=0/3:count','triple-hold=0/120:seconds']);
 d=driver();d.frame({n:3});for(let i=0;i<120;i++)d.frame({n:3});eq('C05 a completed slot shows only its durable row',rows(d,1),['triple=1/1!:count']);
 d=driver();d.frame();d.frame({action:true});eq('C05 slot 2: the first request of a pair',rows(d,2),['switches=0/3:count','pair-open=1/1:count']);
 d=driver();d.frame({n:4});for(let i=0;i<3;i++)d.frame({n:4,focus:i,action:true});for(let i=0;i<3;i++)d.frame({n:4,focus:i,action:true});
 eq('C05 slot 3: the players with two requests',rows(d,3),['quad=0/1:count','quad-twice=3/4:count']);
 d=driver();d.frame({n:4});for(let i=1;i<=30;i++)d.frame({n:4,focus:(i-1)%4,action:i<=3});
 eq('C05 slot 4: the players at 2,500, the four-player hold and the holding players with a request',rows(d,4),['balance=0/1:count','balance-now=4/4:count','balance-hold=30/60:seconds','balance-acted=3/4:count']);
 d=driver();d.frame({n:6});for(let i=1;i<=45;i++)d.frame({n:6,focus:(i-1)%6,action:i<=5});
 eq('C05 slot 5: the six-player hold and the players with a request in it',rows(d,5),['six=0/1:count','six-hold=45/90:seconds','six-acted=5/6:count']);
 const r2day=await sdk.loadDay('01-13',2,()=>(new Function('DailyTrophies',read('../r2/day.js')) as (C: TrophySdkGlobal) => unknown)(sdk) as Promise<unknown>);
 assert.throws(()=>r2day.create(day.create(null).checkpoint()));passes++;
 // R04 (revision 4): the slot 4 rows read the group of four the award reads (revision 3: the four longest runs).
 const r3day=await sdk.loadDay('01-13',3,()=>(new Function('DailyTrophies',read('../r3/day.js')) as (C: TrophySdkGlobal) => unknown)(sdk) as Promise<unknown>);
 eq('R04 a revision 3 checkpoint is migrated as it is',day.create({...cp,revision:3}).checkpoint().data,cp.data);
 assert.throws(()=>r3day.create(day.create(null).checkpoint()));passes++;
 // the review's fixture: five units at 4,000 throughout; units 2 to 5 each request once in the first four seconds, unit 1 never
 const review=(dd: TrophyGroupedDay)=>{const x=driver(null,dd);x.frame({n:5,masses:Array(5).fill(4000)});for(let i=1;i<=30;i++)x.frame({n:5,masses:Array(5).fill(4000),focus:i<=4?i:0,action:i<=4});return x;};
 const b4=['balance=0/1:count','balance-now=5/4:count','balance-hold=30/60:seconds','balance-acted=4/4:count'];
 eq('R04 fail-first: revision 3 shows 3 of 4 acted although four holding players acted',rows(review(r3day),4)[3],'balance-acted=3/4:count');
 d=review(day);eq('R04 revision 4 at 30 s: the group of the four players who acted, its hold and 4 of 4',rows(d,4),b4);
 for(let i=31;i<=59;i++)d.frame({n:5,masses:Array(5).fill(4000)});eq('R04 ... 59 s: the row reads 59/60 and nothing is awarded',[d.p().balance,rows(d,4)[2]],[0,'balance-hold=59/60:seconds']);
 d.frame({n:5,masses:Array(5).fill(4000)});eq('R04 ... 60 s: awarded with no further request, the rows end',[d.p().balance,rows(d,4)],[1,['balance=1/1!:count']]);
 d=driver();d.frame({n:5,masses:Array(5).fill(4000)});for(let i=1;i<=20;i++)d.frame({n:5,masses:Array(5).fill(4000)});
 eq('R04 no request yet: the longest hold of four with 0 acted (as revision 3)',rows(d,4),['balance=0/1:count','balance-now=5/4:count','balance-hold=20/60:seconds','balance-acted=0/4:count']);
 eq('R04 ... the same rows as revision 3 there',rows(d,4),(()=>{const x=driver(null,r3day);x.frame({n:5,masses:Array(5).fill(4000)});for(let i=1;i<=20;i++)x.frame({n:5,masses:Array(5).fill(4000)});return rows(x,4);})());
 // tied runs and surplus actors: six units, units 0 to 5 hold; five act; a group of four that all acted is shown
 d=driver();d.frame({n:6,masses:Array(6).fill(4000)});for(let i=1;i<=10;i++)d.frame({n:6,masses:Array(6).fill(4000),focus:i<=5?i:0,action:i<=5});
 eq('R04 six tied runs, five actors: one fully acted group of four (10 s)',rows(d,4).slice(2),['balance-hold=10/60:seconds','balance-acted=4/4:count']);
 // a unit that acted drops below 2,500: the best remaining group shows 3 acted and the hold of the units still holding
 d=driver();const m5=(i: number)=>[4000,4000,4000,4000,i>=15?2400:4000];d.frame({n:5,masses:m5(0)});for(let i=1;i<=20;i++)d.frame({n:5,masses:m5(i),focus:i<=4?i:0,action:i<=4});
 eq('R04 an acting unit drops below 2,500: the group without it shows 3 of 4 acted (one more request needed)',rows(d,4).slice(1),['balance-now=4/4:count','balance-hold=20/60:seconds','balance-acted=3/4:count']);
 for(let i=21;i<=60;i++)d.frame({n:5,masses:m5(i)});eq('R04 ... and the award agrees: nothing at 60 s without that request',d.p().balance,0);
 d.frame({n:5,masses:m5(61),focus:0,action:true});eq('R04 ... the request of the fourth holding player completes it at once (its group held 61 s)',d.p().balance,1);
 d=driver();d.frame({n:4,masses:[4000,4000,4000,2400]});for(let i=1;i<=5;i++)d.frame({n:4,masses:[4000,4000,4000,2400]});
 eq('R04 fewer than four at 2,500: no hold, 0 acted',rows(d,4).slice(1),['balance-now=3/4:count','balance-hold=0/60:seconds','balance-acted=0/4:count']);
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