/* Isolated synthetic candidate checks. Run with node tests.js. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
(async()=>{
 const core=read('../../src/core/trophy-core.js');
 const sdk=new Function(core+'\nreturn DailyTrophies;')();
 const day=await sdk.loadDay('01-15',1,()=>new Function('DailyTrophies',read('day.js'))(sdk));
 let n=0;
 function eq(a,b){assert.equal(a,b);n++;}
 function driver(cp=null){
  const m=day.create(cp);let life=0,seq=0,at=0;
  function frame(extra={}){
   if(extra.spawnConfirmed)life++;
   at+=1000;const local='life'+life;
   return m.acceptMask({kind:'frame',version:1,stream:'stream',life:local,localLife:local,ownedLives:[local],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:false,world:{mass:100,count:1,intervalMs:1000},combat:[],splitInteractions:[],rank:{owner:local,rank:3,fresh:true,population:100,epoch:1},assistance:{complete:true,unassistedSinceSpawn:true},...extra});
  }
  function eat(i,child='own'){return {kind:'enemy',victim:'v'+i,victimOwner:'enemy'+i,eater:child,eaterOwner:'life'+life,mass:100};}
  function split(i){return {kind:'split',owner:'life'+life,action:'a'+i,children:['c'+i],beforeCount:1,beforeMass:1000};}
  return {m,frame,eat,split,p:()=>m.checkpoint().data};
 }
 let d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<179;i++)d.frame();eq(d.p().survival,179000);eq(d.p().rank,120000);eq(d.frame()&1,1);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<119;i++)d.frame();eq(d.p().rank,119000);eq(d.frame()&16,16);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<10;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,10);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<5;i++){d.frame({splitInteractions:[d.split(i)]});d.frame({combat:[d.eat(i,'c'+i)]});}eq(d.p().attacks,5);
 d=driver();d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});eq(d.p().mass,10000);
 d=driver();d.frame({spawnConfirmed:true,assistance:undefined,world:{mass:20000,count:1,intervalMs:0}});d.frame({world:{mass:20000,count:1,intervalMs:1000}});eq(d.p().mass,0);
 d=driver();d.frame({spawnConfirmed:true});d.frame({assistance:{complete:true,unassistedSinceSpawn:false}});d.frame({world:{mass:20000,count:1,intervalMs:1000}});eq(d.p().mass,100);d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});eq(d.p().mass,10000);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<6;i++)d.frame({combat:[d.eat(i)]});d.frame({spawnConfirmed:true});for(let i=0;i<6;i++)d.frame({combat:[d.eat(i)]});eq(d.p().cells,6);
 d=driver();d.frame({spawnConfirmed:true});d.frame({splitInteractions:[d.split(1)],combat:[d.eat(1,'c1')]});eq(d.p().attacks,0);d.frame({splitInteractions:[d.split(2)]});d.frame({combat:[d.eat(2,'other')]});eq(d.p().attacks,0);
 d=driver();d.frame({spawnConfirmed:true});d.frame({splitInteractions:[d.split(1)]});d.frame();d.frame({combat:[d.eat(1,'c1')]});eq(d.p().attacks,0);
 d=driver();d.frame({spawnConfirmed:true});d.frame({splitInteractions:[d.split(1)]});d.frame({continuity:false});d.frame({combat:[d.eat(1,'c1')]});eq(d.p().attacks,0);
 d=driver();d.frame({spawnConfirmed:true});for(let i=0;i<60;i++)d.frame();d.frame({rank:{owner:'life1',rank:3,fresh:false,population:100,epoch:2}});for(let i=0;i<60;i++)d.frame();eq(d.p().rank,60000);
 d=driver();d.frame({spawnConfirmed:true,ownedLives:['life1','other'],world:{mass:10000,count:1,intervalMs:0}});eq(d.p().mass,0);
 d=driver();d.frame({spawnConfirmed:true,world:{mass:10000,count:1,intervalMs:0}});const cp=d.m.checkpoint();d=driver(cp);eq(d.p().mass,10000);assert.throws(()=>day.create({...cp,data:{...cp.data,cells:11}}));n++;
 // Fractional monotonic intervals are valid; checkpoint counters remain integers.
 d=driver();d.frame({spawnConfirmed:true});d.frame({world:{mass:100,count:1,intervalMs:999.75}});d.frame({world:{mass:100,count:1,intervalMs:999.75}});eq(d.p().survival,1999);
 // A new stream cannot reopen the same disqualified life with another spawn flag.
 d=driver();d.frame({spawnConfirmed:true});d.frame({assistance:{complete:true,unassistedSinceSpawn:false}});d.frame({stream:'new-stream',life:'life1',localLife:'life1',ownedLives:['life1'],spawnConfirmed:true,world:{mass:20000,count:1,intervalMs:0}});eq(d.p().mass,100);
 d=driver();d.frame({spawnConfirmed:true});d.frame({assistance:{complete:false,unassistedSinceSpawn:true},world:{mass:20000,count:1,intervalMs:1000}});eq(d.p().mass,100);
 const adapter=new Function(core+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn LMTrophyAdapter;')();
 // Since contract 1.8.0 (#223 B1) the descriptor offers assistance.none; a handle without the collector's probe does not.
 eq(sdk.negotiate(day.requiredCapabilities,adapter.descriptor,'agario.ffa').ok,true);
 eq(sdk.negotiate(day.requiredCapabilities,adapter.createLegendModAdapter({session:'bare',mono:()=>0,status:()=>({scope:'u',mode:'agario.ffa',eligible:true,reason:''})}).adapter.descriptor,'agario.ffa').ok,false);
 console.log('January 15 candidate: '+n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
