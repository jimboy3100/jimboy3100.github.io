import {randomUUID} from 'node:crypto';
import type Database = require('better-sqlite3');
import type {DB,Stmt} from './store';
type NativeDB=InstanceType<typeof Database>;
export function adaptModerationDB(native:NativeDB):DB {
 return {prepare<T>(sql:string):Stmt<T>{return native.prepare<T>(sql);},write<T>(fn:()=>T):T{return native.transaction(fn).immediate();},read<T>(fn:()=>T):T{return native.transaction(fn).deferred();}};
}
// Explicit migration only. Never invoke automatically on live startup or existing draft data.
export function initializeEmptyModeration(native:NativeDB,schema:string):string {
 if(native.pragma('foreign_keys',{simple:true})!==1)throw Error('moderation-requires-foreign-keys');
 return native.transaction(()=>{
  const existing=native.prepare<{n:number}>("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'moderation\\_%' ESCAPE '\\'").get();
  if(!existing||existing.n!==0)throw Error('moderation-schema-already-present');
  native.exec(schema);const epoch=randomUUID();native.prepare('INSERT INTO moderation_meta(singleton,epoch,revision,request_count) VALUES(1,?,0,0)').run(epoch);return epoch;
 }).immediate();
}
export function verifyModerationDB(native:NativeDB):void {
 if(native.pragma('foreign_keys',{simple:true})!==1)throw Error('moderation-requires-foreign-keys');
 native.transaction(()=>{
  const meta=native.prepare<{epoch:string;revision:number;request_count:number}>('SELECT epoch,revision,request_count FROM moderation_meta WHERE singleton=1').get();
  const count=native.prepare<{n:number}>('SELECT COUNT(*) AS n FROM moderation_requests').get();
  if(!meta||!meta.epoch||!Number.isSafeInteger(meta.revision)||meta.revision<0||!count||count.n!==meta.request_count)throw Error('moderation-meta-integrity');
 }).deferred();
}
