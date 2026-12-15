/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly wolf: number; readonly outnumbered: number; readonly revenge: number; readonly army: number; readonly king: number };
interface FrameOptions {
    readonly mass?: number; readonly count?: number; readonly spawn?: boolean; readonly combat?: readonly TrophyCombatEat[]; readonly rank?: number | null;
    readonly outside?: boolean; readonly epoch?: number; readonly units?: number; readonly party?: boolean; readonly assisted?: boolean;
    readonly continuous?: boolean; readonly dt?: number; readonly credited?: number; readonly missing?: boolean; readonly fresh?: boolean;
}
interface Task { fn: () => void; ms: number; off: boolean }
/* the collector's fields of a record this test writes (the rest of the header is filled in by rec) */
type RecordFields = { readonly kind: LmLiveEvidenceV2['kind'] } & Readonly<Record<string, unknown>>;
interface WorldOptions {
    readonly cells?: readonly number[]; readonly dt?: number;
    readonly captures?: readonly { readonly id?: number; readonly mass: number; readonly eater?: number }[];
    readonly losses?: readonly { readonly victim: number; readonly eater: number; readonly mass: number; readonly eaterMass?: number }[];
}
async function runTests(core: string, dayCode: string, adapterCode: string) {
    const sdk = (new Function(core + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const day = await sdk.loadDay('01-05',1,()=>(new Function('DailyTrophies',dayCode) as (C: TrophySdkGlobal) => Promise<unknown>)(sdk)); // loadDay awaits what the script returns (nothing)
    let passes=0;
    const eq=(name: string,a: unknown,b: unknown)=>{if(a!==b) throw Error(name+': '+a+' != '+b);passes++;};
    const driver=(checkpoint: TrophyGroupCheckpoint | null=null)=>{
        const m=day.create(checkpoint);let seq=0,at=0,life=0,id=0;
        function eat(mass: number, kind: TrophyCombatEat['kind']='enemy', target?: string): TrophyCombatEat {
            const n='cell'+(++id), victim=kind==='loss'?n:target||n, eater=kind==='loss'?target||'enemy'+id:'own'+life;
            return {kind,mass,victim,eater,victimOwner:kind==='loss'?'life'+life:'remote'+id,eaterOwner:kind==='loss'?'remote'+id:'life'+life};
        }
        function frame({mass=5000,count=1,spawn=false,combat=[],rank=null,outside=false,epoch=1,units=1,party=false,assisted=false,continuous=true,dt=1000,credited=dt,missing=false,fresh=true}: FrameOptions={}) {
            if(spawn)life++;
            at+=dt; const local='life'+life;
            return m.acceptMask({kind:'frame',version:1,stream:'stream1',life:local,localLife:local,ownedLives:units===1?[local]:[local,'otherlife'],seq:++seq,at,eligible:true,continuity:continuous,spawnConfirmed:spawn,
                world:{mass,count,intervalMs:Math.min(credited,1000)},
                rank:{rank,owner:rank===null?null:local,fresh,population:10,epoch,listed:10,outside},
                combat,consumption:assisted?[{kind:'eat',target:'ejected',mass:12}]:[],
                observed:{incomplete:missing?[{family:'observe.units',reason:'missing'}]:[],units:Array.from({length:units},(_,i)=>({life:i?'otherlife':local,earning:!i,state:'alive',input:!i,cells:count,mass})),party:{mode:'agario.ffa',token:party,relayClaims:party?1:0,membership:party?'claimed':'unknown'}}});
        }
        return {m,eat,frame,p:()=>m.checkpoint().data as Progress};
    };
    let d=driver();
    for(let i=0;i<3;i++){d.frame({mass:300,spawn:true});d.frame({mass:5000,combat:[d.eat(3000)]});}
    eq('wolf three lives',d.p().wolf,3);
    d.frame({mass:6000,combat:[d.eat(3000)]});eq('wolf cannot duplicate same life',d.p().wolf,3);
    d=driver();d.frame({spawn:true,mass:300});d.frame({party:true,mass:500});d.frame({mass:5000,combat:[d.eat(3000)]});eq('party interrupts life',d.p().wolf,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({assisted:true,mass:500});d.frame({mass:5000,combat:[d.eat(3000)]});eq('feeding evidence interrupts life',d.p().wolf,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({units:2,mass:500});d.frame({mass:5000,combat:[d.eat(3000)]});eq('multibox interrupts life',d.p().wolf,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({continuous:false,mass:500});d.frame({mass:5000,combat:[d.eat(3000)]});eq('gap interrupts life',d.p().wolf,0);
    d=driver();d.frame({spawn:true});for(let i=0;i<5;i++)d.frame({combat:Array.from({length:10},()=>d.eat(500))});eq('five clean disjoint sequences',d.p().outnumbered,5);
    d=driver();d.frame({spawn:true});d.frame({combat:[...Array.from({length:10},()=>d.eat(500)),d.eat(100,'loss')]});eq('same-packet loss rejects clean sequence',d.p().outnumbered,0);
    d=driver();d.frame({spawn:true});d.frame({combat:Array.from({length:9},()=>d.eat(500))});for(let i=0;i<91;i++)d.frame();d.frame({combat:[d.eat(500)]});eq('expired attack window',d.p().outnumbered,0);
    d=driver();d.frame({spawn:true,mass:10000});for(let i=0;i<5;i++){const t='attacker'+i;d.frame({mass:5500,combat:[d.eat(4500,'loss',t)]});d.frame({mass:10000,combat:[d.eat(4500,'enemy',t)]});}eq('five exact revenge captures',d.p().revenge,5);
    d=driver();d.frame({spawn:true,mass:10000});d.frame({mass:5500,combat:[d.eat(4500,'loss','attacker')]});d.frame({mass:10000,combat:[d.eat(4500,'enemy','different')]});eq('wrong attacker does not count',d.p().revenge,0);
    d=driver();d.frame({spawn:true,mass:10000});d.frame({mass:5500,combat:[d.eat(4500,'loss','attacker')]});for(let i=0;i<121;i++)d.frame({mass:5500});d.frame({mass:10000,combat:[d.eat(4500,'enemy','attacker')]});eq('revenge timeout',d.p().revenge,0);
    d=driver();d.frame({spawn:true,count:8});for(let i=0;i<3;i++)d.frame({count:8,combat:[d.eat(10000)]});eq('three fragmented sequences',d.p().army,3);
    d=driver();d.frame({spawn:true,count:7});d.frame({count:8,combat:[d.eat(10000)]});eq('crossing eight cells does not count',d.p().army,0);
    d=driver();d.frame({spawn:true,count:8});d.frame({count:8,combat:[d.eat(6000)]});d.frame({count:7});d.frame({count:8,combat:[d.eat(6000)]});eq('fragment discontinuity resets mass',d.p().army,0);
    d=driver();for(let j=0;j<3;j++){d.frame({spawn:true,mass:300,outside:true});d.frame({mass:30000,rank:1,epoch:2,combat:[d.eat(30000)]});for(let i=0;i<300;i++)d.frame({mass:30000,rank:1,epoch:2});}eq('three five-minute solo first-place lives',d.p().king,3);
    d=driver();d.frame({spawn:true,mass:300,outside:true});d.frame({mass:30000,rank:1,epoch:2,combat:[d.eat(30000)]});for(let i=0;i<299;i++)d.frame({mass:30000,rank:1,epoch:2});eq('299 seconds does not count',d.p().king,0);d.frame({mass:30000,rank:2,epoch:3});d.frame({mass:30000,rank:1,epoch:4});for(let i=0;i<299;i++)d.frame({mass:30000,rank:1,epoch:4});eq('rank interruption resets time',d.p().king,0);
    d=driver();d.frame({spawn:true,mass:300,outside:false});d.frame({mass:30000,rank:1,epoch:2,combat:[d.eat(30000)]});for(let i=0;i<301;i++)d.frame({mass:30000,rank:1,epoch:2});eq('unknown outside rank does not count',d.p().king,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({mass:5000,combat:[d.eat(3000)]});let cp=d.m.checkpoint();d=driver(cp);eq('durable progress round trip',d.p().wolf,1);
    let rejected=false;try{day.create({...cp,data:{...(cp.data as Progress),wolf:4}})}catch(e){rejected=true;}eq('invalid checkpoint rejected',rejected,true);
    d=driver();d.frame({spawn:true,mass:300});d.frame({missing:true,mass:5000,combat:[d.eat(3000)]});eq('incomplete observed family rejects credit',d.p().wolf,0);
    d=driver();d.frame({spawn:true,mass:300});d.frame({mass:300,dt:0});d.frame({mass:5000,combat:[d.eat(3000)]});eq('same-time committed update preserves continuity',d.p().wolf,1);

    // Actual branch adapter and SDK, with synthetic collector records (not live captures).
    const {C,A} = (new Function(core+'\n'+adapterCode+'\nreturn {C:DailyTrophies,A:LMTrophyAdapter};') as () => { C: TrophySdkGlobal; A: LmTrophyAdapterApi })();
    const integratedDay = await C.loadDay('01-05',1,()=>(new Function('DailyTrophies',dayCode) as (C: TrophySdkGlobal) => Promise<unknown>)(C)); // loadDay awaits what the script returns (nothing)
    eq('Legend Mod FFA capability negotiation',C.negotiate(integratedDay.requiredCapabilities,A.descriptor,A.mode).ok,true);
    eq('Party mode not negotiated',C.negotiate(integratedDay.requiredCapabilities,A.descriptor,'agario.party').ok,false);
    const tasks: Task[]=[], days=new Map<string, TrophyDayRecord>(), awards=new Map<string, TrophyAward>(), announced: TrophyAward[]=[];
    const clone=<T,>(x: T): T=>JSON.parse(JSON.stringify(x)) as T;
    const store: TrophyLedgerStore={
        async read(key){return {record:days.has(key)?clone(days.get(key)!):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+'|')).map(a=>a.slot)};},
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
    const p: TrophyPlatform={session:'test',mono:()=>clock,wall:()=>Date.UTC(2027,0,5,12),schedule(fn,ms){const t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true;};},openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==='01-05'?integratedDay:null,onAward(a){announced.push(a);},onChange(){}};
    const h=A.createLegendModAdapter({session:'S5',mono:()=>clock,status:()=>({scope:'local',mode:'agario.ffa',eligible:true,reason:''})});
    const raw: TrophyEvidenceMessage[]=[], spy: TrophyGameEvidenceAdapter={descriptor:h.adapter.descriptor,subscribe(req,sink){return h.adapter.subscribe(req,{publish(m){raw.push(m);sink.publish(m);}});}};
    const att=await C.create(p).attach(spy);await att.ready;await flush();
    let life=0,packet=0,inc=0;
    const rec=(o: RecordFields)=>{clock+=40;h.record({t:clock,conn:1,life,epoch:1,packet:0,...o} as LmLiveEvidenceInputV2);};
    function world(mass: number,enemyMass=0,party=false,options: WorldOptions={}){
        const n=++packet,own=life*1000, ownCells=options.cells||[own,mass], count=ownCells.length/2;
        const captures=options.captures|| (enemyMass ? [{mass:enemyMass}] : []);
        for (const e of captures) {
            const victim=e.id||++inc+100000, eater=e.eater||own;
            rec({kind:'eat',packet:n,target:'cell',id:victim,eater,mass:e.mass});
            h.detail({kind:'x.eat',packet:n,victim,eater,victimRole:'player',eaterRole:'own',mass:e.mass,eaterMass:Math.max(1,mass-e.mass),ordinary:false});
        }
        for(const e of options.losses||[]) {
            rec({kind:'loss',packet:n,by:'cell',id:e.victim,mass:e.mass});
            h.detail({kind:'x.eat',packet:n,victim:e.victim,eater:e.eater,victimRole:'own',eaterRole:'player',mass:e.mass,eaterMass:e.eaterMass||5000,ordinary:false});
        }
        h.detail({kind:'x.units',packet:n,keys:[''],data:[1,1,count,mass]});
        h.detail({kind:'x.party',mode:':ffa',token:party,relayClaims:party?1:0});
        h.detail({kind:'x.world',packet:n,cells:ownCells,units:[],multibox:false,unexplained:false});
        const dt=options.dt||40;
        clock+=dt-40;
        rec({kind:'world',packet:n,mass,cells:count,dt,fed:false});
    }
    function spawn(){life++;rec({kind:'life.start',joined:false});}
    function endLife(){rec({kind:'life.end',cause:'death'});}
    for(let i=0;i<3;i++){spawn();world(300);world(5000,3000);endLife();await flush();}
    // Ten distinct cells per clean window, five windows.
    spawn();world(5000);let mass=5000;
    for(let i=0;i<50;i++){mass+=500;world(mass,500);if(i%10===9)await flush();}
    endLife();await flush();
    // Five independent exact-incarnation counterattacks; the victim is an owned split cell.
    spawn();world(10000);
    for(let i=0;i<5;i++){
        const own=life*1000, child=own+1, enemy=200000+i;
        h.detail({kind:'x.split',t:clock});
        world(10000,0,false,{cells:[own,5500,child,4500]});
        world(5500,0,false,{losses:[{victim:child,eater:enemy,mass:4500}]});
        world(11000,0,false,{captures:[{id:enemy,mass:5500}]});
        // Use the recovered baseline for the next observed life.
        endLife();await flush();
        if(i!==4){spawn();world(10000);}
    }
    // Three 10k fragmented combat sequences.
    spawn();
    const root=life*1000;world(16000);
    for(const count of [2,4,8]){
        h.detail({kind:'x.split',t:clock});
        world(16000,0,false,{cells:Array.from({length:count},(_,i)=>[root+i,16000/count]).flat()});
    }
    mass=16000;
    for(let i=0;i<3;i++){
        mass+=10000;
        world(mass,10000,false,{cells:[root,mass-7*2000,...Array.from({length:7},(_,i)=>[root+i+1,2000]).flat()]});
    }
    endLife();await flush();
    // Five consecutive credited minutes on a fresh first-place leaderboard, three lives.
    for(let k=0;k<3;k++){
        spawn();world(300);
        rec({kind:'rank',rank:0,listed:10});world(300);
        world(30300,30000);rec({kind:'rank',rank:1,listed:10});world(30300);
        for(let i=0;i<1200;i++){
            if(i%4===0)rec({kind:'rank',rank:1,listed:10});
            world(30300,0,false,{dt:250});
            if(i%30===29)await flush();
        }
        endLife();await flush();
    }
    await flush();
    const diag=att.diagnostics();
    const cpData=[...days.values()][0]?.group?.checkpoint?.data as Progress | undefined;
    // The store is written on a scheduled save, so drain scheduled saves during detach.
    const det=att.detach();await flush();await det;
    const saved=[...days.values()][0]?.group?.checkpoint?.data as Progress | undefined || cpData;
    eq('adapter -> SDK -> durable wolf progress',saved?.wolf,3);
    eq('adapter -> SDK -> actual trophy award',[...awards.values()].filter(a=>a.slot===1).length,1);
    eq('adapter -> SDK -> clean attack progress',saved?.outnumbered,5);
    eq('adapter -> SDK -> counterattack progress',saved?.revenge,5);
    eq('adapter -> SDK -> fragmentation progress',saved?.army,3);
    eq('adapter -> SDK -> fresh first-place progress',saved?.king,3);
    eq('adapter -> SDK -> all five awards',[...awards.values()].length,5);
    eq('adapter -> SDK -> fifteen trophies',[...awards.values()].reduce((sum,a)=>sum+a.slot,0),15);
    eq('adapter -> SDK no malformed messages',diag.counters.malformed,0);
    eq('adapter -> SDK no evaluator faults',diag.counters.faults,0);

    return passes;
}

import fs = require('node:fs'); import path = require('node:path');
const core=fs.readFileSync(path.join(__dirname,'../../src/core/trophy-core.js'),'utf8');
const day=fs.readFileSync(path.join(__dirname,'day.js'),'utf8');
const adapter=fs.readFileSync(path.join(__dirname,'../../adapters/legend-mod/legend-mod-adapter.js'),'utf8');
runTests(core,day,adapter).then(n=>console.log('January 5 solo candidate: '+n+' checks passed'),e=>{console.error(e);process.exitCode=1;});
