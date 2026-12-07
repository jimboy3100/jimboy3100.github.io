const {DatabaseSync}=require('node:sqlite');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {createStore,intent}=require('./store.js');
let checks=0;
function eq(a,b){assert.deepEqual(a,b);checks++;}
function throws(f,code){assert.throws(f,e=>e.code===code);checks++;}
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(readFileSync(require('node:path').join(__dirname,'schema.sql'),'utf8'));db.exec("INSERT INTO moderation_meta(singleton,epoch,revision) VALUES(1,'epoch-1',0)");
function transact(mode,fn){db.exec('BEGIN '+mode);try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
const port={prepare:sql=>db.prepare(sql),write:fn=>transact('IMMEDIATE',fn),read:fn=>transact('DEFERRED',fn)};
let now=1000000, next=0, permitted=true, readAllowed=true, selectionValid=true, live=true;
const actor={id:'a',sessionId:'s',authRevision:1};const actor2={...actor,id:'b'};
const target={provider:'agar',subjectId:'synthetic-1',scope:'chat',scopeTarget:null};
const base={action:'issue',target,reasonCode:'spam',publicReason:'synthetic reason',durationMs:60000,notes:'private',evidenceRef:null,confirmPermanent:false};
const policy={current:()=>live,authorize(){if(!permitted)throw Object.assign(Error(),{code:'denied'});},mayRead:()=>readAllowed,checkSelection(){if(!selectionValid)throw Object.assign(Error(),{code:'selection'});}};
const ports={db:port,policy,clock:()=>now,id:()=>`case-${++next}`,hash:v=>createHash('sha256').update(v).digest('hex'),maxKeys:12};
function fixtureStore(){const store=createStore(ports);return {...store,mutate:(a,key,cmd,sel)=>store.mutate(a,key,cmd,sel,"epoch-1")};}
let s=fixtureStore();const key=n=>'operation-key-'+String(n).padStart(10,'0');
const count=t=>db.prepare('SELECT COUNT(*) AS n FROM '+t).get().n;
const rev=()=>db.prepare('SELECT revision FROM moderation_meta').get().revision;
const one=s.mutate(actor,key(1),base,'valid');eq(one.eventRevision,1);eq(one.caseId,'case-1');eq(one.kind,'committed');eq(count('moderation_bans'),1);eq(count('moderation_expiry_queue'),1);eq(count('moderation_outbox'),1);eq(count('moderation_requests'),1);
selectionValid=false;eq(s.mutate(actor,key(1),base,null).caseId,one.caseId);eq(rev(),1);throws(()=>s.mutate(actor,key(2),base,null),'selection');eq(count('moderation_requests'),1);selectionValid=true;
throws(()=>s.mutate(actor,key(1),{...base,publicReason:'other'},'valid'),'idempotency-conflict');throws(()=>s.mutate(actor,key(2),base,'valid'),'duplicate-restriction');eq(rev(),1);
readAllowed=false;throws(()=>s.lookup(actor,key(1)),'receipt-permission');throws(()=>s.mutate(actor,key(1),base,null),'receipt-permission');readAllowed=true;
live=false;throws(()=>s.lookup(actor,key(1)),'session');throws(()=>s.mutate(actor,key(1),base,null),'session');live=true;
permitted=false;throws(()=>s.mutate(actor,key(2),{...base,reasonCode:'different'},'valid'),'denied');permitted=true;
eq(s.lookup(actor2,key(1)),{kind:'unknown'});
const two=s.mutate(actor2,key(1),{...base,reasonCode:'other'},'valid');eq(two.eventRevision,2);eq(count('moderation_bans'),2);
const status=s.own('agar','synthetic-1');eq(status.restrictions.length,2);eq(status.epoch,'epoch-1');eq(status.changeRevision,2);eq(Object.keys(status.restrictions[0]).sort(),['expiresAt','id','publicReason','scope','scopeTarget']);eq(s.own('expandingland','synthetic-1').restrictions.length,0);
const edit={action:'edit',id:one.caseId,expectedRevision:1,durationMs:120000,publicReason:'edited',reason:'review',confirmPermanent:false};eq(s.mutate(actor,key(3),edit,null).eventRevision,3);eq(db.prepare('SELECT expires_at FROM moderation_expiry_queue WHERE ban_id=?').get(one.caseId).expires_at,now+120000);
throws(()=>s.mutate(actor,key(4),edit,null),'revision-conflict-or-inactive');eq(rev(),3);
const revoke={action:'revoke',id:two.caseId,expectedRevision:1,reason:'review'};eq(s.mutate(actor2,key(2),revoke,null).eventRevision,4);eq(s.own('agar','synthetic-1').restrictions.length,1);eq(count('moderation_expiry_queue'),1);
now+=119999;eq(s.expire(),0);eq(s.own('agar','synthetic-1').restrictions.length,1);now++;eq(s.own('agar','synthetic-1').restrictions.length,0);eq(s.expire(),1);eq(s.expire(),0);eq(rev(),5);eq(count('moderation_expiry_queue'),0);eq(db.prepare('SELECT revision FROM moderation_bans WHERE id=?').get(one.caseId).revision,2);
const warn={action:'warning',target,reasonCode:'warning',publicReason:'warning only'};eq(s.mutate(actor,key(5),warn,'valid').caseId,null);eq(rev(),6);eq(count('moderation_outbox'),5);eq(count('moderation_bans'),2);eq(s.own('agar','synthetic-1').restrictions.length,0);
// Inject a failure after mutation/event/outbox/metadata updates but before receipt insert.
db.exec("CREATE TRIGGER reject_test_receipt BEFORE INSERT ON moderation_requests BEGIN SELECT RAISE(ABORT,'test failure'); END;");assert.throws(()=>s.mutate(actor,key(6),{...base,reasonCode:'rollback'},'valid'),/test failure/);checks++;
eq(rev(),6);eq(count('moderation_bans'),2);eq(count('moderation_outbox'),5);eq(count('moderation_expiry_queue'),0);eq(count('moderation_private'),2);eq(count('moderation_requests'),5);eq(db.prepare('SELECT request_count FROM moderation_meta').get().request_count,5);db.exec('DROP TRIGGER reject_test_receipt');
// Re-create store, retain durable epoch and receipts.
s=fixtureStore();eq(s.lookup(actor,key(1)).caseId,one.caseId);eq(s.mutate(actor,key(1),base,null).eventRevision,1);eq(rev(),6);
for(let i=6;i<=12;i++)eq(s.mutate(actor,key(i),warn,'valid').kind,'committed');
eq(count('moderation_requests'),12);throws(()=>s.mutate(actor,key(13),warn,'valid'),'operation-capacity');eq(s.mutate(actor,key(1),base,null).caseId,one.caseId);eq(db.prepare('SELECT request_count FROM moderation_meta').get().request_count,12);
eq(intent({...base,target:{...target}}),intent(base));eq(intent({...base,publicReason:'changed'})===intent(base),false);eq(intent({...base,target:{...target,provider:'legendmod'}})===intent(base),false);
eq(db.prepare('PRAGMA foreign_key_check').all(),[]);
console.log(checks+' assertions passed');
