'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Art of Multibox (category 01-12 r4, #238 DC-C05: the running two-unit hold (slot 1) and mastery run (slot 5) are
 * shown after the durable rows, never stored; the checks marked C05, with the migration of a revision 3 checkpoint and its
 * refusal by revision 3; every rule check of revision 3 kept). Revision 3 (#223 dt-burst R-BURST: equal-time updates of a burst of queued updates keep the
 * two-unit hold and credit nothing, the credit is the smaller of interval and at difference; the checks marked R-BURST):
 * positive and negative fixtures for all five trials, then the actual adapter -> SDK -> ledger with synthetic observations.
 * Run from the repository root: node LMexpress/challenges/days/01-12/r4/tests.js */
import fs = require('node:fs'); import path = require('node:path'); import assert = require('node:assert/strict');
const read=(p: string): string=>fs.readFileSync(path.join(__dirname,p),'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly survival: number; readonly switches: number; readonly switchRoles: number; readonly recoveries: number; readonly recoveryLast: number; readonly growth: number; readonly legend: number };
interface FrameOptions {
    masses?: readonly number[]; focus?: number; action?: boolean; dt?: number; credit?: number; replace?: boolean; dead?: boolean; missing?: boolean; party?: boolean;
    skip?: boolean; eligible?: boolean; continuity?: boolean; wrong?: boolean; stale?: boolean; duplicate?: boolean; stream?: string; n?: number;
    consumption?: readonly TrophyConsumption[]; noConsumption?: boolean;
}
/* a unit the fixture edits before it sends the frame */
type Unit = { -readonly [K in keyof TrophyLocalUnit]: TrophyLocalUnit[K] };
interface Task { fn: () => void; ms: number; off: boolean }
const {sdk,A}=(new Function(read('../../../sdk/src/core/trophy-core.js')+'\n'+read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {sdk:DailyTrophies,A:LMTrophyAdapter};') as () => { sdk: TrophySdkGlobal; A: LmTrophyAdapterApi })();
let passes=0;
const eq=(name: string,a: unknown,b: unknown)=>{assert.deepEqual(a,b,name);passes++;};
/* node's assert.throws takes an undefined error argument as none; its typings have no overload for it */
const rejects=(name: string,fn: () => unknown)=>{assert.throws(fn,undefined as unknown as assert.AssertPredicate,name);passes++;};
(async()=>{
    const day=await sdk.loadDay('01-12',4,async()=>(new Function('DailyTrophies',read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const meta=JSON.parse(read('description.json')) as TrophyKitDescription;
    eq('metadata requirements',meta.capabilities,day.requiredCapabilities.map(x=>x.id));
    eq('15 trophies',meta.trials.reduce((n,t)=>n+t.trophies,0),15);
    eq('actual adapter negotiates FFA',sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true);
    eq('Experimental not offered',sdk.negotiate(day.requiredCapabilities,A.descriptor,'agario.experimental').ok,false);
    function driver(cp: TrophyGroupCheckpoint | null=null) {
        const m=day.create(cp);let seq=0,at=0;
        function frame({masses=[2000,2000],focus=0,action=false,dt=1000,credit=dt,replace=false,dead=false,
            missing=false,party=false,skip=false,eligible=true,continuity=true,wrong=false,stale=false,duplicate=false,stream='room',n=2,consumption=[],noConsumption=false}: FrameOptions={}) {
            const prev=at;at+=dt;seq+=skip?2:1;
            const units=Array.from({length:n},(_,i): Unit=>({life:i===1&&replace?'new2':'u'+i,earning:i===0,state:i===1&&dead?'dead':'alive',input:i===focus,cells:i===1&&dead?0:1,mass:masses[i]??2000}));
            if(duplicate)units[1].life=units[0].life;
            const input: TrophyInputIntent[]=action&&units[focus]?[{life:units[wrong?(focus+1)%n:focus].life,action:'split',t:stale?prev:at}]:[];
            return m.acceptMask({kind:'frame',version:1,stream,life:'u0',localLife:'u0',ownedLives:units.map(u=>u.life),seq,at,eligible,continuity,spawnConfirmed:seq===1,
                world:{mass:units[0].mass,count:1,intervalMs:credit},...(noConsumption?{}:{consumption}),
                observed:{units,inputs:input,incomplete:missing?[{family:'observe.units',reason:'missing'}]:[],party:{mode:':ffa',token:party,relayClaims:0,membership:'unknown'}}});
        }
        return {m,frame,p:()=>m.checkpoint().data as Progress};
    }
    let d=driver();d.frame();d.frame({action:true});d.frame({focus:1,action:true});for(let i=0;i<177;i++)d.frame({focus:1});
    eq('179 seconds insufficient',d.p().survival,0);d.frame({focus:1});eq('180 sec both active',d.p().survival,1);
    d=driver();d.frame();for(let i=0;i<181;i++)d.frame({action:i===0});eq('needs both roles active',d.p().survival,0);
    for(const bad of [{party:true},{missing:true},{continuity:false},{eligible:false},{replace:true},{dead:true},{n:1},{n:3},{noConsumption:true},{masses:[2000,999]},{credit:0},{dt:2000,credit:1000},{skip:true},{stream:'new-room'}]) {
        d=driver();d.frame();d.frame({action:true});d.frame({focus:1,action:true});for(let i=0;i<177;i++)d.frame({focus:1});
        d.frame({focus:1,...bad});d.frame({focus:1});eq('survival reset '+JSON.stringify(bad),d.p().survival,0);
    }
    d=driver();d.frame();for(let i=0;i<15;i++){const focus=(i+1)%2;d.frame({focus});d.frame({focus,action:true});}
    eq('15 observed turns',d.p().switches,15);eq('both roles',d.p().switchRoles,3);
    d=driver();d.frame();d.frame({focus:1,action:true});eq('same-frame action cannot prove after switch',d.p().switches,0);
    d.frame({focus:1,action:true});d.frame({focus:1,action:true});eq('one command per focus turn',d.p().switches,1);
    d=driver();d.frame();d.frame({focus:1});for(let i=0;i<4;i++)d.frame({focus:1});d.frame({focus:1,action:true});eq('5 second boundary',d.p().switches,1);
    d=driver();d.frame();d.frame({focus:1});for(let i=0;i<5;i++)d.frame({focus:1});d.frame({focus:1,action:true});eq('late turn refused',d.p().switches,0);
    d=driver();d.frame();d.frame({focus:1});d.frame({focus:1,wrong:true,action:true});d.frame({focus:1,stale:true,action:true});eq('wrong and stale inputs refused',d.p().switches,0);
    d=driver();d.frame({n:3});d.frame({n:3,focus:2});d.frame({n:3,focus:1});d.frame({n:3,focus:1,action:true});eq('extra unit is not a pair switch',d.p().switches,0);
    d=driver();d.frame();for(let i=0;i<10;i++){let focus=i%2;d.frame({focus});d.frame({focus,action:true});d.frame({focus,masses:focus?[2000,2500]:[2500,2000]});}
    eq('ten alternating recoveries',d.p().recoveries,10);
    d=driver();d.frame();d.frame({action:true});d.frame({masses:[2499,2000]});eq('499 is not 500',d.p().recoveries,0);
    d.frame({masses:[2500,2000]});eq('500 growth qualifies',d.p().recoveries,1);
    d.frame({action:true});d.frame({masses:[3000,2000]});eq('cannot repeat same role',d.p().recoveries,1);
    const cp=d.m.checkpoint();d=driver(cp);d.frame();eq('durable recovery count',d.p().recoveries,1);
    d.frame({action:true});d.frame({masses:[2500,2000]});eq('alternation survives checkpoint',d.p().recoveries,1);
    d.frame({focus:1,action:true});d.frame({focus:1,masses:[2000,2500]});eq('other role can recover',d.p().recoveries,2);
    d=driver();d.frame();d.frame({action:true});d.frame({focus:1,masses:[2500,2000]});eq('switch interrupts recovery',d.p().recoveries,0);
    d=driver();d.frame();d.frame({action:true});for(let i=0;i<9;i++)d.frame();d.frame({masses:[2500,2000]});eq('10 second recovery edge',d.p().recoveries,1);
    d=driver();d.frame();d.frame({action:true});for(let i=0;i<10;i++)d.frame();d.frame({masses:[2500,2000]});eq('late recovery refused',d.p().recoveries,0);
    d=driver();d.frame();for(let i=1;i<=10;i++)d.frame({masses:[2000+i*1000,2000+i*1000]});eq('ten nonoverlapping growth windows',d.p().growth,10);
    d=driver();d.frame();d.frame({masses:[3000,2000]});d.frame({masses:[3000,3000]});d.frame({masses:[3000,3000]});eq('one pair, no reuse',d.p().growth,1);
    d=driver();d.frame();d.frame({masses:[3000,2000]});for(let i=0;i<6;i++)d.frame({masses:[3000,2000]});d.frame({masses:[3000,3000]});eq('8 second edge',d.p().growth,1);
    d=driver();d.frame();d.frame({masses:[3000,2000]});for(let i=0;i<7;i++)d.frame({masses:[3000,2000]});d.frame({masses:[3000,3000]});eq('late second gain refused',d.p().growth,0);
    d=driver();d.frame();d.frame({masses:[3000,1000]});d.frame({masses:[2000,3000]});eq('shuffling mass not a paired gain',d.p().growth,0);
    d=driver();d.frame();d.frame({masses:[3000,2000]});d.frame({masses:[3000,3000],skip:true});eq('gap rejects paired gain',d.p().growth,0);
    d=driver();d.frame({masses:[15000,15000]});for(let i=0;i<20;i++){let focus=(i+1)%2;d.frame({focus,masses:[15000,15000]});d.frame({focus,action:true,masses:[15000,15000]});}eq('legend all conditions',d.p().legend,1);
    d=driver();d.frame({masses:[26000,4000]});for(let i=0;i<20;i++){let focus=(i+1)%2;d.frame({focus,masses:[26000,4000]});d.frame({focus,action:true,masses:[26000,4000]});}eq('minimum each required',d.p().legend,0);
    d=driver();d.frame({masses:[15000,15000]});for(let i=0;i<18;i++){let focus=(i+1)%2;d.frame({focus,masses:[15000,15000]});d.frame({focus,action:true,masses:[15000,15000]});}
    d.frame({n:1,masses:[15000]});d.frame({masses:[15000,15000]});for(let i=0;i<2;i++){let focus=(i+1)%2;d.frame({focus,masses:[15000,15000]});d.frame({focus,action:true,masses:[15000,15000]});}eq('death resets active turns',d.p().legend,0);
    // Mass taken from the other unit (B3-8): an eat of an own unit or a loss to it cancels the recovery and the growth window.
    const fed: TrophyConsumption[]=[{kind:'eat',target:'ownUnit',mass:500}],lost: TrophyConsumption[]=[{kind:'loss',by:'ownUnit',mass:500}];
    d=driver();d.frame();d.frame({action:true});d.frame({masses:[2500,2000],consumption:fed});eq('recovery from the other unit refused',d.p().recoveries,0);
    d=driver();d.frame();d.frame({focus:1,action:true});d.frame({focus:1,masses:[1500,2500],consumption:lost});eq('secondary eating the earning unit refused',d.p().recoveries,0);
    d=driver();d.frame();d.frame({action:true});d.frame({consumption:fed});d.frame({masses:[2500,2000]});eq('an exchange during the attempt cancels it',d.p().recoveries,0);
    d=driver();d.frame();d.frame({masses:[3000,2000]});d.frame({masses:[3000,3000],consumption:lost});eq('growth window with an exchange refused',d.p().growth,0);
    d=driver();d.frame();d.frame({masses:[3000,3000],consumption:fed});eq('growth cannot start on an exchange',d.p().growth,0);
    d=driver();d.frame();d.frame({action:true});d.frame({masses:[2500,2000],consumption:[{kind:'eat',target:'cell',mass:500}]});eq('an enemy cell still counts',d.p().recoveries,1);
    // R-BURST (revision 3): the collector's real stamps (see day.ts r3). Revision 2 ended the hold at each of these.
    const hold=()=>{const x=driver();x.frame();x.frame({action:true});x.frame({focus:1,action:true});for(let i=0;i<177;i++)x.frame({focus:1});return x;};
    d=hold();d.frame({focus:1,dt:0,credit:0.6});for(let i=0;i<4;i++)d.frame({focus:1,dt:0,credit:0});
    eq('R-BURST equal-time updates of a burst keep the hold and credit nothing',d.p().survival,0);d.frame({focus:1});eq('R-BURST ... which completes one second later',d.p().survival,1);
    d=hold();d.frame({focus:1,dt:500,credit:1000});eq('R-BURST the credit is the smaller of interval and at difference',d.p().survival,0);
    d.frame({focus:1,dt:500,credit:1000});eq('R-BURST ... 2 x 0.5 s complete it',d.p().survival,1);
    d=hold();d.frame({focus:1,dt:400,credit:400.6});d.frame({focus:1,dt:600});eq('R-BURST an interval longer than the at difference continues',d.p().survival,1);
    d=hold();d.frame({focus:1,credit:0});d.frame({focus:1});eq('R-BURST an interval of 0 with a positive at difference still ends the hold',d.p().survival,0);
    d=driver();d.frame();d.frame({focus:1});d.frame({focus:1,dt:0,credit:0});for(let i=0;i<3;i++)d.frame({focus:1});d.frame({focus:1,action:true});eq('R-BURST an equal-time update keeps the focus turn',d.p().switches,1);
    eq('R-BURST a revision 2 checkpoint is migrated as it is',day.create({...cp,revision:2}).checkpoint().data,cp.data);
    eq('slot 1 keeps Double Trouble (Day 13 slot 1 is Triple Threat, B3-3)',meta.trials[0].title,'Double Trouble');
    rejects('malformed checkpoint',()=>day.create({...cp,data:{...(cp.data as Progress),recoveries:11}}));
    d=driver();rejects('duplicate life rejected',()=>d.frame({duplicate:true}));
    // C05 (revision 4): the attempt running now after the durable rows (display only, never stored or a stage).
    const rows=(x: ReturnType<typeof driver>,s: TrophySlot)=>x.m.progress(s).map(r=>r.id+'='+r.current+'/'+r.target+(r.done?'!':'')+':'+r.unit);
    d=driver();d.frame();d.frame({action:true});d.frame({focus:1,action:true});for(let i=0;i<58;i++)d.frame({focus:1});
    eq('C05 slot 1 during a hold: the credited seconds and the units with a command',rows(d,1),['survival=0/1:count','hold-now=60/180:seconds','hold-units=2/2:count']);
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)',Object.keys(d.p()).sort(),['growth','legend','recoveries','recoveryLast','survival','switchRoles','switches']);
    d.frame({focus:1,masses:[2000,999]});eq('C05 slot 1: a mass dip restarts the hold',rows(d,1),['survival=0/1:count','hold-now=0/180:seconds','hold-units=0/2:count']);
    d=driver();d.frame();d.frame({action:true});for(let i=0;i<20;i++)d.frame();
    eq('C05 slot 1: one unit with a command',rows(d,1),['survival=0/1:count','hold-now=21/180:seconds','hold-units=1/2:count']);
    d.frame({skip:true});eq('C05 slot 1: a gap restarts the hold',rows(d,1),['survival=0/1:count','hold-now=0/180:seconds','hold-units=0/2:count']);
    d=driver();d.frame();d.frame({action:true});d.frame({focus:1,action:true});for(let i=0;i<178;i++)d.frame({focus:1});
    eq('C05 slot 1 completed: only its durable row',rows(d,1),['survival=1/1!:count']);
    const duo=[12000,4000];
    d=driver();d.frame({masses:duo});for(let i=0;i<7;i++){const focus=(i+1)%2;d.frame({focus,masses:duo});d.frame({focus,action:true,masses:duo});}
    eq('C05 slot 5 during a run: the fewer turns, the combined mass and the smaller unit',rows(d,5),['legend=0/1:count','legend-turns=3/10:count','legend-pair=16000/30000:mass','legend-small=4000/5000:mass']);
    d.frame({n:1,masses:[12000]});eq('C05 slot 5: the end of the pair restarts the run',rows(d,5),['legend=0/1:count','legend-turns=0/10:count','legend-pair=0/30000:mass','legend-small=0/5000:mass']);
    eq('C05 slots 2 to 4 show no attempt rows',[rows(d,2).length,rows(d,3).length,rows(d,4).length],[2,1,1]);
    d=driver();d.frame({masses:[15000,15000]});for(let i=0;i<20;i++){const focus=(i+1)%2;d.frame({focus,masses:[15000,15000]});d.frame({focus,action:true,masses:[15000,15000]});}
    eq('C05 slot 5 completed: only its durable row',rows(d,5),['legend=1/1!:count']);
    eq('C05 a revision 3 checkpoint is migrated as it is',day.create({...cp,revision:3}).checkpoint().data,cp.data);
    const r3day=await sdk.loadDay('01-12',3,async()=>(new Function('DailyTrophies',read('../r3/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    rejects('C05 revision 3 refuses a revision 4 checkpoint',()=>r3day.create(day.create(null).checkpoint()));
    // Actual adapter + SDK scheduler/ledger using synthetic source observations.
    const tasks: Task[]=[],days=new Map<string, TrophyDayRecord>(),awards=new Map<string, TrophyAward>(),awarded: TrophyAward[]=[];
    const clone=<T>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
    const store: TrophyLedgerStore={async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
    let clock=1000;
    async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('Scheduler did not settle');}
    const platform: TrophyPlatform={session:'test12',mono:()=>clock,wall:()=>Date.UTC(2027,1,12,12),categoryDate:date=>'01-'+date.slice(3),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-12'?day:null,onAward(a){awarded.push(a);},onChange(){}};
    const h=A.createLegendModAdapter({session:'S12',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
    const att=await sdk.create(platform).attach(h.adapter);await att.ready;await flush();
    let packet=0;
    const rec=(o: Partial<LmLiveEvidenceInputV2>)=>h.record({t:clock,conn:1,life:1,epoch:1,packet:0,...o} as LmLiveEvidenceInputV2);
    rec({kind:'life.start',joined:false});
    const other='u2.g1.l1';
    async function world(focus=0,action=false,masses=[2000,2000],dt=1000){
        const n=++packet;clock+=dt;
        if(action)h.detail({kind:'x.input',t:clock-1,action:'eject',unit:focus?other:'',x:0,y:0});
        h.detail({kind:'x.units',packet:n,keys:['',other],data:[1,focus?0:1,1,masses[0],1,focus?1:0,1,masses[1]]});
        h.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
        h.detail({kind:'x.world',packet:n,cells:[1,masses[0]],units:[other],multibox:true,unexplained:false});
        rec({kind:'world',packet:n,mass:masses[0],cells:1,dt,fed:false});await flush();
    }
    await world(0,false,[15000,15000]);
    for(let i=0;i<20;i++){let focus=(i+1)%2;await world(focus,false,[15000,15000]);await world(focus,true,[15000,15000]);}
    for(let i=0;i<140;i++)await world(0,false,[15000,15000]);
    for(let i=0;i<10;i++){let focus=i%2;await world(focus);await world(focus,true);await world(focus,false,focus?[2000,2500]:[2500,2000]);}
    // Clear any in-progress growth window, then ten independent gain windows.
    for(let i=0;i<10;i++)await world(0,false,[2000,2000]);
    for(let i=1;i<=10;i++)await world(0,false,[2000+i*1000,2000+i*1000]);
    const diag=att.diagnostics();const det=att.detach();await flush();await det;
    eq('actual adapter to ledger all five slots',[...awards.values()].map(a=>a.slot).sort((a,b)=>a-b),[1,2,3,4,5]);
    eq('actual ledger award total',[...awards.values()].reduce((sum,a)=>sum+a.slot,0),15);
    eq('February date keyed separately',[...awards.keys()].every(id=>id.includes('|2027|02-12|')),true);
    eq('no duplicate award notifications',awarded.length,5);
    eq('adapter malformed',diag.counters.malformed,0);
    eq('adapter evaluator faults',diag.counters.faults,0);
    console.log('Day 12: '+passes+' checks passed (all five slots through the actual adapter and ledger)');
})().catch(e=>{console.error(e);process.exitCode=1;});
