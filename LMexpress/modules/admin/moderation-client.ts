/* Classic-script namespace; initialize only from verified moderation session owner. */
namespace LmModerationClient {
export type Provider = 'agar'|'expandingland'|'legendmod';
export type Scope = 'service'|'chat'|'private-server'|'feature';
export interface Subject {provider:Provider;subjectId:string}
export interface Session extends Subject {epoch:string;generation:number}
export interface Restriction {id:string;scope:Scope;scopeTarget:string|null;publicReason:string;expiresAt:number|null}
export interface Status {epoch:string;changeRevision:number;serverNow:number;subject:Subject;restrictions:readonly Restriction[]}
export type Action='issue'|'edit'|'revoke'|'warning';
export interface Receipt {kind:'committed';epoch:string;operationKey:string;eventRevision:number;action:Action;caseId:string|null;serverNow:number}
export interface Timer {set(fn:()=>void,ms:number):unknown;clear(handle:unknown):void;now():number}
function object(v:unknown):Record<string,unknown>|null{return v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;}
function integer(v:unknown):v is number{return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;}
function string(v:unknown,max:number):v is string{return typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);}
function provider(v:unknown):v is Provider{return v==='agar'||v==='expandingland'||v==='legendmod';}
function scope(v:unknown):v is Scope{return v==='service'||v==='chat'||v==='private-server'||v==='feature';}
export function decodeStatus(raw:unknown,s:Session):Status|null {
 const r=object(raw), subject=object(r?.subject);
 if(!r||!subject||r.epoch!==s.epoch||!integer(r.changeRevision)||!integer(r.serverNow)||!provider(subject.provider)||subject.provider!==s.provider||subject.subjectId!==s.subjectId||!Array.isArray(r.restrictions)||r.restrictions.length>128)return null;
 const ids=new Set<string>(), restrictions:Restriction[]=[];
 for(const value of r.restrictions){const b=object(value);if(!b||!string(b.id,200)||ids.has(b.id)||!scope(b.scope)||(b.scopeTarget!==null&&!string(b.scopeTarget,200))||((b.scope==='private-server'||b.scope==='feature')&&b.scopeTarget===null)||typeof b.publicReason!=='string'||b.publicReason.length>500||(b.expiresAt!==null&&(!integer(b.expiresAt)||b.expiresAt<=r.serverNow)))return null;ids.add(b.id);restrictions.push({id:b.id,scope:b.scope,scopeTarget:b.scopeTarget,publicReason:b.publicReason,expiresAt:b.expiresAt});}
 return Object.freeze({epoch:s.epoch,changeRevision:r.changeRevision,serverNow:r.serverNow,subject:Object.freeze({provider:s.provider,subjectId:s.subjectId}),restrictions:Object.freeze(restrictions.map(b=>Object.freeze(b)))});
}
function same(a:Session|null,b:Session|null):boolean{return a===null||b===null?a===b:a.provider===b.provider&&a.subjectId===b.subjectId&&a.epoch===b.epoch&&a.generation===b.generation;}
export type View={phase:'anonymous'|'checking'|'fresh'|'stale';status:Status|null};
interface StatusPorts {timer:Timer;fetch(s:Session,signal:AbortSignal):Promise<unknown>;render(v:View):void;random():number;report?(code:string):void}
export function createStatusController(p:StatusPorts){
 let session:Session|null=null,view:View={phase:'anonymous',status:null},floor=0,failures=0,disposed=false;
 let alarm:unknown=null, active:AbortController|null=null;
 function publish(phase:View['phase'],status:Status|null):void{view=Object.freeze({phase,status});try{p.render(view);}catch{try{p.report?.("status-render");}catch{/* diagnostics must not change state */}}}
 function clear():void{if(alarm!==null){p.timer.clear(alarm);alarm=null;}}
 function cancel():void{clear();const c=active;active=null;c?.abort();}
 function schedule(ms:number):void{clear();if(disposed||!session)return;alarm=p.timer.set(()=>{alarm=null;refresh();},ms);}
 function refresh():void{
  if(disposed||!session||active)return;
  clear();const captured=session,c=new AbortController();active=c;
  const current=()=>!disposed&&active===c&&same(session,captured);
  function failed():void{if(!current())return;active=null;clear();c.abort();failures++;publish('stale',view.status);if(same(session,captured)&&!active)schedule(Math.min(60000,1000*2**Math.min(failures,6)));}
  alarm=p.timer.set(failed,8000);
  publish(view.status?'stale':'checking',view.status);
  if(!current())return;
  void Promise.resolve().then(()=>{if(!current())return null;return p.fetch(captured,c.signal);}).then(raw=>{
   if(!current())return;
   const next=decodeStatus(raw,captured);
   if(!next||next.changeRevision<floor||(view.status!==null&&(next.changeRevision<view.status.changeRevision||next.serverNow<view.status.serverNow))){failed();return;}
   active=null;clear();failures=0;floor=Math.max(floor,next.changeRevision);
   publish('fresh',next);
   if(!same(session,captured)||active)return;
   let delay=120000+Math.max(0,Math.min(1,p.random()))*180000;
   for(const b of next.restrictions)if(b.expiresAt!==null)delay=Math.min(delay,Math.max(1000,b.expiresAt-next.serverNow));
   schedule(delay);
  }).catch(failed);
 }
 return {
  setSession(next:Session|null):void{if(disposed||same(session,next))return;cancel();session=next?{...next}:null;floor=0;failures=0;publish(next?'checking':'anonymous',null);refresh();},
  invalidate(epoch:string,revision:number):void{if(disposed||!session||epoch!==session.epoch||!integer(revision)||revision<=floor)return;floor=revision;publish('stale',view.status);refresh();},
  refresh,
  getView:()=>view,
  dispose():void{disposed=true;cancel();session=null;view={phase:'anonymous',status:null};}
 };
}
export interface Operation {action:Action;caseId:string|null;body:unknown;selection:string|null}
export interface Pending {epoch:string;key:string;action:Action;caseId:string|null;json:string;selection:string|null}
export type WriteView={kind:'idle'}|{kind:'pending'|'uncertain';key:string}|{kind:'committed';receipt:Receipt}|{kind:'rejected';status:number};
export function decodeReceipt(raw:unknown,epoch:string,op:Pending):Receipt|null{
 const r=object(raw);if(!r||op.epoch!==epoch||r.kind!=='committed'||r.epoch!==epoch||r.operationKey!==op.key||r.action!==op.action||!integer(r.eventRevision)||r.eventRevision===0||!integer(r.serverNow))return null;
 if(op.action==='warning'?r.caseId!==null:!string(r.caseId,200))return null;
 if((op.action==='edit'||op.action==='revoke')&&r.caseId!==op.caseId)return null;
 return Object.freeze({kind:'committed',epoch,operationKey:op.key,eventRevision:r.eventRevision,action:op.action,caseId:r.caseId as string|null,serverNow:r.serverNow});
}
interface JournalPorts {timer:Timer;epoch:string;current():boolean;key():string;send(op:Readonly<Pending>,signal:AbortSignal):Promise<unknown>;lookup(key:string,signal:AbortSignal):Promise<unknown>;status(error:unknown):number|null;definitive(status:number):boolean;confirmed(r:Receipt):void}
export function createJournal(p:JournalPorts){
 let op:Readonly<Pending>|null=null,view:WriteView={kind:'idle'},active:AbortController|null=null,alarm:unknown=null,uncertain=false,disposed=false;
 const listeners=new Set<(v:WriteView)=>void>();
 const current=()=>!disposed&&p.current();
 function publish(v:WriteView):void{view=Object.freeze(v);if(current())for(const fn of [...listeners]){if(!current()||view!==v)break;try{fn(view);}catch{/* view cannot change operation outcome */}}}
 function clear():void{if(alarm!==null){p.timer.clear(alarm);alarm=null;}active=null;}
 function execute(mode:'write'|'lookup'):boolean{
  const captured=op;if(!current()||!captured||active)return false;
  const ctrl=new AbortController();active=ctrl;
  const valid=()=>current()&&active===ctrl&&op===captured;
  function unknown():void{if(!valid())return;clear();ctrl.abort();uncertain=true;publish({kind:'uncertain',key:captured!.key});}
  alarm=p.timer.set(unknown,8000);publish({kind:'pending',key:captured.key});
  if(!valid())return false;
  void Promise.resolve().then(()=>{if(!valid())return null;return mode==='write'?p.send(captured,ctrl.signal):p.lookup(captured.key,ctrl.signal);}).then(raw=>{
   if(!valid())return;
   const r=decodeReceipt(raw,p.epoch,captured);
   if(!r){unknown();return;}
   clear();op=null;uncertain=false;publish({kind:'committed',receipt:r});if(current())try{p.confirmed(r);}catch{/* committed remains committed */}
  }).catch(e=>{if(!valid())return;const status=p.status(e);if(mode==='write'&&!uncertain&&status!==null&&p.definitive(status)){clear();op=null;publish({kind:'rejected',status});}else unknown();});
  return true;
 }
 return {
  submit(input:Operation):boolean{if(!current()||op||active)return false;const json=JSON.stringify(input.body);if(typeof json!=='string'||json.length>16384)return false;const key=p.key();if(!/^[A-Za-z0-9_-]{20,128}$/.test(key))return false;op=Object.freeze({epoch:p.epoch,key,action:input.action,caseId:input.caseId,json,selection:input.selection});uncertain=false;return execute('write');},
  retry:()=>uncertain&&execute('write'),reconcile:()=>uncertain&&execute('lookup'),
  subscribe(fn:(v:WriteView)=>void):()=>void{if(!current())return ()=>{};listeners.add(fn);fn(view);return ()=>{listeners.delete(fn);};},
  getView:()=>view,
  dispose():void{disposed=true;const c=active;clear();c?.abort();op=null;listeners.clear();view={kind:'idle'};}
 };
}

}
namespace LmModerationClient {
 export class HttpError extends Error {constructor(readonly status:number){super('moderation-http');}}
 export function createHttp(origin:string,csrf:()=>string|null,fetcher:typeof fetch=fetch){
  const base=new URL(origin);if(base.protocol!=='https:'||base.origin!==origin)throw Error('moderation-origin');
  async function request(path:string,signal:AbortSignal,method='GET',json?:string,key?:string):Promise<unknown>{
   const dest=new URL(path,base);if(dest.origin!==origin||!dest.pathname.startsWith('/moderation/')||dest.hash)throw Error('moderation-path');
   const headers:Record<string,string>={Accept:'application/json'},init:RequestInit={method,headers,credentials:'include',cache:'no-store',redirect:'error',signal};
   if(method!=='GET'){const token=csrf();if(!token)throw Error('moderation-session');headers['Content-Type']='application/json';headers['X-CSRF-Token']=token;if(key)headers['Idempotency-Key']=key;if(json!==undefined)init.body=json;}
   const r=await fetcher(dest.href,init);if(!r.ok)throw new HttpError(r.status);if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||''))throw Error('moderation-content-type');
   const reader=r.body?.getReader();if(!reader)throw Error('moderation-body');const parts:Uint8Array[]=[];let total=0;
   try{while(true){const x=await reader.read();if(x.done)break;total+=x.value.byteLength;if(total>262144){await reader.cancel();throw Error('moderation-size');}parts.push(x.value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(total);let at=0;for(const x of parts){bytes.set(x,at);at+=x.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as unknown;
  }
  function send(op:Readonly<Pending>,signal:AbortSignal):Promise<unknown>{
   let path:string,method:string;const id=op.caseId===null?'':encodeURIComponent(op.caseId);
   switch(op.action){case 'issue':path='/moderation/bans';method='POST';break;case 'warning':path='/moderation/warnings';method='POST';break;case 'edit':case 'revoke':if(!id||!op.caseId||!/^[A-Za-z0-9_-]{1,200}$/.test(op.caseId))throw Error('moderation-case');path='/moderation/bans/'+id+(op.action==='revoke'?'/revoke':'');method=op.action==='edit'?'PATCH':'POST';break;}
   return request(path,signal,method,JSON.stringify({command:JSON.parse(op.json),selectionToken:op.selection,expectedEpoch:op.epoch}),op.key);
  }
  return {send,own:(signal:AbortSignal)=>request('/moderation/me',signal),session:(signal:AbortSignal)=>request('/moderation/session',signal),lookup:(key:string,signal:AbortSignal)=>request('/moderation/operations/'+encodeURIComponent(key),signal),resolve:(subject:Subject,signal:AbortSignal)=>request('/moderation/targets/resolve',signal,'POST',JSON.stringify(subject)),list:(query:URLSearchParams,signal:AbortSignal)=>request('/moderation/bans?'+query.toString(),signal),history:(query:URLSearchParams,signal:AbortSignal)=>request('/moderation/history?'+query.toString(),signal)};
 }
 export function displayAccess(view:View,c:{controlled:boolean;serviceId:string|null;scope:Scope;target:string|null}):'restricted'|'unknown'|'no-known-restriction'{
  if(!c.controlled)return 'no-known-restriction';if(view.status?.restrictions.some(b=>b.scope==='service'?b.scopeTarget===null||b.scopeTarget===c.serviceId:b.scope===c.scope&&(b.scopeTarget===null||b.scopeTarget===c.target)))return 'restricted';return view.phase==='fresh'?'no-known-restriction':'unknown';
 }
}
