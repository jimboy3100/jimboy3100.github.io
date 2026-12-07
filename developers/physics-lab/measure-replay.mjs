// Developer-only offline analysis. Node 22+, no browser or network connection.
// Uses the same replay parser, LZ4 codec and binary world walker as the client.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const AGAR_LAYOUT = Object.freeze({head:11,fl:10,z:0,leg:0,pre:0,sec:1,eat0:0,rem0:0});
const MAX_CELLS = 100000;
const MAX_EVENTS_BYTES = 256 * 1024 * 1024;
const MIN_WINDOW_MS = 750;
const MAX_GAP_MS = 250;

export function productionReaders(root = ROOT) {
    const ctx = {console, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, Number, String, Array, Object, isFinite};
    ctx.window = ctx;
    ctx.legendmod = {};
    ctx._lmMergeDescriptors = (target, source) => Object.defineProperties(target, Object.getOwnPropertyDescriptors(source));
    ctx._lz4wasmLoading = true; // Use the canonical synchronous JS codec.
    ctx.LM_REPLAY_PROTOCOLS = ['agario','imsolo','agar2','garix','deltio','expandingland','private'];
    vm.createContext(ctx);
    for (const file of [
        'LMexpress/modules/utils/_namespace.js',
        'LMexpress/modules/replaystudio.js',
        'LMexpress/engine/core/world/byte-reader.js',
        'LMexpress/engine/core/world/ws-codec.js',
        'LMexpress/engine/core/protocols/world-reader.js'
    ]) vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx,{filename:file});
    return {
        replay: ctx.LMReplayStudio.lib,
        walk: ctx.lmWalkWorldLayout,
        inflate: packet => ctx.legendmod.decompressMessage(packet)
    };
}
export function prefixHash(packets, count) {
    if (!Number.isInteger(count) || count < 1 || count > packets.length) throw Error('Invalid prefix count');
    const hash = createHash('sha256'), len = Buffer.alloc(4);
    for (let i=0;i<count;i++) {
        const p=packets[i];
        len.writeUInt32LE(p.byteLength,0);
        hash.update(len);
        hash.update(new Uint8Array(p.buffer,p.byteOffset,p.byteLength));
    }
    return hash.digest('hex');
}
export function validateTrace(trace, packets) {
    if (!trace || trace.version!==1 || trace.protocol!=='agario' ||
        trace.clock!=='performance.now receive callback' ||
        !Number.isInteger(trace.packetCount) || trace.packetCount>90000 ||
        !Number.isInteger(trace.firstIndex) || trace.firstIndex<0 ||
        trace.firstIndex>=trace.packetCount ||
        !Array.isArray(trace.packetTimes) || trace.packetTimes.length>90000 ||
        !Array.isArray(trace.inputs) || trace.inputs.length>200000 ||
        !/^[0-9a-f]{64}$/.test(trace.replayPrefixSha256||'') ||
        prefixHash(packets,trace.packetCount)!==trace.replayPrefixSha256) throw Error('Trace does not match replay prefix or schema');
    const times=new Map();
    let index=trace.firstIndex-1, prev=-1;
    for (const row of trace.packetTimes) {
        if (!Array.isArray(row)||row.length!==2||!Number.isInteger(row[0])||
            row[0]<=index||row[0]>=trace.packetCount||!Number.isFinite(row[1])||
            row[1]<0||row[1]<prev) throw Error('Invalid trace receive timestamps');
        index=row[0];prev=row[1];times.set(index,prev);
    }
    prev=-1;
    for (const input of trace.inputs) {
        if (!Array.isArray(input)||!Number.isFinite(input[0])||input[0]<0||input[0]<prev||
            ![16,17,21].includes(input[1])||
            (input[1]===16?(input.length!==4||!input.slice(2).every(v=>Number.isInteger(v)&&v>=-2147483648&&v<=2147483647)):input.length!==2))
            throw Error('Invalid trace input');
        prev=input[0];
    }
    return {times,inputs:trace.inputs,reason:trace.reason,missing:trace.packetCount-trace.firstIndex-times.size};
}
export function packetClock(side, trace, packetCount) {
    if (trace) return {kind:'monotonic-client-receive', at:i=>trace.times.get(i)??null};
    const t=side.t;
    // Older versions could serialize fabricated 40 ms intervals as measured times.
    // Treat that exact pattern as ambiguous, and never estimate missing timestamps here.
    if (!side.est && Array.isArray(t) && t.length===packetCount && t.length>1 &&
        !t.every((v,i)=>i===0?v===0:v-t[i-1]===40)) {
        return {kind:'legacy-client-clock-unverified',at:i=>Number.isFinite(t[i])?t[i]:null};
    }
    return {kind:'estimated-or-unavailable',at:()=>null};
}
export function decodePacket(packet, readers) {
    let v=packet;
    if (v.byteLength<1) throw Error('empty packet');
    if (v.getUint8(0)===255) {
        const raw=readers.inflate(v);
        v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
        if (!v.byteLength) throw Error('empty inflated packet');
        if (v.getUint8(0)!==16 && v.getUint8(0)!==64) return {op:-1};
    }
    const op=v.getUint8(0);
    if (op===32) {
        if (v.byteLength<5) throw Error('truncated own-cell id');
        const id=v.getUint32(1,true);
        if (!id) throw Error('zero own-cell id');
        return {op,id};
    }
    if (op===64) {
        if (v.byteLength<33) throw Error('truncated map border');
        const b=[1,9,17,25].map(o=>v.getFloat64(o,true));
        if (!b.every(Number.isFinite)||b[0]>=b[2]||b[1]>=b[3]) throw Error('invalid border');
        return {op,border:b};
    }
    if (op!==16) return {op};
    const raw=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
    const stop=readers.walk(raw,1,null,AGAR_LAYOUT);
    if (stop<0) throw Error('malformed world update');
    const cells=[], seen=new Set(), eats=[], removed=[];
    const result=readers.walk(raw,1,r=>{
        const offset=r.bodyOffset;
        if (!Number.isInteger(offset)||offset<7||offset+10>v.byteLength||seen.has(r.id)) throw Error('invalid or duplicate cell record');
        seen.add(r.id);
        const size=v.getUint16(offset+8,true);
        cells.push({id:r.id,x:v.getInt32(offset,true),y:v.getInt32(offset+4,true),
            r:size,kind:(r.flags&1)?'virus':(r.flags&32)?'ejected':(r.ext&1)?'food':'cell'});
    },AGAR_LAYOUT);
    if (result!==stop) throw Error('inconsistent world walk');
    const n=v.getUint16(1,true);
    for(let i=0;i<n;i++) eats.push([v.getUint32(3+i*8,true),v.getUint32(7+i*8,true)]);
    const m=v.getUint16(stop,true);
    for(let i=0;i<m;i++) removed.push(v.getUint32(stop+2+i*4,true));
    return {op,cells,eats,removed};
}
export function median(values) {
    if (!values.length) return null;
    const sorted=values.slice().sort((a,b)=>a-b), mid=sorted.length>>1;
    return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
export function fitMovement(samples) {
    // Median each radius bucket first: thousands of correlated observations at one
    // mass should not outweigh the other mass ranges.
    const bins=new Map();
    for(const s of samples) {
        if (!(s.radius>0&&s.speed>0&&Number.isFinite(s.speed))) continue;
        const key=Math.floor(Math.log(s.radius)/Math.log(1.15));
        const b=bins.get(key)||[];
        b.push(s);bins.set(key,b);
    }
    const data=[...bins.values()].map(b=>({x:Math.log(median(b.map(s=>s.radius))),y:Math.log(median(b.map(s=>s.speed))),n:b.length}));
    if(data.length<4||Math.max(...data.map(p=>p.x))-Math.min(...data.map(p=>p.x))<Math.log(2)) return null;
    const mx=data.reduce((s,p)=>s+p.x,0)/data.length,my=data.reduce((s,p)=>s+p.y,0)/data.length;
    const xx=data.reduce((s,p)=>s+(p.x-mx)**2,0),xy=data.reduce((s,p)=>s+(p.x-mx)*(p.y-my),0);
    if(!xx)return null;
    const slope=xy/xx, intercept=my-slope*mx;
    const rss=data.reduce((s,p)=>s+(p.y-intercept-slope*p.x)**2,0);
    const tss=data.reduce((s,p)=>s+(p.y-my)**2,0);
    return {model:'speed = A * radius^(-B)',A:Math.exp(intercept),B:-slope,rSquaredLog:tss?1-rss/tss:null,
        radiusBuckets:data.length,sampleCount:samples.length,units:'world units per client-observed second',
        status:'observational candidate; not a calibrated server constant'};
}
function inOpenSpace(p,visible,border) {
    if(!border||p.x-border[0]<p.r+100||border[2]-p.x<p.r+100||
        p.y-border[1]<p.r+100||border[3]-p.y<p.r+100)return false;
    for(const c of visible.values()) {
        if(c.id===p.id||c.kind==='food')continue;
        if((c.x-p.x)**2+(c.y-p.y)**2<(c.r+p.r+50)**2)return false;
    }
    return true;
}
export function analyzeReplay(packets,readers,clock,{emit=()=>{},inputs=[]}={}) {
    const visible=new Map(),owned=new Set(),samples=[],cadence=[];
    const stats={packets:packets.length,worldUpdates:0,malformed:0,ownershipChanges:0,ownIncreases:0,ownDecreases:0,
        eats:0,removed:0,missingTimes:0,continuityResets:0,moveWindows:0};
    let epoch=0,ownershipCertain=true,border=null,window=null,prevWorldTime=null,prevOwnCount=0,inpAt=0,lastInput=null,lastAction=-Infinity;
    const breakWindow=()=>{window=null;};
    function invalidate(index,reason) {
        visible.clear();owned.clear();ownershipCertain=false;prevOwnCount=0;
        epoch++;stats.continuityResets++;breakWindow();prevWorldTime=null;
        emit({type:'discontinuity',packet:index,epoch,reason});
    }
    for(let i=0;i<packets.length;i++) {
        const t=clock.at(i);
        let p;
        try{p=decodePacket(packets[i],readers);}catch(e){stats.malformed++;invalidate(i,String(e.message));continue;}
        if(p.op===18||p.op===20) {
            if(p.op===18)visible.clear();
            owned.clear();ownershipCertain=true;prevOwnCount=0;epoch++;breakWindow();
            prevWorldTime=null;emit({type:'reset',packet:i,epoch,opcode:p.op,t});continue;
        }
        if(p.op===32){owned.add(p.id);breakWindow();continue;}
        if(p.op===64){border=p.border;breakWindow();continue;}
        if(p.op!==16)continue;
        stats.worldUpdates++;
        if(t===null){stats.missingTimes++;prevWorldTime=null;breakWindow();}
        else {
            if(prevWorldTime!==null&&t>prevWorldTime)cadence.push(t-prevWorldTime);
            prevWorldTime=t;
            while(inpAt<inputs.length&&inputs[inpAt][0]<=t){
                const input=inputs[inpAt++];
                if(input[1]===16)lastInput=input;
                else lastAction=input[0];
            }
        }
        let ownInteraction=false;
        for(const [e,v] of p.eats) {
            if(owned.has(e)||owned.has(v))ownInteraction=true;
            visible.delete(v);owned.delete(v);
        }
        for(const c of p.cells)visible.set(c.id,c);
        for(const id of p.removed){if(owned.has(id))ownInteraction=true;owned.delete(id);visible.delete(id);}
        stats.eats+=p.eats.length;stats.removed+=p.removed.length;
        if(visible.size>MAX_CELLS){invalidate(i,'world-state cap');continue;}
        const ownObserved=p.cells.filter(c=>owned.has(c.id)&&c.kind==='cell'&&c.r>0);
        if(ownershipCertain&&owned.size!==prevOwnCount){
            stats.ownershipChanges++;
            if(prevOwnCount>0&&owned.size>prevOwnCount)stats.ownIncreases++;
            if(prevOwnCount>0&&owned.size<prevOwnCount)stats.ownDecreases++;
            emit({type:'ownership-count-change',packet:i,epoch,t,from:prevOwnCount,to:owned.size});
            prevOwnCount=owned.size;breakWindow();
        }
        emit({type:'world',packet:i,epoch,t,ownershipCertain,ownedIds:[...owned],
            cells:p.cells,eats:p.eats,removed:p.removed});
        if(t===null||!ownershipCertain||owned.size!==1||ownObserved.length!==1||ownInteraction||
            !inOpenSpace(ownObserved[0],visible,border)||t-lastAction<2000){breakWindow();continue;}
        const c=ownObserved[0];
        // Last local input is evidence only; send/receive times do not share server time.
        const aim=lastInput&&t-lastInput[0]<=250?lastInput:null;
        const farAim=aim&&Math.hypot(aim[2]-c.x,aim[3]-c.y)>Math.max(4*c.r,500);
        const point={x:c.x,y:c.y,r:c.r,id:c.id,t,packet:i,farAim:!!farAim,aimX:aim?.[2],aimY:aim?.[3]};
        const start=()=>{window={first:point,last:point,length:0,n:1,farAim:point.farAim};};
        if(!window||window.last.id!==point.id||window.last.r!==point.r||
            t<=window.last.t||t-window.last.t>MAX_GAP_MS){start();continue;}
        const dx=point.x-window.last.x,dy=point.y-window.last.y;
        window.length+=Math.hypot(dx,dy);window.n++;
        const directed=point.farAim&&dx*(point.aimX-window.last.x)+dy*(point.aimY-window.last.y)>0;
        window.farAim=window.farAim&&!!directed;window.last=point;
        const elapsed=t-window.first.t;
        if(elapsed<MIN_WINDOW_MS)continue;
        const displacement=Math.hypot(point.x-window.first.x,point.y-window.first.y);
        if(window.n>=4&&window.length>0&&displacement/window.length>=0.995&&displacement>=20){
            const sample={radius:c.r,speed:displacement*1000/elapsed,displacement,elapsed,
                startPacket:window.first.packet,endPacket:i,farAimEvidence:window.farAim,epoch};
            samples.push(sample);emit({type:'movement-candidate',...sample});
        }
        start();
    }
    stats.moveWindows=samples.length;
    const far=samples.filter(s=>s.farAimEvidence);
    return {stats,clock:clock.kind,medianWorldArrivalIntervalMs:median(cadence),
        movementCandidates:samples,fit:fitMovement(far.length?far:samples),
        fitBasis:far.length?'far-aim evidence':'observed straight movement; maximum speed unproven',
        limits:['Network transit and browser dispatch remain in receive times.',
            'Own-count changes are candidates, not proof of split, merge or virus pop.',
            'Raw radius is quantized; no server internal tick or hidden state is inferred.',
            'Movement windows are screening heuristics, not independent controlled experiments.',
            'The model requires independent sessions and boundary experiments before production use.']};
}
export function runFile(file,{traceFile,eventsFile,assumeAgario=false,readers=productionReaders()}={}) {
    if(fs.statSync(file).size>readers.replay.LIMITS.fileBytes)throw Error('Replay exceeds existing file budget');
    const parsed=readers.replay.parseLmText(fs.readFileSync(file,'utf8'));
    if(parsed.side.start>0)throw Error('Clips contain reconstructed timing/context; use a full replay');
    if(parsed.side.p!=='agario'&&!(assumeAgario&&!parsed.side.p))throw Error('Replay is not identified as official Agar.io; old files require --assume-agario');
    let trace=null;
    if(traceFile){
        if(fs.statSync(traceFile).size>32*1024*1024)throw Error('Trace exceeds file budget');
        trace=validateTrace(JSON.parse(fs.readFileSync(traceFile,'utf8')),parsed.packets);
    }
    const clock=packetClock(parsed.side,trace,parsed.packets.length);
    let fd, eventBytes=0, eventLines=0, eventsTruncated=false;
    try{
        if(eventsFile)fd=fs.openSync(eventsFile,'wx');
        const result=analyzeReplay(parsed.packets,readers,clock,{inputs:trace?.inputs||[],
            emit:fd===undefined?()=>{}:e=>{
                if(eventsTruncated)return;
                const line=JSON.stringify(e)+'\n', bytes=Buffer.byteLength(line,'utf8');
                if(eventBytes+bytes>MAX_EVENTS_BYTES){eventsTruncated=true;return;}
                fs.writeSync(fd,line);eventBytes+=bytes;eventLines++;
            }});
        return {protocol:parsed.side.p||'agario-assumed',mode:parsed.spec[1]||null,region:parsed.spec[2]||null,
            trace:trace?{reason:trace.reason,missing:trace.missing,inputs:trace.inputs.length}:null,
            eventExport:eventsFile?{bytes:eventBytes,lines:eventLines,truncated:eventsTruncated,limitBytes:MAX_EVENTS_BYTES}:null,...result};
    }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function main(){
    const args=process.argv.slice(2),file=args.shift(),options={};
    if(!file||file==='--help'){
        console.log('Usage: node developers/physics-lab/measure-replay.mjs game.lm [--trace trace.json] [--events output.jsonl] [--assume-agario]');return;
    }
    while(args.length){
        const flag=args.shift();
        if(flag==='--assume-agario')options.assumeAgario=true;
        else if(flag==='--trace'||flag==='--events'){
            const value=args.shift();if(!value||value.startsWith('--'))throw Error('Missing value for '+flag);
            options[flag==='--trace'?'traceFile':'eventsFile']=value;
        }else throw Error('Unknown option: '+flag);
    }
    console.log(JSON.stringify(runFile(file,options),null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    try{main();}catch(e){console.error(e.message);process.exitCode=1;}
}
