import {Failure,type Command,type Provider,type Scope,type Target} from './store';
export interface ParsedMutation {command:Command;selectionToken:string|null;expectedEpoch:string}
export interface ParsePorts {normalizeSubject(provider:Provider,raw:string):string|null}
type Dict=Record<string,unknown>;
function bad(code:string):never {throw new Failure(422,code);}
function record(raw:unknown,keys:readonly string[]):Dict {
 if(raw===null||typeof raw!=='object'||Array.isArray(raw))bad('object');
 const d=raw as Dict;const actual=Object.keys(d);
 if(actual.length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(d,k)))bad('fields');
 return d;
}
function text(v:unknown,max:number,empty=false):string {
 if(typeof v!=='string'||v.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v))bad('text');
 const s=v.trim();if(!empty&&!s)bad('text');return s;
}
function identifier(v:unknown,max=200):string {
 if(typeof v!=='string'||v.length<1||v.length>max||/[\x00-\x20\x7f]/.test(v))bad('identifier');return v;
}
function caseId(v:unknown):string {const s=identifier(v);if(!/^[A-Za-z0-9_-]+$/.test(s))bad('case');return s;}
function revision(v:unknown):number {if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1)bad('revision');return v;}
function duration(v:unknown,confirm:unknown):{durationMs:number|null;confirmPermanent:boolean} {
 if(v===null){if(confirm!==true)bad('confirm-permanent');return {durationMs:null,confirmPermanent:true};}
 if(typeof v!=='number'||!Number.isSafeInteger(v)||v<60000||v>365*86400000||confirm!==false)bad('duration');return {durationMs:v,confirmPermanent:false};
}
function target(raw:unknown,p:ParsePorts):Target {
 const t=record(raw,['provider','subjectId','scope','scopeTarget']);const provider=t.provider,scope=t.scope;
 if(provider!=='agar'&&provider!=='expandingland'&&provider!=='legendmod')bad('provider');
 if(scope!=='service'&&scope!=='chat'&&scope!=='private-server'&&scope!=='feature')bad('scope');
 const normalized=p.normalizeSubject(provider,identifier(t.subjectId));if(normalized===null)bad('subject');
 const subjectId=identifier(normalized),scopeTarget=t.scopeTarget===null?null:identifier(t.scopeTarget);
 if((scope==='private-server'||scope==='feature')&&scopeTarget===null)bad('scope-target');
 return {provider,subjectId,scope:scope as Scope,scopeTarget};
}
export function parseMutation(raw:unknown,action:Command['action'],pathId:string|null,p:ParsePorts):ParsedMutation {
 const envelope=record(raw,['command','selectionToken','expectedEpoch']);const expectedEpoch=identifier(envelope.expectedEpoch,128);
 const token=envelope.selectionToken;const selectionToken=token===null?null:identifier(token,128);
 if(selectionToken!==null&&!/^[A-Za-z0-9_-]{43}$/.test(selectionToken))bad('selection-token');
 if((action==='edit'||action==='revoke')?(pathId===null||selectionToken!==null):pathId!==null)bad('route');
 let command:Command;
 switch(action){
  case 'issue':{const c=record(envelope.command,['action','target','reasonCode','publicReason','durationMs','notes','evidenceRef','confirmPermanent']);if(c.action!==action)bad('action');command={action,target:target(c.target,p),reasonCode:identifier(c.reasonCode,80),publicReason:text(c.publicReason,500),...duration(c.durationMs,c.confirmPermanent),notes:text(c.notes,4000,true),evidenceRef:c.evidenceRef===null?null:text(c.evidenceRef,200)};break;}
  case 'edit':{const c=record(envelope.command,['action','id','expectedRevision','durationMs','publicReason','reason','confirmPermanent']);const id=caseId(c.id);if(c.action!==action||id!==pathId)bad('route');command={action,id,expectedRevision:revision(c.expectedRevision),...duration(c.durationMs,c.confirmPermanent),publicReason:text(c.publicReason,500),reason:text(c.reason,500)};break;}
  case 'revoke':{const c=record(envelope.command,['action','id','expectedRevision','reason']);const id=caseId(c.id);if(c.action!==action||id!==pathId)bad('route');command={action,id,expectedRevision:revision(c.expectedRevision),reason:text(c.reason,500)};break;}
  case 'warning':{const c=record(envelope.command,['action','target','reasonCode','publicReason']);if(c.action!==action)bad('action');command={action,target:target(c.target,p),reasonCode:identifier(c.reasonCode,80),publicReason:text(c.publicReason,500)};break;}
 }
 return {command,selectionToken,expectedEpoch};
}
