'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const {sdk,A}=new Function(read('../../src/core/trophy-core.js')+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {sdk:DailyTrophies,A:LMTrophyAdapter};')();
let passes=0;
const eq=(name,a,b)=>{assert.deepEqual(a,b,name);passes++;console.log('ok '+name);};
(async()=>{
 const day=await sdk.loadDay('01-13',1,()=>new Function('DailyTrophies',read('day.js'))(sdk));
 const meta=JSON.parse(read('description.json'));
 eq('metadata',meta.capabilities,day.requiredCapabilities.map(c=>c.id));
 eq('15 trophies',meta.trials.map(t=>t.trophies).reduce((a,b)=>a+b),15);
 eq('FFA negotiates',sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true);
 eq('Party refused',sdk.negotiate(day.requiredCapabilities,A.descriptor,'agario.party').ok,false);
 function driver(checkpoint=null){
  const m=day.create(checkpoint);let at=0,seq=0;
  const frame=({n=2,masses=Array(n).fill(4000),focus=0,action=false,dt=1000,credit=dt,party=false,missing=false,continuous=true,eligible=true,replace=-1,dead=-1,skip=0,wrong=false,stale=false,duplicate=false,omit=''}={})=>{
   const prev=at;at+=dt;seq+=skip+1;
   const units=masses.map((mass,i)=>({life:'life'+(i===replace?'new'+i:i),earning:i===0,state:i===dead?'dead':'alive',input:i===focus,cells:i===dead?0:1,mass}));
   if(duplicate)units[1].life=units[0].life;
   const local=units[0].life;
   const inputs=action?[{life:units[wrong?(focus+1)%n:focus].life,action:'split',t:stale?prev:at}]:[];
   return m.acceptMask({kind:'frame',version:1,stream:'stream',life:local,localLife:local,ownedLives:units.map(u=>u.life),seq,at,eligible,continuity:continuous,spawnConfirmed:seq===1,world:{mass:masses[0],count:1,intervalMs:credit},observed:{...(omit==='units'?{}:{units}),...(omit==='input'?{}:{inputs}),incomplete:missing?[{family:'observe.'+(omit||'input'),reason:'missing'}]:[],party:{mode:':ffa',token:party,relayClaims:0,membership:'unknown'}}});
  };
  return {m,frame,p:()=>m.checkpoint().data};
 }
 let d=driver();d.frame();for(let i=0;i<119;i++)d.frame();eq('119 seconds insufficient',d.p().double,0);d.frame();eq('120 seconds qualifies',d.p().double,1);
 for(const bad of [{party:true},{missing:true},{continuous:false},{eligible:false},{replace:1},{dead:1},{n:1},{masses:[4000,499]},{credit:0},{dt:2000,credit:1000},{skip:1}]){
  d=driver();d.frame();for(let i=0;i<119;i++)d.frame();d.frame(bad);d.frame();eq('hold interrupted '+JSON.stringify(bad),d.p().double,0);
 }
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
 assert.throws(()=>day.create({...cp,data:{...cp.data,six:2}}));passes++;
 d=driver();assert.throws(()=>d.frame({duplicate:true}));passes++;
 for(const omit of ['units','input']){
  d=driver();d.frame();d.frame({action:true});d.frame({focus:1,action:true,missing:true,omit});d.frame({focus:1,action:true});
  eq('reported missing '+omit+' resets the unfinished pair without fault',d.p().switches,0);
  d.frame({focus:0,action:true});d.frame({focus:1,action:true});eq('recovery after missing '+omit,d.p().switches,1);
 }
 // Test the emitted collector branch (same body used by famState). No actual server is required.
 const source=read('../../../core/live-game.js');
 const start=source.indexOf('        if (sps && (fam & F_UNITS)) {');
 const end=source.indexOf('        if (sps && (fam & F_INPUT)) {',start);
 assert.ok(start>=0&&end>start,'collector units branch');
 const observe=new Function('sps','txT','const F_UNITS=1,fam=1,W={multiboxPlayerEnabled:2},unitKeys=[],unitData=[],alive=true,cells=1,mass=4000,packet=1,UNIT_STATE=[0,3,3,3,3,2,1,4,2,2,4,0,0,0,4],out=[],unitKeyOf=s=>"u"+s.number,pushX=x=>out.push(x);'+source.slice(start,end)+'return out;');
 const unit={player:true,number:2,_lmUnitState:6,_lmOwnIdList:[12],playerMass:4000,_lmWorldAt:1000,_lmWorldApplyAt:1010};
 const tile={player:false,number:10,playerMass:999999};
 const snapshot=(u,t=2000)=>observe([u,tile],t);
 eq('fresh unit and spectator exclusion',snapshot(unit)[0].data,[1,0,1,4000,1,1,1,4000]);
 for(const [label,u] of [['stale',{...unit,_lmWorldAt:999}],['unavailable',{...unit,_lmWorldAt:undefined}],['unapplied',{...unit,_lmWorldApplyAt:999}],['future',{...unit,_lmWorldAt:2001,_lmWorldApplyAt:2001}]]){
  const r=snapshot(u);
  eq('collector rejects '+label+' world',[r[0].data.slice(4),r[1].family,r[1].reason],[[0,1,0,0],'units','unavailable']);
 }
 eq('collector recovery restores mass',snapshot({...unit,_lmWorldAt:2050,_lmWorldApplyAt:2060},2100)[0].data.slice(4),[1,1,1,4000]);
 // Synthetic records through the actual adapter, runtime and ledger.
 const tasks=[],days=new Map(),awards=new Map();
 const clone=x=>JSON.parse(JSON.stringify(x));
 const store={async read(key){return {record:days.has(key)?clone(days.get(key)):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000;
 async function flush(){
  for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}
  throw Error('Scheduler did not settle');
 }
 const platform={session:'test13',mono:()=>clock,wall:()=>Date.UTC(2027,0,13,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-13'?day:null,onAward(){},onChange(){}};
 const h=A.createLegendModAdapter({session:'S13',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
 const att=await sdk.create(platform).attach(h.adapter);await att.ready;await flush();
 let packet=0;
 const rec=o=>h.record({t:clock,conn:1,life:1,epoch:1,packet:0,...o});
 rec({kind:'life.start',joined:false});
 async function world(focus,action,unitCount=2,missing=false){
  const n=++packet;clock+=100;
  const keys=Array.from({length:unitCount},(_,i)=>i?'u'+(i+1)+'.g1.l1':'');
  if(action)h.detail({kind:'x.input',t:clock-1,action:'eject',unit:keys[focus],x:0,y:0});
  if(missing)h.detail({kind:'x.incomplete',packet:n,family:'units',reason:'unavailable'});
  else h.detail({kind:'x.units',packet:n,keys,data:keys.flatMap((_,i)=>[1,i===focus?1:0,1,4000])});
  h.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
  h.detail({kind:'x.world',packet:n,cells:[1,4000],units:keys.slice(1),multibox:true,unexplained:false});
  rec({kind:'world',packet:n,mass:4000,cells:1,dt:100,fed:false});await flush();
 }
 await world(0,false);
 for(let i=0;i<6;i++)await world(i%2,true);
 eq('adapter -> SDK -> slot two awarded before roster change',[...awards.values()].filter(a=>a.slot===2).length,1);
 await world(0,false,6);
 await world(1,true,6,true);
 await world(0,false,6);
 for(let i=0;i<18;i++)await world(i%6,true,6);
 eq('adapter -> SDK -> slot three awarded on six distinct lives',[...awards.values()].filter(a=>a.slot===3).length,1);
 for(let i=0;i<1210;i++)await world(i%6,i%12<6,6);
 eq('adapter -> SDK -> all five awards',[...awards.values()].map(a=>a.slot).sort((a,b)=>a-b),[1,2,3,4,5]);
 const diag=att.diagnostics();
 const det=att.detach();await flush();await det;
 eq('adapter -> SDK -> durable action pairs',[...days.values()][0]?.group?.checkpoint?.data?.switches,3);
 eq('adapter -> SDK -> slot two trophy',[...awards.values()].filter(a=>a.slot===2).length,1);
 eq('adapter malformed',diag.counters.malformed,0);
 eq('adapter evaluator faults',diag.counters.faults,0);
 console.log('January 13: '+passes+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});