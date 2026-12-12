async function runTests(core, code, adapterCode, description) {
    const sdk=new Function(core+'\nreturn DailyTrophies;')();
    const day=await sdk.loadDay('01-08',1,()=>new Function('DailyTrophies',code)(sdk));
    let passes=0;
    const eq=(name,a,b)=>{if(a!==b) throw Error(name+': '+a+' != '+b);passes++;};
    const driver=(cp=null)=>{
        const m=day.create(cp);let seq=0,at=0,event=0;
        const member=(life,mass=2000,rank=null)=>({life,mass,rank});
        const transfer=(recipient,mass=1200)=>({kind:'transfer',seq:++event,donor:'self',recipient,mass});
        const capture=(eater,enemy,eliminated=false)=>({kind:'capture',seq:++event,eater,enemy,mass:100,eliminated});
        const frame=({members=[member('self'),member('ally')],events=[],dt=1000,interval=dt,stream='room1',eligible=true,continuity=true,party=true,units=1,missing=false,fresh=true,skip=false}={})=>{
            at+=dt;if(skip)seq++;
            const local=members.find(x=>x.life==='self');
            return m.acceptMask({kind:'frame',version:1,stream,life:'self',localLife:'self',ownedLives:units===1?['self']:['self','box2'],seq:++seq,at,eligible,continuity,spawnConfirmed:seq===1,
                world:{mass:local.mass,count:1,intervalMs:Math.min(interval,1000)},
                rank:{owner:local.rank===null?null:'self',rank:local.rank,fresh,population:10,epoch:seq},
                observed:{incomplete:[],units:Array.from({length:units},(_,i)=>({life:i?'box2':'self',earning:!i,state:'alive',input:!i,cells:1,mass:local.mass})),party:{mode:party?':party':':ffa',token:party,relayClaims:2,membership:'claimed'}},
                ...(missing?{}:{partyTeam:{complete:true,boardFresh:fresh,members,events}})});
        };
        return {m,member,transfer,capture,frame,p:()=>m.checkpoint().data};
    };
    let d=driver();
    d.frame();for(let i=0;i<299;i++)d.frame();eq('299 seconds',d.p().brothers,0);d.frame();eq('five minutes',d.p().brothers,1);
    d=driver();d.frame();for(let i=0;i<299;i++)d.frame();d.frame({members:[d.member('self'),d.member('different')]});eq('different teammate resets pair',d.p().brothers,0);
    d=driver();d.frame();for(let i=0;i<299;i++)d.frame();d.frame({skip:true});eq('sequence gap resets pair',d.p().brothers,0);
    d=driver();for(let i=0;i<310;i++)d.frame({units:2});eq('Multibox rejected',d.p().brothers,0);
    d=driver();for(let i=0;i<310;i++)d.frame({party:false});eq('FFA rejected',d.p().brothers,0);
    d=driver();for(let i=0;i<310;i++)d.frame({missing:true});eq('relay claims alone never count',d.p().brothers,0);
    d=driver();for(let i=0;i<310;i++)d.frame({eligible:false});eq('ineligible rejected',d.p().brothers,0);
    d=driver();for(let i=0;i<3;i++){let id='ally'+i;d.frame({members:[d.member('self'),d.member(id,200)]});d.frame({members:[d.member('self'),d.member(id,1600)],events:[d.transfer(id)]});}eq('three recoveries',d.p().lifeline,3);
    d=driver();for(let i=0;i<2;i++){d.frame({members:[d.member('self'),d.member('ally',200)]});d.frame({members:[d.member('self'),d.member('ally',1600)],events:[d.transfer('ally')]});}eq('same teammate life counts once',d.p().lifeline,1);
    d=driver();d.frame({members:[d.member('self'),d.member('ally',200)]});d.frame({members:[d.member('self'),d.member('ally',1600)]});eq('unassisted growth rejected',d.p().lifeline,0);
    d=driver();d.frame({members:[d.member('self'),d.member('ally',200)]});d.frame({members:[d.member('self'),d.member('ally',1600)],events:[d.transfer('ally',1199)]});eq('insufficient transfer rejected',d.p().lifeline,0);
    d=driver();d.frame();for(let i=0;i<10;i++){let id='enemy'+i;d.frame({events:[d.capture('self',id),d.capture('ally',id,true)]});}eq('ten shared eliminations',d.p().partners,10);
    d=driver();d.frame();d.frame({events:[d.capture('self','enemy'),d.capture('ally','other',true)]});eq('different opponent rejected',d.p().partners,0);
    d=driver();d.frame();d.frame({events:[d.capture('self','enemy'),d.capture('ally','enemy')]});eq('no confirmed elimination',d.p().partners,0);
    d=driver();d.frame();d.frame({events:[d.capture('self','enemy')]});for(let i=0;i<61;i++)d.frame();d.frame({events:[d.capture('ally','enemy',true)]});eq('expired capture rejected',d.p().partners,0);
    d=driver();d.frame();d.frame({events:[d.capture('self','enemy'),d.capture('ally','enemy',true)]});d.frame({events:[d.capture('self','enemy'),d.capture('ally','enemy',true)]});eq('same enemy life counts once',d.p().partners,1);
    d=driver();d.frame({members:[d.member('self',3000,1),d.member('ally',2000,2)]});d.frame({members:[d.member('self',2000,2),d.member('ally',3000,1)],events:[d.transfer('ally')]});eq('crown handoff',d.p().crown,1);
    d=driver();d.frame({members:[d.member('self',3000,1),d.member('ally',2000,2)]});d.frame({members:[d.member('self',2000,2),d.member('ally',3000,1)]});eq('unassisted rank handoff rejected',d.p().crown,0);
    d=driver();d.frame({members:[d.member('self',3000,1),d.member('ally',2000,2)]});d.frame({members:[d.member('self',2000,2),d.member('ally',3000,1)],events:[d.transfer('ally')],fresh:false});eq('stale rank handoff rejected',d.p().crown,0);
    d=driver();let top=[d.member('self',2000,2),d.member('a',3000,1),d.member('b',1500,3)];d.frame({members:top});for(let i=0;i<59;i++)d.frame({members:top});eq('59 seconds top three',d.p().domination,0);d.frame({members:top});eq('60 seconds top three',d.p().domination,1);
    d=driver();top=[d.member('self',2000,2),d.member('a',3000,1),d.member('b',1500,3)];d.frame({members:top});for(let i=0;i<59;i++)d.frame({members:top});d.frame({members:top,fresh:false});d.frame({members:top});eq('stale board resets domination',d.p().domination,0);
    d=driver();top=[d.member('self',2000,4),d.member('a',3000,1),d.member('b',1500,2),d.member('c',1400,3)];for(let i=0;i<70;i++)d.frame({members:top});eq('local must be top three',d.p().domination,0);
    d=driver();d.frame();d.frame({events:[d.capture('self','enemy'),d.capture('ally','enemy',true)]});const cp=d.m.checkpoint();d=driver(cp);eq('checkpoint restores completed count',d.p().partners,1);
    let rejected=false;try{day.create({...cp,data:{...cp.data,partners:11}})}catch(e){rejected=true;}eq('invalid checkpoint rejected',rejected,true);
    d=driver();d.frame();let duplicate=d.capture('self','enemy');d.frame({events:[duplicate]});rejected=false;try{d.frame({events:[duplicate]})}catch(e){rejected=true;}eq('duplicate event rejected',rejected,true);
    d=driver();d.frame();d.frame({events:[d.capture('ally','terminal',true)]});d.frame({events:[d.capture('self','terminal'),d.capture('ally','terminal',true)]});eq('uncredited terminal life cannot be reused',d.p().partners,0);
    d=driver();d.frame({events:[d.capture('ally','terminal',true)]});d.frame({events:[d.capture('self','terminal'),d.capture('ally','terminal',true)]});eq('terminal on first frame cannot be reused',d.p().partners,0);
    d=driver();d.frame();for(let i=0;i<257;i++)d.frame({events:[d.capture('ally','terminal'+i,true)]});d.frame({events:[d.capture('self','newEnemy'),d.capture('ally','newEnemy',true)]});eq('terminal overflow fails closed',d.p().partners,0);
    d=driver();d.frame({members:[d.member('self'),d.member('ally',200)]});for(let i=0;i<121;i++)d.frame({members:[d.member('self'),d.member('ally',200)]});d.frame({members:[d.member('self'),d.member('ally',1600)],events:[d.transfer('ally')]});eq('expired recovery rejected',d.p().lifeline,0);
    d=driver();d.frame({members:[d.member('self',3000,1),d.member('ally',2000,2)]});d.frame({members:[d.member('self',3000,1)]});d.frame({members:[d.member('self',2000,2),d.member('ally',3000,1)],events:[d.transfer('ally')]});eq('ally disappearance breaks crown continuity',d.p().crown,0);
    d=driver();const first=[d.member('self',3000,1),d.member('ally',2000,2)];d.frame({members:first});for(let i=0;i<302;i++)d.frame({members:first});d.frame({members:[d.member('self',2000,2),d.member('ally',3000,1)],events:[d.transfer('ally')]});eq('expired crown cannot rearm while still first',d.p().crown,0);
    eq('unavailable party revision is explicit',day.requiredCapabilities.find(x=>x.id==='party.ownership').minimumRevision,2);
    const A=new Function('DailyTrophies',adapterCode+'\nreturn LMTrophyAdapter;')(sdk);
    const party=sdk.negotiate(day.requiredCapabilities,A.descriptor,'agario.party');
    eq('actual adapter refuses cooperative Party',party.ok,false);
    eq('party ownership unavailable',party.missing.some(x=>x.id==='party.ownership'),true);
    eq('official Party capability unavailable',party.missing.some(x=>x.id==='source.agario.party'),true);
    eq('actual FFA mode cannot activate cooperative day',sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,false);
    eq('metadata and code capabilities agree',JSON.stringify(description.capabilities.slice().sort()),JSON.stringify(day.requiredCapabilities.map(x=>x.id)));
    eq('exactly 15 trophies',description.trials.reduce((n,t)=>n+t.trophies,0),15);
    return passes;
}
if(typeof module!=='undefined' && require.main===module) {
    const fs=require('node:fs'),path=require('node:path');
    runTests(fs.readFileSync(path.join(__dirname,'../../src/core/trophy-core.js'),'utf8'),fs.readFileSync(path.join(__dirname,'day.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../../adapters/legend-mod/legend-mod-adapter.js'),'utf8'),JSON.parse(fs.readFileSync(path.join(__dirname,'description.json'),'utf8'))).then(n=>console.log('January 8 candidate: '+n+' checks passed'),e=>{console.error(e);process.exitCode=1;});
}
