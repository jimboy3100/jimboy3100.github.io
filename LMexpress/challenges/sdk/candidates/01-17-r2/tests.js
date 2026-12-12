'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
async function run(C,A,code,desc,eq,throws){
 const day=await C.loadDay('01-17',2,async()=>new Function('DailyTrophies',code)(C));
 let checks=0;
 const check=(actual,expected,label)=>{eq(actual,expected,label);checks++;};
 function driver(cp=null){
  const m=day.create(cp);let seq=0,at=0,stream=1,last=null;
  function send({mass=4000,count=1,loss=0,unknown=false,ownLoss=false,rank=null,outside=false,listed=10,fresh=true,dt=1000,gap=false,mode=':ffa',party=false,units=1,revision=1,missing=false}={}){
   if(gap)stream++;at+=dt;
   const cells=Array.from({length:count},(_,i)=>({id:'c'+i,owner:'life',mass:Math.floor(mass/count)+(i===0?mass%count:0)}));
   last={kind:'frame',version:1,stream:'s'+stream,life:'life',localLife:'life',ownedLives:units===1?['life']:['life','unit'],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:seq===1,
     world:{mass,count,intervalMs:seq===1||gap?0:Math.min(dt,1000),cells},
     rank:{owner:rank!==null?'life':null,rank,fresh,population:20,epoch:seq,listed,outside},
     consumption:loss?[{kind:'loss',by:unknown?'unknown':ownLoss?'ownUnit':'cell',mass:loss}]:[],
     combat:loss?[{kind:unknown?'unknown-loss':'loss',victim:'lost',eater:'enemy',victimOwner:'life',eaterOwner:unknown?null:ownLoss?'unit':'remote',mass:loss}]:[],
     observed:{source:{revision,game:'agario',mode,protocol:'p1',cellsMax:16,features:[],border:null},units:[{life:'life',earning:true,state:'alive',input:true,cells:count,mass}],party:{mode,token:party,relayClaims:0,membership:'unknown'},incomplete:missing?[{family:'observe.units',reason:'missing'}]:[]}};
   return m.acceptMask(last);
  }
  return {m,send,p:()=>m.checkpoint().data,repeat:()=>m.acceptMask(last)};
 }
 check(day.requiredCapabilities.map(x=>x.id).join(','),desc.capabilities.join(','),'capabilities');
 check(C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true,'official FFA negotiation');
 check(desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15,'five slots, 15 trophies');
 let d=driver();d.send({rank:8,count:2});d.send({mass:1200,loss:2800,outside:true});
 check(d.p().survive,0,'loss alone');d.send({mass:3199});check(d.p().rebuild,1999,'rebuild near miss');d.send({mass:3200});check(d.p().rebuild,2000,'exact rebuild');
 d.send({mass:3999,rank:5});check(d.p().leaderboard,0,'rank without full recovery');d.send({mass:4000,rank:5});check(d.p().survive,1,'exact recovery');check(d.p().leaderboard,1,'rank comeback with null outside owner');
 d.send({mass:4999});check(d.p().stronger,0,'stronger near miss');d.send({mass:5000});check(d.p().stronger,1,'stronger exact');
 check(d.repeat(),0,'duplicate frame');check(d.p().repeat,1,'no duplicate comeback');
 d.send({mass:2500,loss:2500});d.send({mass:5000});d.send({mass:2500,loss:2500});check(d.send({mass:5000}),31,'all five slots');
 d=driver();d.send();d.send({mass:1000});d.send();check(d.p().survive,0,'mass decrease alone');
 d=driver();d.send();d.send({mass:1000,loss:1000});d.send();check(d.p().survive,0,'insufficient hostile mass');
 d=driver();d.send();d.send({mass:3000,loss:3000});d.send();check(d.p().survive,0,'insufficient actual decrease');
 d=driver();d.send();d.send({mass:2000,loss:2000});d.send();check(d.p().survive,1,'exact 50% loss');check(d.p().stronger,0,'50% is not 70%');
 d=driver();d.send();d.send({mass:2000,loss:2000});d.send({mass:1200,loss:800});d.send({mass:5000});check(d.p().stronger,1,'multi-commit loss');
 for(const bad of [{gap:true},{party:true},{units:2},{mode:':experimental'},{revision:2},{missing:true},{dt:5000}]){
  d=driver();d.send();d.send({mass:1000,loss:3000});d.send(bad);d.send();check(d.p().survive,0,'break '+JSON.stringify(bad));
 }
 for(const bad of [{unknown:true},{ownLoss:true}]){
  d=driver();d.send();d.send({mass:1000,loss:3000,...bad});d.send();check(d.p().survive,0,'ambiguous/local loss');
 }
 d=driver();d.send();d.send({mass:3000,loss:1000});for(let i=0;i<11;i++)d.send({mass:3000});d.send({mass:2000,loss:1000});d.send();check(d.p().survive,0,'expired loss window');
 d=driver();d.send({rank:8});d.send({mass:1000,loss:3000,outside:true,fresh:false});d.send({rank:5});check(d.p().leaderboard,0,'stale outside');
 d=driver();d.send({rank:8});d.send({mass:1000,loss:3000,outside:true,listed:5});d.send({rank:5});check(d.p().leaderboard,0,'short board');
 d=driver();d.send({rank:8,fresh:false});d.send({mass:1000,loss:3000,outside:true});d.send({rank:5});check(d.p().leaderboard,0,'stale initial rank');
 d=driver();d.send({rank:8});d.send({mass:1000,loss:3000});d.send({mass:4000});d.send({outside:true});d.send({rank:5});check(d.p().leaderboard,0,'late outside after recovery');
 d=driver();d.send();d.send({mass:1000,loss:3000});d=driver(d.m.checkpoint());d.send();check(d.p().survive,0,'reload does not restore attempt');
 d=driver();d.send();d.send({mass:2000,loss:2000});d.send();d.send({gap:true});d.send({mass:2000,loss:2000});d.send();check(d.p().repeat,1,'cross-life episodes cannot stitch');
 throws(()=>day.create({...d.m.checkpoint(),data:{...d.p(),repeat:4}}));checks++;
 return checks;
}

const {C,A}=new Function(read('../../src/core/trophy-core.js')+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};')();
run(C,A,read('day.js'),JSON.parse(read('description.json')),assert.equal,assert.throws).then(n=>console.log('Day 17 comeback: '+n+' checks passed')).catch(e=>{console.error(e);process.exitCode=1;});
