'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{performance}=require('node:perf_hooks'),assert=require('node:assert/strict');const {activate}=require('../build/contracts/dispatch.js');
const raw=fs.readFileSync(path.join(__dirname,'benchmark.cjs'),'utf8'),make=vm.runInThisContext(raw.slice(raw.indexOf('function make('),raw.indexOf('function run('))+'\nmake');
let sink=0;const out=[];
for(const day of ['01','02','03']){const d=require(`../january-${day}-r1/build/day.js`).day;
 const f=make(day,false),m={kind:'frame',version:1,stream:'s',life:'A',seq:1,at:1,localLife:'A',ownedLives:f.ownedLives,eligible:true,continuity:true,spawnConfirmed:false};
 if(day==='01')Object.assign(m,{world:{mass:1000,count:1,births:0,cells:f.own},rank:{owner:'A',rank:11,fresh:true,population:10,epoch:0},combat:f.eats});
 if(day==='02')Object.assign(m,{world:{mass:1000,count:1},splitInteractions:f.events});
 if(day==='03')Object.assign(m,{cooperativeMotion:{events:f.events,alive:f.alive,donorLeaves:f.donorLeaves}});
 function run(n){const a=activate(d,d.requiredCapabilities),start=performance.now();for(let i=1;i<=n;i++){m.seq=i;m.at=i*40;sink^=a.accept(m)}const cost=(performance.now()-start)*1000/n;assert.ok(a.checkpoint());return cost;}
 run(100000);const costs=Array.from({length:5},()=>run(100000)).sort((a,b)=>a-b);out.push({day,frames:100000,runs:5,medianMicroseconds:costs[2],rangeMicroseconds:[costs[0],costs[4]]});}
console.log(JSON.stringify({node:process.version,sink,workload:'canonical idle frame dispatch including validation and projection; no game collector, renderer or storage',results:out},null,2));
