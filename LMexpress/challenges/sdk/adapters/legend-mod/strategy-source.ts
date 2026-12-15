/* Local strategy facts for the trophy collector (observe.strategy-local, contract 1.7.0, #223): loaded by
 * core/live-game.ts only for a day that requires it. sample() runs on the collector's 500 ms HUD tick, off
 * the gameplay path (one getStats of the one sampled sender, bounded, never two at once); read() is the
 * packet path: O(1), the cached sample of at most 1 s, re-checked against the same voice peer and the
 * Full Map selection. No microphone, timer or network connection is created. */
const LMStrategySource = (function () {
'use strict';
type Tile={tile:number;covers:boolean;contributes:boolean|null;worldAge:number;camAge:number};
type Health={planned:number;covering:number;contributing:number|null;reason:string;missing:number;perTile:readonly Tile[]};
type Track={id:string;kind:string;readyState:string;enabled:boolean;muted:boolean};
type Stat={id:string;type:string;kind?:string;mediaType?:string;mediaSourceId?:string;trackIdentifier?:string;bytesSent?:number;totalAudioEnergy?:number;totalSamplesDuration?:number};
type Sender={track:Track|null;getStats:()=>Promise<ReadonlyMap<string,Stat>>};
type Peer={pc:{connectionState:string};sender:Sender|null;mode:string};
type Mesh={mode:string;operation:number;membershipConfirmed:boolean;roster:{epoch:string;active:boolean;trusted:boolean;self:string}|null;capture:{track:Track|null};txState:{joined:boolean;microphoneEnabled:boolean;muted:boolean;inputSuppressed:boolean;pushToTalk:boolean;keyHeld:boolean};peers:ReadonlyMap<string,Peer>};
type Host={health:()=>Health|null;mesh:()=>Mesh|null;now:()=>number;mapSelected?:()=>boolean};
type Result={mapReady:boolean;voiceConnected:boolean;audioActive:boolean;reason:string};
type Current={mesh:Mesh;epoch:string;op:number;peerId:string;peer:Peer;sender:Sender;track:Track};
type Baseline=Current & {at:number;source:string;outbound:string;energy:number;duration:number;bytes:number};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
function mapReady(h:Health|null):boolean {
 if(!h||h.reason!==''||h.planned!==15||h.covering!==15||h.contributing!==15||h.missing!==0||!Array.isArray(h.perTile)||h.perTile.length!==15)return false;
 const seen=new Set<number>();
 for(const t of h.perTile as readonly Tile[]){
  if(!Number.isInteger(t.tile)||t.tile<0||t.tile>=15||seen.has(t.tile)||t.covers!==true||t.contributes!==true||!finite(t.worldAge)||t.worldAge>1000||!finite(t.camAge)||t.camAge>3000)return false;
  seen.add(t.tile);
 }
 return true;
}
function transmitting(m:Mesh|null):Track|null{
 if(!m||m.mode!=='speak'||!m.membershipConfirmed||!m.roster?.active||!m.roster.epoch||!Number.isSafeInteger(m.operation)||m.peers.size>64)return null;
 const t=m.capture.track,s=m.txState;
 if(!t||t.kind!=='audio'||t.readyState!=='live'||!t.enabled||t.muted||!s.joined||!s.microphoneEnabled||s.muted||s.inputSuppressed||(s.pushToTalk&&!s.keyHeld))return null;
 return t;
}
function current(m:Mesh|null):Current|null{
 const t=transmitting(m);
 if(!m||!m.roster||!t)return null;
 for(const [id,p] of m.peers){
  const sender=p.sender;
  if(id!==m.roster.self&&p.mode!=='off'&&p.pc.connectionState==='connected'&&sender?.track===t&&typeof sender.getStats==='function')return {mesh:m,epoch:m.roster.epoch,op:m.operation,peerId:id,peer:p,sender,track:t};
 }
 return null;
}
// The packet path checks one already sampled peer, never scans all peers or tiles.
function stillCurrent(c:Current,m:Mesh|null):boolean{
 return m===c.mesh&&m.roster?.epoch===c.epoch&&m.operation===c.op&&transmitting(m)===c.track&&m.peers.get(c.peerId)===c.peer&&c.peer.mode!=='off'&&c.peer.pc.connectionState==='connected'&&c.peer.sender===c.sender&&c.sender.track===c.track;
}
function same(a:Current|null,b:Current|null):boolean{
 return !!a&&!!b&&a.mesh===b.mesh&&a.epoch===b.epoch&&a.op===b.op&&a.peer===b.peer&&a.sender===b.sender&&a.track===b.track;
}
function facts(report:ReadonlyMap<string,Stat>,c:Current):Omit<Baseline,keyof Current|'at'>|null{
 if(!report||typeof report.values!=='function'||typeof report.get!=='function'||report.size>256)return null;
 let outbound:Stat|null=null;
 for(const r of report.values()){
  if(r.type==='outbound-rtp'&&(r.kind||r.mediaType)==='audio'){
   if(outbound)return null;
   outbound=r;
  }
 }
 if(!outbound||!outbound.mediaSourceId||!finite(outbound.bytesSent))return null;
 const src=report.get(outbound.mediaSourceId);
 if(!src||src.type!=='media-source'||src.kind!=='audio'||src.trackIdentifier!==c.track.id||!finite(src.totalAudioEnergy)||!finite(src.totalSamplesDuration))return null;
 return {source:src.id,outbound:outbound.id,energy:src.totalAudioEnergy,duration:src.totalSamplesDuration,bytes:outbound.bytesSent};
}
function create(host:Host){
 let previous:Baseline|null=null,busy=false,generation=0;
 let latest:{view:TrophyLocalStrategyView;current:Current}|null=null;
 const reset=()=>{generation++;previous=null;latest=null;};
 function read(at:number):TrophyLocalStrategyView|null{
  const l=latest;
  if(!l)return null;
  if(!finite(at)||at<l.view.sampleAt||at-l.view.sampleAt>1000)return null;
  try{if((host.mapSelected&&!host.mapSelected())||!stillCurrent(l.current,host.mesh())){reset();return null;}}
  catch(_){reset();return null;}
  return l.view;
 }
 const no=(map:boolean,voice:boolean,reason:string):Result=>({mapReady:map,voiceConnected:voice,audioActive:false,reason});
 async function sample():Promise<Result>{
  if(busy)return no(false,false,'busy');
  let map=false,c:Current|null=null;
  try{map=(!host.mapSelected||host.mapSelected())&&mapReady(host.health());c=current(host.mesh());}catch{reset();return no(false,false,'unavailable');}
  if(!map||!c){reset();return no(map,!!c,!map?'map':'voice');}
  busy=true;
  const gen=generation;
  try{
   const started=host.now();
   const report=await c.sender.getStats();
   const now=host.now();
   if(gen!==generation)return no(false,false,'reset');
   if(!stillCurrent(c,host.mesh())||(host.mapSelected&&!host.mapSelected())||!mapReady(host.health())||!finite(started)||!finite(now)||now<started||now-started>750){reset();return no(false,false,'stale');}
   const data=facts(report,c);
   if(!data){reset();return no(true,true,'unsupported-stats');}
   const b=previous;
   previous={...c,...data,at:now};
   if(!b||!same(b,c)||b.source!==data.source||b.outbound!==data.outbound){latest=null;return no(true,true,'baseline');}
   const elapsed=now-b.at,duration=data.duration-b.duration,energy=data.energy-b.energy,bytes=data.bytes-b.bytes;
   if(elapsed<150||elapsed>1500||duration<0.15||duration>elapsed/1000+0.25||energy<0||energy>duration||bytes<0){latest=null;return no(true,true,'no-fresh-audio');}
   // This is outgoing audio energy, not speech recognition or proof of reception.
   const audible=Math.sqrt(energy/duration)>=0.02;
   if(audible&&bytes===0){latest=null;return no(true,true,'no-fresh-audio');}
   const active=audible&&bytes>0;
   const view=Object.freeze({sampleAt:now,mapReady:true,voiceConnected:true,audioActive:active});
   latest={view,current:c};
   return {mapReady:true,voiceConnected:true,audioActive:active,reason:active?'audio-energy':'quiet'};
  }catch{reset();return no(false,false,'stats-failed');}
  finally{busy=false;}
 }
 return {sample,read,reset};
}
// Explicitly opt-in, never starts a microphone, timer, network connection or collector.
function fromWindow(w:Window){
 const x=w as unknown as {lmSpecMode?:string;lmFullMapHealth?:()=>Health;LM?:{voice?:{_room?:{mesh?:Mesh}}};performance:{now:()=>number}};
 return create({health:()=>typeof x.lmFullMapHealth==='function'?x.lmFullMapHealth():null,mesh:()=>x.LM?.voice?._room?.mesh??null,now:()=>x.performance.now(),mapSelected:()=>x.lmSpecMode==='full'});
}
return {create,fromWindow,mapReady};
})();
