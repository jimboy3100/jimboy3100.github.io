/* Public information websites only. No game client dependency. */
(function(root,factory){
    'use strict';
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.LMServerStatus=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const endpoint='https://ffa.legendmod.ml:8080/status';
    const count=v=>Number.isSafeInteger(v)&&v>=0;
    const positive=v=>Number.isFinite(v)&&v>0;
    const empty=state=>({state,alive:null,connected:null,spectators:null,uptime:null,mapScale:null});
    function normalize(d){
        if(!d||typeof d!=='object'||Array.isArray(d))return empty('unavailable');
        if(d.status==='offline')return empty('offline');
        if(d.status!=='online'||!count(d.alive)||!count(d.spectators))return empty('unavailable');
        return {state:'online',alive:d.alive,spectators:d.spectators,
            connected:count(d.connected)?d.connected:null,
            uptime:count(d.uptime)?d.uptime:null,
            mapScale:positive(d.map_scale)?d.map_scale:null};
    }
    function createPoller({render,fetcher=globalThis.fetch.bind(globalThis),doc=document,win=window,intervalMs=60000,timeoutMs=8000}={}){
        if(typeof render!=='function')throw new TypeError('render is required');
        let state=empty('checking'),running=false,suspended=false,active=null,timer=null;
        function publish(next){state=next;try{render({...state});}catch(e){console.error('LM status render:',e);}}
        function clearTimer(){if(timer!==null)clearTimeout(timer);timer=null;}
        function visible(){return running&&!suspended&&!doc.hidden;}
        function schedule(){clearTimer();if(visible()&&!active)timer=setTimeout(refresh,intervalMs);}
        async function refresh(){
            clearTimer();if(!visible()||active)return;
            const controller=new AbortController(),job={controller,timeout:null,finish:null};active=job;
            const deadline=new Promise(resolve=>{
                job.finish=resolve;
                job.timeout=setTimeout(()=>{resolve(empty('unavailable'));controller.abort();},timeoutMs);
            });
            const request=(async()=>{
                try{
                    const response=await fetcher(endpoint,{mode:'cors',cache:'no-store',credentials:'omit',signal:controller.signal});
                    if(!response.ok)return empty('unavailable');
                    return normalize(await response.json());
                }catch(_){return empty('unavailable');}
            })();
            const next=await Promise.race([request,deadline]);
            clearTimeout(job.timeout);
            if(active!==job)return;
            active=null;
            if(visible())publish(next);
            schedule();
        }
        function cancel(){
            clearTimer();
            if(active){const job=active;active=null;clearTimeout(job.timeout);job.finish(empty('unavailable'));job.controller.abort();}
        }
        function onVisibility(){if(!visible())cancel();else refresh();}
        function onHide(){suspended=true;cancel();}
        function onShow(){if(suspended){suspended=false;onVisibility();}}
        function start(){
            if(running)return;
            running=true;suspended=false;
            doc.addEventListener('visibilitychange',onVisibility);
            win.addEventListener('pagehide',onHide);
            win.addEventListener('pageshow',onShow);
            publish(empty('checking'));refresh();
        }
        function stop(){
            running=false;cancel();
            doc.removeEventListener('visibilitychange',onVisibility);
            win.removeEventListener('pagehide',onHide);
            win.removeEventListener('pageshow',onShow);
        }
        return {start,stop,refresh,snapshot:()=>({...state}),repaint:()=>publish(state)};
    }
    function formatUptime(s){
        if(!count(s))return '—';
        if(s<60)return s+'s';
        const h=Math.floor(s/3600),m=Math.floor(s%3600/60);
        return h?h+'h '+m+'m':m+'m';
    }
    function formatScale(s){
        if(!positive(s))return '—';
        const ratio=s/100;
        if(ratio<=.37)return '1/4×';
        if(ratio<=.75)return '1/2×';
        return Math.round(ratio)+'×';
    }
    return Object.freeze({normalize,createPoller,formatUptime,formatScale});
});
