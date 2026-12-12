/* Synthetic future-view rule tests. No claim of live adapter evidence. */
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const root = __dirname;
const corePath = fs.existsSync(path.join(root,'trophy-core.js')) ? path.join(root,'trophy-core.js') : path.join(root,'../../src/core/trophy-core.js');
async function run() {
    const sdk = new Function(fs.readFileSync(corePath,'utf8')+'\nreturn DailyTrophies;')();
    const day = await sdk.loadDay('01-12',1,async()=>new Function('DailyTrophies',fs.readFileSync(path.join(root,'day.js'),'utf8'))(sdk));
    let n=0;
    const eq=(name,a,b)=>{assert.equal(a,b,name);n++;};
    const rejects=(name,fn)=>{assert.throws(fn,undefined,name);n++;};
    function driver(cp=null) {
        const m=day.create(cp);let seq=0,at=0,event=0,victim=0,focus='p1';
        const capture=(eater,mass=1000,split=false,id='enemy-cell-'+(++victim))=>({kind:'capture',eater,mass,split,independent:true,victim:id,seq:++event,t:at+1});
        const sw=(to)=>{let from=focus;focus=to;return {kind:'switch',from,to,seq:++event,t:at+1};};
        const transfer=(donor,recipient,mass=500)=>({kind:'transfer',donor,recipient,mass,seq:++event,t:at+1});
        const unit=(life,mass)=>({life,earning:life==='p1',state:'alive',input:focus===life,cells:1,mass});
        function frame({events=[],dt=1000,masses=[2000,2000],other='p2',missing=false,eligible=true,continuity=true,skip=false,stream='room',incomplete=[],mode='agario.ffa'}={}) {
            at+=dt;if(skip)seq++;
            const units=[unit('p1',masses[0])];if(other)units.push(unit(other,masses[1]));
            return m.acceptMask({kind:'frame',version:1,stream,life:'p1',localLife:'p1',ownedLives:units.map(u=>u.life),seq:++seq,at,eligible,continuity,spawnConfirmed:seq===1,
                world:{mass:masses[0],count:1,intervalMs:Math.min(dt,1000)},
                observed:{incomplete,units},...(missing?{}:{multibox:{complete:true,mode,events}})});
        }
        return {m,frame,capture,sw,transfer,p:()=>m.checkpoint().data};
    }
    let d=driver();d.frame();
    d.frame({events:[d.capture('p1'),d.capture('p2')]});
    for(let i=0;i<178;i++)d.frame();
    eq('179 sec',d.p().survival,0);d.frame();eq('180 sec with captures from both',d.p().survival,1);
    d=driver();d.frame();d.frame({events:[d.capture('p1')]});for(let i=0;i<180;i++)d.frame();eq('one unit alone',d.p().survival,0);
    d=driver();d.frame();d.frame({events:[d.capture('p1'),d.capture('p2')]});for(let i=0;i<177;i++)d.frame();d.frame({masses:[999,2000]});d.frame();eq('mass dip resets survival',d.p().survival,0);
    d=driver();d.frame();for(let i=0;i<15;i++){let to=i%2?'p1':'p2';d.frame({events:[d.sw(to),d.capture(to,1000,true)]});}eq('15 verified split captures',d.p().switches,15);eq('both roles',d.p().switchRoles,3);
    d=driver();d.frame();d.frame({events:[d.sw('p2'),d.capture('p2',1000,false)]});eq('ordinary capture does not qualify',d.p().switches,0);
    d=driver();d.frame();d.frame({events:[d.sw('p2')]});for(let i=0;i<5;i++)d.frame();d.frame({events:[d.capture('p2',1000,true)]});eq('late split capture',d.p().switches,0);
    d=driver();d.frame();d.frame({events:[d.sw('p2'),d.capture('p2',1000,true),d.capture('p2',1000,true)]});eq('one attack per switch',d.p().switches,1);
    d=driver();d.frame();for(let i=0;i<10;i++)d.frame({events:[d.transfer('p1','p2'),d.capture('p2')]});eq('ten transfer attacks',d.p().transfers,10);
    d=driver();d.frame();d.frame({events:[d.transfer('p1','p2',499),d.capture('p2')]});eq('transfer below 500',d.p().transfers,0);
    d.frame({events:[d.transfer('p1','p2'),d.capture('p1')]});eq('wrong recipient',d.p().transfers,0);
    d.frame({events:[d.capture('p2',999)]});eq('enemy below 1000',d.p().transfers,0);
    for(let i=0;i<11;i++)d.frame();d.frame({events:[d.capture('p2')]});eq('expired transfer',d.p().transfers,0);
    d=driver();d.frame();for(let i=0;i<10;i++)d.frame({events:[d.capture('p1'),d.capture('p2')]});eq('ten paired attacks',d.p().doubles,10);
    d=driver();d.frame();d.frame({events:[d.capture('p1'),d.capture('p1')]});eq('same unit no double',d.p().doubles,0);
    for(let i=0;i<8;i++)d.frame();d.frame({events:[d.capture('p2')]});eq('late double',d.p().doubles,0);
    d=driver();d.frame();d.frame({events:[d.capture('p1'),d.capture('p2'),d.capture('p2')]});eq('no reusing capture',d.p().doubles,1);
    d=driver();d.frame();for(let i=0;i<10;i++)d.frame({events:[d.capture('p1'),d.capture('p2')],masses:[15000,15000]});eq('legend',d.p().legend,1);
    d=driver();d.frame();for(let i=0;i<10;i++)d.frame({events:[d.capture('p1'),d.capture('p2')],masses:[26000,4000]});eq('minimum each',d.p().legend,0);
    d=driver();d.frame();for(let i=0;i<9;i++)d.frame({events:[d.capture('p1'),d.capture('p2')],masses:[15000,15000]});d.frame({other:null});d.frame();d.frame({events:[d.capture('p1'),d.capture('p2')],masses:[15000,15000]});eq('unit death breaks legend',d.p().legend,0);
    d=driver();d.frame();d.frame({events:[d.transfer('p1','p2')]});d.frame({skip:true});d.frame({events:[d.capture('p2')]});eq('gap breaks transfer',d.p().transfers,0);
    d=driver();d.frame();d.frame({events:[d.capture('p1')]});d.frame({other:'p3'});d.frame({other:'p3',events:[d.capture('p3')]});eq('replacement life not paired',d.p().doubles,0);
    d=driver();d.frame();d.frame({events:[d.capture('p1'),d.capture('p2')],missing:true});eq('no future view no award',d.p().doubles,0);
    d.frame({events:[d.capture('p1'),d.capture('p2')],eligible:false});eq('ineligible',d.p().doubles,0);
    d.frame({events:[d.capture('p1'),d.capture('p2')],incomplete:[{family:'observe.units',reason:'missing'}]});eq('incomplete',d.p().doubles,0);
    d=driver();d.frame();d.frame({events:[d.capture('p1'),d.capture('p2')]});const cp=d.m.checkpoint();d=driver(cp);eq('durable doubles restored',d.p().doubles,1);
    rejects('invalid checkpoint',()=>day.create({...cp,data:{...cp.data,doubles:11}}));
    d=driver();d.frame();d.frame({events:[d.capture('p1',1000,false,'same')]});rejects('duplicate victim',()=>d.frame({events:[d.capture('p2',1000,false,'same')]}));
    d=driver();d.frame();rejects('own victim cannot be independent',()=>d.frame({events:[d.capture('p1',1000,false,'p2')]}));
    d=driver();d.frame();rejects('unverified victim',()=>d.frame({events:[{...d.capture('p1'),independent:false}]}));
    for(const id of ['observe.consumption','observe.input','observe.units'])eq(id+' revision gate',day.requiredCapabilities.find(x=>x.id===id).minimumRevision,2);
    rejects('current rev1 offers refused',()=>sdk.dispatcher(day,day.requiredCapabilities.map(x=>({id:x.id,revision:1}))));

    d=driver();d.frame();d.frame({events:[d.capture('p1'),d.capture('p1')]});d.frame({events:[d.capture('p2'),d.capture('p2')]});eq('two distinct pairs retained',d.p().doubles,2);
    d=driver();d.frame();d.frame({events:[d.transfer('p1','p2'),d.transfer('p1','p2')]});d.frame({events:[d.capture('p2'),d.capture('p2')]});eq('two distinct transfers retained',d.p().transfers,2);
    d=driver();d.frame();d.frame({other:null,events:[d.capture('p1',1000,false,'seen-alone')]});d.frame();rejects('no replay of capture seen during single-unit frame',()=>d.frame({events:[d.capture('p2',1000,false,'seen-alone')]}));
    d=driver();d.frame();d.frame({events:[d.capture('p1')]});for(let i=0;i<7;i++)d.frame();d.frame({events:[d.capture('p2')]});eq('8 second edge included',d.p().doubles,1);
    d=driver();d.frame();d.frame({events:[d.transfer('p1','p2')]});for(let i=0;i<9;i++)d.frame();d.frame({events:[d.capture('p2')]});eq('10 second edge included',d.p().transfers,1);
    d=driver();d.frame();d.frame({events:[d.sw('p2')]});for(let i=0;i<4;i++)d.frame();d.frame({events:[d.capture('p2',1000,true)]});eq('5 second edge included',d.p().switches,1);
    const adapterPath=fs.existsSync(path.join(root,'legend-mod-adapter.js'))?path.join(root,'legend-mod-adapter.js'):path.join(root,'../../adapters/legend-mod/legend-mod-adapter.js');
    const actualAdapter=new Function('DailyTrophies',fs.readFileSync(adapterPath,'utf8')+'\nreturn LMTrophyAdapter;')(sdk);
    const negotiation=sdk.negotiate(day.requiredCapabilities,actualAdapter.descriptor,'agario.ffa');
    eq('actual current adapter refuses candidate',negotiation.ok,false);
    // Contract 1.11.0 (#223 B1) gave observe.input a revision 2 with another meaning (the input device): this revision 1
    // must never be published, since it would negotiate that revision for its own unregistered one (INVENTORY B3-11).
    eq('two missing revision upgrades',negotiation.missing.filter(x=>x.reason==='revision').length,2);
    eq('Experimental refused by actual adapter',sdk.negotiate(day.requiredCapabilities,actualAdapter.descriptor,'agario.experimental').ok,false);
    eq('metadata requirements match',JSON.stringify(day.requiredCapabilities.map(x=>x.id)),JSON.stringify(JSON.parse(fs.readFileSync(path.join(root,'description.json'),'utf8')).capabilities));
    console.log('January 12 candidate: '+n+' checks passed');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
