const a=require('node:assert/strict');const {decodeStatus,decodeReceipt,createStatusController,createJournal}=(require('node:vm').runInThisContext(require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../../LMexpress/modules/admin/moderation-client.js'),'utf8')),globalThis.LmModerationClient);
let checks=0;function eq(x,y){a.deepEqual(x,y);checks++;}
function clock(){let t=0,id=0;const m=new Map();return {now:()=>t,set(fn,ms){m.set(++id,{fn,at:t+ms});return id;},clear(i){m.delete(i);},count:()=>m.size,advance(ms){const end=t+ms;while(true){const next=[...m].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;t=next[1].at;m.delete(next[0]);next[1].fn();}t=end;}};}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const session={provider:'agar',subjectId:'a',epoch:'e',generation:1};
const ban={id:'case',scope:'chat',scopeTarget:null,publicReason:'reason',expiresAt:2000};
function status(s=session,rev=1,now=1000,restrictions=[ban]){return {epoch:s.epoch,changeRevision:rev,serverNow:now,subject:{provider:s.provider,subjectId:s.subjectId},restrictions};}
(async()=>{
 eq(decodeStatus(status(),session),status());
 for(const invalid of [null,{},status({...session,epoch:'wrong'}),status({...session,subjectId:'b'}),status(session,-1),status(session,1,2000),status(session,1,1000,[ban,ban]),status(session,1,1000,[{...ban,scope:'feature'}]),status(session,1,1000,Array(129).fill(ban)),status(session,1,1000,[{...ban,expiresAt:NaN}])])eq(decodeStatus(invalid,session),null);
 const t=clock(),calls=[],views=[];const c=createStatusController({timer:t,fetch(s,signal){const d=deferred();calls.push({...d,s,signal});return d.promise;},render:v=>views.push(v),random:()=>0});
 c.setSession(session);await flush();eq(calls.length,1);eq(t.count(),1);c.refresh();await flush();eq(calls.length,1);
 calls[0].resolve(status());await flush();eq(c.getView().phase,'fresh');eq(c.getView().status.changeRevision,1);eq(t.count(),1);
 c.invalidate('wrong',9);c.invalidate('e',1);await flush();eq(calls.length,1);
 c.invalidate('e',3);await flush();eq(calls.length,2);eq(c.getView().phase,'stale');eq(c.getView().status.restrictions.length,1);
 calls[1].resolve(status(session,2));await flush();eq(c.getView().status.changeRevision,1);eq(c.getView().phase,'stale');t.advance(2000);await flush();eq(calls.length,3);
 calls[2].resolve(status(session,3,2000,[]));await flush();eq(c.getView().status.restrictions.length,0);eq(c.getView().phase,'fresh');
 c.refresh();await flush();eq(calls.length,4);const b={...session,subjectId:'b',generation:2};c.setSession(b);await flush();eq(calls[3].signal.aborted,true);eq(c.getView().status,null);eq(calls.length,5);
 calls[3].resolve(status(session,99));await flush();eq(c.getView().status,null);calls[4].resolve(status(b,3,3000,[]));await flush();eq(c.getView().status.subject.subjectId,'b');
 c.refresh();await flush();t.advance(8000);await flush();eq(calls[5].signal.aborted,true);eq(c.getView().phase,'stale');calls[5].resolve(status(b,50,4000,[]));await flush();eq(c.getView().status.changeRevision,3);
 t.advance(2000);await flush();eq(calls.length,7);calls[6].resolve(status(b,4,3001,[]));await flush();eq(c.getView().phase,'fresh');eq(c.getView().status.changeRevision,4);
 c.setSession(null);eq(c.getView(),{phase:'anonymous',status:null});eq(t.count(),0);c.dispose();c.setSession(b);await flush();eq(calls.length,7);
 const jt=clock(),writes=[],lookups=[],confirmed=[];let id=0,live=true;const j=createJournal({timer:jt,epoch:'e',current:()=>live,key:()=>`operation-key-${String(++id).padStart(10,'0')}`,send(op,signal){const d=deferred();writes.push({...d,op,signal});return d.promise;},lookup(key,signal){const d=deferred();lookups.push({...d,key,signal});return d.promise;},status:e=>e.status??null,definitive:s=>s===422||s===403,confirmed:r=>confirmed.push(r)});
 const input={action:'issue',caseId:null,body:{reason:'original'},selection:'token'};
 function receipt(w,extra={}){return {kind:'committed',epoch:'e',operationKey:w.op.key,eventRevision:1,action:w.op.action,caseId:'case',serverNow:1000,...extra};}
 let rendered=[];const off=j.subscribe(v=>rendered.push(v));eq(j.submit(input),true);eq(j.submit(input),false);await flush();eq(writes.length,1);input.body.reason='changed';eq(writes[0].op.json,'{"reason":"original"}');off();jt.advance(8000);await flush();eq(j.getView().kind,'uncertain');eq(writes[0].signal.aborted,true);eq(j.submit(input),false);
 eq(j.retry(),true);await flush();eq(writes[1].op,writes[0].op);writes[1].reject({status:403});await flush();eq(j.getView().kind,'uncertain');eq(j.reconcile(),true);await flush();lookups[0].resolve({kind:'unknown'});await flush();eq(j.getView().kind,'uncertain');
 eq(j.reconcile(),true);await flush();lookups[1].resolve(receipt(writes[0]));await flush();eq(j.getView().kind,'committed');eq(confirmed.length,1);writes[0].resolve(receipt(writes[0]));await flush();eq(confirmed.length,1);eq(jt.count(),0);
 eq(j.submit(input),true);await flush();writes[2].reject({status:422});await flush();eq(j.getView(),{kind:'rejected',status:422});eq(j.submit({...input,action:'edit',caseId:'case'}),true);await flush();writes[3].resolve(receipt(writes[3],{caseId:'wrong'}));await flush();eq(j.getView().kind,'uncertain');eq(j.retry(),true);await flush();live=false;j.dispose();eq(writes[4].signal.aborted,true);writes[4].resolve(receipt(writes[4]));await flush();eq(confirmed.length,1);eq(j.getView().kind,'idle');eq(jt.count(),0);
 const op=writes[0].op;for(const x of [{epoch:'wrong'},{operationKey:'wrong'},{action:'warning'},{eventRevision:0},{caseId:null},{serverNow:-1}])eq(decodeReceipt(receipt(writes[0],x),'e',op),null);eq(decodeReceipt(receipt(writes[0]),'e',op),receipt(writes[0]));
 console.log(`${checks} assertions passed; status requests=${calls.length}; journal writes=${writes.length}; receipt lookups=${lookups.length}`);
})().catch(e=>{console.error(e);process.exitCode=1;});
