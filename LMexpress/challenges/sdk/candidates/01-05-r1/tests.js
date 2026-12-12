async function runTests(core, dayCode) {
    const sdk = new Function(core + '\nreturn DailyTrophies;')();
    const day = await sdk.loadDay('01-05',1,()=>new Function('DailyTrophies',dayCode)(sdk));
    let passes=0;
    const eq=(name,a,b)=>{if(a!==b) throw Error(name+': '+a+' != '+b);passes++;};
    const driver=(checkpoint=null)=>{
        const m=day.create(checkpoint);let seq=0,at=0,life=0,id=0;
        function eat(mass, kind='enemy', target) {
            const n='cell'+(++id), victim=kind==='loss'?n:target||n, eater=kind==='loss'?target||'enemy'+id:'own'+life;
            return {kind,mass,victim,eater,victimOwner:kind==='loss'?'life'+life:'remote'+id,eaterOwner:kind==='loss'?'remote'+id:'life'+life};
        }
        function frame({mass=5000,count=1,spawn=false,combat=[],rank=null,outside=false,epoch=1,units=1,party=false,assisted=false,continuous=true,dt=1000,credited=dt,missing=false,fresh=true}={}) {
            if(spawn)life++;
            at+=dt; const local='life'+life;
            return m.acceptMask({kind:'frame',version:1,stream:'stream1',life:local,localLife:local,ownedLives:units===1?[local]:[local,'otherlife'],seq:++seq,at,eligible:true,continuity:continuous,spawnConfirmed:spawn,
                world:{mass,count,intervalMs:Math.min(credited,1000)},
                rank:{rank,owner:rank===null?null:local,fresh,population:10,epoch,listed:10,outside},
                combat,consumption:assisted?[{kind:'eat',target:'ejected',mass:12}]:[],
                observed:{incomplete:missing?[{family:'observe.units',reason:'missing'}]:[],units:Array.from({length:units},(_,i)=>({life:i?'otherlife':local,earning:!i,state:'alive',input:!i,cells:count,mass})),party:{mode:'agario.ffa',token:party,relayClaims:party?1:0,membership:party?'claimed':'unknown'}}});
        }
        return {m,eat,frame,p:()=>m.checkpoint().data};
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
    let rejected=false;try{day.create({...cp,data:{...cp.data,wolf:4}})}catch(e){rejected=true;}eq('invalid checkpoint rejected',rejected,true);
    d=driver();d.frame({spawn:true,mass:300});d.frame({missing:true,mass:5000,combat:[d.eat(3000)]});eq('incomplete observed family rejects credit',d.p().wolf,0);
    return passes;
}

const fs=require('node:fs'),path=require('node:path');
const core=fs.readFileSync(path.join(__dirname,'../../src/core/trophy-core.js'),'utf8');
const day=fs.readFileSync(path.join(__dirname,'day.js'),'utf8');
runTests(core,day).then(n=>console.log('January 5 solo candidate: '+n+' checks passed'),e=>{console.error(e);process.exitCode=1;});
