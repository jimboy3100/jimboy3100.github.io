'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* Survive the Darkness (category 01-14 r5, #238 DC-C05: the night running now is shown after the durable rows, never stored; the checks marked C05), revision 4 (#223 dt-burst R-BURST: the update after a settled stall, its interval longer than its at difference by the stalled update's handling time, and equal-time updates of a burst of queued updates continue the night and credit nothing; the checks marked R-BURST), revision 3 (reachability R14-1: ejected mass eaten no longer ends the night and never counts toward its mass goals; R14-2: a settled stall no longer ends it): positive and negative fixtures for all five trials, the actual adapter's
 * observe.dyinglight family, the actual Dying Light director, then the real SDK runtime and ledger.
 * Run from the repository root: node LMexpress/challenges/days/01-14/r5/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* loadDay awaits its loader: a synchronous loader (its result undefined) loads the same, but loadScript is typed async */
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly light: number; readonly hunter: number; readonly deep: number; readonly dawn: number; readonly nightmare: number };
interface FrameOptions {
    dt?: number; delta?: number; mass?: number; rank?: number; fresh?: boolean; combat?: readonly TrophyCombatEat[]; consumption?: readonly TrophyConsumption[];
    active?: boolean; generation?: number; credit?: number; party?: boolean; units?: number; eligible?: boolean; continuity?: boolean; spawn?: boolean;
    missing?: boolean; newStream?: boolean;
}
interface Task { fn: () => void; ms: number; off: boolean }
/* the Dying Light director as its script registers it, and the window it reads (a fake: time and hooks only) */
interface DirectorPart { readonly name: string; start(activation: number): void; stop(): void; changed(): void }
type DirectorParts = { director: DirectorPart } & { [name: string]: DirectorPart };
type Listener = (value: unknown) => void;
interface Listeners { on(key: string, f: Listener): void; off(key: string, f: Listener): void }
/* #267: the director takes its listeners through lmUtil.scope (modules/utils/_namespace.js); this stand-in keeps the same steps and undoes them on dispose */
interface ScopeTarget { addEventListener(key: string, f: () => void, o?: unknown): void; removeEventListener(key: string): void }
interface FixtureScope { listen(t: ScopeTarget, k: string, f: () => void, o?: unknown): () => void; event(E: Listeners | undefined, k: string, f: Listener): () => void; hook(H: Listeners | undefined, k: string, f: Listener): () => void; dispose(): void }
interface DirectorWindow {
    performance: { now(): number };
    document: { hidden: boolean; addEventListener(key: string, f: () => void): void; removeEventListener(key: string): void };
    defaultmapsettings: { dyingLightCycle: boolean };
    LMEvents: Listeners; _lmHooks: Listeners; lmUtil: { scope(id: string): FixtureScope };
    LMDyingLight: { _lm: number; addPart(p: DirectorPart): void; intensity(): string; isEnabled(): boolean; replay(): null; replayScoped(): boolean };
    LMDyingLightDirector?: { trophyCycle(): TrophyDyingLightView };
    _lmReplayQuiet?: boolean;
    lmUtil?: unknown;
}
const {sdk,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {sdk:DailyTrophies,A:LMTrophyAdapter};') as () => { sdk: TrophySdkGlobal; A: LmTrophyAdapterApi })();
(async()=>{
 const day=await sdk.loadDay('01-14',5,()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => unknown)(__cov.proxy(sdk)) as Promise<unknown>);
 const meta=JSON.parse(read('description.json')) as TrophyKitDescription;
 let checks=0;
 const eq=(name: string,a: unknown,b: unknown)=>{assert.deepEqual(a,b,name);checks++;};
 eq('metadata',day.requiredCapabilities.map(c=>c.id),meta.capabilities);
 eq('15 trophies',meta.trials.reduce((n,t)=>n+t.trophies,0),15);
 const negotiation=sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode);
 eq('adapter negotiates theme',negotiation.ok,true);
 eq('party unsupported',sdk.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false);
 function driver(cp: TrophyGroupCheckpoint | null=null){
  const m=day.create(cp);let seq=0,at=0,life=1,clock=239000,id=0,stream=1;
  const eat=(victim='v'+(++id)): TrophyCombatEat=>({kind:'enemy',victim,eater:'own',mass:100,victimOwner:'enemy'+victim,eaterOwner:'life'+life});
  const loss=(mass: number): TrophyCombatEat=>({kind:'loss',victim:'lost'+(++id),eater:'enemy',mass,victimOwner:'life'+life,eaterOwner:'enemyLife'});
  const frame=(opts: FrameOptions={})=>{
   const {dt=1000,delta=dt,mass=2000,rank=10,fresh=true,combat=[],consumption=[],active=true,generation=1,credit=dt,party=false,units=1,eligible=true,continuity=true,spawn=false,missing=false,newStream=false}=opts;
   if(spawn)life++;if(newStream)stream++;
   at+=dt;clock+=delta;const l='life'+life;
   return m.acceptMask({kind:'frame',version:1,seq:++seq,stream:'s'+stream,life:l,localLife:l,ownedLives:units===1?[l]:[l,'other'],at,eligible,continuity,spawnConfirmed:spawn,
   world:{mass,count:1,intervalMs:credit},rank:fresh?{rank,owner:l,fresh:true,population:10,listed:10,epoch:1,outside:false}:{rank:null,owner:null,fresh:false,population:0,listed:0,epoch:2,outside:false},combat,consumption,
   observed:{incomplete:[],units:Array.from({length:units},(_,i)=>({life:i?'other':l,earning:!i,state:'alive',cells:1,mass}) as TrophyLocalUnit /* no input: the day reads none */),party:{token:party,relayClaims:0,membership:'unknown',mode:':ffa'},...(missing?{}:{dyingLight:{active,generation,clockMs:clock}})}});
  };
  const dusk=()=>frame({dt:1,delta:0,credit:0});
  const start=()=>{dusk();frame();};
  const run=(n: number,opts: FrameOptions={})=>{for(let i=0;i<n;i++)frame(opts);};
  const boundary=(reason: TrophyDayBoundary['reason'],extra: Partial<TrophyDayBoundary>={})=>{const l='life'+life;return m.acceptMask({kind:'boundary',version:1,seq:++seq,stream:'s'+stream,life:l,localLife:l,ownedLives:[l],at,reason,...extra});};
  /* R14-2: the accounting settles the stall complete, then the late update arrives on a new stream with no interval
   * (world.interval is 0 after a gap) and an unknown rank until the new stream's first board */
  const stall=(ms=600,complete=true,opts: FrameOptions={})=>{boundary('combat-settled',{complete});return frame({dt:ms,credit:0,newStream:true,fresh:false,...opts});};
  return {m,eat,loss,frame,start,run,boundary,stall,p:()=>m.checkpoint().data as Progress};
 }
 let d=driver();d.start();d.run(59);eq('59 seconds insufficient',d.p().light,0);d.run(1);eq('60 seconds',d.p().light,1);
 d=driver();d.start();d.frame({combat:Array.from({length:5},()=>d.eat())});eq('five captures',d.p().hunter,1);d.run(298);eq('before dawn',d.p().dawn,0);d.run(1);eq('full night',d.p().dawn,1);eq('nightmare',d.p().nightmare,1);
 d=driver();d.start();const e=d.eat();for(let i=0;i<5;i++)d.frame({combat:[e]});eq('duplicate captures',d.p().hunter,0);
 eq('slot 3 is Deep Night (no copy of Day 1 Against All Odds, no comeback: Day 26)',meta.trials[2].title,'Deep Night');
 // Deep Night: from the observed entry into deep night (8:00) to the observed dawn (9:00) at 1,500+ without hostile loss.
 d=driver();d.start();d.run(240,{mass:1500});eq('entered deep night, not yet dawn',d.p().deep,0);d.run(59,{mass:1500});eq('one second before dawn',d.p().deep,0);d.run(1,{mass:1500});eq('deep night at dawn',d.p().deep,1);
 d=driver();d.start();d.run(239,{mass:1499});d.run(61,{mass:2000});eq('entered deep night under 1,500',d.p().deep,0);
 d=driver();d.start();d.run(270,{mass:2000});d.frame({mass:1499});d.run(29,{mass:2000});eq('an update under 1,500 in deep night',d.p().deep,0);
 d=driver();d.start();d.run(270,{mass:2000});d.frame({mass:1800,combat:[d.loss(200)]});d.run(29,{mass:2000});eq('a hostile loss in deep night',d.p().deep,0);
 d=driver();d.start();d.run(100,{mass:2000});d.frame({mass:1800,combat:[d.loss(200)]});d.run(199,{mass:2000});eq('a loss before deep night does not count against it',d.p().deep,1);eq('but the full night still counts',d.p().dawn,1);
 d=driver();d.start();d.run(270,{mass:2000});d.frame({mass:2000,generation:2});d.run(29,{mass:2000});eq('a generation change ends deep night',d.p().deep,0);
 d=driver();d.start();d.run(270,{mass:2000});d.frame({mass:2000,spawn:true});d.run(29,{mass:2000});eq('a death ends deep night',d.p().deep,0);
 for(const [name,opts] of Object.entries({disabled:{active:false},missing:{missing:true},changed:{generation:2},pause:{delta:0},gap:{dt:2000,credit:1000},uncredited:{credit:0},party:{party:true},multibox:{units:2},death:{spawn:true},ineligible:{eligible:false},continuity:{continuity:false}})){
  d=driver();d.start();d.run(59);d.frame(opts);d.run(240);eq(name+' breaks complete night',d.p().dawn,0);eq(name+' breaks nightfall',d.p().light,0);
 }
 // SDK 1.11.1: an r2 checkpoint of the same date (players with progress before r3) is migrated as it is.
 {const old: TrophyGroupCheckpoint={version:1,date:'01-14',revision:2,schema:1,data:{light:1,hunter:0,deep:1,dawn:0,nightmare:0}};const md=day.create(old).checkpoint();eq('R14-2 r2 checkpoint migrated',[md.revision,(md.data as Progress).light,(md.data as Progress).deep,(md.data as Progress).dawn],[5,1,1,0]);
  eq('R14-2 r1 checkpoint migrated',(day.create({...old,revision:1}).checkpoint().data as Progress).light,1);eq('R-BURST r3 checkpoint migrated',day.create({...old,revision:3}).checkpoint().data,old.data);eq('C05 r4 checkpoint migrated as it is',day.create({...old,revision:4}).checkpoint().data,old.data);
  assert.throws(()=>day.create({...old,revision:6}));checks++;}
 d=driver();d.start();d.run(60);const cp=d.m.checkpoint();d=driver(cp);eq('completed trophy restored',d.p().light,1);eq('no partial state',Object.keys(cp.data as Progress).sort(),['dawn','deep','hunter','light','nightmare']);
 d=driver();d.start();d.run(300,{rank:11});eq('no captures or top ten',d.p().nightmare,0);
 // R14-1 (revision 2): ejected mass eaten in the night does not end it; it never counts toward the night's mass goals.
 const fed=(m: number): TrophyConsumption[]=>[{kind:'eat',target:'ejected',mass:m}];
 d=driver();d.start();d.run(30);d.frame({consumption:fed(50)});d.run(29);eq('R14-1 ejected mass does not end nightfall',d.p().light,1);
 d=driver();d.start();d.frame({combat:Array.from({length:5},()=>d.eat())});d.run(100);d.frame({consumption:fed(40)});d.run(198);eq('R14-1 ejected mass does not end the full night',d.p().dawn,1);eq('R14-1 nightmare at 2,000 without feeding',d.p().nightmare,1);
 d=driver();d.frame({dt:1,delta:0,credit:0,mass:1950});d.frame({mass:1950});d.frame({mass:1950,combat:Array.from({length:5},()=>d.eat())});d.frame({mass:2050,consumption:fed(100)});d.run(298,{mass:2050});eq('R14-1 full night with feeding',d.p().dawn,1);eq('R14-1 2,000 reached only with ejected mass: no nightmare',d.p().nightmare,0);
 d=driver();d.start();d.run(100,{mass:1550});d.frame({mass:1590,consumption:fed(100)});d.run(199,{mass:1590});eq('R14-1 deep night held only with ejected mass: no credit',d.p().deep,0);eq('R14-1 its full night counts',d.p().dawn,1);
 d=driver();d.start();d.run(100,{mass:1700});d.frame({mass:1800,consumption:fed(100)});d.run(199,{mass:1800});eq('R14-1 deep night above 1,500 without the ejected mass',d.p().deep,1);
 d=driver();d.start();d.run(59);d.frame({consumption:[{kind:'eat',target:'ownUnit',mass:400}]});d.run(240);eq('R14-1 own-unit feeding still ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(270,{mass:2000});d.frame({mass:2000,consumption:fed(50)});d.frame({mass:1500});d.run(28,{mass:1600});eq('R14-1 a dip under 1,500 without the ejected mass ends deep night',d.p().deep,0);
 // R14-2 (revision 3): a stall the accounting settled complete continues the night; the stalled time is never credited.
 d=driver();d.start();d.run(30);d.stall(600);d.run(29);eq('R14-2 a settled stall is not credited',d.p().light,0);d.run(1);eq('R14-2 a settled stall keeps nightfall',d.p().light,1);
 d=driver();d.start();d.frame({combat:[d.eat(),d.eat()]});d.stall(2500,true,{combat:[d.eat()]});d.run(10);d.stall(400);d.frame({combat:[d.eat(),d.eat()]});eq('R14-2 captures across settled stalls count for one night',d.p().hunter,1);
 d=driver();d.start();d.frame({combat:Array.from({length:5},()=>d.eat())});d.run(60);for(const ms of [300,900,1800,3800,600]){d.stall(ms);d.run(40);}eq('R14-2 five settled stalls (0.3-3.8 s) keep the full night',d.p().dawn,0);
 d.run(31);eq('R14-2 dawn follows the theme clock, stalls included: not yet',d.p().dawn,0);d.run(1);eq('R14-2 the full night across settled stalls',d.p().dawn,1);eq('R14-2 the nightmare run across settled stalls and rank waits',d.p().nightmare,1);
 d=driver();d.start();d.run(240,{mass:2000});d.stall(1200,true,{mass:2000});d.run(60,{mass:2000});eq('R14-2 deep night held across a settled stall',d.p().deep,1);
 d=driver();d.start();d.run(240,{mass:2000});d.stall(1200,true,{mass:1400});d.run(60,{mass:2000});eq('R14-2 under 1,500 after a stall ends deep night',d.p().deep,0);
 d=driver();d.start();d.run(59);d.stall(600,false);d.run(241);eq('R14-2 an incomplete settlement ends the night',d.p().dawn,0);eq('R14-2 an incomplete settlement ends nightfall',d.p().light,0);
 d=driver();d.start();d.run(59);d.boundary('combat-settled',{complete:true});d.frame({continuity:false,newStream:true,dt:300,credit:0});d.frame({dt:300});d.run(241);eq('R14-2 an incomplete update right after a settled stall ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.stall(600);d.frame({continuity:false});d.run(241);eq('R14-2 an incomplete update after a stall ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.boundary('gap');d.frame({dt:600,credit:0,newStream:true});d.run(241);eq('R14-2 a gap the accounting did not settle ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.stall(600,true,{consumption:[{kind:'eat',target:'ownUnit',mass:400}]});d.run(241);eq('R14-2 an unattributable update after a stall ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.stall(600,true,{generation:2});d.run(241,{generation:2});eq('R14-2 a generation change across a stall ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.stall(600,true,{delta:0});d.run(241);eq('R14-2 a theme clock that stood still across a stall (a pause) ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.stall(600,true,{spawn:true});d.run(241);eq('R14-2 a new life after a stall ends the night',d.p().dawn,0);
 d=driver();d.start();d.run(59);d.stall(600,true,{credit:600});d.run(241);eq('R14-2 a credited interval across a stall is no settled stall',d.p().dawn,0);
 // R-BURST (revision 4): the collector's real stamps (see day.ts r4). Revision 3 ended the night at each of these.
 d=driver();d.start();d.run(30);d.stall(600);d.frame({dt:400,delta:400,credit:400.6});for(let i=0;i<4;i++)d.frame({dt:0,delta:0,credit:0});d.run(29);
 eq('R-BURST the update after a settled stall (interval 0.6 ms longer than its at difference) and a burst after it keep nightfall, no stalled time credited',d.p().light,0);
 d.run(1);eq('R-BURST ... which completes with 0.4 s of the update after the stall',d.p().light,1);
 d=driver();d.start();d.run(59);d.frame({dt:0,delta:1,credit:0});for(let i=0;i<4;i++)d.frame({dt:0,delta:0,credit:0});eq('R-BURST equal-time updates without a stall keep nightfall and credit nothing',d.p().light,0);d.run(1);eq('R-BURST ... which completes one second later',d.p().light,1);
 d=driver();d.start();d.run(59);d.frame({dt:500,delta:500,credit:1000});eq('R-BURST the credit is the smaller of interval, at difference and theme clock',d.p().light,0);d.frame({dt:500,delta:500,credit:1000});eq('R-BURST ... 2 x 0.5 s complete nightfall',d.p().light,1);
 d=driver();d.start();d.run(59);d.frame({credit:0});d.run(240);eq('R-BURST an interval of 0 with a positive at difference still ends the night',d.p().dawn,0);
 // C05 (revision 5): the night running now after the durable rows (display only, never stored or a stage).
 const rows=(x: ReturnType<typeof driver>,s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit);
 d=driver();d.frame({dt:1,delta:0,credit:0,mass:1500});d.frame({mass:1500});d.run(30,{mass:1800});d.frame({mass:1900,combat:[d.eat(),d.eat()]});
 eq('C05 slot 1 in the night: the credited night time',rows(d,1),['light=0/1:count','light-night=31/60:seconds']);
 eq('C05 slot 2 in the night: the captures of this night',rows(d,2),['hunter=0/1:count','hunter-night=2/5:count']);
 eq('C05 slot 3 before deep night: nothing held',rows(d,3),['deep=0/1:count','deep-held=0/60:seconds']);
 eq('C05 slot 4 in the night: the night on the theme clock',rows(d,4),['dawn=0/1:count','dawn-night=31/300:seconds']);
 eq('C05 slot 5 in the night: the night, the peak mass and the captures',rows(d,5),['nightmare=0/1:count','nightmare-night=31/300:seconds','nightmare-peak=1900/2000:mass','nightmare-captures=2/5:count']);
 eq('C05 the attempt rows are never stored (checkpoint keys unchanged)',Object.keys(d.p()).sort(),['dawn','deep','hunter','light','nightmare']);
 d.stall(600);eq('C05 a settled stall keeps the night, its time not credited',rows(d,1),['light=0/1:count','light-night=31/60:seconds']);
 d.frame({continuity:false});
 eq('C05 a break ends the night: slot 1 restarted',rows(d,1),['light=0/1:count','light-night=0/60:seconds']);
 eq('C05 ... slot 2 restarted',rows(d,2),['hunter=0/1:count','hunter-night=0/5:count']);
 eq('C05 ... slot 4 restarted',rows(d,4),['dawn=0/1:count','dawn-night=0/300:seconds']);
 eq('C05 ... slot 5 restarted',rows(d,5),['nightmare=0/1:count','nightmare-night=0/300:seconds','nightmare-peak=0/2000:mass','nightmare-captures=0/5:count']);
 d.run(10);d.frame({combat:[d.eat()]});
 eq('C05 a night without an observed nightfall shows no nightfall time (the rule credits none)',rows(d,1),['light=0/1:count','light-night=0/60:seconds']);
 eq('C05 ... nor a full night',rows(d,5),['nightmare=0/1:count','nightmare-night=0/300:seconds','nightmare-peak=0/2000:mass','nightmare-captures=0/5:count']);
 eq('C05 ... but its captures count for Zombie Hunter',rows(d,2),['hunter=0/1:count','hunter-night=1/5:count']);
 d=driver();d.start();d.run(250,{mass:2000});eq('C05 slot 3 in deep night: the deep night held',rows(d,3),['deep=0/1:count','deep-held=10/60:seconds']);
 d.frame({mass:1499});eq('C05 an update under 1,500 ends the deep night hold',rows(d,3),['deep=0/1:count','deep-held=0/60:seconds']);
 eq('C05 ... the full night goes on',rows(d,4),['dawn=0/1:count','dawn-night=251/300:seconds']);
 d=driver();d.start();d.run(60);eq('C05 a completed slot shows only its durable row',rows(d,1),['light=1/1!:count']);
 d=driver();d.start();d.frame({combat:[d.eat()]});d.run(298);eq('C05 captures one second before dawn',rows(d,2),['hunter=0/1:count','hunter-night=1/5:count']);
 d.run(1);eq('C05 at dawn the night ends: its captures restart',rows(d,2),['hunter=0/1:count','hunter-night=0/5:count']);
 {const r4day=await sdk.loadDay('01-14',4,()=>(new Function('DailyTrophies',read('../r4/day.js')) as (C: TrophySdkGlobal) => unknown)(sdk) as Promise<unknown>);
  assert.throws(()=>r4day.create(day.create(null).checkpoint()));checks++;}

 // The actual Legend Mod adapter must carry the new family only while it is requested.
 let now=1000, packet=0;
 const raw: TrophyEvidenceMessage[]=[], h=A.createLegendModAdapter({session:'theme14',mono:()=>now,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
 const caps=['lifecycle','observe.dyinglight','world.mass'].map(id=>({id,minimumRevision:1}));
 const subscription=h.adapter.subscribe({contractMajor:1,contractMinor:6,capabilities:caps,generation:'g'},{publish:m=>raw.push(m)});
 eq('demand bit (observe.dyinglight is family bit 10, contract 1.6.0)',h.plan().families,1025);
 const rr=(o: Partial<LmLiveEvidenceInputV2>)=>h.record({t:now,conn:1,life:1,epoch:1,packet:0,...o} as LmLiveEvidenceInputV2);
 rr({kind:'life.start',joined:false});
 const observation=(v: TrophyDyingLightView)=>h.detail({kind:'x.dyinglight',packet,...v});
 function world(values: readonly TrophyDyingLightView[]){
  now+=40;packet++;
  for(const v of values)observation(v);
  rr({kind:'world',packet,mass:2000,cells:1,dt:40,fed:false});
  return (raw.filter(m=>m.kind==='transaction'&&m.source==='world').at(-1) as TrophyTransactionMessage).observed;
 }
 const valid={active:true,generation:1,clockMs:240000};
 eq('actual adapter carries theme',world([valid])!.dyingLight,valid);
 const absent=world([])!;
 eq('missing packet cannot reuse stale theme',absent.dyingLight,undefined);
 eq('missing family',absent.incomplete,[{family:'observe.dyinglight',reason:'missing'}]);
 eq('malformed theme gap',world([{...valid,clockMs:NaN}])!.incomplete,[{family:'observe.dyinglight',reason:'missing'}]);
 eq('duplicate theme gap',world([valid,valid])!.incomplete,[{family:'observe.dyinglight',reason:'missing'}]);
 eq('disabled theme carried explicitly',world([{active:false,generation:2,clockMs:0}])!.dyingLight,{active:false,generation:2,clockMs:0});
 subscription.close();
 const noDemand=h.adapter.subscribe({contractMajor:1,contractMinor:6,capabilities:caps.filter(c=>c.id!=='observe.dyinglight'),generation:'g2'},{publish:m=>raw.push(m)});
 eq('theme not requested by other days',h.wants('dyinglight'),false);
 eq('no theme in ordinary world transaction',world([]),undefined);
 noDemand.close();
 // Actual director code, with fake time and event hooks. No render, audio or network timers.
 const script=read('../../../../utils/dyinglight.js');
 const marker=script.indexOf('var W = window, DLw = W.LMDyingLight;');
 assert.ok(marker>=0);
 const parts={} as DirectorParts /* filled by the script's addPart */,events=new Map<string, Set<Listener>>(),hooks=new Map<string, Set<Listener>>(),vis=new Map<string, () => void>();
 let time=0,intensity='immersive',enabled=true;
 const listeners=(m: Map<string, Set<Listener>>): Listeners=>({on(k,f){const a=m.get(k)||new Set();a.add(f);m.set(k,a);},off(k,f){m.get(k)?.delete(f);}});
 const dispatch=(m: Map<string, Set<Listener>>,k: string,v: unknown)=>{for(const f of m.get(k)||[])f(v);};
 const scopeOf=(): FixtureScope=>{const undo: Array<() => void>=[];const keep=(u: () => void): () => void=>{undo.push(u);return u;};return {listen(t,k,f,o){t.addEventListener(k,f,o);return keep(()=>t.removeEventListener(k));},event(E,k,f){if(!E)return ()=>{};E.on(k,f);return keep(()=>E.off(k,f));},hook(H,k,f){if(!H)return ()=>{};H.on(k,f);return keep(()=>H.off(k,f));},dispose(){while(undo.length)undo.pop()!();}};};
 const W: DirectorWindow={performance:{now:()=>time},document:{hidden:false,addEventListener(k,f){vis.set(k,f);},removeEventListener(k){vis.delete(k);}},defaultmapsettings:{dyingLightCycle:true},LMEvents:listeners(events),_lmHooks:listeners(hooks),lmUtil:{scope:()=>scopeOf()},
 LMDyingLight:{_lm:1,addPart(p){parts[p.name]=p;},intensity:()=>intensity,isEnabled:()=>enabled,replay:()=>null,replayScoped:()=>false}};
 (new Function('window','setTimeout','clearTimeout',read('../../../../modules/utils/_namespace.js')) as (window: DirectorWindow, setTimeout: () => number, clearTimeout: () => void) => void)(W,()=>1,()=>{});
 (new Function('window','setTimeout','clearTimeout',script.slice(script.lastIndexOf('(function () {',marker))) as (window: DirectorWindow, setTimeout: () => number, clearTimeout: () => void) => void)(W,()=>1,()=>{});
 const director=parts.director;
 director.start(1);
 const snap=()=>W.LMDyingLightDirector!.trophyCycle();
 eq('director active',snap().active,true);time=240000;
 eq('director shares exact clock',snap().clockMs,240000);
 let gen=snap().generation;
 dispatch(hooks,'settingApplied',{key:'dyingLightVolume',same:false});
 eq('volume independent',snap().generation,gen);
 W.defaultmapsettings.dyingLightCycle=false;dispatch(hooks,'settingApplied',{key:'dyingLightCycle',same:false});
 eq('fixed scene ineligible',snap().active,false);
 W.defaultmapsettings.dyingLightCycle=true;dispatch(hooks,'settingApplied',{key:'dyingLightCycle',same:false});
 eq('cycle toggle invalidates',snap().generation>gen,true);
 gen=snap().generation;intensity='competitive';director.changed();
 eq('competitive static night ineligible',snap().active,false);
 intensity='nightmare';director.changed();
 eq('preset change invalidates',snap().generation>gen,true);
 gen=snap().generation;W.document.hidden=true;vis.get('visibilitychange')!();
 eq('hidden tab ineligible',snap().active,false);time+=5000;
 W.document.hidden=false;vis.get('visibilitychange')!();
 eq('hidden interval breaks generation',snap().generation>gen,true);
 eq('hidden interval not credited',snap().clockMs,240000);
 W._lmReplayQuiet=true;eq('replay ineligible',snap().active,false);W._lmReplayQuiet=false;
 enabled=false;eq('theme disabled ineligible',snap().active,false);enabled=true;
 gen=snap().generation;director.stop();eq('stopped director ineligible',snap().active,false);
 director.start(2);eq('new activation invalidates',snap().generation>gen,true);eq('new activation starts clock',snap().clockMs,0);
 director.stop();eq('hook cleanup',hooks.get('settingApplied')?.size||0,0);

 // The real SDK runtime, adapter and in-memory ledger: all five trophies exactly once.
 const tasks: Task[]=[], days=new Map<string, TrophyDayRecord>(), awards=new Map<string, TrophyAward>();
 let clock=1000;
 const clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
 const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 async function flush(){
  for(let i=0;i<4000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.filter(x=>!x.off&&x.ms===0)[0];if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}
  throw Error('SDK scheduler did not settle');
 }
 const platform: TrophyPlatform={session:'jan14',mono:()=>clock,wall:()=>Date.UTC(2027,0,14,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-14'?day:null,onAward(){},onChange(){}};
 const adapter=A.createLegendModAdapter({session:'s14',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
 const att=await sdk.create(platform).attach(adapter.adapter);await att.ready;await flush();
 let pk=0,enemy=10000;
 const rec=(o: Partial<LmLiveEvidenceInputV2>)=>adapter.record({t:clock,conn:1,life:1,epoch:1,packet:0,...o} as LmLiveEvidenceInputV2);
 rec({kind:'life.start',joined:false});
 function commit(themeClock: number,own: readonly (readonly [number, number])[],lossMass=0,eats=0,stall=0){
  clock+=1000+stall;const packet=++pk,mass=own.reduce((n,x)=>n+x[1],0);
  rec({kind:'rank',rank:10,listed:10});
  if(lossMass){const eater=++enemy;rec({kind:'loss',packet,by:'cell',id:1001,eater,mass:lossMass} as Partial<LmLiveEvidenceInputV2> /* an extra eater field, which the loss record does not read */);adapter.detail({kind:'x.eat',packet,victim:1001,eater,victimRole:'own',eaterRole:'player',mass:lossMass,eaterMass:5000,ordinary:false});}
  for(let i=0;i<eats;i++){const victim=++enemy;rec({kind:'eat',packet,target:'cell',id:victim,eater:1000,mass:100});adapter.detail({kind:'x.eat',packet,victim,eater:1000,victimRole:'player',eaterRole:'own',mass:100,eaterMass:mass,ordinary:false});}
  adapter.detail({kind:'x.units',packet,keys:[''],data:[1,1,own.length,mass]});
  adapter.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
  adapter.detail({kind:'x.world',packet,cells:own.flat(),units:[],multibox:false,unexplained:false});
  adapter.detail({kind:'x.dyinglight',packet,active:true,generation:1,clockMs:themeClock+stall});
  /* R14-2: the collector's stall gap (an update more than 250 ms late) comes before the late update, as live-game.ts sends it */
  if(stall)rec({kind:'gap',reason:'stall'});
  rec({kind:'world',packet,mass,cells:own.length,dt:stall?0:1000,fed:false});
 }
 commit(239000,[[1000,600],[1001,1400]]);await flush();
 commit(240000,[[1000,600],[1001,1400]]);await flush();
 commit(241000,[[1000,600],[1001,1400]]);await flush();
 commit(242000,[[1000,2000]],0,5);await flush();
 /* R14-2: four settled stalls of 0.6-2.4 s in the night (the theme clock runs on through them) */
 let late=0;
 for(let t=243000;t<=540000;t+=1000){const s=t%60000===30000?600*(1+(t/60000|0)%4):0;commit(t+late,[[1000,2000]],0,0,s);late+=s;if(t%10000===0)await flush();}
 await flush();
 const diag=att.diagnostics();
 const det=att.detach();await flush();await det;
 eq('settled stalls seen by the actual runtime',diag.counters.gaps>=4,true);
 eq('actual adapter runtime all five trophies (settled stalls in the night, R14-2)',[...awards.values()].map(a=>a.slot).sort(),[1,2,3,4,5]);
 eq('durable trophy total',[...awards.values()].reduce((n,a)=>n+a.slot,0),15);
 eq('actual runtime no malformed evidence',diag.counters.malformed,0);
 eq('actual runtime no evaluator faults',diag.counters.faults,0);

 console.log('Day 14 r5: '+checks+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
