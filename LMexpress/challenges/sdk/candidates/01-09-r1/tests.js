async function runTests(core, dayCode, adapterCode) {
 const sdk=new Function(core+'\nreturn DailyTrophies;')();
 const day=await sdk.loadDay('01-09',1,()=>new Function('DailyTrophies',dayCode)(sdk));
 let n=0;function eq(name,a,b){if(a!==b)throw Error(name+': '+a+' != '+b);n++;}
 function driver(cp=null){
  const m=day.create(cp);let seq=0,at=0,life=1;
  function frame(c,mass=3000,spawn=false,dt=1000,extra={}){
   if(spawn)life++;
   at+=dt;const local='life'+life;
   return m.acceptMask({kind:'frame',version:1,stream:'stream',life:local,localLife:local,ownedLives:[local],seq:++seq,at,eligible:true,continuity:true,spawnConfirmed:spawn,world:{mass,count:1,intervalMs:Math.min(dt,1000)},competition:c.mode==='agario.teams'?{...c,mass,count:1,intervalMs:Math.min(dt,1000)}:c,...extra});
  }
  function team(share,mass,captures=[],spawn=false,dt=1000,extra={}){return frame({mode:'agario.teams',complete:true,team:'red',share,captures},mass,spawn,dt,extra);}
  function br(round,phase,place=0,players=20,spawn=false){return frame({mode:'agario.battleroyale',complete:true,round,phase,startPlayers:players,place},100,spawn);}
  function match(id,place,players=20){br(id,'start',0,players,true);return br(id,'result',place,players);}
  return {m,frame,team,br,match,p:()=>m.checkpoint().data};
 }
 let d=driver();
 for(let i=0;i<3;i++){d.team(.3,2000,[],true);d.team(.3,2500,Array(7).fill(100));}
 eq('slot1',d.p().growth,3);eq('captures capped',d.p().captures,20);
 d=driver();for(let i=0;i<3;i++)d.match('a'+i,8);d.match('a3',5);eq('slot2',d.match('a4',4)&2,2);
 d=driver();for(let i=0;i<2;i++){d.team(.19,1000,[],true);d.team(.51,3000);}eq('slot3',d.p().comebacks,2);
 d=driver();d.match('b1',1);d.match('b2',1);d.match('b3',1);d.match('b4',3);eq('slot4',d.match('b5',2)&8,8);
 d=driver();d.team(.6,10000,[],true);for(let i=0;i<299;i++)d.team(.6,3000);eq('duration near miss',d.p().dominance,0);d.team(.6,3000);eq('duration complete',d.p().dominance,1);for(let i=0;i<5;i++)d.match('c'+i,1);eq('slot5',d.p().streak,1);eq('slot5 all',d.match('c6',3)&16,16);
 d=driver();d.match('small',1,19);eq('small lobby',d.p().wins,0);
 d=driver();d.br('missing','result',1);eq('result without start',d.p().wins,0);
 d=driver();d.match('x',1);d.br('x','start');d.br('x','result',1);eq('duplicate result',d.p().wins,1);
 d=driver();d.match('a',1);d.match('b',2);d.match('c',1);eq('loss breaks streak',d.p().streak,0);
 d=driver();d.team(.19,1000,[],true);d.team(.51,3000,[],false,3000);eq('gap breaks comeback',d.p().comebacks,0);
 d=driver();d.team(.2,1000,[],true);d.team(.51,3000);eq('strict low threshold',d.p().comebacks,0);
 d=driver();d.team(.19,1000,[],true);d.team(.5,3000);eq('strict high threshold',d.p().comebacks,0);
 d=driver();d.team(.19,1000,[],true);d.team(.51,2999);eq('mass near miss',d.p().comebacks,0);
 d=driver();d.team(.3,2000,[],true);d.team(.3,2500,[99,100]);eq('capture threshold',d.p().captures,1);
 d=driver();d.team(.19,1000,[],true);d.frame({complete:false});d.team(.51,3000);eq('missing evidence resets',d.p().comebacks,0);
 d=driver();d.team(.3,2000,[],true,1000,{ownedLives:['life2','other']});eq('multibox excluded',d.p().growth,0);
 d=driver();d.team(.3,2000,[],true);const cp=d.m.checkpoint();d=driver(cp);eq('checkpoint restore',d.p().growth,1);
 let rejected=false;try{day.create({...cp,data:{...cp.data,growth:4}})}catch(e){rejected=true;}eq('checkpoint range',rejected,true);
 d=driver();d.br('a','start',0,20,true);d.br('a','abort');d.br('a','result',1);eq('aborted match',d.p().wins,0);
 d=driver();d.br('a','start',0,20,true);d.br('a','result',1,21);eq('changed population',d.p().wins,0);
 const A=new Function(core+'\n'+adapterCode+'\nreturn LMTrophyAdapter;')();
 for(const mode of ['agario.ffa','agario.teams','agario.battleroyale'])eq('mode negotiation '+mode,sdk.negotiate(day.requiredCapabilities,A.descriptor,mode).ok,mode!=='agario.ffa');
 return n;
}
if(typeof require==='function'&&typeof module!=='undefined'&&require.main===module){
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
 runTests(read('../../src/core/trophy-core.js'),read('day.js'),read('../../adapters/legend-mod/legend-mod-adapter.js')).then(n=>console.log('January 9 candidate: '+n+' checks passed'),e=>{console.error(e);process.exitCode=1;});
}
