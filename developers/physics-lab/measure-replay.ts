// Developer-only offline analysis. Node 22+, no browser or network connection.
// Uses the same replay parser, LZ4 codec and binary world walker as the client.
// node developers/physics-lab/measure-replay.js game.lm [--trace trace.json] [--events output.jsonl] [--assume-agario]
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const AGAR_LAYOUT: WalkLayout = Object.freeze({head:11,fl:10,z:0,leg:0,pre:0,sec:1,eat0:0,rem0:0});
const MAX_CELLS = 100000;
const MAX_EVENTS_BYTES = 256 * 1024 * 1024;
const MIN_WINDOW_MS = 750;
const MAX_GAP_MS = 250;

/* the world layout and record of lmWalkWorldLayout (protocols/world-reader.js, LmWuLayout / LmWuRecord) */
interface WalkLayout { head: number; fl: number; z: number; leg: number; pre: number; sec: number; eat0: number; rem0: number; }
interface WalkRecord { id: number; flags: number; ext: number; bodyOffset?: number; }
type WalkWorld = (view: Uint8Array, offset: number, onRec: ((r: WalkRecord) => void) | null, lay: WalkLayout) => number;
/* the parts of LMReplayStudio.lib (modules/replaystudio.js) the analysis uses */
export interface ReplaySide { start: number; p: string; est: boolean; t: number[] | null; }
export interface ParsedReplay { packets: DataView[]; spec: unknown[]; side: ReplaySide; }
export interface ReplayLib {
    LIMITS: { fileBytes: number };
    parseLmText(text: string): ParsedReplay;
    makeSidecar(meta: { t?: ArrayLike<number | undefined> } | null, n: number): unknown;
    readSidecar(side: unknown, n: number): ReplaySide;
}
export interface Readers { replay: ReplayLib; walk: WalkWorld; inflate(packet: DataView): Uint8Array; }
interface Codec { decompressMessage(packet: DataView): Uint8Array; }

/* a recorded input of the capture: [ms, 16, x, y] (movement target) or [ms, 17 | 21] (split, eject) */
export type TraceInput = [number, 16, number, number] | [number, 17 | 21];
export interface TraceInfo { times: Map<number, number>; inputs: TraceInput[]; reason: unknown; missing: number; }
export interface Clock { kind: string; at(index: number): number | null; }
export interface Cell { id: number; x: number; y: number; r: number; kind: 'virus' | 'ejected' | 'food' | 'cell'; }
interface OwnPacket { op: number; id: number; }
interface BorderPacket { op: number; border: number[]; }
interface WorldPacket { op: number; cells: Cell[]; eats: Array<[number, number]>; removed: number[]; }
interface OtherPacket { op: number; }
export type DecodedPacket = OwnPacket | BorderPacket | WorldPacket | OtherPacket;
const isOwn = (p: DecodedPacket): p is OwnPacket => 'id' in p;
const isBorder = (p: DecodedPacket): p is BorderPacket => 'border' in p;
const isWorld = (p: DecodedPacket): p is WorldPacket => 'cells' in p;
export interface Sample { radius: number; speed: number; }
export interface MovementSample extends Sample {
    displacement: number; elapsed: number; startPacket: number; endPacket: number; farAimEvidence: boolean; epoch: number;
}
export interface Fit {
    model: string; A: number; B: number; rSquaredLog: number | null; radiusBuckets: number; sampleCount: number;
    units: string; status: string;
}
export type LabEvent = { type: string } & Record<string, unknown>;
export interface AnalyzeOptions { emit?: (e: LabEvent) => void; inputs?: readonly TraceInput[]; }
export interface RunOptions { traceFile?: string; eventsFile?: string; assumeAgario?: boolean; readers?: Readers; }

const isInt = (v: unknown): v is number => Number.isInteger(v);
const isFin = (v: unknown): v is number => Number.isFinite(v);
const isArr = (v: unknown): v is unknown[] => Array.isArray(v);

export function productionReaders(root: string = ROOT): Readers {
    const ctx: Record<string, unknown> = {console, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, Number, String, Array, Object, isFinite};
    ctx['window'] = ctx;
    ctx['legendmod'] = {};
    ctx['_lmMergeDescriptors'] = (target: object, source: object) => Object.defineProperties(target, Object.getOwnPropertyDescriptors(source));
    ctx['_lz4wasmLoading'] = true; // Use the canonical synchronous JS codec.
    ctx['LM_REPLAY_PROTOCOLS'] = ['agario','imsolo','agar2','garix','deltio','expandingland','private'];
    vm.createContext(ctx);
    for (const file of [
        'LMexpress/modules/utils/_namespace.js',
        'LMexpress/modules/replaystudio.js',
        'LMexpress/engine/core/world/byte-reader.js',
        'LMexpress/engine/core/world/ws-codec.js',
        'LMexpress/engine/core/protocols/world-reader.js'
    ]) vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx,{filename:file});
    /* VM boundary: the production classic scripts above define these globals on the sandbox */
    return {
        replay: (ctx['LMReplayStudio'] as { lib: ReplayLib }).lib,
        walk: ctx['lmWalkWorldLayout'] as WalkWorld,
        inflate: packet => (ctx['legendmod'] as Codec).decompressMessage(packet)
    };
}
export function prefixHash(packets: readonly ArrayBufferView[], count: number): string {
    if (!Number.isInteger(count) || count < 1 || count > packets.length) throw Error('Invalid prefix count');
    const hash = crypto.createHash('sha256'), len = Buffer.alloc(4);
    for (let i=0;i<count;i++) {
        const p=packets[i]!;
        len.writeUInt32LE(p.byteLength,0);
        hash.update(len);
        hash.update(new Uint8Array(p.buffer,p.byteOffset,p.byteLength));
    }
    return hash.digest('hex');
}
/* the trace file schema (capture.js stop()); the values are checked, not trusted */
function traceSchemaOk(trace: unknown): trace is Record<string, unknown> & {
    packetCount: number; firstIndex: number; packetTimes: unknown[]; inputs: unknown[]; replayPrefixSha256: string;
} {
    if (!trace || typeof trace !== 'object') return false;
    const t = trace as Record<string, unknown>;
    return t['version']===1 && t['protocol']==='agario' &&
        t['clock']==='performance.now receive callback' &&
        isInt(t['packetCount']) && t['packetCount']<=90000 &&
        isInt(t['firstIndex']) && t['firstIndex']>=0 &&
        t['firstIndex']<t['packetCount'] &&
        isArr(t['packetTimes']) && t['packetTimes'].length<=90000 &&
        isArr(t['inputs']) && t['inputs'].length<=200000 &&
        typeof t['replayPrefixSha256']==='string' && /^[0-9a-f]{64}$/.test(t['replayPrefixSha256']);
}
export function validateTrace(trace: unknown, packets: readonly ArrayBufferView[]): TraceInfo {
    if (!traceSchemaOk(trace) ||
        prefixHash(packets,trace.packetCount)!==trace.replayPrefixSha256) throw Error('Trace does not match replay prefix or schema');
    const times=new Map<number, number>();
    let index=trace.firstIndex-1, prev=-1;
    for (const row of trace.packetTimes) {
        if (!isArr(row)||row.length!==2||!isInt(row[0])||
            row[0]<=index||row[0]>=trace.packetCount||!isFin(row[1])||
            row[1]<0||row[1]<prev) throw Error('Invalid trace receive timestamps');
        index=row[0];prev=row[1];times.set(index,prev);
    }
    prev=-1;
    for (const input of trace.inputs) {
        if (!isArr(input)||!isFin(input[0])||input[0]<0||input[0]<prev||
            (input[1]!==16&&input[1]!==17&&input[1]!==21)||
            (input[1]===16?(input.length!==4||!input.slice(2).every(v=>isInt(v)&&v>=-2147483648&&v<=2147483647)):input.length!==2))
            throw Error('Invalid trace input');
        prev=input[0];
    }
    /* every input passed the shape check above */
    return {times,inputs:trace.inputs as TraceInput[],reason:trace['reason'],missing:trace.packetCount-trace.firstIndex-times.size};
}
export function packetClock(side: { est?: boolean; t?: readonly (number | undefined)[] | null }, trace: TraceInfo | null, packetCount: number): Clock {
    if (trace) return {kind:'monotonic-client-receive', at:i=>trace.times.get(i)??null};
    const t=side.t;
    // Older versions could serialize fabricated 40 ms intervals as measured times.
    // Treat that exact pattern as ambiguous, and never estimate missing timestamps here.
    if (!side.est && Array.isArray(t) && t.length===packetCount && t.length>1 &&
        !t.every((v,i)=>{if(i===0)return v===0;const a=t[i-1];return v!==undefined&&a!==undefined&&v-a===40;})) {
        return {kind:'legacy-client-clock-unverified',at:i=>{const v=t[i];return isFin(v)?v:null;}};
    }
    return {kind:'estimated-or-unavailable',at:()=>null};
}
export function decodePacket(packet: DataView, readers: Readers): DecodedPacket {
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
        if (!b.every(Number.isFinite)||b[0]!>=b[2]!||b[1]!>=b[3]!) throw Error('invalid border');
        return {op,border:b};
    }
    if (op!==16) return {op};
    const raw=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
    const stop=readers.walk(raw,1,null,AGAR_LAYOUT);
    if (stop<0) throw Error('malformed world update');
    const cells: Cell[]=[], seen=new Set<number>(), eats: Array<[number, number]>=[], removed: number[]=[];
    const result=readers.walk(raw,1,r=>{
        const offset=r.bodyOffset;
        if (!isInt(offset)||offset<7||offset+10>v.byteLength||seen.has(r.id)) throw Error('invalid or duplicate cell record');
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
export function median(values: readonly number[]): number | null {
    if (!values.length) return null;
    const sorted=values.slice().sort((a,b)=>a-b), mid=sorted.length>>1;
    return sorted.length%2?sorted[mid]!:(sorted[mid-1]!+sorted[mid]!)/2;
}
export function fitMovement(samples: readonly Sample[]): Fit | null {
    // Median each radius bucket first: thousands of correlated observations at one
    // mass should not outweigh the other mass ranges.
    const bins=new Map<number, Sample[]>();
    for(const s of samples) {
        if (!(s.radius>0&&s.speed>0&&Number.isFinite(s.speed))) continue;
        const key=Math.floor(Math.log(s.radius)/Math.log(1.15));
        const b=bins.get(key)||[];
        b.push(s);bins.set(key,b);
    }
    /* every bucket holds at least one sample, so its medians are numbers */
    const data=[...bins.values()].map(b=>({x:Math.log(median(b.map(s=>s.radius))!),y:Math.log(median(b.map(s=>s.speed))!),n:b.length}));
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
function inOpenSpace(p: Cell,visible: ReadonlyMap<number, Cell>,border: readonly number[] | null): boolean {
    if(!border||p.x-border[0]!<p.r+100||border[2]!-p.x<p.r+100||
        p.y-border[1]!<p.r+100||border[3]!-p.y<p.r+100)return false;
    for(const c of visible.values()) {
        if(c.id===p.id||c.kind==='food')continue;
        if((c.x-p.x)**2+(c.y-p.y)**2<(c.r+p.r+50)**2)return false;
    }
    return true;
}
interface Point { x: number; y: number; r: number; id: number; t: number; packet: number; farAim: boolean; aimX: number | undefined; aimY: number | undefined; }
interface MoveWindow { first: Point; last: Point; length: number; n: number; farAim: boolean; }
export function analyzeReplay(packets: readonly DataView[],readers: Readers,clock: Clock,{emit=()=>{},inputs=[]}: AnalyzeOptions={}) {
    const visible=new Map<number, Cell>(),owned=new Set<number>(),samples: MovementSample[]=[],cadence: number[]=[];
    const stats={packets:packets.length,worldUpdates:0,malformed:0,ownershipChanges:0,ownIncreases:0,ownDecreases:0,
        eats:0,removed:0,missingTimes:0,continuityResets:0,moveWindows:0};
    let epoch=0,ownershipCertain=true,border: number[] | null=null,window: MoveWindow | null=null,prevWorldTime: number | null=null,
        prevOwnCount=0,inpAt=0,lastInput: [number, 16, number, number] | null=null,lastAction=-Infinity;
    const breakWindow=()=>{window=null;};
    function invalidate(index: number,reason: string) {
        visible.clear();owned.clear();ownershipCertain=false;prevOwnCount=0;
        epoch++;stats.continuityResets++;breakWindow();prevWorldTime=null;
        emit({type:'discontinuity',packet:index,epoch,reason});
    }
    for(let i=0;i<packets.length;i++) {
        const t=clock.at(i);
        let p: DecodedPacket;
        try{p=decodePacket(packets[i]!,readers);}catch(e){stats.malformed++;invalidate(i,String((e as Error).message));continue;}
        if(p.op===18||p.op===20) {
            if(p.op===18)visible.clear();
            owned.clear();ownershipCertain=true;prevOwnCount=0;epoch++;breakWindow();
            prevWorldTime=null;emit({type:'reset',packet:i,epoch,opcode:p.op,t});continue;
        }
        if(p.op===32&&isOwn(p)){owned.add(p.id);breakWindow();continue;}
        if(p.op===64&&isBorder(p)){border=p.border;breakWindow();continue;}
        if(p.op!==16||!isWorld(p))continue;
        stats.worldUpdates++;
        if(t===null){stats.missingTimes++;prevWorldTime=null;breakWindow();}
        else {
            if(prevWorldTime!==null&&t>prevWorldTime)cadence.push(t-prevWorldTime);
            prevWorldTime=t;
            while(inpAt<inputs.length&&inputs[inpAt]![0]<=t){
                const input=inputs[inpAt++]!;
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
            !inOpenSpace(ownObserved[0]!,visible,border)||t-lastAction<2000){breakWindow();continue;}
        const c=ownObserved[0]!;
        // Last local input is evidence only; send/receive times do not share server time.
        const aim=lastInput&&t-lastInput[0]<=250?lastInput:null;
        const farAim=aim&&Math.hypot(aim[2]-c.x,aim[3]-c.y)>Math.max(4*c.r,500);
        const point: Point={x:c.x,y:c.y,r:c.r,id:c.id,t,packet:i,farAim:!!farAim,aimX:aim?.[2],aimY:aim?.[3]};
        const start=()=>{window={first:point,last:point,length:0,n:1,farAim:point.farAim};};
        /* the closures above reassign window: read it through a fresh local each time */
        const w=window as MoveWindow | null;
        if(!w||w.last.id!==point.id||w.last.r!==point.r||
            t<=w.last.t||t-w.last.t>MAX_GAP_MS){start();continue;}
        const dx=point.x-w.last.x,dy=point.y-w.last.y;
        w.length+=Math.hypot(dx,dy);w.n++;
        /* farAim implies an aim, so aimX and aimY are numbers when it is set */
        const directed=point.farAim&&point.aimX!==undefined&&point.aimY!==undefined&&dx*(point.aimX-w.last.x)+dy*(point.aimY-w.last.y)>0;
        w.farAim=w.farAim&&!!directed;w.last=point;
        const elapsed=t-w.first.t;
        if(elapsed<MIN_WINDOW_MS)continue;
        const displacement=Math.hypot(point.x-w.first.x,point.y-w.first.y);
        if(w.n>=4&&w.length>0&&displacement/w.length>=0.995&&displacement>=20){
            const sample: MovementSample={radius:c.r,speed:displacement*1000/elapsed,displacement,elapsed,
                startPacket:w.first.packet,endPacket:i,farAimEvidence:w.farAim,epoch};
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
export function runFile(file: string,{traceFile,eventsFile,assumeAgario=false,readers=productionReaders()}: RunOptions={}) {
    if(fs.statSync(file).size>readers.replay.LIMITS.fileBytes)throw Error('Replay exceeds existing file budget');
    const parsed=readers.replay.parseLmText(fs.readFileSync(file,'utf8'));
    if(parsed.side.start>0)throw Error('Clips contain reconstructed timing/context; use a full replay');
    if(parsed.side.p!=='agario'&&!(assumeAgario&&!parsed.side.p))throw Error('Replay is not identified as official Agar.io; old files require --assume-agario');
    let trace: TraceInfo | null=null;
    if(traceFile){
        if(fs.statSync(traceFile).size>32*1024*1024)throw Error('Trace exceeds file budget');
        trace=validateTrace(JSON.parse(fs.readFileSync(traceFile,'utf8')) as unknown,parsed.packets);
    }
    const clock=packetClock(parsed.side,trace,parsed.packets.length);
    let fd: number | undefined, eventBytes=0, eventLines=0, eventsTruncated=false;
    try{
        if(eventsFile)fd=fs.openSync(eventsFile,'wx');
        const out=fd;
        const result=analyzeReplay(parsed.packets,readers,clock,{inputs:trace?.inputs||[],
            emit:out===undefined?()=>{}:e=>{
                if(eventsTruncated)return;
                const line=JSON.stringify(e)+'\n', bytes=Buffer.byteLength(line,'utf8');
                if(eventBytes+bytes>MAX_EVENTS_BYTES){eventsTruncated=true;return;}
                fs.writeSync(out,line);eventBytes+=bytes;eventLines++;
            }});
        return {protocol:parsed.side.p||'agario-assumed',mode:parsed.spec[1]||null,region:parsed.spec[2]||null,
            trace:trace?{reason:trace.reason,missing:trace.missing,inputs:trace.inputs.length}:null,
            eventExport:eventsFile?{bytes:eventBytes,lines:eventLines,truncated:eventsTruncated,limitBytes:MAX_EVENTS_BYTES}:null,...result};
    }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function main(): void {
    const args=process.argv.slice(2),file=args.shift(),options: RunOptions={};
    if(!file||file==='--help'){
        console.log('Usage: node developers/physics-lab/measure-replay.js game.lm [--trace trace.json] [--events output.jsonl] [--assume-agario]');return;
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
if(require.main===module){
    try{main();}catch(e){console.error((e as Error).message);process.exitCode=1;}
}
