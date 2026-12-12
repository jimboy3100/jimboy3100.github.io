/* Runs with actual SDK and adapter scripts. */
const fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
(async()=>{
const sdk=new Function(read('../../src/core/trophy-core.js')+'\nreturn DailyTrophies;')();
const A=new Function('DailyTrophies',read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn LMTrophyAdapter;')(sdk);
const day=await sdk.loadDay('01-08',2,()=>new Function('DailyTrophies',read('day.js'))(sdk));
let n=0;const eq=(s,a,b)=>{if(a!==b)throw Error(s+': '+a+' != '+b);n++;};
eq('Party opt-in negotiates',sdk.negotiate(day.requiredCapabilities,A.partyLocalDescriptor,A.partyLocalMode).ok,true);
eq('FFA descriptor rejects Party',sdk.negotiate(day.requiredCapabilities,A.descriptor,A.mode).ok,false);
eq('strict cooperation remains unavailable',sdk.negotiate([{id:'source.agario.party',minimumRevision:1}],A.partyLocalDescriptor,A.partyLocalMode).ok,false);
eq('Party descriptor rejects FFA mode',sdk.negotiate(day.requiredCapabilities,A.partyLocalDescriptor,A.mode).ok,false);
const driver=(cp=null)=>{const m=day.create(cp);let seq=0,at=0,life=1;return{m,p:()=>m.checkpoint().data,frame(opt={}){if(opt.spawn)life++;const l='life'+life;at+=opt.dt??1000;let mass=opt.mass??3500,rank=opt.rank??null;return m.acceptMask({kind:'frame',version:1,stream:'stream',life:l,localLife:l,ownedLives:opt.multi?[l,'other']:[l],seq:++seq,at,eligible:opt.eligible!==false,continuity:opt.gap!==true,spawnConfirmed:seq===1||!!opt.spawn,world:{mass,count:1,intervalMs:opt.interval??1000},rank:{owner:rank===null?null:l,rank,fresh:opt.fresh!==false,population:10,epoch:opt.epoch??1},consumption:opt.capture?Array.from({length:opt.capture},()=>({kind:'eat',target:'cell',mass:250})):[],observed:{incomplete:[],units:[{life:l,earning:true,state:'alive',input:true,cells:1,mass}],party:{mode:opt.ffa?':ffa':':party',token:opt.token!==false,relayClaims:opt.claims??1,membership:opt.claims===0?'unknown':'claimed'},inputs:Array.from({length:opt.eject??0},()=>({life:l,action:'eject',t:at}))}});}};};
let d=driver();d.frame();for(let i=0;i<299;i++)d.frame();eq('299 seconds',d.p().survival,0);d.frame();eq('300 seconds',d.p().survival,1);
d=driver();for(let i=0;i<310;i++)d.frame({claims:0});eq('no relay claims',d.p().survival,0);
d=driver();for(let i=0;i<310;i++)d.frame({ffa:true});eq('FFA',d.p().survival,0);
d=driver();for(let i=0;i<310;i++)d.frame({multi:true});eq('Multibox',d.p().survival,0);
d=driver();for(let i=0;i<3;i++){d.frame({spawn:true});d.frame({eject:25});d.frame({eject:25});d.frame({eject:25});d.frame({eject:25});}eq('three distinct feeding lives',d.p().feeding,3);
d=driver();d.frame();d.frame({eject:25});d.frame({eject:25});d.frame({eject:25});d.frame({eject:25});eq('same life cannot repeat',d.p().feeding,1);
d=driver();d.frame();d.frame({gap:true});d.frame({eject:25});d.frame({eject:25});d.frame({eject:25});d.frame({eject:25});eq('interrupted life cannot feed',d.p().feeding,0);
d=driver();d.frame();d.frame({capture:20});eq('capture count',d.p().captures,20);eq('capture mass',d.p().captureMass,5000);
d=driver();d.frame({rank:1});d.frame({rank:2,eject:25});d.frame({rank:2,eject:25});eq('crown completed',d.p().crown,1);
d=driver();d.frame({rank:1});d.frame({rank:2,eject:25});d.frame({rank:2,eject:25,fresh:false});eq('stale board',d.p().crown,0);
d=driver();d.frame({rank:3});for(let i=0;i<59;i++)d.frame({rank:3});eq('59 seconds',d.p().top,0);d.frame({rank:3});eq('60 seconds',d.p().top,1);
d=driver();d.frame({rank:3});for(let i=0;i<59;i++)d.frame({rank:3});d.frame({rank:4});d.frame({rank:3});eq('rank interruption',d.p().top,0);
d=driver();d.frame();d.frame({capture:20});const cp=d.m.checkpoint();eq('checkpoint restore',driver(cp).p().captures,20);
let rejected=false;try{day.create({...cp,data:{...cp.data,captures:21}})}catch(e){rejected=true;}eq('invalid checkpoint',rejected,true);
console.log('January 8 r2: '+n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
