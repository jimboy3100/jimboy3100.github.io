/* Synthetic integration: actual collector, adapter, SDK and day, in an isolated fixture. */
async function runIntegration(core,adapter,liveJs,dayCode,meta) {
 const {C,A}=new Function(core+"\n"+adapter+"\nreturn {C:DailyTrophies,A:LMTrophyAdapter};")();
 const day=await C.loadDay("01-09",1,()=>new Function("DailyTrophies",dayCode)(C));
 let mono=1000,wall=Date.UTC(2027,0,9,12),tasks=[],days=new Map(),awards=new Map(),notices=[],listeners={};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const store={async read(key){return {record:days.has(key)?clone(days.get(key)):null,awarded:[...awards.values()].filter(a=>a.id.startsWith(key+"|")).map(a=>a.slot)}},async write(w){if((days.get(w.key)?.seq||0)!==w.expectSeq)return "conflict";days.set(w.key,clone(w.record));for(const a of w.awards)if(!awards.has(a.id))awards.set(a.id,clone(a));return "ok";},async awards(scope){return [...awards.values()].filter(a=>a.scope===scope)}};
 function schedule(fn,ms){let t={fn,ms,off:false};tasks.push(t);return()=>{t.off=true}}
 async function flush(all=false){for(let i=0;i<2000;i++){for(let j=0;j<20;j++)await Promise.resolve();let t=tasks.find(x=>!x.off&&(all||x.ms===0));if(!t){for(let j=0;j<20;j++)await Promise.resolve();if(!tasks.some(x=>!x.off&&(all||x.ms===0)))return;continue;}t.off=true;t.fn();}throw Error("Scheduler did not settle");}
 const B={sessionId:()=>"test-session",mono:()=>mono,platform(o){return {...o,mono:()=>mono,wall:()=>wall,schedule,openStore:async()=>store,lease:async()=>()=>{},resolveDay:async date=>date==="01-09"?day:null}},notices(cb){return{tell:cb}},hudLines:()=>[]};
 const conn={serverType:"agario",gameMode:":teams",isLegendWorld:false,play:true,playerCells:[],_playerCellIDSet:new Set(),_connectSeq:1,_lmLife:1,indexedCells:{},leaderboard:[],playerPosition:0,battleRoyale:{started:true}};
 const cell={id:1,targetSize:100,size:100,isPlayerCell:true,_lmServerColor:"#ff0000"};conn.playerCells=[cell];conn._playerCellIDSet.add(1);conn.indexedCells[1]=cell;
 const W={legendmod:conn,spects:[],OgVer:1,_lmLoader:{load:async()=>{}},_lmHooks:{on(n,f){(listeners[n]||(listeners[n]=[])).push(f)},off(n,f){listeners[n]=(listeners[n]||[]).filter(x=>x!==f)}}};
 W.setInterval=()=>1;const emit=(n,d)=>(listeners[n]||[]).slice().forEach(f=>f(d));
 const D={hidden:false,visibilityState:"visible",addEventListener(){},removeEventListener(){},getElementById(){return null},body:null};
 const fakeDate=class extends Date{static now(){return wall}};
 new Function("window","DailyTrophies","LMTrophyAdapter","DailyTrophiesBrowser","LMChallengeSDK","performance","Date","document","toastr","lmT","setTimeout","clearTimeout","clearInterval","AbortController",liveJs)(W,C,A,B,{readDay:async()=>meta,metadataTransport:()=>({})},{now:()=>mono},fakeDate,D,{info:m=>notices.push(m),success:m=>notices.push(m)},x=>x,()=>1,()=>{},()=>{},class{constructor(){this.signal={}}abort(){}});
 W.LMLiveGame.spawn(conn);await flush();
 if(!W._lmLive)throw Error("Collector did not activate: "+W.LMLiveGame.reason());
 const colors=["rgb(255,0,0)","rgb(0,255,0)","rgb(0,0,255)"];
 const pie=s=>W._lmLive.competitionPie(conn,[s,(1-s)/2,(1-s)/2],colors);
 const setmass=m=>cell.targetSize=Math.sqrt(m*100)+.01;
 function packet(f,dt=40){mono+=dt;const h=W._lmLive;h.begin(conn);if(f)f(h);h.commit(conn);}
 function spawn(){conn._lmLife++;conn.play=true;W.LMLiveGame.spawn(conn)}
 for(let i=0;i<3;i++){spawn();setmass(1000);pie(.19);packet();setmass(3100);pie(.51);packet(h=>{for(let j=0;j<7;j++)h.eat(conn,1,cell,100+i*10+j,{id:100+i*10+j,targetSize:100,size:100,_lmServerColor:"#00ff00"});});await flush();}
 if(!awards.has("local|2027|01-09|1")||!awards.has("local|2027|01-09|3"))throw Error("Teams awards not persisted "+JSON.stringify([...awards.keys()]));
 setmass(10001);pie(.65);packet();
 for(let i=0;i<1500;i++){if(i%10===0)pie(.65);packet(null,200);if(i%40===0)await flush();}
 emit("connectStarted",{conn});conn._connectSeq++;conn.gameMode=":battleroyale";
 function match(id,place,players=20,duplicate=false){spawn();let h=W._lmLive;h.competitionBR(conn,"start",id);h.competitionBR(conn,"state",players);conn.play=false;emit("lifeEnded",{conn});emit("ownCellsCleared",{conn});h.competitionBR(conn,"result",place);if(duplicate)h.competitionBR(conn,"result",place);}
 match(1,1,19);match(2,1,20,true);for(let i=3;i<=6;i++)match(i,1);await flush();
 const total=[...awards.values()].reduce((s,a)=>s+a.trophies,0);
 if(total!==15||awards.size!==5)throw Error("Expected 15 trophies, got "+JSON.stringify({total,keys:[...awards.keys()],progress:[...days.values()][0]?.group?.checkpoint?.data,notices}));
 const stop=W.LMLiveGame.stop();await flush(true);await stop;
 const progress=[...days.values()][0]?.group?.checkpoint?.data;if(progress?.wins!==5||progress?.dominance!==1||progress?.streak!==1)throw Error("Wrong persisted progress "+JSON.stringify(progress));
 return {total,slots:awards.size,progress};
}
if(typeof require==="function"&&require.main===module){
 const fs=require("node:fs"),path=require("node:path"),read=p=>fs.readFileSync(path.resolve(__dirname,p),"utf8");
 runIntegration(read("../../src/core/trophy-core.js"),read("../../adapters/legend-mod/legend-mod-adapter.js"),read("../../../core/live-game.js"),read("day.js"),JSON.parse(read("description.json"))).then(x=>console.log(JSON.stringify(x,null,2)),e=>{console.error(e);process.exitCode=1;});
}
if(typeof module!=="undefined")module.exports={runIntegration};
