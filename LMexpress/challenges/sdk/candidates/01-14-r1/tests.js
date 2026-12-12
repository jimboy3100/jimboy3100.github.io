'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const {sdk,A}=new Function(read('../../src/core/trophy-core.js')+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {sdk:DailyTrophies,A:LMTrophyAdapter};')();
(async()=>{
 const day=await sdk.loadDay('01-14',1,()=>new Function('DailyTrophies',read('day.js'))(sdk));
 const meta=JSON.parse(read('description.json'));
 let checks=0;
 const eq=(name,a,b)=>{assert.deepEqual(a,b,name);checks++;};
 eq('metadata',day.requiredCapabilities.map(c=>c.id),meta.capabilities);
 eq('15 trophies',meta.trials.reduce((n,t)=>n+t.trophies,0),15);
 const negotiation=sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode);
 eq('adapter fails closed',negotiation.ok,false);
 eq('missing theme',negotiation.missing.some(x=>x.id==='theme.dyinglight.cycle'),true);
 function driver(cp=null){
  const m=day.create(cp);let seq=0,at=0,life=1,clock=239000,id=0;
  const eat=(victim='v'+(++id))=>({kind:'enemy',victim,eater:'own',mass:100,victimOwner:'enemy'+victim,eaterOwner:'life'+life});
  const loss=mass=>({kind:'loss',victim:'lost'+(++id),eater:'enemy',mass,victimOwner:'life'+life,eaterOwner:'enemyLife'});
  const frame=(opts={})=>{
   const {dt=1000,delta=dt,mass=2000,rank=10,combat=[],active=true,generation=1,credit=dt,party=false,units=1,eligible=true,continuity=true,spawn=false,missing=false}=opts;
   if(spawn)life++;
   at+=dt;clock+=delta;const l='life'+life;
   return m.acceptMask({kind:'frame',version:1,seq:++seq,stream:'s',life:l,localLife:l,ownedLives:units===1?[l]:[l,'other'],at,eligible,continuity,spawnConfirmed:spawn,
   world:{mass,count:1,intervalMs:credit},rank:{rank,owner:l,fresh:true,population:10,listed:10,epoch:1,outside:false},combat,consumption:[],
   observed:{incomplete:[],units:Array.from({length:units},(_,i)=>({life:i?'other':l,earning:!i,state:'alive',cells:1,mass})),party:{token:party,relayClaims:0,membership:'unknown',mode:':ffa'}},
   ...(missing?{}:{dyingLight:{active,generation,clockMs:clock}})});
  };
  const dusk=()=>frame({dt:1,delta:0,credit:0});
  const start=()=>{dusk();frame();};
  const run=(n,opts={})=>{for(let i=0;i<n;i++)frame(opts);};
  return {m,eat,loss,frame,start,run,p:()=>m.checkpoint().data};
 }
 let d=driver();d.start();d.run(59);eq('59 seconds insufficient',d.p().light,0);d.run(1);eq('60 seconds',d.p().light,1);
 d=driver();d.start();d.frame({combat:Array.from({length:5},()=>d.eat())});eq('five captures',d.p().hunter,1);d.run(298);eq('before dawn',d.p().dawn,0);d.run(1);eq('full night',d.p().dawn,1);eq('nightmare',d.p().nightmare,1);
 d=driver();d.start();const e=d.eat();for(let i=0;i<5;i++)d.frame({combat:[e]});eq('duplicate captures',d.p().hunter,0);
 d=driver();d.start();d.frame({mass:600,combat:[d.loss(1400)]});d.frame({mass:2000});eq('hostile recovery',d.p().recovery,1);
 d=driver();d.start();d.frame({mass:600});d.frame({mass:2000});eq('mass drop alone',d.p().recovery,0);
 for(const [name,opts] of Object.entries({disabled:{active:false},missing:{missing:true},changed:{generation:2},pause:{delta:0},gap:{dt:2000,credit:1000},uncredited:{credit:0},party:{party:true},multibox:{units:2},death:{spawn:true},ineligible:{eligible:false},continuity:{continuity:false}})){
  d=driver();d.start();d.run(59);d.frame(opts);d.run(240);eq(name+' breaks complete night',d.p().dawn,0);eq(name+' breaks nightfall',d.p().light,0);
 }
 d=driver();d.start();d.run(60);const cp=d.m.checkpoint();d=driver(cp);eq('completed trophy restored',d.p().light,1);eq('no partial state',Object.keys(cp.data).sort(),['dawn','hunter','light','nightmare','recovery']);
 d=driver();d.start();d.run(300,{rank:11});eq('no captures or top ten',d.p().nightmare,0);
 console.log('January 14: '+checks+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
