const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../lib/lm-public-site.js'),'utf8');
function boot({saved=null,dark=false,denied=false,legacy=false,themeOnly=true}={}){
    const events=new Map(),mediaEvents=[];
    let value=saved,writes=0;
    const classes=new Set(['lm-themed-root']);
    const storage={
        getItem(){if(denied)throw Error('denied');return value;},
        setItem(k,v){if(denied)throw Error('denied');writes++;value=v;},
        removeItem(){if(denied)throw Error('denied');writes++;value=null;}
    };
    const media={matches:dark};
    media[legacy?'addListener':'addEventListener']=(...args)=>mediaEvents.push(args.at(-1));
    const win={localStorage:storage,matchMedia:()=>media,
        addEventListener(k,f){const list=events.get(k)||[];list.push(f);events.set(k,list);}};
    const doc={currentScript:{hasAttribute:()=>themeOnly},readyState:'loading',
        documentElement:{classList:{toggle(k,v){if(v)classes.add(k);else classes.delete(k);}}},
        addEventListener(){}};
    const context=vm.createContext({window:win,document:doc,console:{error(){}}});
    const run=()=>vm.runInContext(source,context);
    run();
    return {api:win.LMPublicTheme,classes,run,events,mediaEvents,writes:()=>writes,
        system(v){media.matches=v;mediaEvents.forEach(f=>f());},
        storage(v,key='theme',area=storage){value=v;for(const f of events.get('storage'))f({key,storageArea:area});}};
}
test('website preference follows OS until explicitly selected',()=>{
    const b=boot();const states=[];b.api.subscribe((dark,pref)=>states.push([dark,pref]));
    b.system(true);b.api.toggle();b.system(false);b.system(true);b.api.reset();
    assert.deepEqual(states,[[false,null],[true,null],[false,'light'],[true,null]]);
    assert.equal(b.writes(),2);
});
test('existing preference, invalid values and one transition per click',()=>{
    const b=boot({saved:'dark'});let n=0;b.api.subscribe(()=>n++);
    assert.equal(b.api.isDark(),true);assert.equal(b.api.setPreference('other'),false);
    b.api.setPreference('dark');assert.equal(n,1);
    b.api.toggle();assert.equal(n,2);assert.equal(b.writes(),1);
    assert.equal(boot({saved:'invalid',dark:true}).api.isDark(),true);
});
test('cross-tab preference updates, clear and unrelated storage ignored',()=>{
    const b=boot({dark:true});let n=0;b.api.subscribe(()=>n++);
    b.storage('light','unrelated');b.storage('light','theme',{});assert.equal(n,1);
    b.storage('light');assert.equal(b.api.isDark(),false);
    b.storage('light');assert.equal(n,2);
    b.storage(null,null);assert.equal(b.api.isDark(),true);assert.equal(n,3);
});
test('storage denial, legacy media API and subscriber failure',()=>{
    const b=boot({denied:true,legacy:true});let n=0;
    b.api.subscribe(()=>{throw Error('consumer');});
    const off=b.api.subscribe(()=>n++);
    b.system(true);b.api.toggle();off();b.api.toggle();
    assert.equal(n,3);assert.equal(b.api.isDark(),true);
});
test('theme-only loader preserves game theme classes and is idempotent',()=>{
    const b=boot({dark:true});const api=b.api;b.run();
    assert.equal(api,b.api);assert.equal(b.events.get('storage').length,1);
    assert.equal(b.mediaEvents.length,1);assert.deepEqual([...b.classes],['lm-themed-root']);
});
test('documentation adapter updates only its compatibility class',()=>{
    const b=boot({themeOnly:false,dark:true});
    assert.equal(b.classes.has('lm-web-dark'),true);
    b.api.toggle();
    assert.equal(b.classes.has('lm-web-dark'),false);
    assert.equal(b.classes.has('lm-themed-root'),true);
});
