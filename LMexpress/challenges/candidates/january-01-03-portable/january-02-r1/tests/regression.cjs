const assert=require('node:assert/strict');
const {January02,emptyProgress,restoreProgress,satisfied,objectives}=require('../build/january02.js');
let tests=0;const eq=(a,b)=>{assert.deepEqual(a,b);tests++};const throws=fn=>{assert.throws(fn);tests++};
function owned(f){return {localLife:f.life,ownedLives:[f.life,'own-secondary'],...f,events:f.events.map(e=>({...({split:{owner:f.life},loss:{victimOwner:f.life,eaterOwner:'opponent'},virus:{eaterOwner:'opponent'},capture:{eaterOwner:f.life,victimOwner:'opponent'}}[e.kind]||{}),...e}))}}
function fixture(initial){let m=new January02(initial),seq=0,at=0,life='life0',seg='seg0',n=0;function frame(events=[],opts={}){at+=100;return m.accept(owned({life,segment:seg,seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:false,ownMass:4000,ownCount:4,events,...opts}))}
function start(){life='life'+(++n);seg='seg'+n;frame([],{spawnConfirmed:true,ownMass:200,ownCount:1})}
function attack(opts={}){let id='a'+(++n),target=id+'e',bait=id+'b',virus=id+'v',base=opts.base??4000,enemy=opts.enemy??2200,cap=opts.cap??500;
 const split={kind:'split',action:id+'s1',children:[bait],beforeMass:base,beforeCount:opts.beforeCount??1,...opts.splitPatch};
 frame([split],{ownMass:base,ownCount:2});
 if(opts.double!==false&&!opts.lateSplit)frame([{kind:'split',action:id+'s2',children:[id+'b2'],beforeMass:base,beforeCount:opts.badSecond?3:2}],{ownMass:base,ownCount:4});
 if(opts.noBait!==true)frame([{kind:'loss',victim:opts.badBait?id+'old':bait,eater:target,mass:base/4,eaterMass:enemy,...opts.lossPatch}],{ownMass:base*.75,ownCount:3});
 if(opts.lateSplit)frame([{kind:'split',action:id+'s2',children:[id+'b2'],beforeMass:base*.75,beforeCount:1}],{ownMass:base*.75,ownCount:2});
 if(opts.otherLoss)frame([{kind:'loss',victim:id+'other',eater:id+'otherE',mass:100,eaterMass:1000}]);
 if(opts.noVirus!==true)frame([{kind:'virus',eater:opts.badVirus?id+'otherE':target,virus,beforeMass:opts.noGrowth?enemy:enemy+base/4,ordinaryNearby:!opts.shot,...opts.virusPatch}],{ownMass:base*.75,ownCount:3});
 if(opts.gap)at+=3000;
 if(opts.reset)seg+='reset';
 return frame([{kind:'capture',victim:opts.badTarget?id+'other':target,eater:id+'own',mass:opts.noShrink?enemy:cap,...opts.capturePatch}],{ownMass:opts.lowNet?base*.9:base+100,ownCount:3,...opts.final});}
 return {m,frame,start,attack};}
let f=fixture();f.start();f.attack();eq(f.m.snapshot(),{pops:1,substantial:1,doubles:1,nearEqual:1,clean:1,giant:0,capturedMass:500,tripleLives:0});
for(const opt of ['noBait','badBait','noVirus','badVirus','shot','noGrowth','noShrink','gap','reset','badTarget']){f=fixture();f.start();f.attack({[opt]:true});eq(f.m.snapshot().pops,0)}
f=fixture();f.start();f.attack({otherLoss:true});eq(f.m.snapshot().pops,1);eq(f.m.snapshot().clean,0);
f=fixture();f.start();f.attack({lowNet:true});eq(f.m.snapshot().clean,0);
f=fixture();f.start();f.attack({double:false});eq(f.m.snapshot().pops,1);eq(f.m.snapshot().doubles,0);
f=fixture();f.start();f.attack({beforeCount:2});eq(f.m.snapshot().nearEqual,0);eq(f.m.snapshot().doubles,0);
f=fixture();f.start();f.attack({enemy:700,cap:200});eq(f.m.snapshot().pops,1);eq(f.m.snapshot().substantial,0);
f=fixture();f.start();f.attack({enemy:5000,base:4000});eq(f.m.snapshot().nearEqual,0);eq(f.m.snapshot().giant,1);
for(const final of [{eligible:false},{continuity:false},{ownCount:0,ownMass:0}]){f=fixture();f.start();f.attack({final});eq(f.m.snapshot().pops,0)}
f=fixture();f.start();f.attack();const p=f.m.snapshot();f.frame([],{seq:1});eq(f.m.snapshot(),p);f.m.resetContinuity();eq(f.m.snapshot(),p);eq(new January02(p).snapshot(),p);
f=fixture();for(let i=0;i<6;i++){f.start();for(let j=0;j<3;j++)f.attack({enemy:3500,base:6000});}eq(f.m.snapshot().tripleLives,6);eq(satisfied(f.m.snapshot()),[1,2,3,4]);
for(let i=0;i<32;i++)f.attack({enemy:3500,base:6000});eq(f.m.snapshot().pops,50);eq(f.m.snapshot().capturedMass,25000);eq(satisfied(f.m.snapshot()),[1,2,3,4,5]);
eq(objectives(f.m.snapshot(),5).every(o=>o.value>=o.target),true);
f=fixture();for(let i=0;i<3;i++)f.attack();eq(f.m.snapshot().tripleLives,0); // no observed spawn
f=fixture();f.start();for(let i=0;i<2;i++)f.attack();const saved=f.m.snapshot();f=fixture(saved);f.attack();eq(f.m.snapshot().tripleLives,0);eq(f.m.snapshot().pops,3);
f=fixture();f.start();f.attack();f.frame([{kind:'unknown-loss'}]);eq(f.m.snapshot().pops,1);
for(const raw of [null,{}, {...emptyProgress(),pops:-1},{...emptyProgress(),pops:1,clean:2},{...emptyProgress(),capturedMass:NaN},{...emptyProgress(),tripleLives:1},{...emptyProgress(),doubles:1},{...emptyProgress(),extra:1}])throws(()=>restoreProgress(raw));
f=fixture();throws(()=>f.frame([],{ownMass:NaN}));throws(()=>f.frame([],{ownCount:17}));throws(()=>f.frame([],{at:-1}));
for(const option of ['lateSplit','badSecond']){f=fixture();f.start();f.attack({[option]:true});eq(f.m.snapshot().pops,1);eq(f.m.snapshot().doubles,0)}
f=fixture();f.start();for(let i=0;i<5;i++)f.attack();eq(satisfied(f.m.snapshot()),[]);for(let i=0;i<5;i++)f.attack();eq(satisfied(f.m.snapshot()),[1]);
// Completed progress is retained even when a new attempt becomes invalid.
f=fixture();f.start();f.attack();const retained=f.m.snapshot();throws(()=>f.frame([],{ownMass:-1}));eq(f.m.snapshot(),retained);
// Exact threshold boundaries in the five award predicates.
const full={pops:50,substantial:20,doubles:15,nearEqual:12,clean:20,giant:15,capturedMass:15000,tripleLives:6};
eq(satisfied(restoreProgress(full)),[1,2,3,4,5]);
for(const [key,limit] of [['pops',49],['giant',14],['clean',19],['capturedMass',14999],['tripleLives',5]])eq(satisfied({...full,[key]:limit}).includes(5),false);
for(const [field,patch] of [['splitPatch',{owner:'spectated'}],['splitPatch',{owner:undefined}],['lossPatch',{victimOwner:'spectated'}],['lossPatch',{eaterOwner:'own-secondary'}],['virusPatch',{eaterOwner:'another-opponent'}],['virusPatch',{eaterOwner:'own-secondary'}],['capturePatch',{eaterOwner:'spectated'}],['capturePatch',{eaterOwner:undefined}],['capturePatch',{victimOwner:'own-secondary'}],['capturePatch',{victimOwner:'another-opponent'}],['final',{localLife:'spectated'}],['final',{ownedLives:[]}],['final',{localLife:undefined}]]){f=fixture();f.start();f.attack({[field]:patch});eq(f.m.snapshot().pops,0)}
console.log(`${tests}/${tests} assertions passed`);
