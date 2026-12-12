'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
(async()=>{
 const {C,A}=new Function(read('../../src/core/trophy-core.js')+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};')();
 const day=await C.loadDay('01-18',1,async()=>new Function('DailyTrophies',read('day.js'))(C));
 const desc=JSON.parse(read('description.json'));
 let checks=0;
 const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
 const loss=(victim,mass,eater='attacker',owner='remote')=>({kind:'loss',victim,eater,victimOwner:'life',eaterOwner:owner,mass});
 const capture=(victim='attacker',owner='remote',mass=4000)=>({kind:'enemy',victim,eater:'b',victimOwner:owner,eaterOwner:'life',mass});
 function driver(cp=null){
  const m=day.create(cp);let seq=0,at=0,stream=1,last=null,prev=[['a',5900],['b',100]];
  function send({cells=prev,combat=[],consumption,rank=3,epoch=1,fresh=true,outside=false,listed=10,rankOwner='life',dt=1000,interval,sourceRevision=1,gap=false,skip=0,life='life',units=1,party=false,claims=0,missing=false,eligible=true,continuity=true,mode=':ffa',unitMass}={}){
   if(gap)stream++;seq+=skip+1;at+=dt;prev=cells;
   const own=cells.map(([id,mass])=>({id,mass,owner:life})),mass=own.reduce((n,x)=>n+x.mass,0),count=own.length;
   last={kind:'frame',version:1,stream:'s'+stream,life,localLife:life,ownedLives:units===1?[life]:[life,'unit'],seq,at,eligible,continuity,spawnConfirmed:seq===1,
     world:{mass,count,births:0,intervalMs:interval??(seq===1||gap?0:dt),cells:own},
     combat,consumption:consumption??combat.filter(e=>e.kind==='loss').map(e=>({kind:'loss',by:'cell',mass:e.mass})),
     rank:{rank,owner:rank===null?null:rankOwner,epoch,fresh,population:listed,listed,outside},
     observed:{source:{revision:sourceRevision,game:'agario',mode,protocol:'p1',cellsMax:16,features:['virus','split','merge'],border:null},units:[{life,earning:true,state:count?'alive':'dead',input:true,cells:count,mass:unitMass??mass}],party:{mode,token:party,relayClaims:claims,membership:claims?'claimed':'unknown'},incomplete:missing?[{family:'observe.units',reason:'missing'}]:[]}};
   return m.acceptMask(last);
  }
  return {m,send,p:()=>m.checkpoint().data,repeat:()=>m.acceptMask(last)};
 }
 const blank={phoenix:0,rebuild:0,return:0,revenge:0,king:0};
 const drop=(d,opts={})=>d.send({cells:[['b',100]],combat:[loss('a',5900)],...opts});
 const out=(d,opts={})=>d.send({rank:null,outside:true,epoch:2,...opts});
 const grow=(d,opts={})=>d.send({cells:[['b',6000]],rank:1,epoch:3,...opts});
 eq(day.requiredCapabilities.map(x=>x.id),desc.capabilities,'capability list');
 eq(day.requiredCapabilities.find(x=>x.id==='rank.fresh').minimumRevision,2,'rank revision');
 eq(desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'15 trophies');
 eq(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'FFA negotiation');
 eq(C.negotiate(day.requiredCapabilities,A.partyLocalDescriptor,A.partyLocalMode).ok,false,'Party refusal');
 let d=driver();d.send();drop(d);eq(d.p(),blank,'loss alone no award');out(d);eq(grow(d,{combat:[capture()] }),31,'all five winning paths');eq(d.p(),{phoenix:1,rebuild:1,return:1,revenge:1,king:1},'all durable flags');eq(d.repeat(),0,'duplicate sequence');
 let cp=d.m.checkpoint();d=driver(cp);eq(d.p(),cp.data,'completed progress restores');eq(d.m.progress(5)[0].done,true,'restored objective');
 assert.throws(()=>day.create({...cp,data:{...cp.data,king:2}}));checks++;
 assert.throws(()=>day.create({...cp,data:{...cp.data,extra:1}}));checks++;
 d=driver();d.send({cells:[['a',1800],['b',200]],rank:10});d.send({cells:[['b',200]],combat:[loss('a',1800)],rank:10});d.send({cells:[['b',1999]]});eq(d.p().phoenix,0,'90% one mass below recovery');d.send({cells:[['b',2000]]});eq(d.p().phoenix,1,'90% exact boundaries');eq(d.p().rebuild,0,'200 not below 200');
 d=driver();d.send({cells:[['a',1799],['b',201]]});d.send({cells:[['b',201]],combat:[loss('a',1799)]});d.send({cells:[['b',2000]]});eq(d.p().phoenix,0,'less than 90% loss');
 d=driver();d.send({cells:[['a',801],['b',199]]});d.send({cells:[['b',199]],combat:[loss('a',801)]});d.send({cells:[['b',4999]]});eq(d.p().rebuild,0,'4999 insufficient');d.send({cells:[['b',5000]]});eq(d.p().rebuild,1,'199 to 5000');
 d=driver();d.send({cells:[['b',100]]});grow(d);eq(d.p(),blank,'ordinary small spawn growth insufficient');
 d=driver();d.send();d.send({cells:[['b',100]]});grow(d);eq(d.p(),blank,'unattributed mass drop insufficient');
 d=driver();d.send();drop(d,{cells:[['b',4000]]});grow(d);eq(d.p().phoenix,0,'loss record without actual drop insufficient');
 d=driver();d.send({cells:[['a',1500],['c',1200],['b',300]]});d.send({cells:[['c',1200],['b',300]],combat:[loss('a',1500)]});for(let i=0;i<10;i++)d.send();d.send({cells:[['b',300]],combat:[loss('c',1200)]});d.send({cells:[['b',3000]]});eq(d.p().phoenix,0,'cannot combine losses outside 10 seconds');
 d=driver();d.send({cells:[['a',3000],['c',2900],['b',100]]});d.send({cells:[['c',2900],['b',100]],combat:[loss('a',3000)]});d.send({cells:[['b',100]],combat:[loss('c',2900)]});grow(d);eq(d.p().phoenix,1,'multiple committed hostile losses share baseline');
 d=driver();d.send();drop(d);out(d,{outside:false});grow(d);eq(d.p().return,0,'unknown rank is not outside');eq(d.p().king,0,'unknown rank is not outside for king');
 for(const bad of [{fresh:false},{listed:9},{epoch:1}]){
  d=driver();d.send();drop(d);out(d,bad);grow(d);eq(d.p().return,0,'invalid outside '+JSON.stringify(bad));eq(d.p().king,0,'invalid king outside '+JSON.stringify(bad));
 }
 d=driver();d.send({rank:8});drop(d,{rank:8});out(d);grow(d);eq(d.p().return,1,'top ten returns');eq(d.p().king,0,'king must start top five');
 d=driver();d.send({rank:3,rankOwner:'other'});drop(d);out(d);grow(d);eq(d.p().return,0,'prior rank must be owned');
 d=driver();d.send();drop(d);for(let i=0;i<31;i++)d.send();out(d);grow(d);eq(d.p().return,0,'outside window expired');
 d=driver();d.send();drop(d,{rank:null,outside:true,epoch:2});grow(d);eq(d.p().king,0,'same-commit outside alone is not proof');
 d=driver();d.send();drop(d);out(d);grow(d,{rank:5});eq(d.p().return,1,'Top 5 return');eq(d.p().king,0,'king requires first');d.send({rank:1,epoch:4});eq(d.p().king,1,'later first');
 d=driver();d.send();drop(d);grow(d,{combat:[capture('other')]});eq(d.p().revenge,0,'wrong attacker cell');
 d=driver();d.send();drop(d);grow(d,{combat:[capture('attacker','other')]});eq(d.p().revenge,0,'wrong owner');
 d=driver();d.send();drop(d);grow(d);eq(d.p().revenge,0,'mass alone not revenge');d.send({combat:[capture()]});eq(d.p().revenge,1,'capture after rebuilding');
 d=driver();d.send();drop(d);d.send({cells:[['b',4500]],combat:[capture()]});eq(d.p().revenge,0,'capture alone not revenge');grow(d);eq(d.p().revenge,1,'rebuild after capture');
 d=driver();d.send({cells:[['a',3000],['c',2900],['b',100]]});d.send({cells:[['b',100]],combat:[loss('a',3000),loss('c',2900,'other','remote2')]});grow(d,{combat:[capture()]});eq(d.p().revenge,0,'multiple attackers ambiguous');
 d=driver();d.send();drop(d);for(let i=0;i<181;i++)d.send();grow(d,{combat:[capture()]});eq(d.p().revenge,0,'revenge expires');
 for(const bad of [{gap:true},{skip:1},{missing:true},{eligible:false},{continuity:false},{units:2},{party:true},{claims:1},{mode:':experimental'},{sourceRevision:2},{unitMass:99},{life:'new'},{consumption:[{kind:'loss',by:'unknown',mass:5900}]},{consumption:[{kind:'eat',target:'ownUnit',mass:100}]}]){
  d=driver();d.send();drop(d);d.send({cells:[['b',100]],...bad});out(d);grow(d,{combat:[capture()]});eq(d.p(),blank,'breaks all attempts '+JSON.stringify(bad));
 }
 d=driver();d.send();drop(d);d.send({cells:[]});grow(d);eq(d.p(),blank,'death invalidates');
 d=driver();d.send();drop(d);d=driver(d.m.checkpoint());grow(d);eq(d.p(),blank,'reload cannot stitch attempts');
 d=driver();d.send();drop(d,{combat:[loss('notOwned',5900)]});grow(d);eq(d.p(),blank,'loss victim must be prior owned cell');
 d=driver();d.send();drop(d,{combat:[loss('a',5900,'attacker','life')]});grow(d);eq(d.p(),blank,'self-loss not hostile');
 d=driver();d.send();drop(d,{combat:[loss('a',2950),loss('a',2950)]});grow(d);eq(d.p(),blank,'duplicate victim not hostile');
 // Actual Legend Mod adapter and SDK award runtime with synthetic collector records.
 const tasks=[],days=new Map(),awards=new Map(),clone=x=>JSON.parse(JSON.stringify(x));
 const store={async read(key){return {record:days.has(key)?clone(days.get(key)):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
 let clock=1000,wall=Date.UTC(2027,1,18,12);
 async function flush(){for(let i=0;i<1000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
 const platform={session:'test18',mono:()=>clock,wall:()=>wall,categoryDate:date=>'01-'+date.slice(3),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-18'?day:null,onAward(){},onChange(){}};
 const h=A.createLegendModAdapter({session:'S18',mono:()=>clock,status:()=>({scope:'local',mode:A.mode,eligible:true,reason:''})});
 const att=await C.create(platform).attach(h.adapter);await att.ready;await flush();
 let packet=0;
 const rec=o=>h.record({t:clock,conn:1,epoch:1,life:1,packet:0,...o});
 rec({kind:'life.start',joined:true});
 async function world(cells,board,events=[]){
  clock+=1000;packet++;
  if(board!==undefined){rec({kind:'rank',rank:board,listed:10});h.flush();}
  const mass=cells.reduce((n,x)=>n+x[1],0),count=cells.length;
  for(const e of events){
   if(e.victimRole==='own')rec({kind:'loss',packet,by:'cell',mass:e.mass});else rec({kind:'eat',packet,target:'cell',mass:e.mass});
   h.detail({kind:'x.eat',packet,...e});
  }
  h.detail({kind:'x.source',game:'agario',protocol:'synthetic',mode:':ffa',cellsMax:16,features:['virus','split','merge'],border:null});
  h.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
  h.detail({kind:'x.world',packet,cells:cells.flat(),units:[],multibox:false,unexplained:false});
  h.detail({kind:'x.units',packet,keys:[''],data:[1,1,count,mass]});
  rec({kind:'world',packet,mass,cells:count,dt:1000,fed:false});await flush();
 }
 await world([[1,5900],[2,100]],3);
 await world([[2,100]],undefined,[{victim:1,eater:9,victimRole:'own',eaterRole:'player',mass:5900,eaterMass:7000,ordinary:false}]);
 await world([[2,100]],0);
 await world([[2,9000]],5);
 await world([[2,16000]],1,[{victim:9,eater:2,victimRole:'player',eaterRole:'own',mass:7000,eaterMass:9000,ordinary:false}]);
 const diag=att.diagnostics();const det=att.detach();await flush();await det;
 const saved=[...days.values()][0];
 eq(saved?.group?.checkpoint?.data,{phoenix:1,rebuild:1,return:1,revenge:1,king:1},'actual adapter durable counters');
 eq([...awards.values()].map(a=>a.slot).sort(),[1,2,3,4,5],'all slots exactly once');
 eq([...awards.values()].reduce((n,a)=>n+a.slot,0),15,'all 15 trophies');
 eq(saved?.date,'02-18','actual calendar date');
 eq(saved?.group?.checkpoint?.date,'01-18','stable monthly category');
 eq(diag.counters.malformed,0,'adapter malformed');eq(diag.counters.faults,0,'adapter faults');
 const second=await C.create(platform).attach(h.adapter);await second.ready;await flush();const det2=second.detach();await flush();await det2;eq(awards.size,5,'reload does not duplicate awards');
 wall=Date.UTC(2027,2,18,12);
 const third=await C.create(platform).attach(h.adapter);await third.ready;await flush();rec({kind:'life.start',joined:true});await world([[2,100]],0);const det3=third.detach();await flush();await det3;
 eq(awards.size,5,'next month no duplicate awards');
 eq([...days.values()].find(x=>x.date==='02-18')?.group?.checkpoint?.data,cp.data,'February unchanged');
 eq([...days.values()].find(x=>x.date==='03-18')?.group?.checkpoint?.data??blank,blank,'March starts fresh');
 console.log('Day 18: '+checks+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
