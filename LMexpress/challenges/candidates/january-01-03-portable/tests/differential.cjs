'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');let comparisons=0,frames=0;const failures=[];
function compare(a,b,label){comparisons++;try{assert.deepStrictEqual(a,b,label)}catch(e){failures.push(e.message);throw e}}
function outcome(fn){try{return {ok:true,value:fn()}}catch(e){return {ok:false,type:e.constructor.name}}}
function pair(day){const orig=require(`./baseline/${day}/january${day}.js`),next=require(`../january-${day}-r1/build/january${day}.js`),name='January'+day;
 class Twin extends next[name]{constructor(...args){super(...args);this.old=new orig[name](...args);compare(this.snapshot(),this.old.snapshot(),'initial')}
  accept(f){frames++;const a=outcome(()=>super.accept(f)),b=outcome(()=>this.old.accept(f));compare(a,b,day+' result');compare(this.snapshot(),this.old.snapshot(),day+' checkpoint');if(day==='01')compare(this.pendingCombat(),this.old.pendingCombat(),day+' combat');if(!a.ok)throw Error('rejected frame');return a.value}
 }
 // Internal reset calls must not reset the baseline twice. Compare only explicitly invoked public methods by wrapping external test calls separately.
 if(day==='01'||day==='02'){
  const reset=Twin.prototype.resetContinuity;Twin.prototype.resetContinuity=function(){return reset.call(this)};
 }
 // Day 1 public settlements are called internally by reset; cannot intercept there.
 // External calls on the proxy are mirrored, internal calls see the original target.
 function create(...args){const twin=new Twin(...args);return new Proxy(twin,{get(t,k){if(k==='closeCombatSegment'||k==='resetContinuity'){return (...a)=>{const x=outcome(()=>t[k](...a)),y=outcome(()=>t.old[k](...a));compare(x,y,day+' boundary');compare(t.snapshot(),t.old.snapshot(),day+' boundary checkpoint');if(!x.ok)throw Error('rejected boundary');return x.value}}const v=t[k];return typeof v==='function'?v.bind(t):v}})}
 const wrapped={...next,[name]:function(...args){return create(...args)}};
 for(const k of ['satisfied','restoreProgress','objectives'])wrapped[k]=(...args)=>{const x=outcome(()=>next[k](...args)),y=outcome(()=>orig[k](...args));compare(x,y,day+' '+k);if(!x.ok)throw Error('rejected');return x.value};
 return {orig,next,wrapped};
}
for(const day of ['01','02','03']){
 const {orig,next,wrapped}=pair(day);const test=path.join(root,`january-${day}-r1/tests/regression.cjs`);
 const req=require('node:module').createRequire(test);
 // Compile original suite in the current realm so deepStrictEqual sees identical prototypes.
 const run=vm.runInThisContext('(function(require,__dirname){'+fs.readFileSync(test,'utf8')+'\n})',{filename:test});
 run(s=>s===`../build/january${day}.js`?wrapped:req(s),path.dirname(test));
 // All mask predicates, including inconsistent but finite synthetic progress (legacy API parity).
 let rng=12345;const rnd=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/2**32};
 for(let i=0;i<10000;i++){const p=next.emptyProgress();for(const k of Object.keys(p))p[k]=Math.floor(rnd()*(/Ms$/.test(k)?9000000:/mass|peak|loss/i.test(k)?300000:100));const mask=orig.satisfied(p).reduce((a,s)=>a|(1<<(s-1)),0);compare(next.completionMask(p),mask,day+' mask parity');}
}
assert.equal(failures.length,0,failures.join('\n'));console.log(`${comparisons} differential comparisons across ${frames} regression-frame calls (including 30,000 mask comparisons)`);
