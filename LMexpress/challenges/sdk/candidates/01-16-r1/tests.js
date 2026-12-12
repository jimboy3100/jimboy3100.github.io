'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
(async()=>{
 const {C,A}=new Function(read('../../src/core/trophy-core.js')+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};')();
 const day=await C.loadDay('01-16',1,async()=>new Function('DailyTrophies',read('day.js'))(C));
 const desc=JSON.parse(read('description.json'));
 let n=0;
 const eq=(actual,expected,label)=>{assert.equal(actual,expected,label);n++;};
 const eat=(id)=>({victim:id,eater:'own0',victimType:'virus',eaterType:'player',victimOwner:null,eaterOwner:'life',mass:100,eaterMass:1000});
 const delta=(id,type,x,r,mass,change='update')=>({id,type,x,y:0,r,mass,change,owner:null});
 const pop=(i)=>({kind:'virus',eaterOwner:'remote'+i,eater:'enemy'+i,virus:'remoteVirus'+i,beforeMass:3000,ordinaryNearby:true});
 const capture=(i,mass=900)=>({kind:'enemy',victimOwner:'remote'+i,eaterOwner:'life',victim:'enemy'+i,eater:'own0',mass});
 function driver(cp=null){
  const m=day.create(cp);let seq=0,at=0,stream=1,last=null,vid=0;
  function send({count=1,mass=1000,viruses=0,births=0,dt=1000,interval,sourceRevision=1,cellsMax=16,mode=':ffa',gap=false,eligible=true,continuity=true,units=1,missing=false,events=[],combat=[],interactions=[],cells=[],x=0,eats}={}){
   if(gap)stream++;at+=dt;
   const own=Array.from({length:count},(_,i)=>({id:'own'+i,mass:Math.floor(mass/count),x,y:0,r:Math.sqrt(mass/count*100)}));
   const observedEats=eats||Array.from({length:viruses},()=>eat('v'+(++vid)));
   last={kind:'frame',version:1,stream:'s'+stream,life:'life',localLife:'life',ownedLives:units===1?['life']:['life','unit'],seq:++seq,at,eligible,continuity,spawnConfirmed:seq===1,
     world:{mass,count,births,intervalMs:interval??(seq===1||gap?0:dt),cells:own.map(o=>({id:o.id,owner:'life',mass:o.mass}))},
     consumption:[...Array.from({length:viruses},()=>({kind:'eat',target:'virus',mass:100})),...events],combat,splitInteractions:interactions,
     observed:{source:{revision:sourceRevision,game:'agario',mode,protocol:'p1',cellsMax,features:['virus','split','merge'],border:null},units:[{life:'life',earning:true,state:'alive',input:true,cells:count,mass}],ownCells:own,cells,eats:observedEats,incomplete:missing?[{family:'observe.cell-deltas',reason:'missing'}]:[]}};
   return m.acceptMask(last);
  }
  return {m,send,p:()=>m.checkpoint().data,repeat:()=>m.acceptMask(last)};
 }
 eq(day.requiredCapabilities.map(x=>x.id).sort().join(','),desc.capabilities.join(','),'capabilities');
 eq(desc.trials.reduce((sum,t,i)=>sum+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'trophies');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'FFA capability negotiation');
 let d=driver();d.send({viruses:4});eq(d.p().hunter,4,'hunter');eq(d.repeat(),0,'duplicate sequence');eq(d.send({viruses:1})&1,1,'hunter complete');
 d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000});for(let i=0;i<19;i++)d.send({count:8,mass:1700});
 eq(d.p().survival,19000,'survival 19s');eq(d.send({count:8,mass:1700})&2,2,'survival exact floor');
 d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000});d.send({count:8,mass:1699});for(let i=0;i<20;i++)d.send({count:8,mass:2000});eq(d.p().survival,0,'mass floor');
 d=driver();d.send();d.send({count:8,births:7,mass:2000});for(let i=0;i<20;i++)d.send({count:8,mass:2000});eq(d.p().survival,0,'no virus');
 d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000,interactions:[{kind:'split',owner:'life',action:'a',children:['own1'],beforeMass:1000,beforeCount:1}]});for(let i=0;i<20;i++)d.send({count:8,mass:2000});eq(d.p().survival,0,'manual split');
 // local r ~316, enemy r=400. Virus centered between them. Distance 1800 -> 2600.
 function cover(d){d.send({cells:[delta('enemy','player',1800,400,1600),delta('virus','virus',900,100,100)]});return d.send({x:-800,cells:[delta('enemy','player',1800,400,1600)]});}
 d=driver();cover(d);eq(d.p().shield,1,'shield first');for(let i=0;i<5;i++)d.send();eq(cover(d)&4,4,'shield second');
 d=driver();d.send({cells:[delta('enemy','player',1800,400,1600),delta('virus','virus',900,100,100)]});d.send({x:-800,cells:[delta('enemy','player',1800,400,1600,'removed')]});eq(d.p().shield,0,'disappearance not escape');
 d=driver();d.send({cells:[delta('enemy','player',1800,400,1600),delta('virus','virus',900,100,100)]});d.send({x:-800,cells:[delta('enemy','player',1800,400,1600)],events:[{kind:'loss',by:'cell',mass:100}]});eq(d.p().shield,0,'loss breaks shield');
 d=driver();d.send({count:12,cellsMax:12,viruses:1});eq(d.p().capacity,0,'entry not subsequent');d.send({count:12,cellsMax:12,viruses:2});eq(d.p().capacity,2,'server profile');
 eq(d.send({count:12,cellsMax:12,viruses:1})&8,8,'capacity');
 d=driver();d.send({count:16});d.send({count:16,viruses:2});d.send({count:15});d.send({count:16,viruses:1,births:1});d.send({count:16,viruses:1});eq(d.p().capacity,2,'capacity interruption');
 d=driver();for(let i=0;i<3;i++){d.send({interactions:[pop(i)]});d.send({combat:[capture(i)]});}eq(d.p().master,1,'matched predator');
 d=driver();d.send({interactions:[pop(0)]});d.send({combat:[capture(1)]});eq(d.p().predator,0,'wrong owner');
 d=driver();d.send({interactions:[pop(0)]});for(let i=0;i<3;i++)d.send();d.send({combat:[capture(0)]});eq(d.p().predator,0,'expired opportunity');
 d=driver();for(let i=0;i<3;i++){d.send({interactions:[pop(i)]});d.send({combat:[capture(i,500)]});}eq(d.p().master,0,'mass threshold');const cp=d.m.checkpoint();d=driver(cp);d.send({interactions:[pop(3)]});d.send({combat:[capture(3,2500)]});eq(d.p().master,0,'restore cannot stitch master');
 d=driver();d.send({viruses:5,missing:true});eq(d.p().hunter,0,'missing evidence');
 d=driver();d.send({viruses:5,units:2});eq(d.p().hunter,0,'multibox');
 d=driver();d.send({viruses:5,mode:':experimental'});eq(d.p().hunter,0,'wrong mode');
 d=driver();d.send({viruses:5,eats:[eat('same'),eat('same')]});eq(d.p().hunter,0,'mismatch duplicate victims');
 d=driver();d.send();d.send({count:8,births:7,viruses:1,mass:2000});d.send({gap:true,count:8,mass:2000});for(let i=0;i<20;i++)d.send({count:8,mass:2000});eq(d.p().survival,0,'gap resets');
 // Drive raw observations through the actual SDK evidence builder and award runtime.
 const tasks=[],days=new Map(),awards=new Map(),clone=x=>JSON.parse(JSON.stringify(x));
 const store={async read(key){return {record:days.has(key)?clone(days.get(key)):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000;
 async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
 const platform={session:'test16',mono:()=>clock,wall:()=>Date.UTC(2027,0,16,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-16'?day:null,onAward(){},onChange(){}};
 const b=C.evidenceBuilder({version:1,descriptor:A.descriptor,session:'S16',mono:()=>clock,status:()=>({scope:'local',mode:A.mode,eligible:true,reason:''}),cellsMax:16,rankFreshMs:3000,splitMs:1000,popMs:500});
 const att=await C.create(platform).attach(b.adapter);await att.ready;await flush();
 let packet=0,inc=100;
 const head=(kind,rest={})=>({kind,t:clock,connection:1,epoch:1,life:1,packet,...rest});
 b.observe(head('life.start',{joined:false}));
 b.observe({kind:'source',game:'agario',protocol:'synthetic',mode:':ffa',cellsMax:16,features:['virus','split','merge'],border:null});
 function world({mass=3000,count=1,virus=0,enemyPop=0,captureEnemy=0,deltas=[],x=0,dt=1000}={}){
  clock+=dt;packet++;
  const eats=[],detail=[],own=[],positions=[];
  for(let i=0;i<count;i++){const m=Math.floor(mass/count)+(i===0?mass%count:0);own.push(i+1,m);positions.push(i+1,x,0,Math.sqrt(m*100),m);}
  for(let i=0;i<virus;i++){const id=++inc;b.observe(head('eat',{target:'virus',mass:100}));detail.push({kind:'eat.detail',packet,victim:id,eater:1,victimRole:'virus',eaterRole:'own',mass:100,eaterMass:mass,ordinary:true});eats.push(id,1,2,1,0,1,100,mass,500,0,x,0);}
  if(enemyPop){const id=++inc;detail.push({kind:'eat.detail',packet,victim:id,eater:enemyPop,victimRole:'virus',eaterRole:'player',mass:100,eaterMass:3000,ordinary:true});eats.push(id,enemyPop,2,1,0,0,100,3000,500,0,1800,0);}
  if(captureEnemy){b.observe(head('eat',{target:'cell',mass:900}));detail.push({kind:'eat.detail',packet,victim:captureEnemy,eater:1,victimRole:'player',eaterRole:'own',mass:900,eaterMass:mass,ordinary:false});eats.push(captureEnemy,1,1,1,0,1,900,mass,1800,0,x,0);}
  for(const record of detail)b.observe(record);
  b.observe({kind:'cells',packet,cells:own,units:[],remoteUnproven:false,unexplained:false});
  b.observe({kind:'units',packet,keys:[''],data:[1,1,count,mass]});
  b.observe({kind:'own.cells',packet,cells:positions});
  b.observe({kind:'cell.deltas',packet,deltas,overflow:false});
  b.observe({kind:'eats',packet,eats,overflow:false});
  b.observe(head('world',{mass,count,intervalMs:dt}));
 }
 world();await flush();
 for(let i=0;i<5;i++){world({mass:3000+(i+1)*100,virus:1});await flush();}
 // Independent opportunities and cover geometry precede fragmentation.
 for(let i=0;i<2;i++){
  const enemy=200+i*2,v=201+i*2;
  world({mass:3500,deltas:[enemy,1,1,0,3000,0,700,4900,v,1,2,0,1500,0,100,100]});await flush();
  world({mass:3500,x:-1500,deltas:[enemy,2,1,0,3000,0,700,4900]});await flush();
  for(let j=0;j<5;j++){world({mass:3500});await flush();}
 }
 for(let i=0;i<3;i++){world({mass:3500+i*900,enemyPop:300+i});await flush();world({mass:3500+(i+1)*900,captureEnemy:300+i});await flush();}
 world({mass:6300,count:8,virus:1});await flush();
 for(let i=0;i<20;i++){world({mass:6300,count:8});await flush();}
 world({mass:6400,count:16,virus:1});await flush();
 for(let i=0;i<3;i++){world({mass:6500+i*100,count:16,virus:1});await flush();}

 const diag=att.diagnostics();const det=att.detach();await flush();await det;
 const saved=[...days.values()][0]?.group?.checkpoint?.data;
 eq(saved?.hunter,5,'raw SDK hunter');
 eq(saved?.shield,2,'raw SDK shield');
 eq(saved?.master,1,'raw SDK predator');
 eq(saved?.survival,20000,'raw SDK survival');
 eq(saved?.capacity,3,'raw SDK capacity');
 eq([...awards.values()].map(a=>a.slot).sort().join(','),'1,2,3,4,5','raw SDK all slots awarded once');
 eq([...awards.values()].reduce((sum,a)=>sum+a.slot,0),15,'raw SDK total trophies');

 eq([...awards.values()].filter(a=>a.slot===1).length,1,'raw SDK awarded hunter once');
 eq(diag.counters.malformed,0,'raw SDK malformed');
 eq(diag.counters.faults,0,'raw SDK faults');

 console.log('January 16: '+n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
