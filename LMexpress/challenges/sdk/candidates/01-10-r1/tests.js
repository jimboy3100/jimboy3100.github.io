/* Runs the actual branch SDK and adapter with deterministic synthetic evidence. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const read = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const core = read('../../src/core/trophy-core.js'), adapter = read('../../adapters/legend-mod/legend-mod-adapter.js');
const { sdk, A } = new Function(core + '\n' + adapter + '\nreturn {sdk:DailyTrophies,A:LMTrophyAdapter};')();
let passes = 0;
const eq = (name, actual, expected) => { assert.deepEqual(actual, expected, name); passes++; console.log('ok ' + name); };
(async () => {
    const day = await sdk.loadDay('01-10', 1, () => new Function('DailyTrophies', read('day.js'))(sdk));
    const meta = JSON.parse(read('description.json'));
    eq('metadata matches day', [meta.date, meta.revision, meta.apiVersion, meta.capabilities], ['01-10', 1, 3, day.requiredCapabilities.map(c => c.id)]);
    eq('five slots, fifteen trophies', meta.trials.map(t => [t.slot, t.trophies]), [[1,1],[2,2],[3,3],[4,4],[5,5]]);
    eq('FFA adapter negotiation', sdk.negotiate(day.requiredCapabilities, A.descriptor, A.mode).ok, true);
    eq('Party adapter negotiation refused', sdk.negotiate(day.requiredCapabilities, A.descriptor, 'agario.party').ok, false);
    const driver = (checkpoint = null) => {
        const m = day.create(checkpoint);
        let seq = 0, at = 0, life = 0, id = 0;
        const eat = (mass = 500, eater = 'own' + life, victim = 'enemy' + (++id)) =>
            ({kind:'enemy', mass, victim, eater, victimOwner:'remote'+victim, eaterOwner:'life'+life});
        const split = (...children) => ({kind:'split', owner:'life'+life, action:'split'+(++id), children, beforeMass:2000, beforeCount:1});
        const loss = () => ({kind:'loss', mass:200, victim:'lost'+(++id), eater:'enemy'+(++id), victimOwner:'life'+life, eaterOwner:'remote'+id});
        const frame = ({spawn=false, mass=10000, count=1, rank=null, epoch=1, dt=1000, credit, combat=[], interactions=[], eligible=true, continuous=true, units=1, party=false, assisted=false, incomplete=false, fresh=true, listed=10, skip=0}={}) => {
            if (spawn) life++;
            at += dt; seq += skip + 1;
            const local = 'life'+life;
            return m.acceptMask({kind:'frame',version:1,stream:'stream1',life:local,localLife:local,ownedLives:units===1?[local]:[local,'otherlife'],seq,at,eligible,continuity:continuous,spawnConfirmed:spawn,
                world:{mass,count,intervalMs:credit===undefined?(spawn?0:Math.min(dt,1000)):credit},
                rank:{rank,owner:rank===null?null:local,fresh,population:listed,epoch,listed,outside:false},
                combat,splitInteractions:interactions,consumption:assisted?[{kind:'eat',target:'ejected',mass:12}]:[],
                observed:{incomplete:incomplete?[{family:'observe.units',reason:'missing'}]:[],units:Array.from({length:units},(_,i)=>({life:i?'otherlife':local,earning:!i,state:'alive',input:!i,cells:count,mass})),party:{mode:':ffa',token:party,relayClaims:party?1:0,membership:party?'claimed':'unknown'}}});
        };
        return {m,eat,split,loss,frame,p:()=>m.checkpoint().data};
    };
    let d = driver();
    for(let i=0;i<3;i++){d.frame({spawn:true,mass:300});d.frame({combat:[d.eat(5000)]});}
    eq('three Mass Rush lives',d.p().rush,3);
    eq('rush mask slot one', d.frame() & 1, 1);
    d=driver();d.frame({spawn:true,mass:300});for(let i=0;i<300;i++)d.frame({mass:300});d.frame({combat:[d.eat(5000)]});eq('rush deadline cannot be exceeded',d.p().rush,0);
    d=driver();d.frame({spawn:true,mass:301});d.frame({combat:[d.eat(5000)]});eq('oversized spawn rejected',d.p().rush,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({combat:[d.eat(4999)]});eq('rush requires enemy mass',d.p().rush,0);
    d.frame({combat:[d.eat(100)]});eq('rush credit once',d.p().rush,1);d.frame({combat:[d.eat(5000)]});eq('rush cannot duplicate life',d.p().rush,1);
    for(const bad of [{party:true},{units:2},{assisted:true},{continuous:false},{eligible:false},{incomplete:true},{skip:1},{dt:3000}]){
        d=driver();d.frame({spawn:true,mass:300});d.frame({mass:300,...bad});d.frame({combat:[d.eat(5000)]});eq('whole life interrupted '+JSON.stringify(bad),d.p().rush,0);
    }
    d=driver();for(let i=0;i<3;i++){d.frame({spawn:true,mass:300});d.frame({combat:Array.from({length:10},()=>d.eat())});}
    eq('three hunter lives',d.p().hunter,3);
    d=driver();d.frame({spawn:true,mass:300});const e=d.eat(500);for(let i=0;i<10;i++)d.frame({combat:[e]});eq('repeated incarnation not ten kills',d.p().hunter,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({combat:Array.from({length:10},()=>d.eat(100))});eq('ten small captures insufficient mass',d.p().hunter,0);
    d=driver();for(let i=0;i<3;i++){d.frame({spawn:true,mass:300});d.frame({mass:5000,rank:5,combat:[d.eat(2000)]});}
    eq('three single-cell top-five lives',d.p().unsplit,3);
    d=driver();d.frame({spawn:true,mass:300});d.frame({mass:2000,count:2});d.frame({mass:5000,rank:5,combat:[d.eat(2000)]});eq('fragmented life cannot qualify',d.p().unsplit,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({mass:5000,rank:5,combat:[d.eat(2000)],interactions:[d.split('child')]});eq('confirmed split disqualifies even when count is one',d.p().unsplit,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({mass:5000,rank:5,listed:4,combat:[d.eat(2000)]});eq('sparse leaderboard rejected',d.p().unsplit,0);
    d=driver();d.frame({spawn:true,mass:300});for(let i=0;i<10;i++){let child='child'+i;d.frame({count:2,interactions:[d.split(child)]});d.frame({count:2,combat:[d.eat(500,child),d.eat(600,child)]});}
    eq('ten exact split-child captures, one per split',d.p().strike,10);
    for(const [name,opts] of [['wrong child',{wrong:true}],['timeout',{dt:3000}],['loss',{loss:true}],['new split',{newSplit:true}],['small victim',{small:true}]]){
        d=driver();d.frame({spawn:true});d.frame({count:2,interactions:[d.split('child')]});d.frame({count:2,dt:opts.dt||1000,combat:[d.eat(opts.small?499:500,opts.wrong?'other':'child'),...(opts.loss?[d.loss()]:[])],interactions:opts.newSplit?[d.split('newchild')]:[]});eq('strike rejected '+name,d.p().strike,0);
    }
    d=driver();d.frame({spawn:true});d.frame({count:2,interactions:[d.split('child')],combat:[d.eat(500,'child')]});eq('same-commit capture rejected',d.p().strike,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({rank:1,combat:Array.from({length:10},()=>d.eat())});for(let i=0;i<299;i++)d.frame({rank:1});eq('299 seconds insufficient',d.p().king,0);d.frame({rank:1});eq('300 credited seconds completes king',d.p().king,1);
    d=driver();d.frame({spawn:true,mass:300});d.frame({rank:1,combat:Array.from({length:10},()=>d.eat())});for(let i=0;i<299;i++)d.frame({rank:1});d.frame({rank:1,epoch:2});eq('epoch interruption resets king',d.p().king,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({rank:1,combat:Array.from({length:10},()=>d.eat())});for(let i=0;i<300;i++)d.frame({rank:1,credit:0});eq('uncredited time does not count',d.p().king,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({combat:[d.eat(5000)]});const cp=d.m.checkpoint();d=driver(cp);eq('durable completed counter restored',d.p().rush,1);
    eq('partial state not persisted',Object.keys(cp.data).sort(),['hunter','king','rush','strike','unsplit']);
    assert.throws(()=>day.create({...cp,data:{...cp.data,rush:4}}));passes++;console.log('ok invalid checkpoint rejected');
    d=driver();d.frame({spawn:true,mass:300});assert.throws(()=>d.frame({mass:-1}));passes++;console.log('ok malformed evidence faults');
    d=driver();d.frame({spawn:true,mass:300});d.frame({rank:1});for(let i=0;i<300;i++)d.frame({rank:1});eq('first-place duration alone not sufficient',d.p().king,0);d.frame({rank:2,combat:Array.from({length:10},()=>d.eat())});eq('completed hold and later captures in same life',d.p().king,1);
    d=driver();d.frame({spawn:true,mass:300});d.frame({rank:1,combat:Array.from({length:10},()=>d.eat())});for(let i=0;i<299;i++)d.frame({rank:1});d.frame({rank:1,credit:0});d.frame({rank:1});eq('uncredited interval interrupts an unfinished hold',d.p().king,0);
    // Real adapter -> SDK -> durable ledger, using synthetic official FFA collector records.
    const tasks=[], days=new Map(), awards=new Map(), announced=[];
    const clone=x=>JSON.parse(JSON.stringify(x));
    const store={
        async read(key){return {record:days.has(key)?clone(days.get(key)):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},
        async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},
        async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}
    };
    let clock=1000;
    async function flush(timers=false){
        for(let i=0;i<4000;i++){
            for(let j=0;j<20;j++)await Promise.resolve();
            const t=tasks.filter(x=>!x.off&&(timers||x.ms===0)).sort((a,b)=>a.ms-b.ms)[0];
            if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&(timers||x.ms===0)))return;continue;}
            t.off=true;t.fn();
        }
        throw Error('SDK scheduler did not settle');
    }
    const p={session:'test10',mono:()=>clock,wall:()=>Date.UTC(2027,0,10,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-10'?day:null,onAward(a){announced.push(a);},onChange(){}};
    const h=A.createLegendModAdapter({session:'S10',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
    const att=await sdk.create(p).attach(h.adapter);await att.ready;await flush();
    let life=0,packet=0,inc=0;
    const rec=o=>{clock+=40;h.record({t:clock,conn:1,life,epoch:1,packet:0,...o});};
    function world(mass,enemyMass=0){
        const n=++packet,own=life*1000;
        if(enemyMass){const victim=++inc+10000;rec({kind:'eat',packet:n,target:'cell',id:victim,eater:own,mass:enemyMass});h.detail({kind:'x.eat',packet:n,victim,eater:own,victimRole:'player',eaterRole:'own',mass:enemyMass,eaterMass:mass-enemyMass,ordinary:false});}
        h.detail({kind:'x.units',packet:n,keys:[''],data:[1,1,1,mass]});
        h.detail({kind:'x.party',mode:':ffa',token:false,relayClaims:0});
        h.detail({kind:'x.world',packet:n,cells:[own,mass],units:[],multibox:false,unexplained:false});
        rec({kind:'world',packet:n,mass,cells:1,dt:40,fed:false});
    }
    for(let i=0;i<3;i++){life++;rec({kind:'life.start',joined:false});world(300);world(10000,5000);rec({kind:'life.end',cause:'death'});await flush();}
    await flush();
    const diag=att.diagnostics();
    const cpData=[...days.values()][0]?.group?.checkpoint?.data;
    const det=att.detach();await flush();await det;
    const saved=[...days.values()][0]?.group?.checkpoint?.data || cpData;
    eq('adapter -> SDK -> durable rush progress',saved?.rush,3);
    eq('adapter -> SDK -> actual trophy award',[...awards.values()].filter(a=>a.slot===1).length,1);
    eq('adapter -> SDK no malformed messages',diag.counters.malformed,0);
    eq('adapter -> SDK no evaluator faults',diag.counters.faults,0);

    console.log('January 10 candidate: '+passes+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
