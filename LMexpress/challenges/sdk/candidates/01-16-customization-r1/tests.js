/* Isolated synthetic candidate checks. Run node tests.js; does not certify the adapter. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const read = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
(async () => {
    const core = read('../../src/core/trophy-core.js');
    const sdk = new Function(core + '\nreturn DailyTrophies;')();
    const day = await sdk.loadDay('01-16', 1, () => new Function('DailyTrophies', read('day.js'))(sdk));
    const desc = JSON.parse(read('description.json'));
    let checks = 0;
    const eq = (a,b) => { assert.deepEqual(a,b); checks++; };
    const base = { complete:true, revision:1, theme:'builtin', customChanges:0, physics:'classic', mapGuides:true, sectorsX:5, sectorsY:5, batteryPreset:false };
    function driver(cp = null) {
        const m = day.create(cp); let seq=0, at=0, life=0, last;
        function send({ spawn=false, mass=100, count=1, config={}, x=10, y=10, cell='own', dt=1000, interval, rank=null, fresh=true, owner, stream='s', eligible=true, continuity=true, missing=false, units=1, sourceRevision=1, border={minX:0,minY:0,maxX:500,maxY:500}, skip=0, absent=false }={}) {
            if(spawn) life++; const local='life'+life; at+=dt; seq+=1+skip;
            last={kind:'frame',version:1,stream,life:local,localLife:local,ownedLives:units===1?[local]:[local,'unit'],seq,at,eligible,continuity,spawnConfirmed:spawn,
                world:{mass,count,intervalMs:interval??(spawn?0:dt)},presentation:absent?undefined:{...base,...config},
                rank:{owner:owner??local,rank,fresh,population:100,epoch:1},
                observed:{incomplete:missing?[{family:'observe.own-cells',reason:'missing'}]:[],source:{revision:sourceRevision,game:'agario',mode:'agario.ffa',protocol:'synthetic',cellsMax:16,features:[],border},ownCells:count===1?[{id:cell,x,y,r:10,mass}]:[]}};
            return m.acceptMask(last);
        }
        return {m,send,p:()=>m.checkpoint().data,repeat:()=>m.acceptMask(last)};
    }
    eq(day.requiredCapabilities.map(x=>x.id),desc.capabilities);
    eq(desc.trials.reduce((n,t,i)=>n+(t.slot===i+1&&t.trophies===i+1?t.trophies:100),0),15);
    let d=driver(); d.send({spawn:true}); for(let i=0;i<119;i++)d.send(); eq(d.p().themeMs,119000); eq(d.send()&1,1); eq(d.repeat(),0);
    d=driver(); d.send({spawn:true});for(let i=0;i<70;i++)d.send();d.send({config:{revision:2}});for(let i=0;i<60;i++)d.send({config:{revision:2}});eq(d.p().themeMs,70000);
    d=driver();d.send({spawn:true});d.send({dt:999.75});d.send({dt:999.75});eq(d.p().themeMs,1999);
    d=driver();d.send({spawn:true});for(let i=0;i<60;i++)d.send();d=driver(d.m.checkpoint());d.send({spawn:true});for(let i=0;i<60;i++)d.send();eq(d.p().themeMs,60000);
    d=driver();d.send({spawn:true});for(const x of [110,210,310,410])d.send({x});eq(d.p().sectors,5);
    d=driver();d.send({spawn:true});for(let i=0;i<10;i++)d.send();eq(d.p().sectors,1);
    for(const broken of [{missing:true},{count:2},{config:{revision:2,mapGuides:false}},{sourceRevision:2},{cell:'changed'},{x:-1},{border:null},{skip:1}]){
        d=driver();d.send({spawn:true});d.send({x:110});d.send({x:210});d.send(broken);d.send({x:310,config:broken.config??{},sourceRevision:broken.sourceRevision??1,cell:broken.cell??'own'});d.send({x:410,config:broken.config??{},sourceRevision:broken.sourceRevision??1,cell:broken.cell??'own'});eq(d.p().sectors,3);
    }
    d=driver();d.send({spawn:true,config:{sectorsX:2,sectorsY:2}});for(const [x,y] of [[100,300],[300,100],[300,300]])d.send({x,y,config:{sectorsX:2,sectorsY:2}});eq(d.p().sectors,0);
    d=driver();d.send({spawn:true,x:0});for(const x of [125,250,375,500])d.send({x});eq(d.p().sectors,5);
    d=driver();for(const physics of ['classic','jelly','liquid']){d.send({spawn:true,config:{physics}});d.send({mass:1000,config:{physics}});}eq(d.p().shapes,7);
    d=driver();d.send({spawn:true});d.send({mass:1000,config:{revision:2,physics:'jelly'}});eq(d.p().shapes,0);
    d=driver();d.send({spawn:true,config:{batteryPreset:true}});d.send({rank:10,config:{batteryPreset:true}});eq(d.p().performance,1);
    for(const extra of [{fresh:false},{rank:11},{owner:'other'}]){d=driver();d.send({spawn:true,config:{batteryPreset:true}});d.send({rank:10,config:{batteryPreset:true},...extra});eq(d.p().performance,0);}
    d=driver();d.send({spawn:true});d.send({rank:1,config:{revision:2,batteryPreset:true}});eq(d.p().performance,0);
    d=driver();d.send({spawn:true,config:{theme:'custom',customChanges:5}});d.send({mass:4999,config:{theme:'custom',customChanges:5}});eq(d.p().architectMass,4999);eq(d.send({mass:5000,config:{theme:'custom',customChanges:5}})&16,16);
    d=driver();d.send({spawn:true,config:{theme:'custom',customChanges:4}});d.send({mass:5000,config:{theme:'custom',customChanges:4}});eq(d.p().architectMass,0);
    for(const extra of [{absent:true},{units:2},{continuity:false},{eligible:false},{dt:2000,interval:0},{config:{revision:2,theme:'custom',customChanges:5}}]){
        d=driver();d.send({spawn:true});d.send(extra);d.send({mass:1000,config:extra.config??{}});eq(d.p().shapes,0);
    }
    d=driver();d.send({spawn:true});assert.throws(()=>d.send({config:{physics:'jelly'}}));checks++;
    d=driver();d.send({spawn:true,config:{revision:2}});assert.throws(()=>d.send());checks++;
    const cp=driver().m.checkpoint();assert.throws(()=>day.create({...cp,data:{...cp.data,shapes:8}}));checks++;
    assert.throws(()=>day.create({...cp,data:{...cp.data,themeMs:1.5}}));checks++;
    const adapter=new Function(core+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn LMTrophyAdapter;')();
    eq(sdk.negotiate(day.requiredCapabilities,adapter.descriptor,'agario.ffa').ok,false);
    console.log('Master Your Mod: '+checks+' candidate checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
