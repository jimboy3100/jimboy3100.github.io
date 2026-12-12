/* Manual local integration only. Never invoke from default test discovery. */
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');
import crypto = require('node:crypto');
import codec = require('./expanding-land-wire-codec');
import local = require('./expanding-land-loopback');
import supervision = require('./process-supervision');
export type Mode='smoke'|'gameplay'|'combat';
interface Socket {
    readyState:number; binaryType:string;
    onmessage:((ev:{data:unknown})=>void)|null;
    onerror:((ev:unknown)=>void)|null;
    send(data:Uint8Array):void; close():void;
}
type SocketCtor=new(url:string)=>Socket;
type Border=[number,number,number,number];
interface Peer {
    ws:Socket; map:Map<number,codec.Cell>; owned:Set<number>; states:number[]; worlds:number;
    bytes:number; adds:number[]; token:string; border:Border|null; events:string[];
    native:boolean; errs:string[]; eat:number; del:number; eats:codec.Eat[];
    admin:Array<{status:number;msg:string}>; borders:Border[]; opcodes:Record<number,number>;
    gameOver:number; beacon:boolean; clear:number;
}
export function isMode(s:string|undefined):s is Mode{return s==='smoke'||s==='gameplay'||s==='combat';}
function required<T>(value:T|null|undefined,label:string):T {assert(value!=null,label);return value;}
export function tierFor(mode:Mode,envTier:string|undefined):string|undefined {
    return mode==='combat'?'1':envTier||undefined;
}
export function createPeer(ws:Socket):Peer {
    return {ws,map:new Map(),owned:new Set(),states:[],worlds:0,bytes:0,adds:[],token:'',border:null,
        events:[],native:false,errs:[],eat:0,del:0,eats:[],admin:[],borders:[],opcodes:{},gameOver:0,beacon:false,clear:0};
}
export function receive(c:Peer,raw:Buffer,caps:number|null,mode:Mode):void {
    c.bytes+=raw.length;
    const b=codec.unpack(raw),op=b[0];c.opcodes[op]=(c.opcodes[op]||0)+1;
    if(op===251&&mode!=='smoke'){assert(b.length>=2);c.admin.push({status:b[1],msg:b.toString('utf8',2).replace(/\0.*$/,'')});}
    else if(op===240&&b.length===3&&b.toString('ascii',1)==='LW'){
        c.beacon=true;c.ws.send(Uint8Array.from(caps===null?[240,76,77]:[240,76,77,caps]));
    }else if(op===240&&b.length===20&&b.toString('ascii',1,3)==='ID'){
        assert.equal(b[3],1);c.token=b.subarray(4).toString('hex');
    }else if(op===240&&b.length===5&&b.toString('ascii',1,3)==='WS'){
        assert.equal(b[3],1);c.states.push(b[4]);c.events.push('S'+b[4]);
        if(b[4]===2){c.native=true;c.map.clear();c.adds=[];}
    }else if(op===64){
        assert(b.length>=33);c.border=[b.readDoubleLE(1),b.readDoubleLE(9),b.readDoubleLE(17),b.readDoubleLE(25)];
        if(mode!=='smoke')c.borders.push(c.border);
    }else if(op===102&&mode==='combat'){if(codec.gameOver(b))c.gameOver++;}
    else if(op===32){assert.equal(b.length,5);c.owned.add(b.readUInt32LE(1));}
    else if(op===18){c.map.clear();c.clear++;}
    else if(op===20)c.owned.clear();
    else if(op===16){
        const d=codec.world(b,c.map,mode==='smoke'?null:c.eats);c.worlds++;c.eat+=d.eat;c.del+=d.del;
        if(c.native){c.events.push('W');c.adds.push(d.adds);}
    }
}
function aim(c:Peer,x:number,y:number):void {
    const b=Buffer.alloc(13);b[0]=16;b.writeInt32LE(Math.round(x),1);b.writeInt32LE(Math.round(y),5);c.ws.send(b);
}
function dist(a:codec.Cell|undefined,b:{x:number;y:number}):number{return a?Math.hypot(a.x-b.x,a.y-b.y):0;}
export async function run(mode:Mode,exeArg:string):Promise<void>{
    assert(isMode(mode),'Unknown wire mode');
    const Ws=(globalThis as unknown as {WebSocket?:SocketCtor}).WebSocket;
    assert(typeof Ws==='function','Node 22+ WebSocket required');
    assert(path.isAbsolute(exeArg),'Absolute candidate executable path required');
    const exe=fs.realpathSync(exeArg);assert(fs.statSync(exe).isFile());
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lw-wire-isolated-'));
    const port=await local.freePort(),tier=tierFor(mode,process.env['LW_WIRE_TIER']);
    const password=mode==='smoke'?'':crypto.randomBytes(20).toString('hex');
    const peers:Peer[]=[];let child:cp.ChildProcess|undefined;let failure:Error|undefined;
    let fixture:supervision.ChildWatch|undefined;let passSummary:string|undefined;let primary:{error:unknown}|undefined;
    function failed(e:unknown):void {if(!failure)failure=e instanceof Error?e:Error(String(e));}
    async function wait(p:()=>unknown,label:string,ms=8000):Promise<void>{
        const start=Date.now();
        for(;;){if(failure)throw failure;if(p())return;fixture?.assertAlive('Wire fixture server stopped');if(Date.now()-start>ms)throw Error('timeout '+label);await local.sleep(20);}
    }
    async function connect(caps:number|null):Promise<Peer>{
        const c=createPeer(new Ws!('ws://127.0.0.1:'+port));peers.push(c);c.ws.binaryType='arraybuffer';
        c.ws.onmessage=e=>{try{assert(e.data instanceof ArrayBuffer,'non-binary message');receive(c,Buffer.from(e.data),caps,mode);}catch(err){c.errs.push(String(err));failed(err);}};
        c.ws.onerror=()=>failed(Error('local WebSocket error'));
        await wait(()=>c.ws.readyState===1,'socket open');
        c.ws.send(Uint8Array.from([254,6,0,0,0]));c.ws.send(Uint8Array.from([255,1,0,0,0]));
        await wait(()=>c.beacon&&c.border&&(caps===null||!(caps&32)||c.token),'handshake');return c;
    }
    async function join(c:Peer,name:string):Promise<void>{
        c.ws.send(Buffer.from(mode==='smoke'?'\0'+name+'\0':'\0<testskin_'+name+'>'+name+'\0'));
        await wait(()=>[...c.owned].some(id=>c.map.get(id)?.name===name),'spawn '+name,10000);
    }
    try{
        const logPath=path.join(dir,'server.log'),log=fs.openSync(logPath,'w');
        try{
            child=cp.spawn(exe,['--bind','127.0.0.1','--port',String(port),'--bots','0','--ephemeral',...(tier?['--tier',tier]:[])],{
                cwd:dir,env:{...process.env,DATA_DIR:dir,OMP_NUM_THREADS:'1',ADMIN_PASSWORD:password,DISCORD_CLIENT_SECRET:'',EL_IP_ALLOWLIST:''},
                stdio:['ignore',log,log],windowsHide:true});fixture=supervision.watchChild(child);child.on('error',failed);
        }finally{fs.closeSync(log);}
        console.log('isolated server',port,dir,'PID',child.pid);
        await wait(()=>{if(child!.exitCode!==null||child!.signalCode!==null)throw Error('server exit '+child!.exitCode+' '+fs.readFileSync(logPath,'utf8').slice(-2000));return fs.readFileSync(logPath,'utf8').includes('Game loop started');},'server ready',20000);
        const legacy=await connect(null);await local.sleep(1400);assert.equal(legacy.token,'');assert.equal(legacy.states.length,0);legacy.ws.close();console.log('PASS legacy capability isolation');
        const p1=await connect(32),p2=await connect(32);assert.equal(p1.token,p2.token);assert(!/^0+$/.test(p1.token));
        await join(p1,'LM_WIRE_P1');await join(p2,'LM_WIRE_P2');assert([...p1.owned].every(id=>!p2.owned.has(id)));console.log('PASS two independent spawns and shared namespace');
        const players=[p1,p2];for(let i=3;i<=6;i++){const c=await connect(32);await join(c,'LM_WIRE_P'+i);assert.equal(c.token,p1.token);players.push(c);}
        const ids=players.map(c=>required([...c.owned][0],'missing owned ID'));assert.equal(new Set(ids).size,6);
        const spec=await connect(48);await wait(()=>spec.states.includes(1),'READY');assert.equal(spec.token,p1.token);spec.ws.send(Uint8Array.of(55));await wait(()=>spec.states.includes(5),'BASELINE',15000);
        assert(spec.events.indexOf('S2')>=0&&spec.events.indexOf('S2')<spec.events.indexOf('W')&&spec.events.indexOf('W')<spec.events.indexOf('S5'));
        assert(ids.every(id=>spec.map.has(id)));assert(spec.adds.every(n=>n<=2048));if(tier==='3'){assert(spec.states.includes(4));assert(spec.adds.length>1);}
        console.log('PASS six playing plus native passive: states',spec.states.join(','),'first adds',spec.adds.slice(0,8).join(','),'tracked',spec.map.size,'food',[...spec.map.values()].filter(o=>o.food).length);
        p1.ws.send(Uint8Array.of(240,76,77,48));await wait(()=>p1.states.includes(1),'active READY');p1.ws.send(Uint8Array.of(55));await wait(()=>p1.states.includes(3),'active denied');assert(p1.map.has(ids[0]));console.log('PASS active player denied native admission without losing cell');
        const before=players.map(c=>c.worlds);spec.ws.close();await local.sleep(500);assert(players.every((c,i)=>c.ws.readyState===1&&c.worlds>before[i]&&c.map.has(ids[i])));console.log('PASS passive disconnect preserves six players');
        const spec2=await connect(48);await wait(()=>spec2.states.includes(1),'second READY');spec2.ws.send(Uint8Array.of(55));await wait(()=>spec2.states.includes(5),'second BASELINE',15000);assert(ids.every(id=>spec2.map.has(id)));assert.equal(spec2.token,p1.token);console.log('PASS new native connection rebuilt baseline');
        const old=p2.worlds,oldClear=p2.clear;p2.ws.send(Uint8Array.of(206));await wait(()=>p2.worlds>old&&p2.clear>oldClear&&p2.map.has(ids[1]),'playing resync');assert(p2.owned.has(ids[1]));console.log('PASS playing resync retains owned raw ID');
        const own=(c:Peer,id:number):codec.Cell=>required(c.map.get(id),'owned observation missing '+id);
        const samePlayers=(exclude:number):boolean=>players.every((c,i)=>i===exclude||(c.ws.readyState===1&&c.map.has(ids[i])));
        if(mode!=='smoke'){
            for(let k=0;k<6;k++)assert.equal(own(spec2,ids[k]).skin,'testskin_LM_WIRE_P'+(k+1));
            console.log('PASS six independent nickname/skin records in native view');
        }
        async function respawn(oldIds:Set<number>,message:string):Promise<void>{
            await local.sleep(1200);await join(p2,'LM_WIRE_RESPAWN');
            const newId=required([...p2.owned].find(id=>!oldIds.has(id)&&p2.map.get(id)?.name==='LM_WIRE_RESPAWN'),'new owned ID missing');
            await wait(()=>spec2.map.has(newId),'respawn native');assert(samePlayers(1));assert.equal(p2.token,p1.token);console.log(message,newId);
        }
        if(mode==='gameplay'){
            async function admin(prop:string,val:string):Promise<void>{
                const n=p1.admin.length;p1.ws.send(Buffer.concat([Buffer.of(251),Buffer.from(password+'\0'+prop+'\0'+val+'\0')]));
                await wait(()=>p1.admin.length>n,'admin '+prop);assert.equal(p1.admin[n].status,0,p1.admin[n].msg);
            }
            for(const [k,dx,dy] of [[0,350,0],[1,0,350]]){
                const c=players[k],v={...own(c,ids[k])},target={x:v.x+dx,y:v.y+dy},border=required(c.border,'missing border');
                if(target.x>border[2]-100)target.x=v.x-dx;if(target.y>border[3]-100)target.y=v.y-dy;
                aim(c,target.x,target.y);await wait(()=>{const o=c.map.get(ids[k]);return o&&dist(o,v)>60&&dist(o,target)<dist(v,target);},'movement P'+(k+1));
                aim(c,own(c,ids[k]).x,own(c,ids[k]).y);await wait(()=>dist(spec2.map.get(ids[k]),v)>50,'native motion P'+(k+1));
            }
            assert(samePlayers(-1));console.log('PASS independent movement and native matching raw IDs');
            const nativeClear=spec2.clear,nativeWorlds=spec2.worlds;spec2.ws.send(Uint8Array.of(206));await wait(()=>spec2.worlds>nativeWorlds,'native resync');assert.equal(spec2.clear,nativeClear);assert(ids.every(id=>spec2.map.has(id)));console.log('PASS native resync without ClearAll');
            await admin('mode','manual');const border=required(p1.border,'missing border'),originalWidth=border[2]-border[0];
            async function resize(w:number):Promise<void>{const all=players.concat(spec2),offsets=all.map(c=>c.borders.length);await admin('map_size',String(w));await wait(()=>all.every((c,i)=>c.borders.slice(offsets[i]).some(b=>Math.abs(b[2]-b[0]-w)<0.01)),'all borders '+w);console.log('requested border',w,'latest',all.map(c=>{const b=required(c.border,'missing border');return Math.round(b[2]-b[0]);}).join(','));}
            await resize(Math.ceil(originalWidth*1.25));assert(samePlayers(-1));await resize(4000);await wait(()=>samePlayers(-1),'players after contraction');console.log('PASS all seven connections receive expansion/contraction borders',originalWidth,'->',Math.ceil(originalWidth*1.25),'-> 4000');
            const preQuit=p2.opcodes[69]||0,oldIds=new Set(p2.owned);p2.ws.send(Uint8Array.of(57));
            await wait(()=>(p2.opcodes[69]||0)>preQuit,'quit ghost notification',10000);
            await wait(()=>{const o=spec2.map.get(ids[1]);return !!o&&o.name===''&&o.skin==='';},'native orphan appearance refresh',5000);console.log('PASS native orphan appearance cleared without deleting entity');
            await respawn(oldIds,'PASS quit and respawn same socket with new owned ID');
        }else if(mode==='combat'){
            await wait(()=>(p1.map.get(ids[0])?.size??0)>=190&&(p2.map.get(ids[1])?.size??0)>=30,'fixture spawn growth');
            const beforeEject=own(p1,ids[0]).size,existing=new Set(spec2.map.keys()),me=own(p1,ids[0]);aim(p1,me.x,me.y-500);p1.ws.send(Uint8Array.of(21));
            const ejectObservation=()=>[...spec2.map.values()].find(o=>o.ejected&&!existing.has(o.id));
            await wait(()=>ejectObservation(),'native ejected mass');await wait(()=>(p1.map.get(ids[0])?.size??Infinity)<beforeEject,'eject mass loss');
            const eject=required(ejectObservation(),'ejected observation disappeared');assert(!players.some(c=>c.owned.has(eject.id)));console.log('PASS eject native ID',eject.id,'radius',beforeEject,'->',own(p1,ids[0]).size);
            const ghost=p2.opcodes[69]||0,go=p2.gameOver,oldIds=new Set(p2.owned),oldPrey=ids[1];
            const startOwned=new Set(p1.owned),prey=own(spec2,oldPrey);aim(p1,prey.x,prey.y);p1.ws.send(Uint8Array.of(17));
            const splitObservation=()=>[...p1.owned].find(id=>!startOwned.has(id)&&p1.map.has(id)&&spec2.map.has(id));
            await wait(()=>splitObservation(),'split ownership');const splitId=required(splitObservation(),'split observation disappeared');assert(!players.slice(1).some(c=>c.owned.has(splitId)));console.log('PASS split owned ID',splitId,'native visible');
            const hit=(e:codec.Eat):boolean=>e.prey===oldPrey&&p1.owned.has(e.hunter);
            const combatStart=Date.now();while(!spec2.eats.some(hit)&&Date.now()-combatStart<12000){if(failure)throw failure;fixture?.assertAlive('Wire fixture server stopped during combat');const t=spec2.map.get(oldPrey);if(t)aim(p1,t.x,t.y);await local.sleep(250);}
            console.log('combat state',JSON.stringify({p1:[...p1.owned].map(id=>spec2.map.get(id)),prey:spec2.map.get(oldPrey),localEats:p1.eats.slice(-5),nativeEats:spec2.eats.slice(-5),gameOver:p2.gameOver}));
            assert(spec2.eats.some(hit),'native combat EAT');await wait(()=>p1.eats.some(hit),'local combat EAT',5000);
            const ev=required(spec2.eats.find(hit),'native matching EAT missing');assert(p1.eats.some(e=>e.prey===oldPrey&&e.hunter===ev.hunter));assert(!spec2.map.has(oldPrey)&&!p1.map.has(oldPrey));console.log('PASS cross-source EAT',JSON.stringify(ev));
            await wait(()=>(p2.opcodes[69]||0)>ghost&&p2.gameOver>go,'combat death ghost/GameOver',5000);console.log('PASS combat death ghost and protobuf GameOver type 62');
            await respawn(oldIds,'PASS combat respawn new owned ID');
        }
        const snap=players.concat(spec2).map(c=>({worlds:c.worlds,bytes:c.bytes,clear:c.clear,eat:c.eat,del:c.del}));
        if(failure)throw failure;required(fixture,'Missing fixture process').assertAlive('Wire fixture server stopped before acceptance');
        passSummary=JSON.stringify({players:6,observations:spec2.map.size,states:spec2.states,stats:snap});
    }catch(e){primary={error:e};throw e;}finally{
        for(const c of peers){c.ws.onmessage=null;c.ws.onerror=null;try{c.ws.close();}catch{}}
        await local.sleep(100);
        // Awaits the actual exit (escalating after the normal termination); a cleanup failure never hides the run's own error.
        let cleanup:{error:unknown}|undefined;
        try{if(fixture)await supervision.stopChild(fixture);}catch(e){cleanup={error:e};}
        console.log('isolated server cleanup',child?.exitCode,child?.signalCode);
        if(cleanup)throw primary?new AggregateError([primary.error,cleanup.error],'Wire run and fixture cleanup failed'):cleanup.error;
    }
    console.log('WIRE PASS',required(passSummary,'Missing successful wire summary'));
}
if(require.main===module){const [mode,exe]=process.argv.slice(2);if(!isMode(mode)||!exe){console.error('Usage: node expanding-land-wire-runner.js smoke|gameplay|combat ABSOLUTE_SERVER_EXE');process.exitCode=1;}else void run(mode,exe).catch((e:unknown)=>{console.error(e);process.exitCode=1;});}
