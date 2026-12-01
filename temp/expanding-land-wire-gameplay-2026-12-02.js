/* Loopback-only gameplay integration test. Node 22+. Pass an absolute path to the candidate executable. Generates its own ephemeral admin password and temporary world; never connects to external servers. */
(function(){
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const adminPassword=require('crypto').randomBytes(20).toString('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function unpack(b){if(b[0]!==255)return b;const n=b.readUInt32LE(1);assert(n>0&&n<=16*1024*1024);const out=Buffer.alloc(n);let i=5,j=0;function len(v){if(v===15){let x;do{assert(i<b.length);x=b[i++];v+=x;}while(x===255);}return v;}while(i<b.length){const t=b[i++],l=len(t>>4);assert(i+l<=b.length&&j+l<=n);b.copy(out,j,i,i+l);i+=l;j+=l;if(i===b.length)break;const off=b.readUInt16LE(i);i+=2;assert(off>0&&off<=j);const m=len(t&15)+4;assert(j+m<=n);for(let k=0;k<m;k++)out[j]=out[j++-off];}assert.equal(j,n);return out;}
function world(b,map,events){let i=1;const eat=b.readUInt16LE(i);i+=2;for(let k=0;k<eat;k++){const hunter=b.readUInt32LE(i),prey=b.readUInt32LE(i+4);events.push({hunter,prey,food:!!map.get(prey)?.food});map.delete(prey);i+=8;}let adds=0,food=0;const string=()=>{const e=b.indexOf(0,i);assert(e>=i);const s=b.toString('utf8',i,e);i=e+1;return s;};while(true){const id=b.readUInt32LE(i);i+=4;if(!id)break;const x=b.readInt32LE(i),y=b.readInt32LE(i+4),size=b.readUInt16LE(i+8),f=b[i+10];i+=11;const ext=f&128?b[i++]:0;let o=map.get(id);if(!o){o={id};adds++;}Object.assign(o,{x,y,size,ejected:!!(f&32),virus:!!(f&1)});if(f&128)o.food=!!(ext&1);if(f&2){o.color=b.subarray(i,i+3).toString('hex');i+=3;}if(f&4)o.skin=string();if(f&8)o.name=string();map.set(id,o);if(o.food)food++;}const del=b.readUInt16LE(i);i+=2;for(let k=0;k<del;k++){map.delete(b.readUInt32LE(i));i+=4;}assert.equal(i,b.length);return {adds,eat,del,food};}
async function wait(p,label,ms=8000){const t=Date.now();while(!p()){if(Date.now()-t>ms)throw Error('timeout '+label);await sleep(20);}}
let child,clients=[],failure=null;
async function main(){
 const exe=process.argv[2];assert(fs.existsSync(exe));const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lw-wire-isolated-'));
 const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
 const env={...process.env,DATA_DIR:dir,OMP_NUM_THREADS:'1',ADMIN_PASSWORD:adminPassword,DISCORD_CLIENT_SECRET:'',EL_IP_ALLOWLIST:''};
 const log=fs.openSync(path.join(dir,'server.log'),'w');child=spawn(exe,['--bind','127.0.0.1','--port',String(port),'--bots','0','--ephemeral',...(process.env.LW_WIRE_TIER ? ['--tier',process.env.LW_WIRE_TIER] : [])],{cwd:dir,env,stdio:['ignore',log,log],windowsHide:true});fs.closeSync(log);console.log('isolated server',port,dir,'PID',child.pid);
 await wait(()=>{if(child.exitCode!==null)throw Error('server exit '+child.exitCode+' '+fs.readFileSync(path.join(dir,'server.log'),'utf8').slice(-2000));return fs.readFileSync(path.join(dir,'server.log'),'utf8').includes('Game loop started');},'server ready',20000);
 async function connect(caps){
  const c={map:new Map(),owned:new Set(),states:[],worlds:0,bytes:0,adds:[],token:'',border:null,events:[],native:false,errs:[],eat:0,del:0,eats:[],admin:[],borders:[],opcodes:{}};clients.push(c);c.ws=new WebSocket('ws://127.0.0.1:'+port);c.ws.binaryType='arraybuffer';
  c.ws.onmessage=e=>{try{const raw=Buffer.from(e.data);c.bytes+=raw.length;const b=unpack(raw);const op=b[0];c.opcodes[op]=(c.opcodes[op]||0)+1;if(op===251){c.admin.push({status:b[1],msg:b.toString('utf8',2).replace(/\0.*$/,'')});}
  else if(op===240&&b.length===3&&b.toString('ascii',1)==='LW'){c.beacon=true;c.ws.send(Uint8Array.from(caps===null?[240,76,77]:[240,76,77,caps]));}
  else if(op===240&&b.length===20&&b.toString('ascii',1,3)==='ID'){assert.equal(b[3],1);c.token=b.subarray(4).toString('hex');}
  else if(op===240&&b.length===5&&b.toString('ascii',1,3)==='WS'){assert.equal(b[3],1);c.states.push(b[4]);c.events.push('S'+b[4]);if(b[4]===2){c.native=true;c.map.clear();c.adds=[];}}
  else if(op===64){assert(b.length>=33);c.border=[1,9,17,25].map(i=>b.readDoubleLE(i));c.borders.push(c.border);}
  else if(op===32){assert.equal(b.length,5);c.owned.add(b.readUInt32LE(1));}
  else if(op===18){c.map.clear();c.clear=(c.clear||0)+1;}
  else if(op===20)c.owned.clear();
  else if(op===16){const d=world(b,c.map,c.eats);c.worlds++;c.eat+=d.eat;c.del+=d.del;if(c.native){c.events.push('W');c.adds.push(d.adds);}}
  }catch(e){c.errs.push(e.message);failure=e;}};
  await wait(()=>c.ws.readyState===1,'socket open');c.ws.send(Uint8Array.from([254,6,0,0,0]));c.ws.send(Uint8Array.from([255,1,0,0,0]));
  await wait(()=>c.beacon&&c.border&&(caps===null||!(caps&32)||c.token),'handshake');return c;
 }
 async function join(c,name){c.ws.send(Buffer.from('\0<testskin_'+name+'>'+name+'\0'));await wait(()=>[...c.owned].some(id=>c.map.get(id)?.name===name),'spawn '+name,10000);}
 const legacy=await connect(null);await sleep(1400);assert.equal(legacy.token,'');assert.equal(legacy.states.length,0);legacy.ws.close();console.log('PASS legacy capability isolation');
 const p1=await connect(32),p2=await connect(32);assert.equal(p1.token,p2.token);assert(!/^0+$/.test(p1.token));await join(p1,'LM_WIRE_P1');await join(p2,'LM_WIRE_P2');assert([...p1.owned].every(id=>!p2.owned.has(id)));console.log('PASS two independent spawns and shared namespace');
 const players=[p1,p2];for(let i=3;i<=6;i++){const c=await connect(32);await join(c,'LM_WIRE_P'+i);assert.equal(c.token,p1.token);players.push(c);}const ids=players.map(c=>[...c.owned][0]);assert.equal(new Set(ids).size,6);
 const spec=await connect(48);await wait(()=>spec.states.includes(1),'READY');assert.equal(spec.token,p1.token);spec.ws.send(Uint8Array.of(55));await wait(()=>spec.states.includes(5),'BASELINE',15000);assert(spec.events.indexOf('S2')>=0&&spec.events.indexOf('S2')<spec.events.indexOf('W')&&spec.events.indexOf('W')<spec.events.indexOf('S5'));assert(ids.every(id=>spec.map.has(id)));assert(spec.adds.every(n=>n<=2048));if(process.env.LW_WIRE_TIER==='3'){assert(spec.states.includes(4));assert(spec.adds.length>1);}console.log('PASS six playing plus native passive: states',spec.states.join(','),'first adds',spec.adds.slice(0,8).join(','),'tracked',spec.map.size,'food',[...spec.map.values()].filter(o=>o.food).length);
 const denied=p1;denied.ws.send(Uint8Array.of(240,76,77,48));await wait(()=>denied.states.includes(1),'active READY');denied.ws.send(Uint8Array.of(55));await wait(()=>denied.states.includes(3),'active denied');assert(p1.map.has(ids[0]));console.log('PASS active player denied native admission without losing cell');
 const before=players.map(c=>c.worlds);spec.ws.close();await sleep(500);assert(players.every((c,i)=>c.ws.readyState===1&&c.worlds>before[i]&&c.map.has(ids[i])));console.log('PASS passive disconnect preserves six players');
 const spec2=await connect(48);await wait(()=>spec2.states.includes(1),'second READY');spec2.ws.send(Uint8Array.of(55));await wait(()=>spec2.states.includes(5),'second BASELINE',15000);assert(ids.every(id=>spec2.map.has(id)));assert.equal(spec2.token,p1.token);console.log('PASS new native connection rebuilt baseline');
 const old=p2.worlds;const oldClear=p2.clear||0;p2.ws.send(Uint8Array.of(206));await wait(()=>p2.worlds>old&&(p2.clear||0)>oldClear&&p2.map.has(ids[1]),'playing resync');assert(p2.owned.has(ids[1]));console.log('PASS playing resync retains owned raw ID');
 // Use only our newly spawned local server's supported authenticated controls.
 async function admin(prop,val){const n=p1.admin.length;p1.ws.send(Buffer.concat([Buffer.of(251),Buffer.from(adminPassword+'\0'+prop+'\0'+val+'\0')]));await wait(()=>p1.admin.length>n,'admin '+prop);assert.equal(p1.admin[n].status,0,p1.admin[n].msg);}
 function aim(c,x,y){const b=Buffer.alloc(13);b[0]=16;b.writeInt32LE(Math.round(x),1);b.writeInt32LE(Math.round(y),5);c.ws.send(b);}
 function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
 function own(c,id){return c.map.get(id);}
 function samePlayers(exclude){return players.every((c,i)=>i===exclude||(c.ws.readyState===1&&c.map.has(ids[i])));}
 for(let k=0;k<6;k++)assert.equal(spec2.map.get(ids[k]).skin,'testskin_LM_WIRE_P'+(k+1));
 console.log('PASS six independent nickname/skin records in native view');
 // Check independent motion on the ordinary world before modifying test density.
 for(const [k,dx,dy] of [[0,350,0],[1,0,350]]){
    const c=players[k],v={...own(c,ids[k])},target={x:v.x+dx,y:v.y+dy};
    if(target.x>c.border[2]-100)target.x=v.x-dx;
    if(target.y>c.border[3]-100)target.y=v.y-dy;
    aim(c,target.x,target.y);
    await wait(()=>{const o=own(c,ids[k]);return o&&dist(o,v)>60&&dist(o,target)<dist(v,target);},'movement P'+(k+1));
    aim(c,own(c,ids[k]).x,own(c,ids[k]).y);
    await wait(()=>dist(spec2.map.get(ids[k]),v)>50,'native motion P'+(k+1));
 }
 assert(samePlayers(-1));console.log('PASS independent movement and native matching raw IDs');
 // Native exact resync must not clear its baseline.
 const nativeClear=spec2.clear||0,nativeWorlds=spec2.worlds;spec2.ws.send(Uint8Array.of(206));await wait(()=>spec2.worlds>nativeWorlds,'native resync');assert.equal(spec2.clear||0,nativeClear);assert(ids.every(id=>spec2.map.has(id)));console.log('PASS native resync without ClearAll');
 await admin('mode','manual');
 const originalWidth=p1.border[2]-p1.border[0];
 async function resize(w){const peers=players.concat(spec2), offsets=peers.map(c=>c.borders.length);await admin('map_size',String(w));await wait(()=>peers.every((c,i)=>c.borders.slice(offsets[i]).some(b=>Math.abs(b[2]-b[0]-w)<0.01)),'all borders '+w);console.log('requested border',w,'latest',peers.map(c=>Math.round(c.border[2]-c.border[0])).join(','));}
 await resize(Math.ceil(originalWidth*1.25));assert(samePlayers(-1));await resize(4000);await wait(()=>samePlayers(-1),'players after contraction');console.log('PASS all seven connections receive expansion/contraction borders',originalWidth,'->',Math.ceil(originalWidth*1.25),'-> 4000');
 // Stop P2 and respawn the same socket, leaving the other players and native active.
 const preQuit=p2.opcodes[69]||0,oldIds=new Set(p2.owned);p2.ws.send(Uint8Array.of(57));
 await wait(()=>(p2.opcodes[69]||0)>preQuit,'quit ghost notification',10000);
 await wait(()=>{const o=spec2.map.get(ids[1]);return !!o&&o.name===''&&o.skin==='';},'native orphan appearance refresh',5000);console.log('PASS native orphan appearance cleared without deleting entity');
 await sleep(1200);await join(p2,'LM_WIRE_RESPAWN');const newId=[...p2.owned].find(id=>!oldIds.has(id)&&p2.map.get(id)?.name==='LM_WIRE_RESPAWN');assert(newId);await wait(()=>spec2.map.has(newId),'respawn native');assert(samePlayers(1));assert.equal(p2.token,p1.token);console.log('PASS quit and respawn same socket with new owned ID',newId);
 const snap=players.concat(spec2).map(c=>({worlds:c.worlds,bytes:c.bytes,clear:c.clear||0,eat:c.eat,del:c.del}));assert(!failure,failure?.stack);console.log('WIRE PASS',JSON.stringify({players:6,observations:spec2.map.size,states:spec2.states,stats:snap}));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(async()=>{for(const c of clients){try{c.ws.close();}catch{}}await sleep(100);if(child&&child.exitCode===null){child.kill();await wait(()=>child.exitCode!==null||child.signalCode!==null,'cleanup',3000).catch(()=>{});}console.log('isolated server cleanup',child?.exitCode,child?.signalCode);});
})();
