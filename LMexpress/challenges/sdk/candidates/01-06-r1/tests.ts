'use strict';
import fs = require('node:fs'); import path = require('node:path');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly surgical: number; readonly double: number; readonly chaos: number; readonly sixteen: number; readonly pro: number };
interface FrameOptions {
    readonly spawn?: boolean; readonly dt?: number; readonly combat?: readonly TrophyCombatEat[]; readonly splits?: readonly TrophySplitInteraction[];
    readonly births?: number; readonly rank?: number | null; readonly fresh?: boolean; readonly cont?: boolean; readonly eligible?: boolean;
    readonly multi?: boolean; readonly consumption?: readonly TrophyConsumption[]; readonly newStream?: boolean; readonly skip?: boolean;
}
interface Task { fn: () => void; ms: number; off: boolean }
/* the collector's fields of a record this test writes (the rest of the header is filled in by rec) */
type RecordFields = { readonly kind: LmLiveEvidenceV2['kind'] } & Readonly<Record<string, unknown>>;
/* an eat detail of the collector without its kind and packet (world adds them) */
type EatDetail = Omit<LmTrophyEatDetail, 'kind' | 'packet'>;
async function run(){
 const sdk=(new Function(read('../../src/core/trophy-core.js')+'\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
 const adapter=(new Function('DailyTrophies',read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
 const day=await sdk.loadDay('01-22',1,async()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(sdk));
 let passed=0;
 function eq(label: string,actual: unknown,expected: unknown){if(actual!==expected)throw Error(label+': '+actual+' != '+expected);passed++;}
 eq('Legend Mod negotiation',sdk.negotiate(day.requiredCapabilities,adapter.descriptor,adapter.mode).ok,true);
 eq('description capability parity',JSON.stringify(day.requiredCapabilities.map(x=>x.id)),JSON.stringify((JSON.parse(read('description.json')) as TrophyKitDescription).capabilities));
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let seq=0,at=0,life=0,next=0,mass=2000,ids: string[]=[],stream=1;
  const newId=()=> 'c'+(++next);
  const local=()=> 'life'+life;
  function enemy(n: number,eater=ids[ids.length-1]): TrophyCombatEat{
   const victim='enemy'+(++next);return {kind:'enemy',victim,eater,victimOwner:'remote'+next,eaterOwner:local(),mass:n};
  }
  function frame({spawn=false,dt=1000,combat=[],splits=[],births=0,rank=null,fresh=true,cont=true,eligible=true,multi=false,consumption=[],newStream=false,skip=false}: FrameOptions={}){
   if(newStream)stream++;if(skip)seq++;
   at+=dt;const l=local();
   return m.acceptMask({kind:'frame',version:1,stream:'stream'+stream,life:l,localLife:l,ownedLives:multi?[l,'other']: [l],seq:++seq,at,eligible,continuity:cont,spawnConfirmed:spawn,
      world:{mass,count:ids.length,births,cells:ids.map(id=>({id,mass:Math.max(1,Math.floor(mass/ids.length)),owner:l}))},
      rank:{rank,owner:rank===null?null:l,fresh,population:10,epoch:1},combat,consumption,splitInteractions:splits});
  }
  function spawn(n=2000,count=1){life++;mass=n;ids=Array.from({length:count},newId);return frame({spawn:true,births:count});}
  function split({confirmed=true,children=ids.length,combat=0,dt=1000}: { confirmed?: boolean; children?: number; combat?: number; dt?: number }={}){
   const beforeCount=ids.length,beforeMass=mass,added=Array.from({length:children},newId);ids.push(...added);
   const s: TrophySplitInteraction={kind:'split',owner:local(),action:'a'+(++next),beforeCount,beforeMass,children:added};
   return frame({dt,births:children,splits:confirmed?[s]:[],combat:combat?[enemy(combat)]:[]});
  }
  function eat(n: number,eater?: string,opts: FrameOptions={}){mass+=n;return frame({...opts,combat:[enemy(n,eater)]});}
  function wait(n: number){for(let i=0;i<n;i++)frame();}
  function mergeTo(n: number){
   const victimIds=ids.splice(n);const combat: TrophyCombatEat[]=victimIds.map(victim=>({kind:'merge',victim,eater:ids[0],victimOwner:local(),eaterOwner:local(),mass:100}));
   return frame({combat,consumption:combat.map(e=>({kind:'merge',mass:e.mass}))});
  }
  function loss(){const victim=ids.pop()!;mass-=100;return frame({combat:[{kind:'loss',victim,eater:'attacker',victimOwner:local(),eaterOwner:'remoteAttacker',mass:100}],consumption:[{kind:'loss',by:'cell',mass:100}]});}
  function single(n=500){split();eat(n);wait(3);mergeTo(1);}
  function double(n=500){split();split();eat(n);wait(5);mergeTo(1);}
  function sixteen(n=2000){for(let i=0;i<4;i++)split();eat(n);mergeTo(4);}
  return {m,frame,spawn,split,eat,wait,mergeTo,loss,single,double,sixteen,p:()=>m.checkpoint().data as Progress,ids:()=>ids.slice(),enemy};
 }
 let d=driver();for(let i=0;i<15;i++){d.spawn();d.single();}eq('15 precision attacks',d.p().surgical,15);d.spawn();d.single();eq('capped progress',d.p().surgical,15);
 d=driver();d.spawn(799);d.single();eq('starting mass floor',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(299);d.wait(3);eq('below 15 percent',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(300);d.wait(2);eq('survival not yet complete',d.p().surgical,0);d.wait(1);eq('exact threshold',d.p().surgical,1);
 d=driver();d.spawn();const parent=d.ids()[0];d.split();d.eat(500,parent);d.wait(3);eq('parent capture is not split attack',d.p().surgical,0);
 d=driver();d.spawn();d.split({combat:500});d.wait(4);eq('same-packet capture is uncredited',d.p().surgical,0);
 d=driver();d.spawn();d.split({confirmed:false});d.eat(500);d.wait(3);eq('unconfirmed split rejected',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.wait(3);d.eat(500);d.wait(3);eq('expired capture window',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(500);d.loss();d.wait(3);eq('loss during survival',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(500);d.frame({cont:false});d.wait(3);eq('continuity break',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(500);d.frame({multi:true});d.wait(3);eq('multibox interruption',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(500);d.frame({eligible:false});d.wait(3);eq('ineligibility interruption',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(500);d.frame({skip:true});d.wait(3);eq('sequence gap interruption',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.eat(500);d.frame({newStream:true});d.wait(3);eq('new stream interruption',d.p().surgical,0);
 d=driver();for(let i=0;i<10;i++){d.spawn();d.double();}eq('ten doubles',d.p().double,10);eq('doubles not singles',d.p().surgical,0);
 d=driver();d.spawn();d.split();d.split();d.eat(150);d.eat(150);d.wait(4);eq('double requires five seconds',d.p().double,0);d.wait(1);eq('double sums captures',d.p().double,1);
 d=driver();d.spawn();d.split();d.wait(3);d.split();d.eat(500);d.wait(5);eq('late second split no double',d.p().double,0);
 d=driver();d.spawn();d.split({children:3});d.eat(500);d.wait(5);eq('ambiguous two steps no double',d.p().double,0);
 d=driver();d.spawn(2000,8);for(let i=0;i<5;i++){d.eat(400);d.eat(600);}eq('five fragmented sequences',d.p().chaos,5);
 d=driver();d.spawn(2000,8);d.eat(600);d.wait(20);d.eat(400);eq('expired fragmented window',d.p().chaos,0);
 d=driver();d.spawn(2000,8);d.eat(600);d.mergeTo(7);d.eat(600);eq('fragment drop invalidates',d.p().chaos,0);
 d=driver();for(let i=0;i<3;i++){d.spawn();d.sixteen();}eq('three sixteen sequences',d.p().sixteen,3);
 d=driver();d.spawn();d.sixteen(1999);eq('insufficient sixteen mass',d.p().sixteen,0);
 d=driver();d.spawn(2000,16);d.eat(2000);d.mergeTo(4);eq('no confirmed doubling chain',d.p().sixteen,0);
 d=driver();d.spawn();for(let i=0;i<4;i++)d.split();d.eat(2000);d.loss();d.mergeTo(4);eq('sixteen loss',d.p().sixteen,0);
 d=driver();d.spawn();for(let i=0;i<4;i++)d.split();d.eat(2000);d.mergeTo(5);eq('must reach four',d.p().sixteen,0);d.mergeTo(4);eq('confirmed final merge',d.p().sixteen,1);
 // Complete slot five in one uninterrupted life; use growing baseline for each attack.
 function professional(d: ReturnType<typeof driver>,breakLife=false){
  d.spawn(2000);let n=2000;
  for(let i=0;i<5;i++){const gain=Math.ceil(n*.15);d.single(gain);n+=gain;}
  for(let i=0;i<2;i++){const gain=Math.ceil(n*.15);d.double(gain);n+=gain;}
  if(breakLife)d.spawn(n);
  d.sixteen(12000);
 }
 d=driver();professional(d);eq('professional needs fresh rank',d.p().pro,0);d.frame({rank:3,fresh:false});eq('stale rank',d.p().pro,0);d.frame({rank:4});eq('rank four',d.p().pro,0);eq('final award mask',d.frame({rank:3}),16);eq('professional complete',d.p().pro,1);
 d=driver();professional(d,true);d.frame({rank:1});eq('professional cannot cross lives',d.p().pro,0);
 d=driver();d.spawn();d.single();d.split();d.eat(500);const cp=d.m.checkpoint();d=driver(cp);eq('durable progress restored',d.p().surgical,1);d.spawn();d.wait(4);eq('unfinished attempt not restored',d.p().surgical,1);
 let rejected=false;try{day.create({...cp,data:{...(cp.data as Progress),surgical:16}});}catch(e){rejected=true;}eq('bad checkpoint rejected',rejected,true);
 // Raw collector observations through the actual Legend Mod adapter, SDK runtime and ledger.
 const days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>(),tasks: Task[]=[];
 let mono=1000;
 const store: TrophyLedgerStore={
  async read(k){return {record:days.has(k)?structuredClone(days.get(k)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(k+'|')).map(a=>a.slot)};},
  async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,structuredClone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,structuredClone(a));return 'ok';},
  async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}
 };
 const platform: TrophyPlatform={session:'platform-jan22',mono:()=>mono,wall:()=>Date.UTC(2026,0,22,12),schedule(fn,ms){const task={fn,ms,off:false};tasks.push(task);return ()=>task.off=true;},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date===day.date?day:null,onAward(){},onChange(){}};
 async function flush(){
  for(let i=0;i<2000;i++){
   await new Promise(r=>setImmediate(r));
   const t=tasks.find(t=>!t.off&&t.ms===0);
   if(t){t.off=true;t.fn();continue;}
   await new Promise(r=>setImmediate(r));
   if(!tasks.some(t=>!t.off&&t.ms===0))return;
  }
  throw Error('SDK scheduler did not settle');
 }
 const h=adapter.createLegendModAdapter({session:'capture-jan06',mono:()=>mono,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
 const att=await sdk.create(platform).attach(h.adapter);await att.ready;await flush();
 let life=0,packet=0,inc=0,cells: [number, number][]=[];
 function rec(o: RecordFields){h.record({t:mono,conn:1,life,epoch:1,packet,...o} as LmLiveEvidenceInputV2);}
 async function world(eats: readonly EatDetail[]=[]){
  mono+=100;packet++;
  for(const e of eats){
   h.detail({kind:'x.eat',packet,...e});
   if(e.victimRole==='player')rec({kind:'eat',target:'cell',id:e.victim,eater:e.eater,mass:e.mass});
   else rec({kind:'merge',id:e.victim,eater:e.eater,mass:e.mass});
  }
  h.detail({kind:'x.world',packet,cells:cells.flat(),units:[],multibox:false,unexplained:false});
  rec({kind:'world',mass:cells.reduce((s,c)=>s+c[1],0),cells:cells.length,dt:100,fed:false});
  await flush();
 }
 async function start(){if(life)rec({kind:'life.end',cause:'disconnect',mass:0});life++;cells=[[++inc,4000]];rec({kind:'life.start',joined:false});await world();}
 async function splitRaw(){h.detail({kind:'x.split',t:mono});const children=cells.map((c): [number, number]=>{const half=Math.floor(c[1]/2);c[1]-=half;return [++inc,half];});cells.push(...children);await world();}
 async function eatRaw(n: number){const c=cells[cells.length-1],before=c[1];c[1]+=n;await world([{victim:++inc,eater:c[0],victimRole:'player',eaterRole:'own',mass:n,eaterMass:before,ordinary:false}]);}
 async function mergeRaw(n: number){const removed=cells.splice(n),eater=cells[0],eats: EatDetail[]=removed.map(c=>({victim:c[0],eater:eater[0],victimRole:'own',eaterRole:'own',mass:c[1],eaterMass:eater[1],ordinary:false}));eater[1]+=removed.reduce((s,c)=>s+c[1],0);await world(eats);}
 await start();await splitRaw();await eatRaw(600);for(let i=0;i<30;i++)await world();
 await start();await splitRaw();await splitRaw();await eatRaw(600);for(let i=0;i<50;i++)await world();
 await start();for(let i=0;i<4;i++)await splitRaw();await eatRaw(2000);await mergeRaw(4);
 const detached=att.detach();await flush();await detached;
 const checkpoint=[...days.values()][0]?.group?.checkpoint?.data as Progress | undefined;
 eq('real adapter to ledger precision',checkpoint?.surgical,1);
 eq('real adapter to ledger double',checkpoint?.double,1);
 eq('real adapter to ledger chaos',checkpoint?.chaos,1);
 eq('real adapter to ledger sixteen',checkpoint?.sixteen,1);
 console.log('PRO GAMING (candidate 01-22): '+passed+' checks passed');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
