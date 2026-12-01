const {test}=require('node:test');
const assert=require('node:assert/strict');
const media=require('../../lib/lm-public-media.js');
function node(tag,parent=null,classes=[]){
    const attrs=new Map();let writes=0;
    return {tagName:tag,parentElement:parent,isConnected:true,hidden:false,open:true,display:'block',
        matches(s){return s.split(',').some(k=>k==='.skins-wrapper'?classes.includes(k):k==='details'?tag==='DETAILS':k==='[hidden]'?this.hidden:false);},
        getAttribute(k){return attrs.get(k)??null;},hasAttribute(k){return attrs.has(k);},
        setAttribute(k,v){attrs.set(k,v);if(k==='src')writes++;},
        removeAttribute(k){attrs.delete(k);if(k==='src')writes++;},writes:()=>writes};
}
function env(){
    const panel=node('DIV',null,['.skins-wrapper']),outer=node('DETAILS',panel),inner=node('DETAILS',outer);
    const frame=node('IFRAME',inner);
    frame.setAttribute('data-src','/video');
    const doc={querySelectorAll:()=>[frame]};
    let observer;const events=new Map();
    const win={getComputedStyle:p=>({display:p.display}),
        MutationObserver:class {constructor(cb){this.cb=cb;this.nodes=[];observer=this;}observe(n){this.nodes.push(n);}disconnect(){this.closed=true;}},
        addEventListener:(k,fn)=>events.set(k,fn),removeEventListener:k=>events.delete(k)};
    return {panel,outer,inner,frame,doc,win,events,sync:()=>observer.cb(),observer:()=>observer};
}
test('load/unload are idempotent and preserve source',()=>{
    const e=env();assert.equal(media.load(e.frame),true);assert.equal(media.load(e.frame),false);
    assert.equal(media.unload(e.frame),true);assert.equal(media.unload(e.frame),false);
    assert.equal(e.frame.getAttribute('data-src'),'/video');assert.equal(e.frame.writes(),2);
});
test('hidden panels and nested disclosures never activate',()=>{
    const e=env();e.panel.display='none';e.inner.open=false;
    media.watch(e.doc,e.win);
    assert.equal(e.frame.writes(),0);
    e.panel.display='block';e.sync();assert.equal(e.frame.writes(),0);
    e.inner.open=true;e.sync();assert.equal(e.frame.getAttribute('src'),'/video');
    e.outer.open=false;e.sync();assert.equal(e.frame.hasAttribute('src'),false);
    e.outer.open=true;e.sync();assert.equal(e.frame.writes(),3);
    e.panel.hidden=true;e.sync();assert.equal(e.frame.hasAttribute('src'),false);
    assert.equal(e.observer().nodes.length,3);
});
test('pagehide suspends and pageshow restores only eligible media',()=>{
    const e=env();let stopped=0;
    media.watch(e.doc,e.win,{roots:[e.panel],onSync(suspended,visible){if(suspended||!visible(e.panel))stopped++;}});
    assert.equal(e.frame.hasAttribute('src'),true);
    e.events.get('pagehide')();assert.equal(e.frame.hasAttribute('src'),false);
    e.sync();assert.equal(e.frame.hasAttribute('src'),false);
    e.inner.open=false;e.events.get('pageshow')();assert.equal(e.frame.hasAttribute('src'),false);
    e.inner.open=true;e.sync();assert.equal(e.frame.hasAttribute('src'),true);assert.equal(stopped,2);
});
test('dispose removes observers and listeners and unloads media',()=>{
    const e=env();const dispose=media.watch(e.doc,e.win);
    dispose();dispose();assert.equal(e.events.size,0);
    assert.equal(e.observer().closed,true);assert.equal(e.frame.hasAttribute('src'),false);
    e.sync();assert.equal(e.frame.hasAttribute('src'),false);
});
test('hidden browser tabs unload only decorative animations and restore them when visible',()=>{
    const e=env(), video=node('IFRAME',e.inner);
    video.setAttribute('data-src','/ordinary-video');
    e.frame.setAttribute('data-lm-media-pause-hidden','');
    e.doc.querySelectorAll=()=>[e.frame,video];
    const events=new Map();
    e.doc.addEventListener=(k,fn)=>events.set(k,fn);
    e.doc.removeEventListener=k=>events.delete(k);
    const dispose=media.watch(e.doc,e.win);
    assert.equal(e.frame.getAttribute('src'),'/video');
    assert.equal(video.getAttribute('src'),'/ordinary-video');
    e.doc.hidden=true;events.get('visibilitychange')();
    assert.equal(e.frame.hasAttribute('src'),false);
    assert.equal(video.getAttribute('src'),'/ordinary-video');
    e.doc.hidden=false;events.get('visibilitychange')();
    assert.equal(e.frame.getAttribute('src'),'/video');
    dispose();assert.equal(events.size,0);
});
