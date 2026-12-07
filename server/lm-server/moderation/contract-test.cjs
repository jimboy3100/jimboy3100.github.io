'use strict';
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {createStore}=require('./store.js');
const {createJournal,decodeStatus,decodeReceipt,createStatusController}=(require('node:vm').runInThisContext(require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../../LMexpress/modules/admin/moderation-client.js'),'utf8')),globalThis.LmModerationClient);
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=(f,c)=>{assert.throws(f,e=>e.code===c);checks++};
function timer(){let t=0,id=0;const m=new Map();return {now:()=>t,set(fn,ms){m.set(++id,{fn,at:t+ms});return id},clear(i){m.delete(i)},count:()=>m.size,advance(ms){const end=t+ms;while(true){const n=[...m].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!n)break;t=n[1].at;m.delete(n[0]);n[1].fn()}t=end}}}
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(readFileSync(require('node:path').join(__dirname,'schema.sql'),'utf8'));db.exec("INSERT INTO moderation_meta(singleton,epoch,revision) VALUES(1,'epoch-1',0)");
function tx(mode,fn){db.exec('BEGIN '+mode);try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
let now=1000000, next=0, permitted=true, selection=true;
const actor={id:'moderator',sessionId:'session',authRevision:1};const target={provider:'agar',subjectId:'synthetic-1',scope:'chat',scopeTarget:null};const session={provider:target.provider,subjectId:target.subjectId,epoch:'epoch-1',generation:1};
const store=createStore({db:{prepare:q=>db.prepare(q),write:f=>tx('IMMEDIATE',f),read:f=>tx('DEFERRED',f)},policy:{current:()=>true,authorize(){if(!permitted)throw Object.assign(Error(),{code:'denied'})},mayRead:()=>true,checkSelection(){if(!selection)throw Object.assign(Error(),{code:'selection'})}},clock:()=>now,id:()=>`case-${++next}`,hash:v=>createHash('sha256').update(v).digest('hex'),maxKeys:100});
const command={action:'issue',target,reasonCode:'synthetic',publicReason:'synthetic',durationMs:60000,notes:'private',evidenceRef:null,confirmPermanent:false};const key=n=>'operation-key-'+String(n).padStart(10,'0');
(async()=>{
 const t=timer(), receipts=[];let n=0, writes=0, lookups=0, live=true, first=true;
 const j=createJournal({timer:t,epoch:session.epoch,current:()=>live,key:()=>key(++n),send(op){writes++;const r=store.mutate(actor,op.key,JSON.parse(op.json),op.selection,op.epoch);if(first){first=false;return new Promise(()=>{})}return Promise.resolve(r)},lookup(k){lookups++;return Promise.resolve(store.lookup(actor,k))},status:e=>e.status??null,definitive:()=>false,confirmed:r=>receipts.push(r)});
 eq(j.submit({action:'issue',caseId:null,body:command,selection:'token'}),true);await flush();eq(writes,1);eq(store.own('agar','synthetic-1').restrictions.length,1);eq(j.getView().kind,'pending');
 t.advance(8000);await flush();eq(j.getView().kind,'uncertain');eq(j.submit({action:'issue',caseId:null,body:command,selection:'token'}),false);selection=false;
 eq(j.reconcile(),true);await flush();eq(j.getView().kind,'committed');eq(receipts.length,1);eq(receipts[0].caseId,'case-1');eq(lookups,1);eq(writes,1);
 const s=decodeStatus(store.own('agar','synthetic-1'),session);eq(s.restrictions.length,1);eq(Object.isFrozen(s),true);eq(Object.isFrozen(s.subject),true);eq(Object.isFrozen(s.restrictions),true);eq(Object.isFrozen(s.restrictions[0]),true);eq(Object.keys(s.restrictions[0]).sort(),['expiresAt','id','publicReason','scope','scopeTarget']);
 eq(decodeStatus(store.own('expandingland','synthetic-1'),session),null);eq(store.mutate(actor,key(1),command,null,session.epoch).eventRevision,receipts[0].eventRevision);
 const op={epoch:'epoch-2',key:key(1),action:'issue',caseId:null,json:JSON.stringify(command),selection:null};eq(decodeReceipt(receipts[0],session.epoch,op),null);
 const edit={action:'edit',id:'case-1',expectedRevision:1,durationMs:120000,publicReason:'edited',reason:'review',confirmPermanent:false};eq(j.submit({action:'edit',caseId:'case-1',body:edit,selection:null}),true);await flush();eq(j.getView().kind,'committed');eq(receipts.length,2);eq(receipts[1].eventRevision,2);eq(decodeStatus(store.own('agar','synthetic-1'),session).restrictions[0].publicReason,'edited');
 now+=120000;eq(decodeStatus(store.own('agar','synthetic-1'),session).restrictions.length,0);eq(store.expire(),1);eq(store.expire(),0);
 const warning={action:'warning',target,reasonCode:'warning',publicReason:'warning'};selection=true;eq(j.submit({action:'warning',caseId:null,body:warning,selection:'token'}),true);await flush();eq(receipts[2].caseId,null);eq(store.own('agar','synthetic-1').restrictions.length,0);eq(receipts[2].eventRevision,4);
 const before=store.own('agar','synthetic-1').changeRevision;throws(()=>store.mutate(actor,key(99),command,'token','old-epoch'),'epoch-conflict');eq(store.own('agar','synthetic-1').changeRevision,before);eq(store.lookup(actor,key(99)),{kind:'unknown'});
 // Simulated explicit epoch rotation solely to test stale admission. Not a recovery procedure.
 db.exec("UPDATE moderation_meta SET epoch='epoch-2' WHERE singleton=1");throws(()=>store.mutate(actor,key(1),command,null,'epoch-1'),'epoch-conflict');throws(()=>store.mutate(actor,key(98),command,'token','epoch-1'),'epoch-conflict');eq(decodeStatus(store.own('agar','synthetic-1'),session),null);eq(decodeStatus(store.own('agar','synthetic-1'),{...session,epoch:'epoch-2'}).epoch,'epoch-2');eq(store.own('agar','synthetic-1').changeRevision,before);j.dispose();eq(t.count(),0);
 // Renderer exception must not interrupt status progress.
 const tt=timer(), reports=[];const sc=createStatusController({timer:tt,fetch:()=>Promise.resolve(store.own('agar','synthetic-1')),render(){throw Error('test render')},report:x=>reports.push(x),random:()=>0});sc.setSession({...session,epoch:'epoch-2'});await flush();eq(sc.getView().phase,'fresh');eq(reports.length,3);eq(tt.count(),1);sc.dispose();eq(tt.count(),0);
 // Reentrant logout during commit publication must suppress remaining callbacks.
 const jt=timer();let callback=0, second=0;const jj=createJournal({timer:jt,epoch:'epoch-2',current:()=>true,key:()=>key(97),send(op){return Promise.resolve(store.mutate(actor,op.key,JSON.parse(op.json),op.selection,op.epoch))},lookup:k=>Promise.resolve(store.lookup(actor,k)),status:e=>e.status??null,definitive:()=>false,confirmed(){callback++}});jj.subscribe(v=>{if(v.kind==='committed')jj.dispose()});jj.subscribe(v=>{if(v.kind==='committed')second++});eq(jj.submit({action:'warning',caseId:null,body:warning,selection:'token'}),true);await flush();eq(callback,0);eq(second,0);eq(jj.getView().kind,'idle');eq(store.lookup(actor,key(97)).kind,'committed');eq(jt.count(),0);eq(db.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log(`${checks} cross-contract assertions passed`);
})().catch(e=>{console.error(e);process.exitCode=1});
