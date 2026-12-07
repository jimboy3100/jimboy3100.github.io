// Focused tests for the actual shared reader/codec plus the developer capture.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {productionReaders,prefixHash,validateTrace,packetClock,decodePacket,analyzeReplay,fitMovement} from './measure-replay.mjs';
import {createCapture} from './capture.mjs';
const readers=productionReaders();
const view=bytes=>new DataView(Uint8Array.from(bytes).buffer);
const own=id=>{const d=new DataView(new ArrayBuffer(5));d.setUint8(0,32);d.setUint32(1,id,true);return d;};
const border=()=>{const d=new DataView(new ArrayBuffer(33));d.setUint8(0,64);[-10000,-10000,10000,10000].forEach((v,i)=>d.setFloat64(1+8*i,v,true));return d;};
function world(id,x,y,r){
    const d=new DataView(new ArrayBuffer(24));d.setUint8(0,16);d.setUint32(3,id,true);d.setInt32(7,x,true);d.setInt32(11,y,true);d.setUint16(15,r,true);return d;
}
function compressed(d){
    // LZ4 literal-only block: exactly one complete world packet.
    const bytes=new Uint8Array(5+2+d.byteLength);
    bytes[0]=255;new DataView(bytes.buffer).setUint32(1,d.byteLength,true);bytes[5]=240;bytes[6]=d.byteLength-15;
    bytes.set(new Uint8Array(d.buffer,d.byteOffset,d.byteLength),7);
    return new DataView(bytes.buffer);
}
const p=world(7,-100,200,80);
const decoded=decodePacket(p,readers);
assert.deepEqual(decoded.cells,[{id:7,x:-100,y:200,r:80,kind:'cell'}]);
assert.deepEqual(decodePacket(compressed(p),readers),decoded);
assert.throws(()=>decodePacket(new DataView(p.buffer,0,p.byteLength-1),readers));
assert.throws(()=>decodePacket(view([255,10,0,0,0,0]),readers));
const packets=[border(),own(7),...Array.from({length:13},(_,i)=>world(7,i*10,100,80))];
const mono={kind:'test',at:i=>i*100};
const result=analyzeReplay(packets,readers,mono);
assert.equal(result.stats.worldUpdates,13);
assert.equal(result.stats.malformed,0);
assert.ok(result.movementCandidates.length>0);
assert.equal(result.movementCandidates[0].speed,100);
assert.equal(analyzeReplay(packets,readers,packetClock({est:true},null,packets.length)).stats.moveWindows,0);
assert.equal(packetClock({est:false,t:[0,40,80]},null,3).kind,'estimated-or-unavailable');
assert.equal(packetClock({est:false,t:[0,41,80]},null,3).kind,'legacy-client-clock-unverified');
const fit=fitMovement([40,65,100,160,250,400].map(radius=>({radius,speed:500*radius**(-0.45)})));
assert.ok(Math.abs(fit.A-500)<1e-8);
assert.ok(Math.abs(fit.B-0.45)<1e-8);
const conn={serverType:'agario',socket:{readyState:1},_connectSeq:1};
let now=10;
const win={legendmod:conn,_lmRecLive:true,temporaryRecordedProtocol:'game',RecordedProtocol:{game:[border(),own(7)]},performance:{now:()=>now},crypto:webcrypto};
const cap=createCapture(win);cap.start();
now=20;win.LMPhysicsCapture.onReceive(conn);
win.RecordedProtocol.game.push(world(7,100,100,80));win.LMPhysicsCapture.onRecord(conn,2);win.LMPhysicsCapture.afterReceive(conn);
const aim=new DataView(new ArrayBuffer(13));aim.setUint8(0,16);aim.setInt32(1,-1000,true);aim.setInt32(5,2000,true);
now=25;const input=win.LMPhysicsCapture.beforeSend(conn,aim);
assert.deepEqual(input,[15,16,-1000,2000]);win.LMPhysicsCapture.afterSend(conn,input);
assert.equal(win.LMPhysicsCapture.beforeSend(conn,view([102,1,2,3])),null);
assert.equal(win.LMPhysicsCapture.beforeSend(conn,view([17,0])),null);
const trace=await cap.stop();
assert.equal(win.LMPhysicsCapture,undefined);
assert.equal(trace.replayPrefixSha256,prefixHash(win.RecordedProtocol.game,3));
assert.deepEqual(trace.packetTimes,[[2,10]]);
assert.deepEqual(trace.inputs,[[15,16,-1000,2000]]);
assert.equal(validateTrace(trace,win.RecordedProtocol.game).times.get(2),10);
assert.throws(()=>validateTrace({...trace,replayPrefixSha256:'0'.repeat(64)},win.RecordedProtocol.game));
assert.throws(()=>validateTrace({...trace,packetTimes:[[2,1],[2,2]]},win.RecordedProtocol.game));
cap.start();const hook=win.LMPhysicsCapture;conn._connectSeq++;
hook.onReceive(conn);assert.equal(cap.status().active,false);assert.equal(win.LMPhysicsCapture,undefined);cap.discard();
const side=readers.replay.makeSidecar({t:new Array(100).fill(undefined)},100);
assert.equal(readers.replay.readSidecar(side,100).est,true);
const validSide=readers.replay.makeSidecar({t:[0,32,76]},3);
assert.equal(readers.replay.readSidecar(validSide,3).est,false);
console.log('Physics Lab focused tests passed');
