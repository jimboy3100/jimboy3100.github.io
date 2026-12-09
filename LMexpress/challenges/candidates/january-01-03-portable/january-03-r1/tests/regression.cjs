'use strict';
const assert=require('node:assert/strict');
const {January03,emptyProgress,restoreProgress,satisfied,objectives}=require('../build/january03.js');
let checks=0;
function eq(a,b){assert.deepEqual(a,b);checks++}
function throws(f){assert.throws(f);checks++}
let seq=0;
function fixture({initial=1000,enemy=3000,killMass=enemy,finish=650,uncertainty=0,response=170,fragment=120,donation=300,transfers=15,stream='s',base=0}={}){
 const t=(n)=>({lo:base+n,hi:base+n});
 const events=[{kind:'begin',...t(0),attacker:'A',donor:'B',enemyOwner:'E',target:'enemy',root:'r',initialMass:initial,targetMass:enemy}];
 let leaves=['r'];
 for(let depth=0;depth<4;depth++){
  const next=[];
  for(const p of leaves){const children=[p+'0',p+'1'];events.push({kind:'donor-split',owner:'B',...t(depth*fragment/3),parent:p,children});next.push(...children)}
  leaves=next;
 }
 events.push({kind:'jump',owner:'A',...t(response),action:'jump',cell:'attacking-child',totalBefore:initial,cellMass:initial/2});
 for(let i=0;i<transfers;i++)events.push({kind:'transfer',victimOwner:'B',eaterOwner:'A',...t(Math.max(response,fragment)+1+i),victim:leaves[i],eater:'attacking-child',action:'jump',mass:donation,inJump:true});
 events.push({kind:'kill',eaterOwner:'A',lo:base+finish,hi:base+finish+uncertainty,victim:'enemy',owner:'E',eater:'attacking-child',action:'jump',mass:killMass,eaterMass:initial/2+transfers*donation,inJump:true});
 events.sort((a,b)=>a.lo-b.lo);
 return {localLife:'A',ownedLives:['A'],stream,seq:++seq,eligible:true,continuous:true,events,alive:['A','B'],donorLeaves:leaves.slice(transfers)};
}
const run=(opts={},edit=f=>f)=>{seq=0;const ev=new January03();ev.accept(edit(fixture(opts)));return ev.snapshot()};
const yes=(opts={},edit)=>eq(run(opts,edit).total,1);
const no=(opts={},edit)=>eq(run(opts,edit).total,0);
const kind=(f,k)=>f.events.find(e=>e.kind===k);
const change=(k,props)=>f=>{Object.assign(kind(f,k),props);return f};
yes();eq(run().fast,1);eq(run().clean,1);eq(run().triple,1);eq(run().giant,0);eq(run().huge,0);
yes({enemy:2000});no({enemy:1999});no({enemy:1000,initial:1000});no({enemy:2000,initial:2000,donation:400});yes({enemy:2000,initial:1999});
no({killMass:1999});no({initial:2500,enemy:3000,killMass:2500});no({donation:100});
yes({finish:750});eq(run({finish:750}).fast,1);eq(run({finish:751}).fast,0);yes({finish:1000});no({finish:1001});eq(run({finish:749,uncertainty:2}).fast,0);no({finish:999,uncertainty:2});
yes({response:300});no({response:301});yes({fragment:350,response:280,finish:800});no({fragment:351,response:280,finish:800});
no({transfers:16});no({transfers:1,donation:5000});yes({transfers:2,donation:2000});
no({},change('kill',{eater:'other'}));no({},change('kill',{action:'second'}));no({},change('kill',{inJump:false}));no({},change('kill',{owner:'another'}));no({},change('kill',{victim:'newEnemy'}));no({},change('kill',{eaterMass:9999}));no({},change('transfer',{eater:'other'}));no({},change('transfer',{action:'second'}));no({},change('transfer',{inJump:false}));no({},change('transfer',{victim:'food'}));no({},change('jump',{totalBefore:1500}));throws(()=>run({},change('begin',{enemyOwner:'B'})));
no({},f=>({...f,alive:['A']}));no({},f=>({...f,alive:['B']}));no({},f=>({...f,donorLeaves:['fake']}));no({},f=>({...f,eligible:false}));no({},f=>({...f,continuous:false}));
no({},f=>{f.events=f.events.filter(e=>e.kind!=='jump');return f});no({},f=>{f.events=f.events.filter(e=>e.kind!=='donor-split');return f});
no({},f=>{f.events.splice(-1,0,{kind:'interference',lo:600,hi:600});return f});no({},f=>{f.events.push({kind:'interference',lo:651,hi:651});return f});
no({},f=>{f.events.splice(-1,0,{...kind(f,'jump'),lo:500,hi:500,action:'other',cell:'another-child'});return f});
no({},f=>{const i=f.events.findIndex(e=>e.kind==='transfer');f.events.splice(i,0,{...f.events[i]});return f});
no({},f=>{const i=f.events.findIndex(e=>e.kind==='donor-split');f.events.splice(i,1);return f});
no({},f=>{const e=kind(f,'donor-split');e.children=['enemy','new'];return f});
throws(()=>run({},change('kill',{mass:NaN})));throws(()=>run({},change('kill',{hi:-1})));throws(()=>run({},f=>({...f,alive:['A','A']})));
// Independently supplied local-life identity: spectator, donor, and third-party attacks are not ours.
no({},f=>({...f,localLife:'C'}));
no({},f=>({...f,localLife:'B'}));
no({},f=>({...f,localLife:'E'}));
no({},change('jump',{owner:'C'}));
no({},change('transfer',{eaterOwner:'C'}));
no({},change('kill',{eaterOwner:'C'}));
no({},f=>{for(const e of f.events){if(e.kind==='begin')e.attacker='C';if(e.kind==='jump')e.owner='C';if(e.kind==='transfer'||e.kind==='kill')e.eaterOwner='C'}f.alive=['C','B','A'];return f});
throws(()=>run({},f=>{delete f.localLife;return f}));
throws(()=>run({},f=>{delete kind(f,'jump').owner;return f}));
throws(()=>run({},f=>{delete kind(f,'transfer').eaterOwner;return f}));
throws(()=>run({},f=>{delete kind(f,'kill').eaterOwner;return f}));
no({},change('donor-split',{owner:'C'}));throws(()=>run({},change('donor-split',{owner:undefined})));no({},change('transfer',{victimOwner:'C'}));throws(()=>run({},change('transfer',{victimOwner:undefined})));no({},f=>({...f,ownedLives:['A','E']}));no({},f=>({...f,ownedLives:['A','A']}));no({},f=>({...f,ownedLives:[]}));no({},f=>({...f,ownedLives:undefined}));yes({},f=>({...f,ownedLives:['A','B']}));
// Multi-packet, same life; no progress until the commit containing the kill.
function splitFrames(){seq=0;const f=fixture();const i=f.events.findIndex(e=>e.kind==='transfer');const head={...f,events:f.events.slice(0,i),donorLeaves:Array.from({length:16},(_,n)=>'r'+n.toString(2).padStart(4,'0'))};const tail={...f,seq:2,events:f.events.slice(i)};return [head,tail]}
{
 const [head,tail]=splitFrames(),e=new January03();e.accept(head);eq(e.snapshot().total,0);e.accept(tail);eq(e.snapshot().total,1);e.accept(tail);eq(e.snapshot().total,1);e.accept(head);eq(e.snapshot().total,1);
}
for(const patch of [{seq:3},{stream:'new'},{localLife:'C'},{continuous:false},{eligible:false}]){const [h,t]=splitFrames(),e=new January03();e.accept(h);e.accept({...t,...patch});eq(e.snapshot().total,0)}
{
 const [h,t]=splitFrames(),e=new January03();e.accept(h);const restored=new January03(e.snapshot());restored.accept(t);eq(restored.snapshot().total,0);
}
// All five thresholds and cumulative progress across connection/life changes.
seq=0;let e=new January03();for(let i=0;i<60;i++){let f=fixture({stream:'life'+i,base:i*2000,enemy:10000,initial:2000,donation:800});e.accept(f);if(i===8)eq(satisfied(e.snapshot()),[]);if(i===9)eq(satisfied(e.snapshot()),[1,3]);if(i===14)eq(satisfied(e.snapshot()),[1,2,3]);if(i===24)eq(satisfied(e.snapshot()),[1,2,3,4]);if(i===29)e=new January03(e.snapshot())}
eq(satisfied(e.snapshot()),[1,2,3,4,5]);eq(e.snapshot(),{total:60,fast:60,giant:60,clean:60,triple:60,huge:60});for(let i=1;i<=5;i++)eq(objectives(e.snapshot(),i).every(o=>o.done),true);
for(const patch of [{total:-1},{total:1.5},{fast:2},{clean:1},{huge:Infinity},{other:0}])throws(()=>restoreProgress({...emptyProgress(),...patch}));
console.log(`${checks}/${checks} assertions passed`);
