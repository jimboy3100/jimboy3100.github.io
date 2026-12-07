import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createStore, Failure, type Actor, type BanRow, type Command, type DB, type Provider, type Scope, type Target } from './store';
import { parseMutation, type ParsePorts } from './command-parser';

export interface Subject { provider: Provider; subjectId: string }
export interface VerifiedSubject extends Subject { sessionId: string; authRevision: number }
export type Permission = 'issue'|'edit'|'revoke'|'warning'|'permanent'|'extended'|'read'|'history';
export interface Moderator extends Actor { permissions: readonly Permission[]; csrf: string }
export interface Binding extends Subject { revision: string; protected: boolean }
export interface Authority extends ParsePorts {
  // Implement with an actual trusted session/directory service, never browser claims.
  moderator(req: IncomingMessage): Actor | null;
  subject(req: IncomingMessage): VerifiedSubject | null;
  currentModerator(actor: Actor): Moderator | null;
  currentSubject(subject: VerifiedSubject): boolean;
  binding(subject: Subject): Binding | null;
  canTarget(actor: Moderator, target: Target, action: Command['action'], old: BanRow | null): boolean;
  canSelect(actor: Moderator, binding: Binding): boolean;
  canRead(actor: Moderator, target: Target): boolean;
  canReadAll(actor: Moderator, history: boolean): boolean;
  isSelf(actor: Moderator, subject: Subject): boolean;
  validScope(target: Target): boolean;
  validReason(code: string): boolean;
  csrfValid(actor: Moderator, supplied: string): boolean;
  peer(req: IncomingMessage): string;
  trustedFirstPartyRead(req: IncomingMessage): boolean;
  guestAllowed(capability: Capability): boolean;
}
export interface Capability { controlled: boolean; serviceId: string | null; scope: Scope; target: string | null }
export type Admission = {kind:'allowed'|'authentication-required'|'unavailable'}|{kind:'restricted';caseId:string};
interface RuntimePorts {
  db: DB; authority: Authority; origins: readonly string[]; maxKeys: number; maxSelections: number;
  clock(): number; monotonic(): number;
  // Notify only current verified local sockets. No promise of client delivery.
  dispatch(subject: Subject, epoch: string, revision: number): void;
  report(code: string): void;
}
interface SelectionRow { actor_id:string; session_id:string; provider:Provider; subject_id:string; binding_revision:string; expires_at:number }
interface Meta { epoch:string; revision:number }
interface EventRow { revision:number; provider:Provider; subject_id:string }
const sha=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex');
function fail(status:number,code:string):never {throw new Failure(status,code);}
function subjectEqual(a:Subject,b:Subject):boolean{return a.provider===b.provider&&a.subjectId===b.subjectId;}
function isProvider(v:unknown):v is Provider{return v==='agar'||v==='expandingland'||v==='legendmod';}
function text(v:unknown,max:number):v is string{return typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x20\x7f]/.test(v);}
function header(req:IncomingMessage,name:string):string|null {
  let count=0;for(let i=0;i<req.rawHeaders.length;i+=2)if(req.rawHeaders[i]?.toLowerCase()===name)count++;
  if(count>1)fail(400,'duplicate-header');const v=req.headers[name];return typeof v==='string'?v:null;
}
function reply(res:ServerResponse,status:number,value:unknown):void {
  if(res.destroyed||res.writableEnded)return;
  res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');
  res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value));
}
function readBody(req:IncomingMessage):Promise<unknown>{
  if(!/^application\/json(?:\s*;|$)/i.test(header(req,'content-type')||''))fail(415,'content-type');
  const length=header(req,'content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>16384))fail(413,'body-size');
  return new Promise((resolve,reject)=>{
    const chunks:Buffer[]=[];let total=0,finished=false;
    const timer=setTimeout(()=>finish(new Failure(408,'body-timeout')),8000);
    function cleanup(){clearTimeout(timer);req.off('data',data);req.off('end',end);req.off('error',error);req.off('aborted',abort);}
    function finish(err:Error|null,value?:unknown){if(finished)return;finished=true;cleanup();if(err){req.once('error',()=>{});req.resume();reject(err);}else resolve(value);}
    function data(chunk:Buffer|string){const b=typeof chunk==='string'?Buffer.from(chunk):chunk;total+=b.length;if(total>16384){finish(new Failure(413,'body-size'));return;}chunks.push(b);}
    function end(){try{const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,total));finish(null,JSON.parse(raw) as unknown);}catch{finish(new Failure(400,'json'));}}
    function error(){finish(new Failure(400,'body'));}function abort(){finish(new Failure(400,'body-aborted'));}
    req.on('data',data);req.once('end',end);req.once('error',error);req.once('aborted',abort);
    if(req.destroyed)abort();
  });
}
function budget(capacity:number,refill:number,maxKeys:number,clock:()=>number){
  const entries=new Map<string,{tokens:number;time:number}>();let last=0;
  return (key:string):boolean=>{
    if(!text(key,512))return false;const raw=clock();if(!Number.isFinite(raw)||raw<0)return false;const now=last=Math.max(last,raw);
    let b=entries.get(key);if(!b){if(entries.size>=maxKeys){let removed=0;for(const [k,v] of entries){if(removed>=128||now-v.time<Math.max(120000,capacity/refill*1000))break;entries.delete(k);removed++;}if(entries.size>=maxKeys)return false;}b={tokens:capacity,time:now};}
    b.tokens=Math.min(capacity,b.tokens+(now-b.time)*refill/1000);b.time=now;entries.delete(key);entries.set(key,b);if(b.tokens<1)return false;b.tokens--;return true;
  };
}
function applicable(b:{scope:Scope;scopeTarget:string|null},c:Capability):boolean{
  return c.controlled&&(b.scope==='service'?(b.scopeTarget===null||b.scopeTarget===c.serviceId):b.scope===c.scope&&(b.scopeTarget===null||b.scopeTarget===c.target));
}
function exactQuery(url:URL,allowed:readonly string[]):void{const seen=new Set<string>();for(const k of url.searchParams.keys()){if(seen.has(k)||!allowed.includes(k))fail(422,'query');seen.add(k);}}
function pageLimit(v:string|null):number{if(v===null)return 50;if(!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>100)fail(422,'limit');return Number(v);}
function cursor(value:string|null,filter:string):string|null{
  if(value===null)return null;if(!/^[A-Za-z0-9_-]{1,2048}$/.test(value))fail(422,'cursor');
  try{const x:unknown=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));if(!Array.isArray(x)||x.length!==2||x[0]!==filter||!text(x[1],200))fail(422,'cursor');return x[1];}catch{fail(422,'cursor');}
}
function encodeCursor(filter:string,value:string):string{return Buffer.from(JSON.stringify([filter,value]),'utf8').toString('base64url');}
function boundedPage<T>(rows:T[],limit:number):T[]{const items:T[]=[];let bytes=0;for(const row of rows){const size=Buffer.byteLength(JSON.stringify(row),'utf8')+1;if(size>200000)fail(503,'row-size');if(items.length>=limit||bytes+size>200000)break;items.push(row);bytes+=size;}return items;}
export function createModerationRuntime(p:RuntimePorts){
  const d=p.db,a=p.authority,origins=new Set(p.origins);
  if(!origins.size||!Number.isSafeInteger(p.maxSelections)||p.maxSelections<20)throw Error('moderation-config');
  for(const s of origins){const u=new URL(s);if(u.protocol!=='https:'||u.origin!==s)throw Error('moderation-origin');}
  const meta=d.prepare<Meta>('SELECT epoch,revision FROM moderation_meta WHERE singleton=1');
  const activeSelections=d.prepare<{n:number}>('SELECT COUNT(*) AS n FROM moderation_selections WHERE actor_id=? AND expires_at>?');
  const selectionCount=d.prepare<{n:number}>('SELECT COUNT(*) AS n FROM moderation_selections');
  const selectToken=d.prepare<SelectionRow>('SELECT actor_id,session_id,provider,subject_id,binding_revision,expires_at FROM moderation_selections WHERE token_hash=?');
  const saveToken=d.prepare('INSERT INTO moderation_selections(token_hash,actor_id,session_id,provider,subject_id,binding_revision,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)');
  const cleanTokens=d.prepare('DELETE FROM moderation_selections WHERE token_hash IN (SELECT token_hash FROM moderation_selections WHERE expires_at<=? ORDER BY expires_at,token_hash LIMIT 128)');
  const page=d.prepare<BanRow>(`SELECT * FROM moderation_bans WHERE (? IS NULL OR id<?) AND (? IS NULL OR provider=?) AND (? IS NULL OR subject_id=?) AND (?='all' OR (?='active' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)) OR (?='expired' AND revoked_at IS NULL AND expires_at IS NOT NULL AND expires_at<=?) OR (?='revoked' AND revoked_at IS NOT NULL)) ORDER BY id DESC LIMIT ?`);
  const history=d.prepare<{revision:number} & Record<string,unknown>>('SELECT revision,action,ban_id,actor_id,provider,subject_id,scope,scope_target,created_at,reason FROM moderation_events WHERE (? IS NULL OR revision<?) ORDER BY revision DESC LIMIT ?');
  const pending=d.prepare<EventRow>('SELECT revision,provider,subject_id FROM moderation_outbox WHERE dispatched_at IS NULL ORDER BY revision LIMIT 128');
  const mark=d.prepare('UPDATE moderation_outbox SET dispatched_at=? WHERE revision=? AND dispatched_at IS NULL');
  const nextExpiry=d.prepare<{expires_at:number}>('SELECT expires_at FROM moderation_expiry_queue ORDER BY expires_at,ban_id LIMIT 1');
  function now():number{const t=p.clock();if(!Number.isSafeInteger(t)||t<0)fail(503,'clock');return t;}
  function dataset():Meta{const m=meta.get();if(!m||!text(m.epoch,128)||!Number.isSafeInteger(m.revision)||m.revision<0)fail(503,'dataset');return m;}
  function current(actor:Actor):Moderator|null{const v=a.currentModerator(actor);return v&&v.id===actor.id&&v.sessionId===actor.sessionId&&v.authRevision===actor.authRevision?v:null;}
  function moderator(actor:Actor):Moderator{const m=current(actor);if(!m)fail(401,'session');return m;}
  function verified(target:Subject):Binding{const b=a.binding(target);if(!b||!subjectEqual(b,target)||!text(b.revision,200))fail(422,'target-unverified');return b;}
  function authorize(actor:Actor,cmd:Command,target:Target,old:BanRow|null):void{
    const m=moderator(actor);if(!m.permissions.includes(cmd.action)||!m.permissions.includes('read')||!a.canRead(m,target))fail(403,'permission');
    const b=verified(target);if(b.protected||a.isSelf(m,target)||!a.validScope(target)||!a.canTarget(m,target,cmd.action,old))fail(403,'target-permission');
    if((cmd.action==='issue'||cmd.action==='warning')&&!a.validReason(cmd.reasonCode))fail(422,'reason-code');
    if(cmd.action==='issue'||cmd.action==='edit'){
      if(cmd.durationMs===null&&(!cmd.confirmPermanent||!m.permissions.includes('permanent')))fail(403,'permanent');
      if(cmd.durationMs!==null&&cmd.durationMs>604800000&&!m.permissions.includes('extended'))fail(403,'extended');
    }
  }
  const store=createStore({db:d,policy:{current:x=>current(x)!==null,authorize,mayRead(actor,target){const m=current(actor);return !!m&&m.permissions.includes('read')&&a.canRead(m,target);},checkSelection(actor,target,token){const m=moderator(actor);if(!token)fail(422,'selection');const row=selectToken.get(sha(token)),b=verified(target);if(!row||row.actor_id!==m.id||row.session_id!==m.sessionId||row.provider!==target.provider||row.subject_id!==target.subjectId||row.binding_revision!==b.revision||row.expires_at<=now()||b.protected)fail(403,'selection');}},clock:p.clock,id:randomUUID,hash:sha,maxKeys:p.maxKeys});
  function resolve(actor:Actor,raw:unknown){
    if(raw===null||typeof raw!=='object'||Array.isArray(raw))fail(422,'target');const obj=raw as Record<string,unknown>;
    if(Object.keys(obj).length!==2||!isProvider(obj.provider)||!text(obj.subjectId,200))fail(422,'target');
    const provider=obj.provider,id=a.normalizeSubject(provider,obj.subjectId);if(!text(id,200))fail(422,'subject');
    return d.write(()=>{const m=moderator(actor),b=verified({provider,subjectId:id}),t=now();
      if(!m.permissions.some(k=>k==='issue'||k==='warning')||b.protected||a.isSelf(m,b)||!a.canSelect(m,b))fail(403,'target-permission');
      cleanTokens.run(t);if((activeSelections.get(m.id,t)?.n??20)>=20||(selectionCount.get()?.n??p.maxSelections)>=p.maxSelections)fail(429,'selection-capacity');
      const token=randomBytes(32).toString('base64url'),expiresAt=t+300000;saveToken.run(sha(token),m.id,m.sessionId,b.provider,b.subjectId,b.revision,t,expiresAt);
      return {subject:{provider:b.provider,subjectId:b.subjectId},token,expiresAt,serverNow:t};});
  }
  function list(actor:Actor,url:URL,isHistory:boolean){return d.read(()=>{
    const m=moderator(actor);if(!m.permissions.includes(isHistory?'history':'read')||!a.canReadAll(m,isHistory))fail(403,'global-read');
    exactQuery(url,isHistory?['cursor','limit']:['cursor','limit','provider','subjectId','status']);const q=url.searchParams,limit=pageLimit(q.get('limit')),t=now(),ds=dataset();
    if(isHistory){const filter='history',c=cursor(q.get('cursor'),filter);if(c!==null&&(!/^\d+$/.test(c)||!Number.isSafeInteger(Number(c))||Number(c)<1))fail(422,'cursor');const before=c===null?null:Number(c),rows=history.all(before,before,limit+1),items=boundedPage(rows,limit);return {epoch:ds.epoch,changeRevision:ds.revision,serverNow:t,items,nextCursor:rows.length>items.length?encodeCursor(filter,String(items[items.length-1]!.revision)):null};}
    const provider=q.get('provider'),raw=q.get('subjectId'),status=q.get('status')||'all';if(provider!==null&&!isProvider(provider)||!['all','active','expired','revoked'].includes(status)||raw!==null&&!isProvider(provider))fail(422,'filter');
    const id=raw===null?null:a.normalizeSubject(provider as Provider,raw);if(raw!==null&&!text(id,200))fail(422,'subject');
    const filter=JSON.stringify([provider,id,status]),before=cursor(q.get('cursor'),filter);const rows=page.all(before,before,provider,provider,id,id,status,status,t,status,t,status,limit+1),items=boundedPage(rows,limit);
    return {epoch:ds.epoch,changeRevision:ds.revision,serverNow:t,items,nextCursor:rows.length>items.length?encodeCursor(filter,items[items.length-1]!.id):null};
  });}
  const ingress=budget(30,2,10000,p.monotonic),reads=budget(40,4,2000,p.monotonic),writes=budget(8,0.2,2000,p.monotonic);
  let draining=false,inflight=0;
  function restrictedBudget(res:ServerResponse):never{res.setHeader('Retry-After','5');fail(429,'rate-limit');}
  function originCheck(req:IncomingMessage,res:ServerResponse,method:string):boolean{
    const origin=header(req,'origin');res.setHeader('Vary','Origin');
    if(origin!==null&&!origins.has(origin)||origin===null&&(method!=='GET'||!a.trustedFirstPartyRead(req)))fail(403,'origin');
    if(origin!==null){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');}
    if(method==='OPTIONS'){const requested=header(req,'access-control-request-method'),headers=(header(req,'access-control-request-headers')||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
      if(!requested||!['GET','POST','PATCH'].includes(requested)||headers.length>16||headers.some(h=>!['content-type','x-csrf-token','idempotency-key'].includes(h)))fail(403,'preflight');
      res.setHeader('Vary','Origin, Access-Control-Request-Method, Access-Control-Request-Headers');res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-CSRF-Token, Idempotency-Key');res.setHeader('Access-Control-Max-Age','300');res.setHeader('Cache-Control','no-store');res.statusCode=204;res.end();return false;}
    if(!['GET','POST','PATCH'].includes(method))fail(405,'method');return true;
  }
  function auth(req:IncomingMessage):Actor{const x=a.moderator(req);if(!x)fail(401,'session');const actor={id:x.id,sessionId:x.sessionId,authRevision:x.authRevision};moderator(actor);return actor;}
  async function handle(req:IncomingMessage,res:ServerResponse,url:URL):Promise<void>{
    let permit=false;
    try{
      if(draining)fail(503,'draining');if(inflight>=64)fail(503,'capacity');inflight++;permit=true;
      if(!ingress(a.peer(req)))restrictedBudget(res);const method=req.method||'';if(!originCheck(req,res,method))return;
      const path=url.pathname;
      if(path==='/moderation/me'&&method==='GET'){
        exactQuery(url,[]);const s=a.subject(req);if(!s||!a.currentSubject(s))fail(401,'session');reply(res,200,store.own(s.provider,s.subjectId));return;
      }
      const actor=auth(req);if(!(method==='GET'?reads(actor.id):writes(actor.id)))restrictedBudget(res);
      if(method==='GET'){
        if(path==='/moderation/session'){exactQuery(url,[]);const m=moderator(actor);reply(res,200,{actorId:m.id,authGeneration:m.authRevision,permissions:m.permissions,csrfToken:m.csrf,epoch:dataset().epoch,serverNow:now()});return;}
        if(path==='/moderation/bans'||path==='/moderation/history'){reply(res,200,list(actor,url,path.endsWith('/history')));return;}
        const receipt=/^\/moderation\/operations\/([A-Za-z0-9_-]{20,128})$/.exec(path);if(receipt){exactQuery(url,[]);reply(res,200,store.lookup(actor,receipt[1]!));return;}
        fail(404,'route');
      }
      exactQuery(url,[]);const csrf=header(req,'x-csrf-token');if(!csrf||!a.csrfValid(moderator(actor),csrf))fail(403,'csrf');
      const body=await readBody(req);if(draining)fail(503,'draining');const after=auth(req);if(after.id!==actor.id||after.sessionId!==actor.sessionId||after.authRevision!==actor.authRevision||!a.csrfValid(moderator(after),csrf))fail(401,'session-changed');
      if(path==='/moderation/targets/resolve'&&method==='POST'){reply(res,200,resolve(after,body));return;}
      let action:Command['action'],id:string|null=null;
      if(path==='/moderation/bans'&&method==='POST')action='issue';else if(path==='/moderation/warnings'&&method==='POST')action='warning';else{const edit=/^\/moderation\/bans\/([A-Za-z0-9_-]{1,200})$/.exec(path),revoke=/^\/moderation\/bans\/([A-Za-z0-9_-]{1,200})\/revoke$/.exec(path);if(method==='PATCH'&&edit){action='edit';id=edit[1]!;}else if(method==='POST'&&revoke){action='revoke';id=revoke[1]!;}else fail(404,'route');}
      const key=header(req,'idempotency-key');if(!key)fail(422,'operation-key');const parsed=parseMutation(body,action,id,a);
      const receipt=store.mutate(after,key,parsed.command,parsed.selectionToken,parsed.expectedEpoch);reply(res,200,receipt);
    }catch(error){if(error instanceof Failure){if(!req.complete||error.status===408||error.status===413)res.setHeader('Connection','close');reply(res,error.status,{error:error.code});}else{const code=(error as {code?:unknown}|null)?.code;if(typeof code==='string'&&/^SQLITE_(BUSY|LOCKED)/.test(code)){res.setHeader('Retry-After','1');reply(res,503,{error:'database-unavailable'});}else{try{p.report('moderation-http');}catch{}reply(res,500,{error:'internal'});}}if(!req.complete)req.resume();}
    finally{if(permit)inflight--;}
  }
  function tryHandle(req:IncomingMessage,res:ServerResponse,url:URL):boolean{if(url.pathname!=='/moderation'&&!url.pathname.startsWith('/moderation/'))return false;void handle(req,res,url);return true;}
  function tick():{expired:number;dispatched:number;nextDelay:number}{
    if(draining)return {expired:0,dispatched:0,nextDelay:60000};const expired=store.expire(128),t=now();d.write(()=>cleanTokens.run(t));
    const batch=pending.all(),ds=dataset(),by=new Map<string,EventRow>();for(const row of batch)by.set(JSON.stringify([row.provider,row.subject_id]),row);
    for(const row of by.values())p.dispatch({provider:row.provider,subjectId:row.subject_id},ds.epoch,row.revision);
    d.write(()=>{for(const row of batch)mark.run(t,row.revision);});const due=nextExpiry.get()?.expires_at;
    return {expired,dispatched:batch.length,nextDelay:batch.length===128?10:Math.min(5000,Math.max(10,(due??t+5000)-t))};
  }
  function admit(c:Capability,s:VerifiedSubject|null):Admission{if(!c.controlled)return {kind:'allowed'};if(draining)return {kind:'unavailable'};try{if(!s)return {kind:a.guestAllowed(c)?'allowed':'authentication-required'};if(!a.currentSubject(s))return {kind:'authentication-required'};const b=store.own(s.provider,s.subjectId).restrictions.find(x=>applicable(x,c));return b?{kind:'restricted',caseId:b.id}:{kind:'allowed'};}catch{return {kind:'unavailable'};}}
  return {tryHandle,tick,admit,beginDrain(){draining=true;},inflight:()=>inflight};
}
