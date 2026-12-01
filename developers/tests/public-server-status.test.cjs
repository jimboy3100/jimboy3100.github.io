const assert=require('node:assert/strict');
const {test}=require('node:test');
const {normalize,createPoller,formatUptime,formatScale}=require('../../lib/lm-server-status.js');
const online={status:'online',alive:100,connected:1,spectators:1,uptime:371098,map_scale:400};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function fixture(fetcher,opts={}){
 const doc=new EventTarget();doc.hidden=false;const win=new EventTarget(),values=[];
 const poller=createPoller({render:s=>values.push(s),fetcher,doc,win,intervalMs:60000,timeoutMs:100,...opts});
 return {doc,win,values,poller};
}
const response=d=>({ok:true,json:async()=>d});
test('online, zero, optional fields, offline and malformed',()=>{
 assert.deepEqual(normalize(online),{state:'online',alive:100,connected:1,spectators:1,uptime:371098,mapScale:400});
 assert.equal(normalize({...online,alive:0,spectators:0}).state,'online');
 assert.equal(normalize({status:'offline'}).state,'offline');
 for(const d of [null,{},[],{...online,alive:-1},{...online,alive:'100'},{...online,spectators:NaN},{...online,alive:1.5}])assert.equal(normalize(d).state,'unavailable');
 assert.equal(normalize({status:'online',alive:1,spectators:0}).mapScale,null);
 assert.equal(formatUptime(null),'—');assert.equal(formatScale(null),'—');assert.equal(formatScale(400),'4×');
});
test('no overlap, stop invalidates late completion',async()=>{
 let finish,calls=0;const f=fixture(()=>{calls++;return new Promise(r=>finish=r);});
 try{f.poller.start();f.poller.start();f.poller.refresh();assert.equal(calls,1);f.poller.stop();finish(response(online));await wait(5);assert.deepEqual(f.values.map(s=>s.state),['checking']);}finally{f.poller.stop();}
});
test('timeout aborts and invalidates a fetch that ignores abort',async()=>{
 let finish,signal;const f=fixture((url,o)=>{signal=o.signal;return new Promise(r=>finish=r);},{timeoutMs:10});
 try{f.poller.start();await wait(35);assert.equal(signal.aborted,true);assert.equal(f.poller.snapshot().state,'unavailable');finish(response(online));await wait(5);assert.equal(f.poller.snapshot().state,'unavailable');}finally{f.poller.stop();}
});
test('HTTP error and malformed JSON remain unavailable',async()=>{
 for(const fetcher of [async()=>({ok:false}),async()=>({ok:true,json:async()=>{throw Error('bad json');}})]){
  const f=fixture(fetcher);try{f.poller.start();await wait(5);assert.equal(f.poller.snapshot().state,'unavailable');}finally{f.poller.stop();}
 }
});
test('hidden tab cancels, resume refreshes',async()=>{
 let calls=0;const f=fixture(async()=>{calls++;return response(online);});
 try{f.doc.hidden=true;f.poller.start();assert.equal(calls,0);f.doc.hidden=false;f.doc.dispatchEvent(new Event('visibilitychange'));await wait(5);assert.equal(calls,1);assert.equal(f.poller.snapshot().state,'online');}finally{f.poller.stop();}
});
test('BFCache restoration preserves lifecycle',async()=>{
 let calls=0;const f=fixture(async()=>{calls++;return response(online);});
 try{f.poller.start();await wait(5);f.win.dispatchEvent(new Event('pagehide'));f.poller.refresh();assert.equal(calls,1);f.win.dispatchEvent(new Event('pageshow'));await wait(5);assert.equal(calls,2);}finally{f.poller.stop();}
});
test('subsequent online response clears missing statistics',async()=>{
 let calls=0;const f=fixture(async()=>response(calls++===0?online:{status:'online',alive:0,spectators:0}));
 try{f.poller.start();await wait(5);assert.equal(f.poller.snapshot().mapScale,400);await f.poller.refresh();assert.equal(f.poller.snapshot().mapScale,null);assert.equal(f.poller.snapshot().alive,0);assert.equal(f.poller.snapshot().uptime,null);}finally{f.poller.stop();}
});