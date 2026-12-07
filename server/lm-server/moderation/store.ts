export type Provider="agar"|"expandingland"|"legendmod";
export type Scope="service"|"chat"|"private-server"|"feature";
export interface Target {provider:Provider;subjectId:string;scope:Scope;scopeTarget:string|null}
export interface Actor {id:string;sessionId:string;authRevision:number}
export interface BanRow {id:string;provider:Provider;subject_id:string;scope:Scope;scope_target:string|null;reason_code:string;public_reason:string;issued_by:string|null;issued_at:number|null;imported_at:number|null;expires_at:number|null;revoked_at:number|null;revoked_by:string|null;revision:number}
export type Command =
 | {action:"issue";target:Target;reasonCode:string;publicReason:string;durationMs:number|null;notes:string;evidenceRef:string|null;confirmPermanent:boolean}
 | {action:"edit";id:string;expectedRevision:number;durationMs:number|null;publicReason:string;reason:string;confirmPermanent:boolean}
 | {action:"revoke";id:string;expectedRevision:number;reason:string}
 | {action:"warning";target:Target;reasonCode:string;publicReason:string};
export interface Receipt {kind:"committed";epoch:string;operationKey:string;eventRevision:number;action:Command["action"];caseId:string|null;serverNow:number}
export class Failure extends Error {constructor(readonly status:number,readonly code:string){super(code);}}
function fail(status:number,code:string):never {throw new Failure(status,code);}
// All statements accept positional parameters. Driver adapter is intentionally small.
export type Param=string|number|null;
export interface Stmt<T> {get(...p:Param[]):T|undefined;all(...p:Param[]):T[];run(...p:Param[]):{changes:number}}
export interface DB {prepare<T>(sql:string):Stmt<T>;write<T>(fn:()=>T):T;read<T>(fn:()=>T):T}
export interface Policy {
 current(actor:Actor):boolean;
 // Check current permissions for action/target, existing issuer/duration and protected subjects.
 authorize(actor:Actor,cmd:Command,target:Target,old:BanRow|null):void;
 // Current record-level receipt permission, including after revoke/downgrade.
 mayRead(actor:Actor,target:Target):boolean;
 // Verify actor/session-bound selection, canonical subject and binding revision.
 checkSelection(actor:Actor,target:Target,token:string|null):void;
}
export interface Ports {db:DB;policy:Policy;clock():number;id():string;hash(value:string):string;maxKeys:number}
interface Meta {epoch:string;revision:number}
interface EventRow {revision:number;action:Command["action"];ban_id:string|null;provider:Provider;subject_id:string;scope:Scope;scope_target:string|null}
interface RequestRow extends EventRow {request_hash:string}
function targetOf(r:{provider:Provider;subject_id:string;scope:Scope;scope_target:string|null}):Target{
 return {provider:r.provider,subjectId:r.subject_id,scope:r.scope,scopeTarget:r.scope_target};
}
// Fixed ordered tuples bind all immutable intent, never selection token.
export function intent(cmd:Command):string{
 switch(cmd.action){
  case "issue":return JSON.stringify([cmd.action,cmd.target.provider,cmd.target.subjectId,cmd.target.scope,cmd.target.scopeTarget,cmd.reasonCode,cmd.publicReason,cmd.durationMs,cmd.notes,cmd.evidenceRef,cmd.confirmPermanent]);
  case "edit":return JSON.stringify([cmd.action,cmd.id,cmd.expectedRevision,cmd.durationMs,cmd.publicReason,cmd.reason,cmd.confirmPermanent]);
  case "revoke":return JSON.stringify([cmd.action,cmd.id,cmd.expectedRevision,cmd.reason]);
  case "warning":return JSON.stringify([cmd.action,cmd.target.provider,cmd.target.subjectId,cmd.target.scope,cmd.target.scopeTarget,cmd.reasonCode,cmd.publicReason]);
 }
}
export function createStore(p:Ports){
 const d=p.db;
 if(!Number.isSafeInteger(p.maxKeys)||p.maxKeys<1)fail(500,"capacity-config");
 const meta=d.prepare<Meta>("SELECT epoch,revision FROM moderation_meta WHERE singleton=1");
 const bump=d.prepare("UPDATE moderation_meta SET revision=revision+1 WHERE singleton=1 AND revision<9007199254740991");
 const ban=d.prepare<BanRow>("SELECT * FROM moderation_bans WHERE id=?");
 const requests=d.prepare<RequestRow>("SELECT r.request_hash,e.revision,e.action,e.ban_id,e.provider,e.subject_id,e.scope,e.scope_target FROM moderation_requests r JOIN moderation_events e ON e.revision=r.event_revision WHERE r.actor_id=? AND r.request_key=?");
 const keyCount=d.prepare<{n:number}>("SELECT request_count AS n FROM moderation_meta WHERE singleton=1");
 const incrementKeyCount=d.prepare("UPDATE moderation_meta SET request_count=request_count+1 WHERE singleton=1 AND request_count<?");
 const saveKey=d.prepare("INSERT INTO moderation_requests VALUES(?,?,?,?)");
 const add=d.prepare("INSERT INTO moderation_bans(id,provider,subject_id,scope,scope_target,reason_code,public_reason,issued_by,issued_at,expires_at,revision) VALUES(?,?,?,?,?,?,?,?,?,?,1)");
 const privateRow=d.prepare("INSERT INTO moderation_private VALUES(?,?,?)");
 const edit=d.prepare("UPDATE moderation_bans SET expires_at=?,public_reason=?,revision=revision+1 WHERE id=? AND revision=? AND revoked_at IS NULL");
 const revoke=d.prepare("UPDATE moderation_bans SET revoked_at=?,revoked_by=?,revision=revision+1 WHERE id=? AND revision=? AND revoked_at IS NULL");
 const active=d.prepare<BanRow>("SELECT * FROM moderation_bans WHERE provider=? AND subject_id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?) ORDER BY id LIMIT 129");
 const event=d.prepare("INSERT INTO moderation_events(revision,action,ban_id,actor_id,provider,subject_id,scope,scope_target,created_at,reason,snapshot_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)");
 const outbox=d.prepare("INSERT INTO moderation_outbox(revision,provider,subject_id,created_at) VALUES(?,?,?,?)");
 const queue=d.prepare("INSERT INTO moderation_expiry_queue VALUES(?,?,?) ON CONFLICT(ban_id) DO UPDATE SET ban_revision=excluded.ban_revision,expires_at=excluded.expires_at");
 const unqueue=d.prepare("DELETE FROM moderation_expiry_queue WHERE ban_id=?");
 const due=d.prepare<{ban_id:string;ban_revision:number;expires_at:number}>("SELECT * FROM moderation_expiry_queue WHERE expires_at<=? ORDER BY expires_at,ban_id LIMIT ?");
 function currentMeta():Meta {const m=meta.get();if(!m||!m.epoch||!Number.isSafeInteger(m.revision)||m.revision<0)fail(500,"meta");return m;}
 function now():number {const t=p.clock();if(!Number.isSafeInteger(t)||t<0)fail(500,"clock");return t;}
 function get(id:string):BanRow {const r=ban.get(id);if(!r)fail(404,"case-not-found");return r;}
 function activeRows(provider:Provider,subjectId:string,t:number):BanRow[]{const rows=active.all(provider,subjectId,t);if(rows.length>128)fail(503,"subject-capacity");return rows;}
 function checkedActor(a:Actor,key:string):void {if(!p.policy.current(a))fail(401,"session");if(!/^[A-Za-z0-9_-]{20,128}$/.test(key))fail(422,"operation-key");}
 function receipt(key:string,e:EventRow,t:number):Receipt {return {kind:"committed",epoch:currentMeta().epoch,operationKey:key,eventRevision:e.revision,action:e.action,caseId:e.ban_id,serverNow:t};}
 function syncQueue(b:BanRow):void {if(b.revoked_at!==null||b.expires_at===null)unqueue.run(b.id);else queue.run(b.id,b.revision,b.expires_at);}
 function append(action:Command["action"]|"expire",actor:string|null,t:Target,b:BanRow|null,reason:string,snapshot:unknown,at:number):number {
  if(bump.run().changes!==1)fail(500,"revision-overflow");const r=currentMeta().revision;
  event.run(r,action,b?.id??null,actor,t.provider,t.subjectId,t.scope,t.scopeTarget,at,reason,JSON.stringify(snapshot));
  if(action!=="warning")outbox.run(r,t.provider,t.subjectId,at);
  return r;
 }
 function expiry(ms:number|null,t:number):number|null {if(ms===null)return null;if(!Number.isSafeInteger(ms)||ms<60000||ms>365*86400000||!Number.isSafeInteger(t+ms))fail(422,"duration");return t+ms;}
 // cmd must come from B001 strict parsers plus warning parser; no raw request cast.
 function mutate(a:Actor,key:string,cmd:Command,selection:string|null,expectedEpoch:string):Receipt {
  return d.write(()=>{
   checkedActor(a,key);
   if(expectedEpoch!==currentMeta().epoch)fail(409,"epoch-conflict");
   const t=now();const hash=p.hash(intent(cmd));
   const prior=requests.get(a.id,key);
   if(prior){if(!p.policy.mayRead(a,targetOf(prior)))fail(403,"receipt-permission");if(prior.request_hash!==hash)fail(409,"idempotency-conflict");return receipt(key,prior,t);}
   if((keyCount.get()?.n??p.maxKeys)>=p.maxKeys)fail(503,"operation-capacity");
   const old=cmd.action==="edit"||cmd.action==="revoke"?get(cmd.id):null;
   const target=cmd.action==="issue"||cmd.action==="warning"?cmd.target:targetOf(old!);
   p.policy.authorize(a,cmd,target,old);
   if(cmd.action==="issue"||cmd.action==="warning")p.policy.checkSelection(a,target,selection);
   let b:BanRow|null=null;let reason:string;let snapshot:unknown;
   switch(cmd.action){
    case "issue":{
     const rows=activeRows(target.provider,target.subjectId,t);
     if(rows.length>=128)fail(409,"subject-restriction-limit");
     if(rows.some(r=>r.scope===target.scope&&r.scope_target===target.scopeTarget&&r.reason_code===cmd.reasonCode))fail(409,"duplicate-restriction");
     const id=p.id();add.run(id,target.provider,target.subjectId,target.scope,target.scopeTarget,cmd.reasonCode,cmd.publicReason,a.id,t,expiry(cmd.durationMs,t));
     privateRow.run(id,cmd.notes,cmd.evidenceRef);b=get(id);reason=cmd.reasonCode;snapshot=b;break;
    }
    case "edit":case "revoke":{
     if(!old||old.revision!==cmd.expectedRevision||old.revoked_at!==null||(old.expires_at!==null&&old.expires_at<=t))fail(409,"revision-conflict-or-inactive");
     const r=cmd.action==="edit"?edit.run(expiry(cmd.durationMs,t),cmd.publicReason,old.id,cmd.expectedRevision):revoke.run(t,a.id,old.id,cmd.expectedRevision);
     if(r.changes!==1)fail(409,"revision-conflict");b=get(old.id);reason=cmd.reason;snapshot=b;break;
    }
    case "warning":reason=cmd.reasonCode;snapshot={publicReason:cmd.publicReason};break;
   }
   if(b)syncQueue(b);
   const revision=append(cmd.action,a.id,target,b,reason,snapshot,t);
   if(incrementKeyCount.run(p.maxKeys).changes!==1)fail(503,"operation-capacity");
   saveKey.run(a.id,key,hash,revision);
   return receipt(key,{revision,action:cmd.action,ban_id:b?.id??null,provider:target.provider,subject_id:target.subjectId,scope:target.scope,scope_target:target.scopeTarget},t);
  });
 }
 function own(provider:Provider,subjectId:string){return d.read(()=>{const t=now(),m=currentMeta();return {epoch:m.epoch,changeRevision:m.revision,serverNow:t,subject:{provider,subjectId},restrictions:activeRows(provider,subjectId,t).map(b=>({id:b.id,scope:b.scope,scopeTarget:b.scope_target,publicReason:b.public_reason,expiresAt:b.expires_at}))};});}
 function lookup(a:Actor,key:string):Receipt|{kind:"unknown"}{return d.read(()=>{checkedActor(a,key);const r=requests.get(a.id,key);if(!r)return {kind:"unknown"};if(!p.policy.mayRead(a,targetOf(r)))fail(403,"receipt-permission");return receipt(key,r,now());});}
 function expire(limit=128):number {return d.write(()=>{if(!Number.isSafeInteger(limit)||limit<1||limit>128)fail(422,"limit");const t=now();let n=0;for(const q of due.all(t,limit)){const b=get(q.ban_id);if(b.revoked_at!==null||b.expires_at===null){unqueue.run(b.id);continue;}if(q.ban_revision!==b.revision||q.expires_at!==b.expires_at){syncQueue(b);continue;}if(b.expires_at<=t){unqueue.run(b.id);append("expire",null,targetOf(b),b,"expired",{id:b.id,recordRevision:b.revision,expiresAt:b.expires_at},t);n++;}}return n;});}
 return {mutate,own,lookup,expire};
}
