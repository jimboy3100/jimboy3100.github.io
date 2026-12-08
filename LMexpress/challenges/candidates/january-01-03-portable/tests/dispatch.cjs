'use strict';
const assert=require('node:assert/strict');const {activate}=require('../build/contracts/dispatch.js');const {validOwnership}=require('../build/contracts/ownership.js');let n=0;function eq(a,b){assert.deepEqual(a,b);n++}function throws(fn){assert.throws(fn);n++}
const defs=['01','02','03'].map(d=>require(`../january-${d}-r1/build/day.js`).day);
for(const def of defs){const caps=def.requiredCapabilities;let created=0,accepted=0,stopped=0,last;
 const fake={...def,create:()=>{created++;return {acceptMask:f=>{accepted++;last=f;return 21},checkpoint:()=>({x:1}),progress:()=>[],resetContinuity:()=>stopped++}}};
 for(const c of caps) throws(()=>activate(fake,caps.filter(x=>x!==c)));eq(created,0);
 const d=activate(fake,caps);eq(created,1);for(const family of [...caps.map(c=>c.id),'unrelated'])eq(d.wants(family),caps.some(c=>c.id===family));
 const full=Object.freeze({events:Object.freeze([{kind:'interference'}])});eq(d.accept(full),21);eq(last===full,true);eq(accepted,1);eq(d.checkpoint(),{x:1});eq(d.progress(1),[]);d.stop();d.stop();eq(stopped,1);eq(d.accept(full),0);eq(d.wants('ownership'),false);eq(accepted,1);throws(()=>d.checkpoint());
}
const fake={version:1,date:'07-21',revision:1,schema:1,requiredCapabilities:[{id:'future.feature',revision:2}],create:()=>({acceptMask:()=>32,checkpoint:()=>({}),progress:()=>[],resetContinuity(){}})};
throws(()=>activate(fake,[{id:'future.feature',revision:1}]));throws(()=>activate(fake,[{id:'future.feature',revision:2},{id:'future.feature',revision:2}]));const bad=activate(fake,[{id:'future.feature',revision:2}]);throws(()=>bad.accept({}));eq(bad.accept({}),0);throws(()=>bad.checkpoint());
const fault=activate({...fake,create:()=>({acceptMask:()=>{throw Error('fault')},resetContinuity(){}})},[{id:'future.feature',revision:2}]);throws(()=>fault.accept({}));eq(fault.accept({}),0);
for(let size=1;size<=64;size++){const ownedLives=Array.from({length:size},(_,i)=>'own'+i);eq(validOwnership({localLife:'own0',ownedLives}),true);eq(validOwnership({localLife:'missing',ownedLives}),false);if(size>1){ownedLives[size-1]='own0';eq(validOwnership({localLife:'own0',ownedLives}),false)}}
eq(validOwnership({localLife:'a',ownedLives:['a',,]}),false);eq(validOwnership({localLife:'a',ownedLives:Array.from({length:65},(_,i)=>i?'x'+i:'a')}),false);
console.log(`${n} dispatcher and ownership assertions passed`);
