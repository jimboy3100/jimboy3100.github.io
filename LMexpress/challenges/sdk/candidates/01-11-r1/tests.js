'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
(async()=>{
 const core=read('../../src/core/trophy-core.js');
 const sdk=new Function(core+'\nreturn DailyTrophies;')();
 const day=await sdk.loadDay('01-11',1,()=>new Function('DailyTrophies',read('day.js'))(sdk));
 let n=0;function eq(label,a,b){if(a!==b)throw Error(label+': '+a+' != '+b);n++;}
 const ally=(id='a',mass=1000,rank=9,life=id+'life')=>({id,life,mass,rank});
 function driver(cp=null){
  const m=day.create(cp);let at=0,seq=0,event=0;
  function step(members=[ally()],spokenTo=[],events=[],opt={}){
   const {dt=1000,view={},header={}}=opt;at+=dt;
   return m.acceptMask({kind:'frame',version:1,stream:'stream',life:'local',localLife:'local',ownedLives:['local'],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:false,strategy:{complete:true,mapReady:true,voiceConnected:true,intervalMs:Math.min(dt,1000),spokenTo,members,events,boardFresh:true,...view},...header});
  }
  function ev(kind='capture',id='a',episode=String(event+1)){return {seq:++event,kind,ally:id,episode};}
  return {m,step,ev,p:()=>m.checkpoint().data};
 }
 let d=driver();d.step([ally()],['a']);d.step([ally()],[],Array.from({length:15},()=>d.ev()));eq('capture threshold',d.p().captures,15);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],Array.from({length:10},()=>d.ev('escape')));eq('escape threshold',d.p().escapes,10);
 d=driver();d.step([ally('a',29000)],['a']);eq('mass crossing',d.step([ally('a',30000)])&4,4);
 d=driver();d.step([ally('a'),ally('b',1000,10)],['a','b']);eq('one ally insufficient',d.step([ally('a',1000,4),ally('b',1000,10)])&8,0);eq('two allies',d.step([ally('a',1000,4),ally('b',1000,5)])&8,8);
 d=driver();d.step([ally('a',100000,1)],['a']);for(let i=0;i<299;i++)d.step([ally('a',100000,1)],['a']);eq('crown near miss',d.p().crown,0);eq('crown complete',d.step([ally('a',100000,1)],['a'])&16,16);
 d=driver();d.step([ally()],[],[d.ev()]);eq('microphone connected alone',d.p().captures,0);
 d=driver();d.step([ally()],['a'],[d.ev()]);eq('same frame not guidance',d.p().captures,0);
 d=driver();d.step([ally()],['a']);const a=d.ev();d.step([ally()],[],[a]);d.step([ally()],[],[a]);eq('duplicate ordinal',d.p().captures,1);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev('escape','a','same')]);d.step([ally()],[],[d.ev('escape','a','same')]);eq('duplicate encounter',d.p().escapes,1);
 d=driver();d.step([ally()],['a']);for(let i=0;i<30;i++)d.step();d.step([ally()],[],[d.ev()]);eq('expired speech',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()],{view:{mapReady:false}});d.step([ally()],[],[d.ev()]);eq('map interruption',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()],{view:{voiceConnected:false}});d.step([ally()],[],[d.ev()]);eq('voice interruption',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()],{dt:2000});eq('gap',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally('a',1000,9,'newlife')],[],[d.ev()]);eq('ally respawn',d.p().captures,0);
 d=driver();d.step([ally('a',30000)],['a']);d.step([ally('a',31000)]);eq('already large',d.p().mass,0);
 d=driver();d.step([ally()],['a']);d.step([ally('a',1000,4)],[],[],{view:{boardFresh:false}});eq('stale board',d.p().top,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()],{header:{ownedLives:['local','p2']}});eq('multibox excluded',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()],{header:{eligible:false}});eq('ineligible',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()],{header:{strategy:undefined}});eq('missing proposed view',d.p().captures,0);
 d=driver();d.step([ally()],['a']);d.step([ally()],[],[d.ev()]);let cp=d.m.checkpoint();d=driver(cp);eq('checkpoint cumulative',d.p().captures,1);
 let rejected=false;try{day.create({...cp,data:{...cp.data,captures:16}})}catch{rejected=true;}eq('checkpoint bounds',rejected,true);
 d=driver();rejected=false;try{d.step([ally('a',1000,9,'local')],['a'])}catch{rejected=true;}eq('own life rejected',rejected,true);
 const adapter=new Function(core+'\n'+read('../../adapters/legend-mod/legend-mod-adapter.js')+'\nreturn LMTrophyAdapter;')();
 for(const mode of ['agario.ffa','agario.party'])eq('production negotiation refused '+mode,sdk.negotiate(day.requiredCapabilities,adapter.descriptor,mode).ok,false);
 eq('slot requirements',day.slotCapabilities.length,5);
 console.log('January 11 candidate: '+n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
