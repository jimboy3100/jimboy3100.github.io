// Focused tests for the actual shared reader/codec plus the developer capture.
// node developers/physics-lab/test.js
import assert = require('assert/strict');
import crypto = require('crypto');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import mr = require('./measure-replay');
const {productionReaders,prefixHash,validateTrace,packetClock,decodePacket,analyzeReplay,fitMovement}=mr;

/* the capture as the test drives it: capture.js is a classic browser script (window.LMPhysicsLab),
 * run here in this realm with a fake window, so its arrays compare with deepEqual */
interface FakeConn { serverType: string; socket: { readyState: number }; _connectSeq: number; }
interface Hooks {
    onReceive(conn: FakeConn): void;
    afterReceive(conn: FakeConn): void;
    beforeSend(conn: FakeConn, message: DataView): unknown[] | null;
    afterSend(conn: FakeConn, input: unknown[]): void;
}
interface FakeWin {
    legendmod: FakeConn; _lmRecLive: boolean; _lmRecFull?: boolean; temporaryRecordedProtocol: string;
    RecordedProtocol: { game: DataView[] }; performance: { now(): number }; crypto: unknown;
    LMPhysicsCapture?: Hooks | undefined; catholicCalculator: number;
}
interface Trace { replayPrefixSha256: string; packetTimes: unknown[]; inputs: unknown[]; [k: string]: unknown; }
interface Capture {
    start(): { firstIndex: number }; stop(): Promise<Trace>; discard(): void;
    status(): { active: boolean; packets?: number; reason?: string | null };
}
function loadCapture(): (win: FakeWin) => Capture {
    const file=path.join(__dirname,'capture.js');
    const sandbox: { LMPhysicsLab?: { createCapture(win: FakeWin): Capture } } = {};
    /* eval boundary: the classic script, wrapped so that its `window` is the sandbox */
    (vm.runInThisContext('(function (window) {' + fs.readFileSync(file,'utf8') + '\n})',{filename:file}) as (w: object) => void)(sandbox);
    const lab=sandbox.LMPhysicsLab;
    if(!lab)throw Error('capture.js did not define window.LMPhysicsLab');
    return win=>lab.createCapture(win);
}
const createCapture=loadCapture();
/* the hooks the capture installed (start() sets them) */
const hooksOf=(win: FakeWin): Hooks=>{if(!win.LMPhysicsCapture)throw Error('no capture hooks installed');return win.LMPhysicsCapture;};

async function main(): Promise<void> {
const readers=productionReaders();
const view=(bytes: number[])=>new DataView(Uint8Array.from(bytes).buffer);
const own=(id: number)=>{const d=new DataView(new ArrayBuffer(5));d.setUint8(0,32);d.setUint32(1,id,true);return d;};
const border=()=>{const d=new DataView(new ArrayBuffer(33));d.setUint8(0,64);[-10000,-10000,10000,10000].forEach((v,i)=>d.setFloat64(1+8*i,v,true));return d;};
function world(id: number,x: number,y: number,r: number){
    const d=new DataView(new ArrayBuffer(24));d.setUint8(0,16);d.setUint32(3,id,true);d.setInt32(7,x,true);d.setInt32(11,y,true);d.setUint16(15,r,true);return d;
}
function compressed(d: DataView){
    // LZ4 literal-only block: exactly one complete world packet.
    const bytes=new Uint8Array(5+2+d.byteLength);
    bytes[0]=255;new DataView(bytes.buffer).setUint32(1,d.byteLength,true);bytes[5]=240;bytes[6]=d.byteLength-15;
    bytes.set(new Uint8Array(d.buffer,d.byteOffset,d.byteLength),7);
    return new DataView(bytes.buffer);
}
const p=world(7,-100,200,80);
const decoded=decodePacket(p,readers);
assert.deepEqual('cells' in decoded?decoded.cells:null,[{id:7,x:-100,y:200,r:80,kind:'cell'}]);
assert.deepEqual(decodePacket(compressed(p),readers),decoded);
for(let cut=0;cut<p.byteLength;cut++)assert.throws(()=>decodePacket(new DataView(p.buffer,0,cut),readers));
const shifted=new Uint8Array(100);shifted.set(new Uint8Array(p.buffer),15);
assert.deepEqual(decodePacket(new DataView(shifted.buffer,15,p.byteLength),readers),decoded);
assert.throws(()=>decodePacket(view([255,10,0,0,0,0]),readers));
const packets=[border(),own(7),...Array.from({length:13},(_,i)=>world(7,i*10,100,80))];
const mono={kind:'test',at:(i: number)=>i*100};
const result=analyzeReplay(packets,readers,mono);
assert.equal(result.stats.worldUpdates,13);
assert.equal(result.stats.malformed,0);
assert.ok(result.movementCandidates.length>0);
assert.equal(result.movementCandidates[0]!.speed,100);
assert.equal(result.movementCandidates[0]!.farAimEvidence,false);
assert.equal(analyzeReplay(packets,readers,{kind:'gap',at:i=>i*300}).stats.moveWindows,0);
assert.equal(analyzeReplay(packets,readers,mono,{inputs:[[200,17]]}).stats.moveWindows,0);
assert.equal(analyzeReplay(packets,readers,mono,{inputs:Array.from({length:15},(_,i):mr.TraceInput=>[i*100,16,5000,100])}).movementCandidates[0]!.farAimEvidence,true);
assert.equal(analyzeReplay([border(),own(7),view([16]),own(7),...packets.slice(2)],readers,mono).stats.moveWindows,0);
assert.ok(analyzeReplay([border(),own(7),view([16]),view([18]),own(7),...packets.slice(2)],readers,mono).stats.moveWindows>0);
assert.equal(analyzeReplay(packets,readers,packetClock({est:true},null,packets.length)).stats.moveWindows,0);
assert.equal(packetClock({est:false,t:[0,40,80]},null,3).kind,'estimated-or-unavailable');
assert.equal(packetClock({est:false,t:[0,41,80]},null,3).kind,'legacy-client-clock-unverified');
const fit=fitMovement([40,65,100,160,250,400].map(radius=>({radius,speed:500*radius**(-0.45)})));
assert.ok(fit!==null&&Math.abs(fit.A-500)<1e-8);
assert.ok(Math.abs(fit.B-0.45)<1e-8);
const conn: FakeConn={serverType:'agario',socket:{readyState:1},_connectSeq:1};
let now=10;
const win: FakeWin={legendmod:conn,_lmRecLive:true,temporaryRecordedProtocol:'game',RecordedProtocol:{game:[border(),own(7)]},catholicCalculator:2,performance:{now:()=>now},crypto:crypto.webcrypto};
const cap=createCapture(win);cap.start();
now=20;hooksOf(win).onReceive(conn);
win.RecordedProtocol.game.push(world(7,100,100,80));win.catholicCalculator++;hooksOf(win).afterReceive(conn);
/* a message the recorder did not keep adds no packet time */
now=22;hooksOf(win).onReceive(conn);hooksOf(win).afterReceive(conn);assert.equal(cap.status().packets,1);
const aim=new DataView(new ArrayBuffer(13));aim.setUint8(0,16);aim.setInt32(1,-1000,true);aim.setInt32(5,2000,true);
now=25;const input=hooksOf(win).beforeSend(conn,aim);
assert.deepEqual(input,[15,16,-1000,2000]);if(input)hooksOf(win).afterSend(conn,input);
assert.equal(hooksOf(win).beforeSend(conn,view([102,1,2,3])),null);
assert.equal(hooksOf(win).beforeSend(conn,view([17,0])),null);
const trace=await cap.stop();
assert.equal(win.LMPhysicsCapture,undefined);
assert.equal(trace.replayPrefixSha256,prefixHash(win.RecordedProtocol.game,3));
assert.deepEqual(trace.packetTimes,[[2,10]]);
assert.deepEqual(trace.inputs,[[15,16,-1000,2000]]);
assert.equal(validateTrace(trace,win.RecordedProtocol.game).times.get(2),10);
assert.throws(()=>validateTrace({...trace,replayPrefixSha256:'0'.repeat(64)},win.RecordedProtocol.game));
assert.throws(()=>validateTrace({...trace,packetTimes:[[2,1],[2,2]]},win.RecordedProtocol.game));
cap.start();const hook=hooksOf(win);conn._connectSeq++;
hook.onReceive(conn);assert.equal(cap.status().active,false);assert.equal(win.LMPhysicsCapture,undefined);cap.discard();
cap.start();win._lmRecFull=true;hooksOf(win).onReceive(conn);
assert.equal(cap.status().reason,'replay-budget');cap.discard();win._lmRecFull=false;
/* the replay index moved past this message by more than one (a packet recorded outside it): the trace stops */
cap.start();hooksOf(win).onReceive(conn);win.catholicCalculator+=2;hooksOf(win).afterReceive(conn);
assert.equal(cap.status().reason,'packet-index-discontinuity-or-cap');cap.discard();
const side=readers.replay.makeSidecar({t:new Array<undefined>(100).fill(undefined)},100);
assert.equal(readers.replay.readSidecar(side,100).est,true);
const validSide=readers.replay.makeSidecar({t:[0,32,76]},3);
assert.equal(readers.replay.readSidecar(validSide,3).est,false);
console.log('Physics Lab focused tests passed');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
