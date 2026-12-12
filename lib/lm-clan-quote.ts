/* Legend Clan's original Matrix-style TextScramble effect (banneranimated9.html).
 * Preserve the original phrase order, 0-39 frame start/end offsets, 28% mutation
 * chance and 800 ms hold. Render text nodes, not HTML, and use an independent
 * visibility/reduced-motion lifecycle. Public Clan page only. */
(function(){
    'use strict';
    const root=document.getElementById('customskinsIframe1');
    const button=root?.querySelector('.lc-tagline-output');
    const output=button?.firstElementChild;
    const phrases=root?Array.from(root.querySelectorAll('.lc-tagline-phrase')):[];
    if(!root||!button||!output||!phrases.length||root.dataset['scrambleReady'])return;
    root.dataset['scrambleReady']='true';
    const chars='!<>-_\\/[]{}—=+*^?#________';
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
    const split: (text: string) => string[]=text=>segmenter?Array.from(segmenter.segment(text),s=>s.segment):Array.from(text);
    const brand='℄ Legend Clan';
    interface ScrambleItem { from: string; to: string; start: number; end: number; char: string; }
    let index=-1,settled=brand,target=brand,queue: ScrambleItem[]=[],raf=0,timer=0,startTime: number|null=null,lastFrame=-1;
    let paused=false,visible=false,suspended=false;
    const hold=800;
    function phrase(i: number): string{return phrases[i]?.textContent!.trim()||brand;}
    function active(): boolean{return !paused&&!reduced.matches&&visible&&!document.hidden&&!suspended&&root!.isConnected&&root!.getClientRects().length>0;}
    function settle(text: string){
        settled=target=text;output!.textContent=text;root!.dataset['scrambleState']='settled';
    }
    function cancel(){
        if(raf)cancelAnimationFrame(raf);
        if(timer)clearTimeout(timer);
        raf=timer=0;startTime=null;
        if(reduced.matches)settle(brand);
        else if(root!.dataset['scrambleState']==='scrambling')settle(target);
    }
    function schedule(delay=hold){
        if(!active()||raf||timer)return;
        timer=setTimeout(()=>{timer=0;next();},delay);
    }
    function next(){
        if(!active()){cancel();return;}
        index=(index+1)%phrases.length;target=phrase(index);
        const from=split(settled),to=split(target);
        queue=Array.from({length:Math.max(from.length,to.length)},(_,i)=>{
            const start=Math.floor(Math.random()*40);
            return {from:from[i]||'',to:to[i]||'',start,end:start+Math.floor(Math.random()*40),char:''};
        });
        startTime=null;lastFrame=-1;root!.dataset['scrambleState']='scrambling';
        raf=requestAnimationFrame(draw);
    }
    function draw(now: number){
        raf=0;
        if(!active()){cancel();return;}
        if(startTime===null)startTime=now;
        const frame=Math.floor((now-startTime)*60/1000);
        if(frame===lastFrame){raf=requestAnimationFrame(draw);return;}
        lastFrame=frame;
        const fragment=document.createDocumentFragment();
        let complete=0,plain='';
        function flush(){if(plain){fragment.appendChild(document.createTextNode(plain));plain='';}}
        for(const item of queue){
            if(frame>=item.end){complete++;plain+=item.to;}
            else if(frame>=item.start){
                if(!item.char||Math.random()<.28)item.char=chars[Math.floor(Math.random()*chars.length)];
                flush();const dud=document.createElement('span');dud.className='dud';dud.textContent=item.char;fragment.appendChild(dud);
            }else plain+=item.from;
        }
        if(complete===queue.length){settle(target);schedule();return;}
        flush();output!.replaceChildren(fragment);
        raf=requestAnimationFrame(draw);
    }
    function sync(){
        if(!active())cancel();
        else schedule(index<0?0:hold);
    }
    function viewport(){
        const r=root!.getBoundingClientRect();
        visible=r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;
        sync();
    }
    button.addEventListener('click',()=>{
        paused=!paused;button.setAttribute('aria-pressed',String(paused));sync();
    });
    function motion(){
        cancel();
        if(reduced.matches)settle(brand);
        else{index=-1;settle(brand);}
        sync();
    }
    if(reduced.addEventListener)reduced.addEventListener('change',motion);
    else reduced.addListener?.(motion);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pagehide',()=>{suspended=true;cancel();});
    window.addEventListener('pageshow',()=>{suspended=false;sync();});
    if(typeof IntersectionObserver==='function'){
        new IntersectionObserver(entries=>{
            visible=entries[0].isIntersecting;sync();
        }).observe(root);
    }else{
        window.addEventListener('scroll',viewport,{passive:true});
        window.addEventListener('resize',viewport);
        viewport();
    }
    function languageChanged(){
        // onChange runs before the existing runtime applies translated text.
        queueMicrotask(()=>{
            cancel();
            if(reduced.matches||index<0)settle(brand);
            else settle(phrase(index));
            sync();
        });
    }
    window.LMi18n?.onChange(languageChanged);
    window.LMi18n?.ready(languageChanged);
    settle(brand);
    sync();
})();
