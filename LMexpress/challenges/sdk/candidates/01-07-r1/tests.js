/* Synthetic candidate tests: no network or production gameplay. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const core=fs.readFileSync(path.join(__dirname,'../../src/core/trophy-core.js'),'utf8');
const adapterCode=fs.readFileSync(path.join(__dirname,'../../adapters/legend-mod/legend-mod-adapter.js'),'utf8');
const code=fs.readFileSync(path.join(__dirname,'day.js'),'utf8');
const desc=JSON.parse(fs.readFileSync(path.join(__dirname,'description.json'),'utf8'));
async function main(){
    const {C,A}=new Function(core+'\n'+adapterCode+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};')();
    const day=await C.loadDay('01-07',1,async()=>new Function('DailyTrophies',code)(C));
    let checks=0;
    function eq(label,actual,expected){if(actual!==expected)throw Error(label+': '+actual+' != '+expected);checks++;}
    function rejects(label,fn){let threw=false;try{fn();}catch(e){threw=true;}eq(label,threw,true);}
    const virus=mass=>({kind:'eat',target:'virus',mass});
    const food=mass=>({kind:'eat',target:'food',mass});
    const many=(n,mass)=>Array.from({length:n},()=>virus(mass));
    function driver(cp=null){
        const m=day.create(cp);let life=0,seq=0,at=0,stream=1,last=null;
        function send({spawn=false,mass=3000,count=1,events=[],rank=null,fresh=true,population=rank===null?0:3,epoch=1,mode=':experimental',game='agario',cellsMax=16,sourceRevision=1,units=1,dt=1000,interval,eligible=true,continuity=true,gap=false,missing=false,owner}={}){
            if(spawn)life++;
            if(gap)stream++;
            at+=dt;const local='life'+life;
            last={kind:'frame',version:1,stream:'s'+stream,life:local,localLife:local,ownedLives:units===1?[local]:[local,'other'],seq:++seq,at,eligible,continuity,spawnConfirmed:spawn,
                world:{mass,count,intervalMs:interval===undefined?(spawn||gap?0:Math.min(dt,1000)):interval},
                rank:{rank,fresh,population,epoch,owner:owner===undefined?(rank===null?null:local):owner},consumption:events,
                observed:{incomplete:missing?[{family:'observe.source',reason:'missing'}]:[],source:{revision:sourceRevision,game,protocol:'p1.c1',mode,cellsMax,features:['virus','split','merge'],border:null}}};
            return m.acceptMask(last);
        }
        return {m,send,p:()=>m.checkpoint().data,repeat:()=>m.acceptMask(last)};
    }
    eq('metadata date',day.date,desc.date);
    eq('metadata capability set',day.requiredCapabilities.map(x=>x.id).sort().join(','),desc.capabilities.join(','));
    eq('five slots total trophies',desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15);
    let d=driver();d.send({spawn:true});d.send({events:[...many(24,221),virus(220),virus(201)]});eq('heavy boundary',d.p().heavy,24);
    eq('heavy slot completion',d.send({events:[virus(221)]})&1,1);
    d.send({events:many(29,200)});eq('small upper boundary',d.p().ordinary,29);
    eq('small slot completion',d.send({events:[virus(100),virus(0)]})&2,2);
    d.send({events:[food(999),virus(499)]});eq('large pre-eat record not food',d.p().giant,499);
    eq('giant slot completion',d.send({events:[virus(500)]})&4,4);
    d.send({count:16,events:[virus(221)],mass:4000});
    for(let i=0;i<119;i++)d.send({count:8,mass:3000});
    eq('survival at 119 seconds',d.p().survivalMs,119000);
    eq('75 percent and 120 seconds qualify',d.send({count:1,mass:3000})&8,8);
    d.send({rank:1,epoch:2,events:many(5,221)});
    for(let i=0;i<299;i++)d.send({rank:1,epoch:2,events:i===0?many(5,221):[]});
    eq('first place 299 seconds is not enough',d.p().king,0);
    eq('all five slots',d.send({rank:1,epoch:2}),31);
    eq('duplicate sequence cannot re-credit',d.repeat(),0);
    const cp=d.m.checkpoint();d=driver(cp);eq('all durable progress restored',JSON.stringify(d.p()),JSON.stringify(cp.data));
    eq('restored objective state',d.m.progress(5)[0].done,true);
    rejects('invalid checkpoint range',()=>day.create({...cp,data:{...cp.data,heavy:26}}));
    rejects('invalid checkpoint extra key',()=>day.create({...cp,data:{...cp.data,extra:1}}));
    d=driver();d.send({spawn:true,events:many(24,221)});d.send({spawn:true,events:[virus(221)]});eq('separate lives cannot stitch heavy counts',d.p().heavy,24);
    d=driver();d.send({spawn:true,events:many(29,100)});d.send({gap:true,events:[virus(100)]});eq('stream reset breaks life count',d.p().ordinary,29);
    d=driver();d.send({spawn:true,events:many(24,221)});d.send({eligible:false});d.send({events:[virus(221)]});eq('eligibility break invalidates whole-life count',d.p().heavy,24);
    d=driver();d.send({spawn:true,events:many(24,221)});d.send({continuity:false});d.send({events:[virus(221)]});eq('continuity break invalidates life',d.p().heavy,24);
    d=driver();d.send({spawn:true,events:many(24,221)});d.send({missing:true,events:[virus(500)]});d.send({events:[virus(221)]});eq('missing family prevents giant',d.p().giant,221);eq('missing family invalidates life',d.p().heavy,24);
    d=driver();d.send({spawn:true,mode:':ffa',events:many(30,500)});eq('FFA no credit',d.p().giant,0);
    d=driver();d.send({spawn:true,game:'other',events:many(30,500)});eq('other game no credit',d.p().giant,0);
    d=driver();d.send({spawn:true,cellsMax:32,events:many(30,500)});eq('wrong rule profile no credit',d.p().giant,0);
    d=driver();d.send({spawn:true,units:2,events:many(30,500)});eq('local secondary life no credit',d.p().giant,0);
    d=driver();d.send({spawn:true,events:[virus(500),{kind:'loss',by:'unknown',mass:100}]});eq('uncertain loss no credit',d.p().giant,0);
    d=driver();d.send({spawn:true,events:[virus(500),{kind:'own.removed',mass:100}]});eq('unexplained removal no credit',d.p().giant,0);
    d=driver();d.send({spawn:true});d.send({count:16,mass:4000});for(let i=0;i<121;i++)d.send({count:16,mass:4000});eq('no observed spiked eat no survival',d.p().survivalMs,0);
    d=driver();d.send({spawn:true,count:16});d.send({count:16,events:[virus(300)],mass:4000});for(let i=0;i<121;i++)d.send({count:16,mass:4000});eq('already at cell limit cannot trigger',d.p().survivalMs,0);
    d=driver();d.send({spawn:true});d.send({count:16,events:[virus(300)],mass:4000});d.send({mass:3000});d.send({mass:2999});for(let i=0;i<121;i++)d.send({mass:4000});eq('mass floor break resets survival',d.p().survivalMs,1000);
    d=driver();d.send({spawn:true});d.send({count:16,events:[virus(300)],mass:4000});d.send({dt:1000,interval:0,mass:4000});eq('zero credited time does not advance',d.p().survivalMs,0);d.send({mass:4000});eq('uncredited interval breaks attempt',d.p().survivalMs,0);d.send({dt:3000,mass:4000});eq('long unobserved gap resets attempt',d.p().survivalMs,0);
    d=driver();d.send({spawn:true,events:many(24,221)});d.send({sourceRevision:2,events:[virus(221)]});eq('source revision change breaks whole-life count',d.p().heavy,24);
    d=driver();d.send({spawn:true,events:many(24,221)});d.send({dt:0,events:[virus(221)]});eq('same-time distinct committed update counts',d.p().heavy,25);
    d=driver();d.send({spawn:true,rank:1});for(let i=0;i<300;i++)d.send({rank:1});eq('rank time alone insufficient',d.p().king,0);
    d=driver();d.send({spawn:true,rank:1});d.send({rank:1,events:many(5,221)});for(let i=0;i<298;i++)d.send({rank:1});d.send({rank:2,epoch:2});d.send({rank:1,epoch:3});for(let i=0;i<300;i++)d.send({rank:1,epoch:3});eq('rank break discards earlier eats',d.p().king,0);
    d=driver();d.send({spawn:true,rank:1,population:2});for(let i=0;i<301;i++)d.send({rank:1,population:2,events:[virus(221)]});eq('empty leaderboard no king',d.p().king,0);
    d=driver();d.send({spawn:true,rank:1,owner:'remote'});for(let i=0;i<301;i++)d.send({rank:1,owner:'remote',events:[virus(221)]});eq('unowned rank no king',d.p().king,0);
    d=driver();d.send({spawn:true,rank:1,fresh:false});for(let i=0;i<301;i++)d.send({rank:1,fresh:false,events:[virus(221)]});eq('stale rank no king',d.p().king,0);
    d=driver();d.send({spawn:true});rejects('malformed late record faults instead of partially crediting',()=>d.send({events:[virus(500),virus(-1)]}));rejects('faulted evaluator refuses checkpoint',()=>d.p());
    eq('current real adapter rejects Experimental',C.negotiate(day.requiredCapabilities,A.descriptor,'agario.experimental').ok,false);
    eq('current real adapter provides required families in FFA',C.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,true);
    // Simulated adapter: actual SDK evidence builder + runtime. Offers are TEST ONLY.
    // The production adapter and eligibility remain untouched and do not claim Experimental.
    const descriptor={...A.descriptor,adapterId:'jan07-synthetic',capabilities:A.descriptor.capabilities.map(x=>({...x,modes:['agario.experimental']}))};
    eq('synthetic negotiated Experimental profile',C.negotiate(day.requiredCapabilities,descriptor,'agario.experimental').ok,true);
    const tasks=[],days=new Map(),awards=new Map(),announced=[];
    const clone=x=>JSON.parse(JSON.stringify(x));
    const store={async read(key){return {record:days.has(key)?clone(days.get(key)):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return 'conflict';days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return 'ok';},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope);}};
    let clock=1000;
    async function flush(){for(let i=0;i<4000;i++){for(let j=0;j<20;j++)await Promise.resolve();const t=tasks.find(x=>!x.off&&x.ms===0);if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&x.ms===0))return;continue;}t.off=true;t.fn();}throw Error('SDK scheduler did not settle');}
    const p={session:'test7',mono:()=>clock,wall:()=>Date.UTC(2027,0,7,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-07'?day:null,onAward(a){announced.push(a);},onChange(){}};
    const b=C.evidenceBuilder({version:1,descriptor,session:'S7',mono:()=>clock,status:()=>({scope:'local',mode:'agario.experimental',eligible:true,reason:''}),cellsMax:16,rankFreshMs:3000,splitMs:1000,popMs:500});
    const att=await C.create(p).attach(b.adapter);await att.ready;await flush();
    let packet=0;
    function head(kind,rest={}){return {kind,t:clock,connection:1,epoch:1,life:1,packet,...rest};}
    b.observe(head('life.start',{joined:false}));
    b.observe({kind:'source',game:'agario',protocol:'synthetic',mode:':experimental',cellsMax:16,features:['virus','split','merge'],border:null});
    function world(eats=[],mass=3000,count=1,dt=40,rank=null){
        clock+=dt;packet++;
        if(rank!==null)b.observe(head('board',{rank,listed:3}));
        for(const m of eats)b.observe(head('eat',{target:'virus',mass:m}));
        const cells=[];
        for(let i=0;i<count;i++)cells.push(i+1,Math.floor(mass/count)+(i===0?mass%count:0));
        b.observe({kind:'cells',packet,cells,units:[],remoteUnproven:false,unexplained:false});
        b.observe(head('world',{mass,count,intervalMs:dt}));
    }
    world();
    for(let i=0;i<25;i++)world([221],3000+(i+1)*221);
    for(let i=0;i<30;i++)world([100],8525+(i+1)*100);
    world([500],12025);
    world([300],12325,16);
    for(let i=0;i<120;i++){world([],12325,16,1000);await flush();}
    world([],12325,16,40,1);
    for(let i=0;i<300;i++){world(i<5?[221]:[],12325+Math.min(i+1,5)*221,16,1000,1);await flush();}
    await flush();
    const diag=att.diagnostics();const det=att.detach();await flush();await det;
    const saved=[...days.values()][0]?.group?.checkpoint?.data;
    eq('synthetic SDK durable heavy record',saved?.heavy,25);
    eq('synthetic SDK durable ordinary record',saved?.ordinary,30);
    eq('synthetic SDK durable giant record',saved?.giant,500);
    eq('synthetic SDK durable survival record',saved?.survivalMs,120000);
    eq('synthetic SDK durable king record',saved?.king,1);
    eq('synthetic SDK awards all slots exactly once',[...awards.values()].map(x=>x.slot).sort().join(','),'1,2,3,4,5');
    eq('synthetic SDK awards fifteen trophies',[...awards.values()].reduce((n,a)=>n+a.slot,0),15);
    eq('synthetic SDK no malformed messages',diag.counters.malformed,0);
    eq('synthetic SDK no evaluator faults',diag.counters.faults,0);
    console.log('January 7 Experimental candidate: '+checks+' checks passed');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
