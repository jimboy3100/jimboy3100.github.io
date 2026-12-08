'use strict';
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {activate}=require('../build/contracts/dispatch.js');
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++},throws=fn=>{assert.throws(fn);checks++};
const defs=['01','02','03'].map(d=>require(`../january-${d}-r1/build/day.js`).day);
function frame(d,f){const life=f.life??f.localLife;const at=f.at??(f.events?.at(-1)?.hi??0);const h={kind:'frame',version:1,stream:f.segment??f.stream,life,seq:f.seq,at,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuity:f.continuity??f.continuous,spawnConfirmed:f.spawnConfirmed??false};
 if(d==='01')return {...h,world:{mass:f.own.reduce((a,c)=>a+c.mass,0),count:f.own.length,births:f.ownBirths,cells:f.own},rank:{owner:f.rankOwner,rank:f.rank,fresh:f.rankFresh,population:f.population,epoch:f.rankEpoch},combat:f.eats};
 if(d==='02')return {...h,world:{mass:f.ownMass,count:f.ownCount},splitInteractions:f.events};
 return {...h,cooperativeMotion:{events:f.events,alive:f.alive,donorLeaves:f.donorLeaves}};
}
// Pull fixture constructors from the original benchmark without running it. Fixtures are synthetic.
const raw=fs.readFileSync(path.join(__dirname,'benchmark.cjs'),'utf8');const make=vm.runInThisContext(raw.slice(raw.indexOf('function make('),raw.indexOf('function run('))+'\nmake');
for(const d of ['01','02','03']){const def=defs[Number(d)-1], C=require(`../january-${d}-r1/build/january${d}.js`)['January'+d];const offers=def.requiredCapabilities;const direct=new C(),unified=activate(def,offers);let last;
 for(let seq=1;seq<=100;seq++){const f=make(d,true);f.seq=seq;f.at=seq*1000;if(d==='03'){f.stream='s'+seq;f.events=f.events.map(e=>({...e,lo:e.lo+seq*1000,hi:e.hi+seq*1000}))}last=frame(d,f);eq(unified.accept(last),direct.acceptMask(f));eq(unified.checkpoint().data,direct.snapshot());}
 const cp=unified.checkpoint();eq(unified.accept(last),0);eq(unified.checkpoint(),cp);for(let i=1;i<=5;i++){const p=unified.progress(i);eq(p.every(x=>typeof x.label==='string'&&Number.isFinite(x.current)&&x.done===(x.current>=x.target)),true)}
 const resumed=activate(def,offers,cp);eq(resumed.checkpoint(),cp);throws(()=>activate(def,offers,{...cp,date:'12-31'}));throws(()=>activate(def,offers,{...cp,schema:2}));throws(()=>activate(def,offers,{...cp,data:{bogus:1}}));
 const lost=activate(def,offers);throws(()=>lost.accept({...last,localLife:'remote'}));eq(lost.accept(last),0);throws(()=>lost.checkpoint());
 const bad=activate(def,offers);const f={...last};delete f[d==='01'?'combat':d==='02'?'splitInteractions':'cooperativeMotion'];throws(()=>bad.accept(f));throws(()=>bad.checkpoint());
 const stopped=activate(def,offers);stopped.accept(last);stopped.stop();eq(stopped.accept({...last,seq:last.seq+1}),0);
 const gap=activate(def,offers);gap.accept(last);const p=gap.checkpoint();eq(gap.accept({...last,seq:last.seq+2,at:last.at+1000}),0);eq(gap.checkpoint(),p);
 const backwards=activate(def,offers);backwards.accept(last);throws(()=>backwards.accept({...last,seq:last.seq+1,at:last.at-1}));throws(()=>backwards.checkpoint());
 // Two deliberately different synthetic host transport shapes, same canonical evidence.
 const hostA=activate(def,offers),hostB=activate(def,offers);const jsonHost=JSON.stringify(last);const tupleHost=[last.kind,last.version,last.stream,last.life,last.seq,last.at,last.localLife,last.ownedLives,last.eligible,last.continuity,last.spawnConfirmed,last.world,last.rank,last.combat,last.splitInteractions,last.cooperativeMotion];
 const fromTuple=t=>({kind:t[0],version:t[1],stream:t[2],life:t[3],seq:t[4],at:t[5],localLife:t[6],ownedLives:t[7],eligible:t[8],continuity:t[9],spawnConfirmed:t[10],world:t[11],rank:t[12],combat:t[13],splitInteractions:t[14],cooperativeMotion:t[15]});eq(hostA.accept(JSON.parse(jsonHost)),hostB.accept(fromTuple(tupleHost)));eq(hostA.checkpoint(),hostB.checkpoint());
}
// Explicit settlement can credit only the same certified continuous combat segment.
const def=defs[0],c=activate(def,def.requiredCapabilities),f=make('01',true);f.seq=1;f.at=1000;f.spawnConfirmed=true;c.accept(frame('01',f));eq(c.checkpoint().data.combatMass,0);
const b={kind:'boundary',version:1,stream:f.segment,life:f.life,seq:2,at:1100,localLife:f.localLife,ownedLives:f.ownedLives,reason:'combat-settled',complete:true};c.accept(b);eq(c.checkpoint().data.combatMass,12800);const cp=c.checkpoint();eq(c.accept(b),0);eq(c.checkpoint(),cp);
const wrong=activate(def,def.requiredCapabilities);wrong.accept(frame('01',f));wrong.accept({...b,stream:'wrong'});eq(wrong.checkpoint().data.combatMass,0);
console.log(`${checks} canonical contract assertions passed`);
