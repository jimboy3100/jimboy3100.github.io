/* Loopback-only LegendWorld smoke test. Node 22+. Pass an absolute path to the candidate executable. Set LW_WIRE_TIER=3 for progressive baseline. No real accounts or production services. */
(function(){
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function unpack(b){if(b[0]!==255)return b;const n=b.readUInt32LE(1);assert(n>0&&n<=16*1024*1024);const out=Buffer.alloc(n);let i=5,j=0;function len(v){if(v===15){let x;do{assert(i<b.length);x=b[i++];v+=x;}while(x===255);}return v;}while(i<b.length){const t=b[i++],l=len(t>>4);assert(i+l<=b.length&&j+l<=n);b.copy(out,j,i,i+l);i+=l;j+=l;if(i===b.length)break;const off=b.readUInt16LE(i);i+=2;assert(off>0&&off<=j);const m=len(t&15)+4;assert(j+m<=n);for(let k=0;k<m;k++)out[j]=out[j++-off];}assert.equal(j,n);return out;}
function world(b,map){let i=1;const eat=b.readUInt16LE(i);i+=2;for(let k=0;k<eat;k++){i+=4;map.delete(b.readUInt32LE(i));i+=4;}let adds=0,food=0;const string=()=>{const e=b.indexOf(0,i);assert(e>=i);const s=b.toString('utf8',i,e);i=e+1;return s;};while(true){const id=b.readUInt32LE(i);i+=4;if(!id)break;const x=b.readInt32LE(i),y=b.readInt32LE(i+4),size=b.readUInt16LE(i+8),f=b[i+10];i+=11;const ext=f&128?b[i++]:0;let o=map.get(id);if(!o){o={id};adds++;}Object.assign(o,{x,y,size});if(f&128)o.food=!!(ext&1);if(f&2){o.color=b.subarray(i,i+3).toString('hex');i+=3;}if(f&4)o.skin=string();if(f&8)o.name=string();map.set(id,o);if(o.food)food++;}const del=b.readUInt16LE(i);i+=2;for(let k=0;k<del;k++){map.delete(b.readUInt32LE(i));i+=4;}assert.equal(i,b.length);return {adds,eat,del,food};}
async function wait(p,label,ms=8000){const t=Date.now();while(!p()){if(Date.now()-t>ms)throw Error('timeout '+label);await sleep(20);}}
let child,clients=[],failure=null;
async function main(){
 const exe=process.argv[2];assert(fs.existsSync(exe));const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lw-wire-isolated-'));
 const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
 const env={...process.env,DATA_DIR:dir,OMP_NUM_THREADS:'1',ADMIN_PASSWORD:'',DISCORD_CLIENT_SECRET:'',EL_IP_ALLOWLIST:''};
 const log=fs.openSync(path.join(dir,'server.log'),'w');child=spawn(exe,['--bind','127.0.0.1','--port',String(port),'--bots','0','--ephemeral',...(process.env.LW_WIRE_TIER ? ['--tier',process.env.LW_WIRE_TIER] : [])],{cwd:dir,env,stdio:['ignore',log,log],windowsHide:true});fs.closeSync(log);console.log('isolated server',port,dir,'PID',child.pid);
 await wait(()=>{if(child.exitCode!==null)throw Error('server exit '+child.exitCode+' '+fs.readFileSync(path.join(dir,'server.log'),'utf8').slice(-2000));return fs.readFileSync(path.join(dir,'server.log'),'utf8').includes('Game loop started');},'server ready',20000);
 async function connect(caps){
  const c={map:new Map(),owned:new Set(),states:[],worlds:0,bytes:0,adds:[],token:'',border:null,events:[],native:false,errs:[],eat:0,del:0};clients.push(c);c.ws=new WebSocket('ws://127.0.0.1:'+port);c.ws.binaryType='arraybuffer';
  c.ws.onmessage=e=>{try{const raw=Buffer.from(e.data);c.bytes+=raw.length;const b=unpack(raw);const op=b[0];if(op===240&&b.length===3&&b.toString('ascii',1)==='LW'){c.beacon=true;c.ws.send(Uint8Array.from(caps===null?[240,76,77]:[240,76,77,caps]));}
  else if(op===240&&b.length===20&&b.toString('ascii',1,3)==='ID'){assert.equal(b[3],1);c.token=b.subarray(4).toString('hex');}
  else if(op===240&&b.length===5&&b.toString('ascii',1,3)==='WS'){assert.equal(b[3],1);c.states.push(b[4]);c.events.push('S'+b[4]);if(b[4]===2){c.native=true;c.map.clear();c.adds=[];}}
  else if(op===64){assert(b.length>=33);c.border=[1,9,17,25].map(i=>b.readDoubleLE(i));}
  else if(op===32){assert.equal(b.length,5);c.owned.add(b.readUInt32LE(1));}
  else if(op===18){c.map.clear();c.clear=(c.clear||0)+1;}
  else if(op===20)c.owned.clear();
  else if(op===16){const d=world(b,c.map);c.worlds++;c.eat+=d.eat;c.del+=d.del;if(c.native){c.events.push('W');c.adds.push(d.adds);}}
  }catch(e){c.errs.push(e.message);failure=e;}};
  await wait(()=>c.ws.readyState===1,'socket open');c.ws.send(Uint8Array.from([254,6,0,0,0]));c.ws.send(Uint8Array.from([255,1,0,0,0]));
  await wait(()=>c.beacon&&c.border&&(caps===null||!(caps&32)||c.token),'handshake');return c;
 }
 async function join(c,name){c.ws.send(Buffer.from('\0'+name+'\0'));await wait(()=>[...c.owned].some(id=>c.map.get(id)?.name===name),'spawn '+name,10000);}
 const legacy=await connect(null);await sleep(1400);assert.equal(legacy.token,'');assert.equal(legacy.states.length,0);legacy.ws.close();console.log('PASS legacy capability isolation');
 const p1=await connect(32),p2=await connect(32);assert.equal(p1.token,p2.token);assert(!/^0+$/.test(p1.token));await join(p1,'LM_WIRE_P1');await join(p2,'LM_WIRE_P2');assert([...p1.owned].every(id=>!p2.owned.has(id)));console.log('PASS two independent spawns and shared namespace');
 const players=[p1,p2];for(let i=3;i<=6;i++){const c=await connect(32);await join(c,'LM_WIRE_P'+i);assert.equal(c.token,p1.token);players.push(c);}const ids=players.map(c=>[...c.owned][0]);assert.equal(new Set(ids).size,6);
 const spec=await connect(48);await wait(()=>spec.states.includes(1),'READY');assert.equal(spec.token,p1.token);spec.ws.send(Uint8Array.of(55));await wait(()=>spec.states.includes(5),'BASELINE',15000);assert(spec.events.indexOf('S2')>=0&&spec.events.indexOf('S2')<spec.events.indexOf('W')&&spec.events.indexOf('W')<spec.events.indexOf('S5'));assert(ids.every(id=>spec.map.has(id)));assert(spec.adds.every(n=>n<=2048));if(process.env.LW_WIRE_TIER==='3'){assert(spec.states.includes(4));assert(spec.adds.length>1);}console.log('PASS six playing plus native passive: states',spec.states.join(','),'first adds',spec.adds.slice(0,8).join(','),'tracked',spec.map.size,'food',[...spec.map.values()].filter(o=>o.food).length);
 const denied=p1;denied.ws.send(Uint8Array.of(240,76,77,48));await wait(()=>denied.states.includes(1),'active READY');denied.ws.send(Uint8Array.of(55));await wait(()=>denied.states.includes(3),'active denied');assert(p1.map.has(ids[0]));console.log('PASS active player denied native admission without losing cell');
 const before=players.map(c=>c.worlds);spec.ws.close();await sleep(500);assert(players.every((c,i)=>c.ws.readyState===1&&c.worlds>before[i]&&c.map.has(ids[i])));console.log('PASS passive disconnect preserves six players');
 const spec2=await connect(48);await wait(()=>spec2.states.includes(1),'second READY');spec2.ws.send(Uint8Array.of(55));await wait(()=>spec2.states.includes(5),'second BASELINE',15000);assert(ids.every(id=>spec2.map.has(id)));assert.equal(spec2.token,p1.token);console.log('PASS new native connection rebuilt baseline');
 const old=p2.worlds;const oldClear=p2.clear||0;p2.ws.send(Uint8Array.of(206));await wait(()=>p2.worlds>old&&(p2.clear||0)>oldClear&&p2.map.has(ids[1]),'playing resync');assert(p2.owned.has(ids[1]));console.log('PASS playing resync retains owned raw ID');
 const snap=players.concat(spec2).map(c=>({worlds:c.worlds,bytes:c.bytes,clear:c.clear||0,eat:c.eat,del:c.del}));assert(!failure,failure?.stack);console.log('WIRE PASS',JSON.stringify({players:6,observations:spec2.map.size,states:spec2.states,stats:snap}));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(async()=>{for(const c of clients){try{c.ws.close();}catch{}}await sleep(100);if(child&&child.exitCode===null){child.kill();await wait(()=>child.exitCode!==null||child.signalCode!==null,'cleanup',3000).catch(()=>{});}console.log('isolated server cleanup',child?.exitCode,child?.signalCode);});
})();
