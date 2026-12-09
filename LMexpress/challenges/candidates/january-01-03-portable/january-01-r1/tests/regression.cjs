const assert=require('node:assert/strict');
const {January01,emptyProgress,satisfied,restoreProgress,objectives,FRAG,REC}=require('../build/january01.js');
let checks=0;
function eq(a,b){assert.deepEqual(a,b);checks++}
function owned(f){return {localLife:f.life,ownedLives:[f.life,'own-secondary'],rankOwner:f.life,...f,own:f.own.map(c=>({owner:f.life,...c})),eats:f.eats.map(e=>({eaterOwner:e.kind==='enemy'||e.kind==='merge'?f.life:e.kind==='unknown-loss'?null:'opponent',victimOwner:e.kind==='enemy'?'opponent':f.life,...e}))}}
function harness(initial){let seq=0,at=0,life='life1',segment='s1';const engine=new January01(initial);return {engine,frame(mass,opts={}){at+=opts.dt??1000;return engine.accept(owned({life,segment,seq:++seq,at,eligible:true,spawnConfirmed:seq===1,ownBirths:0,own:mass>0?[{id:'p',mass}]:[],eats:[],continuity:true,rank:null,rankFresh:false,population:0,rankEpoch:0,...opts}))},newLife(){life+='x';segment+='x'},progress(){return engine.snapshot()}}}
const eat=(victim,mass,kind='enemy',eater='p')=>({victim,eater,mass,kind});
// Growth: one credit per life, cumulative counters survive new connections.
let h=harness();h.frame(200);h.frame(5000,{eats:[eat('v1',4800)]});h.frame(10000,{eats:[eat('v2',5000)]});h.frame(5000);h.frame(10000);eq(h.progress().growth5k,1);eq(h.progress().growth10k,1);h.newLife();h.frame(200,{spawnConfirmed:true});h.frame(5000,{eats:[eat('v3',4800)]});eq(h.progress().growth5k,2);eq(h.progress().enemyMass,14600);
// Clean sequence: five qualifying cells, mass, no double credit.
h=harness();h.frame(3000);h.frame(5500,{eats:Array.from({length:5},(_,i)=>eat('a'+i,500))});eq(h.engine.pendingCombat().clean,1);h.frame(5500);eq(h.engine.pendingCombat().clean,1);h.frame(8000,{eats:Array.from({length:5},(_,i)=>eat('b'+i,500))});eq(h.engine.pendingCombat().clean,2);h.frame(7000,{eats:[eat('own',1000,'loss','enemy')]});eq(h.progress().hostileLoss,1000);
// Fragment stage: all 15 merges must be explained, no new pieces.
function fragFixture(bad){const h=harness();const own=Array.from({length:16},(_,i)=>({id:'c'+i,mass:250}));h.frame(4000,{own});const merges=Array.from({length:15},(_,i)=>eat('c'+(i+1),250,'merge','c0'));h.frame(4500,{own:[{id:'c0',mass:4500}],eats:bad==='late'?[...merges,eat('enemy1',500,'enemy','c0')]:[eat('enemy1',500,'enemy','c0'),...merges.slice(0,bad==='missing'?14:15)],ownBirths:bad==='birth'?1:0});return h.progress().fragment}
eq(fragFixture(null),1);eq(fragFixture('missing'),0);eq(fragFixture('birth'),0);eq(fragFixture('late'),0);
// Recovery: actual hostile losses and enemy consumption, not ejection or respawn.
h=harness();h.frame(3000);h.frame(1500,{eats:[eat('p2',1500,'loss','enemy')]});h.frame(3300,{eats:[eat('v',1000)]});eq(h.progress().recovery,1);
h=harness();h.frame(3000);h.frame(1500);h.frame(3300,{eats:[eat('v',1800)]});eq(h.progress().recovery,0);
h=harness();h.frame(3000);h.frame(1500,{eats:[eat('p2',1500,'unknown-loss','unknown')]});h.frame(3300,{eats:[eat('v',1800)]});eq(h.progress().recovery,0);
// Rank: two fresh agreeing frames; gaps, epoch changes and life boundaries cannot credit time.
h=harness();const rank={rank:1,rankFresh:true,population:10,rankEpoch:1};h.frame(10000,{...rank,rank:11});h.frame(10000,{...rank,rankEpoch:2});eq(h.progress().climbs,1);h.frame(10000,{...rank,rankEpoch:2});eq(h.progress().firstMs,1000);h.frame(10000,{...rank,rankEpoch:3});eq(h.progress().firstMs,1000);h.frame(10000,{...rank,rankEpoch:3,dt:10000});eq(h.progress().firstMs,1000);h.newLife();h.frame(10000,{...rank,rankEpoch:3});eq(h.progress().firstMs,1000);h.frame(10000,{...rank,rankEpoch:3});eq(h.progress().firstMs,2000);eq(h.progress().top3Ms,2000);eq(h.progress().top10Ms,2000);
// Achievement predicates and award deduplication.
let p={...emptyProgress(),growth5k:5,growth10k:3,peak:25000,enemyCells:500,enemyMass:250000,cells100:200,cells1000:25,cells3000:5,combatMass:150000,hostileLoss:50000,clean:15,fragment:5,recovery:5,top10Ms:5400000,top3Ms:2700000,firstMs:1200000,climbs:10};eq(satisfied(p),[1,2,3,4,5]);eq(satisfied({...p,hostileLoss:50001}),[1,3,4,5]);h=harness(p);eq(h.frame(100),[1,2,3,4,5]);eq(h.frame(100),[1,2,3,4,5]);h.engine.resetContinuity();eq(satisfied(h.progress()),[1,2,3,4,5]);
// Replay of the same sequence even after reset is rejected.
h=harness();h.frame(100);h.frame(200,{eats:[eat('a',100)]});h.engine.resetContinuity();h.engine.accept(owned({life:'life1',segment:'s1',seq:2,at:2000,eligible:true,spawnConfirmed:false,ownBirths:0,own:[{id:'p',mass:200}],eats:[eat('a',100)],continuity:true,rank:null,rankFresh:false,population:0,rankEpoch:0}));eq(h.progress().enemyCells,1);


// Completed combat segments persist; uncertain segments cannot inflate the ratio.
h=harness();h.frame(1000);h.frame(3500,{eats:Array.from({length:5},(_,i)=>eat('c'+i,500))});eq(h.progress().combatMass,0);eq(h.engine.pendingCombat().combatMass,2500);h.engine.closeCombatSegment(true);eq(h.progress().combatMass,2500);eq(h.progress().clean,1);h.engine.closeCombatSegment(true);eq(h.progress().combatMass,2500);h.frame(4500,{eats:[eat('c6',1000)]});h.engine.resetContinuity();eq(h.progress().combatMass,2500);eq(h.progress().enemyMass,3500);
// Every stage, with a genuine independent fragmentation cycle and preserved mass.
h=harness();for(let stage=0;stage<5;stage++){let [m,keep,enemy]=FRAG[stage];let own=Array.from({length:16},(_,i)=>({id:`f${stage}-${i}`,mass:m/16}));h.frame(m,{own});h.frame(m+enemy,{own:[{id:own[0].id,mass:m+enemy}],eats:[eat(`enemy-${stage}`,enemy,'enemy',own[0].id),...own.slice(1).map(c=>eat(c.id,c.mass,'merge',own[0].id))]});eq(h.progress().fragment,stage+1);h.newLife();}eq(satisfied(h.progress()).includes(3),true);
// Every recovery stage with losses and new hostile gains, not voluntary ejection.
h=harness();for(let stage=0;stage<5;stage++){let [m,loss,mult]=REC[stage];h.frame(m,{spawnConfirmed:true});h.frame(m*(1-loss),{eats:[eat('lost'+stage,m*loss,'loss','enemy')]});h.frame(m*mult,{eats:[eat('gain'+stage,m*mult-m*(1-loss))]});eq(h.progress().recovery,stage+1);h.newLife();}eq(satisfied(h.progress()).includes(4),true);
// Full growth and rank thresholds via independent lives and cumulative time.
h=harness();for(let i=0;i<5;i++){h.frame(200,{spawnConfirmed:true});h.frame(5200,{eats:Array.from({length:20},(_,j)=>eat(`g${i}-${j}`,250))});h.frame(10200,{eats:[eat('more'+i,5000)]});h.newLife();}eq(h.progress().growth5k,5);eq(h.progress().growth10k,3);eq(h.progress().enemyMass,50000);eq(satisfied(h.progress()).includes(1),true);
h=harness();for(let life=0;life<10;life++){const r={rankFresh:true,population:10};h.frame(200,{...r,spawnConfirmed:true,rank:11});h.frame(25000,{...r,rank:1,rankEpoch:1,eats:Array.from({length:50},(_,i)=>eat(`v${life}-${i}`,500))});for(let i=0;i<120;i++)h.frame(25000,{...r,rank:1,rankEpoch:1});h.frame(25000,{...r,rank:3,rankEpoch:2});for(let i=0;i<150;i++)h.frame(25000,{...r,rank:3,rankEpoch:2});h.frame(25000,{...r,rank:10,rankEpoch:3});for(let i=0;i<270;i++)h.frame(25000,{...r,rank:10,rankEpoch:3});h.engine.closeCombatSegment(true);h.newLife();}eq(h.progress().firstMs,1200000);eq(h.progress().top3Ms,2700000);eq(h.progress().top10Ms,5400000);eq(h.progress().climbs,10);eq(satisfied(h.progress()).includes(5),true);
// Complete Predator via a synthetic 200-cell segment and successful settlement.
h=harness();h.frame(200);for(let i=0;i<40;i++){const mass=i<5?3000:i<25?1000:700;h.frame(2000,{eats:Array.from({length:5},(_,j)=>eat(`pred-${i}-${j}`,mass))});}eq(satisfied(h.progress()).includes(2),false);h.engine.closeCombatSegment(true);eq(satisfied(h.progress()).includes(2),true);eq(h.progress().cells100,200);eq(h.progress().clean,15);
// Restoring checkpoints must not revive transient states or fabricate new lives.
let resumed=harness(h.progress());resumed.frame(10000,{spawnConfirmed:false,rank:1,rankFresh:true,population:10});eq(resumed.progress().growth10k,h.progress().growth10k);eq(resumed.progress().climbs,h.progress().climbs);eq(restoreProgress(JSON.parse(JSON.stringify(h.progress()))),h.progress());
for(const bad of [null,{}, {...emptyProgress(),peak:NaN},{...emptyProgress(),fragment:6},{...emptyProgress(),cells1000:1},{...emptyProgress(),firstMs:1},{...emptyProgress(),clean:1.2},{...emptyProgress(),extra:1}]){assert.throws(()=>restoreProgress(bad));checks++}
for(let i=1;i<=5;i++){eq(objectives(p,i).every(x=>Number.isFinite(x.value)&&x.target>0),true);eq(objectives(p,i).every(x=>x.value>=x.target),true)}
// Ownership tests: independent local identity, actual cell and rank owners, and same-account exclusions.
for(const patch of [{eaterOwner:'spectated'},{victimOwner:'life1'},{victimOwner:'own-secondary'},{victimOwner:undefined},{eaterOwner:undefined}]){h=harness();h.frame(200);h.frame(5000,{eats:[{...eat('other',4800),...patch}]});eq(h.progress().enemyCells,0);eq(h.progress().growth5k,0)}
h=harness();h.frame(25000,{own:[{id:'p',mass:25000,owner:'spectated'}]});eq(h.progress().peak,0);
h=harness();h.frame(10000,{...rank});h.frame(10000,{...rank,rankOwner:'spectated'});eq(h.progress().firstMs,0);
h=harness();h.frame(3000);h.frame(1500,{eats:[{...eat('p2',1500,'loss','enemy'),victimOwner:'spectated'}]});eq(h.progress().hostileLoss,0);
h=harness();h.frame(3000);h.frame(1500,{eats:[{...eat('p2',1500,'loss','enemy'),eaterOwner:'own-secondary'}]});eq(h.progress().hostileLoss,0);
for(const patch of [{localLife:'someone-else'},{ownedLives:[]},{ownedLives:['life1','life1']},{localLife:undefined}]){const e=new January01();e.accept({...owned({life:'life1',segment:'s',seq:1,at:0,eligible:true,spawnConfirmed:true,ownBirths:0,own:[{id:'p',mass:25000}],eats:[eat('other',2000)],continuity:true,rank:null,rankFresh:false,population:0,rankEpoch:0}),...patch});eq(e.snapshot().peak,0);eq(e.snapshot().enemyCells,0)}
// Daily evaluator supplies candidates only; generic ledger owns idempotent awarding.
console.log(`${checks} assertions passed`);
