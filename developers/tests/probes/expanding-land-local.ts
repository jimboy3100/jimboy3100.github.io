/* Opt-in live loopback integration probe. Never run from ordinary smoke discovery.
 * This is a standalone CDP-evaluated classic expression: no exports, no external scripts. */
(async () => {
    type Mode = 'base' | 'dense' | 'motion' | 'combat';
    const selection: string = "__LM_LOCAL_SCENARIO__";
    const isMode = (value: string): value is Mode =>
        value === 'base' || value === 'dense' || value === 'motion' || value === 'combat';
    if (!isMode(selection) || location.hostname !== '127.0.0.1' || location.protocol !== 'http:')
        return {ok:false, error:'Explicit loopback integration runner required'};
    const mode: Mode = selection;
    interface Cell {
        spectator: number; removed: boolean; isFood: boolean; invisible: boolean;
        isEjected: boolean; _lmGen: number; _lmRawId: number;
        targetX: number; targetY: number; targetSize: number; updateTime: number;
        _lmMbTwin?: Cell | null;
    }
    interface Main {
        ws?: string | null; serverType?: string | null; isLegendWorld: boolean;
        socket?: {readyState:number} | null; mapOffsetFixed: boolean; play: boolean;
        playerCells: Cell[]; playerCellsMulti: Cell[]; cells: Cell[]; food: Cell[]; foodMulti: Cell[];
        _connectSeq?: number; _lmLastWorldUpdate: number; number?: number;
        canvasWidth: number; canvasHeight: number; viewScale: number; cursorX: number; cursorY: number;
        connect(url:string):void; sendNick(name:string):void;
        _lmSpecEligible():boolean; _lmSpecSetMode(mode:'full'|'off'):void;
    }
    interface Unit {
        slotId: number; number: number; player: boolean; nativeWorld: boolean; active: boolean;
        socket: {readyState:number} | null; _lmNativeState: number; mapOffsetFixed: boolean;
        playerCellIDs?: readonly number[]; _lmLifeState: unknown; connectionGeneration: number;
        _lmFeedOk():boolean; _lmWorldStamp():number;
    }
    interface App {
        mbSlots: unknown; _lmMbPlain: number; mbEnable():void; mbAddPlayer():void;
        mbDisable():void; mbSelectPlayer(slot:number):void; hideMenu():void; onPlay?:()=>void;
    }
    type Hook = (this: unknown, ...args: unknown[]) => unknown;
    interface Render {
        renderFrame: Hook; _lmPixiPresent?: Hook; _lmPixi?: unknown;
        canvasWidth:number; canvasHeight:number; scale:number; camX:number; camY:number;
    }
    interface Health { covering:number; native?: {status:number; contributes:boolean} }
    interface Runtime {
        legendmod: Main; application: App; LM?: {boot?: {initState?:unknown}};
        spects: Unit[]; multiboxPlayerEnabled: number|null; lmSpecMode?: unknown;
        _lmNativeWorldEnabled:boolean; _lmElExactIdentityEnabled:boolean; clanTagLc?:string;
        defaultmapsettings:{multiboxAmount:number; mbAutoRespawn:boolean};
        play?:()=>void; drawRender?:Render;
        $:(selector:string)=>{val(value:string):unknown};
        lmElWorldToken:(source:Main|Unit)=>unknown; lmMbCapacity:()=>number;
        lmFullMapHealth:()=>Health; lmSrcContributes:(source:Unit,now:number)=>boolean;
        lmFoodDrawList:(this:unknown,...args:unknown[])=>Cell[]|null|undefined;
        lmFoodStats:()=>unknown; lmObsIds:(source:number)=>Map<number,Cell>|undefined;
        lmMbFrameHide?:Hook; __lmInput:(payload:string)=>void;
        __lmInputDone:((value:unknown)=>void)|null; __lmProbeRes:unknown;
    }
    // Local, explicit structural boundary for the separately integrated LegendWorld candidate.
    // These are not new production globals and must not weaken shared game declarations.
    const site = window as unknown as Runtime;
    const LM = site.legendmod, A = site.application;
    const token = (source:Main|Unit):unknown => site.lmElWorldToken(source);
    const health = ():Health => site.lmFullMapHealth();
    const required = <T>(value:T|null|undefined, reason:string):T => {
        if (value == null) throw Error(reason);
        return value;
    };
    const sleep = (ms:number):Promise<void> => new Promise(resolve=>setTimeout(resolve,ms));
    const raf = ():Promise<number> => new Promise(resolve=>requestAnimationFrame(resolve));
    const heapMB = ():number => Number((performance as Performance & {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize)/1048576;
    const snapshot = () => ({
        boot:site.LM?.boot?.initState, LM:!!LM, ws:LM?.ws, type:LM?.serverType,
        lw:LM?.isLegendWorld, socket:LM?.socket?.readyState, map:LM?.mapOffsetFixed,
        play:LM?.play, own:LM?.playerCells?.length,
        token:typeof site.lmElWorldToken==='function'?!!token(LM):false, mode:site.lmSpecMode,
        units:(site.spects||[]).map(u=>({slot:u.slotId,n:u.number,player:u.player,native:u.nativeWorld,
            active:u.active,ready:u.socket?.readyState,state:u._lmNativeState,proof:!!token(u),
            cal:u.mapOffsetFixed,own:u.playerCellIDs?.length,life:u._lmLifeState})),
        focus:site.multiboxPlayerEnabled
    });
    type Snapshot = ReturnType<typeof snapshot>;
    interface Result {
        steps:string[]; ok?:boolean; error?:string; final?:Snapshot;
        handshake?:Snapshot; eligible?:boolean; functions?:{play:string;sendNick:string;mbSlots:unknown;capacity:number};
        two?:Snapshot; full?:Snapshot; six?:Snapshot; health?:Health;
        focus1?:number|null; focus6?:number|null; focusTab?:number|null;
        frames?:unknown; afterFrames?:Health; measurements?:unknown[];
        combat?:Record<string,unknown>;
    }
    const r:Result = {steps:[]};
    site.__lmProbeRes=r;
    const wait = async (test:()=>unknown,name:string,ms=10000):Promise<void> => {
        console.debug('[lm-probe]',name);
        const t=Date.now();
        while(!test()){
            if(Date.now()-t>ms)throw Error('timeout '+name);
            await sleep(100);
        }
        r.steps.push(name);
    };
    const input = (q:Record<string,unknown>):Promise<unknown> => new Promise(resolve=>{
        site.__lmInputDone=resolve;
        site.__lmInput(JSON.stringify(q));
    });
    try {
        await wait(()=>LM&&A&&typeof LM.connect==='function'&&typeof A.mbEnable==='function'&&
            typeof site.lmElWorldToken==='function','boot');
        site._lmNativeWorldEnabled=true;
        site._lmElExactIdentityEnabled=true;
        LM.connect('ws://127.0.0.1:12345');
        await wait(()=>LM.isLegendWorld&&LM.mapOffsetFixed&&token(LM),'main handshake');
        r.handshake=snapshot();
        site.$('#nick').val('LM_BROWSER?');
        site.$('#clantag').val(site.clanTagLc||'');
        r.eligible=LM._lmSpecEligible();
        r.functions={play:typeof site.play,sendNick:typeof LM.sendNick,mbSlots:A.mbSlots,capacity:site.lmMbCapacity()};
        if(typeof site.play==='function')site.play();
        else if(typeof A.onPlay==='function')A.onPlay();
        else LM.sendNick('LM_BROWSER?');
        await wait(()=>LM.play&&LM.playerCells.length>0,'P1 spawn');
        A._lmMbPlain=2;
        A.mbEnable();
        await wait(()=>site.spects.some(u=>u.player&&u.active&&u.mapOffsetFixed&&token(u)),'P2 spawn',15000);
        r.two=snapshot();
        if(r.functions.capacity!==2||r.two.units.filter(u=>u.player).length!==1)throw Error('default capacity');
        if(r.eligible){
            LM._lmSpecSetMode('full');
            await wait(()=>site.spects.some(u=>u.nativeWorld&&u._lmNativeState===5&&u._lmFeedOk()),'native full map',15000);
            r.full=snapshot();
        }else r.steps.push('Full Map eligibility absent');
        site.defaultmapsettings.multiboxAmount=6;
        for(let i=3;i<=6;i++){
            A._lmMbPlain=i; A.mbAddPlayer();
            await wait(()=>site.spects.some(u=>u.player&&u.slotId===i&&u.active&&u.mapOffsetFixed&&token(u)),'P'+i+' spawn',15000);
        }
        await wait(()=>site.spects.some(u=>u.nativeWorld&&u._lmNativeState===5&&u._lmFeedOk()&&health().native?.contributes),'six native contributes');
        r.six=snapshot(); r.health=health();
        if(r.six.units.filter(u=>u.player&&(u.own??0)>0).length!==5||
            r.six.units.filter(u=>u.native).length!==1||r.health.covering!==0)throw Error('six ownership/coverage');
        A.mbSelectPlayer(1);
        await wait(()=>site.multiboxPlayerEnabled==null,'select P1'); r.focus1=site.multiboxPlayerEnabled;
        A.mbSelectPlayer(6);
        await wait(()=>site.multiboxPlayerEnabled===site.spects.find(u=>u.slotId===6)?.number,'select P6');
        r.focus6=site.multiboxPlayerEnabled;
        A.hideMenu();
        (document.activeElement as HTMLElement|null)?.blur();
        await input({id:'tab1',type:'key',key:'Tab',code:'Tab',keyCode:9});
        await wait(()=>site.multiboxPlayerEnabled==null,'trusted Tab P6 to P1'); r.focusTab=site.multiboxPlayerEnabled;
        if(mode==='base'){
            const times:number[]=[];
            let last=await raf();
            const end=performance.now()+2000;
            while(performance.now()<end){const t=await raf(); times.push(t-last); last=t;}
            times.sort((a,b)=>a-b);
            r.frames={count:times.length,p50:times[Math.floor(times.length*.5)],
                p95:times[Math.floor(times.length*.95)],p99:times[Math.floor(times.length*.99)],heapMB:heapMB()};
            r.afterFrames=health();
            A.mbDisable();
            await wait(()=>site.spects.filter(u=>u.player).length===0&&LM.play&&site.spects.some(u=>u.nativeWorld&&u._lmFeedOk()),'disable multibox preserves native');
            A._lmMbPlain=2; A.mbEnable();
            await wait(()=>site.spects.some(u=>u.player&&u.active&&u._lmFeedOk()),'re-enable multibox alongside native');
            LM._lmSpecSetMode('off');
            await wait(()=>!site.spects.some(u=>!u.player)&&site.spects.filter(u=>u.player&&u.active).length===1,'disable full preserves players');
            A.mbDisable();
            await wait(()=>!site.spects.some(u=>u.player)&&LM.play,'disable multibox preserves P1');
        } else if(mode==='dense'||mode==='motion'){
            const motion=mode==='motion';
            const dr=required(site.drawRender,'renderer unavailable');
            if(typeof dr.renderFrame!=='function')throw Error('renderer unavailable');
            const check=(obs:Cell[],draw:Cell[])=>{
                const unique=new Set(obs.map(c=>c._lmRawId));
                const ids=draw.map(c=>c._lmRawId),seen=new Set(ids);
                const missing=[...unique].filter(id=>!seen.has(id));
                const extra=[...seen].filter(id=>!unique.has(id));
                // Diagnostic detail remains present only in the motion report.
                const duplicateIds=()=>[...new Set(ids.filter((id,i)=>ids.indexOf(id)!==i))].slice(0,12)
                    .map(id=>({id,copies:draw.filter(c=>c._lmRawId===id).map(c=>({
                        src:c.spectator||0,x:c.targetX,y:c.targetY,size:c.targetSize,
                        twin:c._lmMbTwin?._lmRawId,update:c.updateTime
                    }))}));
                return {obs:obs.length,unique:unique.size,drawn:ids.length,duplicate:ids.length-seen.size,
                    missing:missing.length,extra:extra.length,missingIds:missing.slice(0,12),
                    ...(motion?{duplicateIds:ids.length===seen.size?[]:duplicateIds()}: {})};
            };
            const audit=()=>{
                const world=token(LM);
                const sources=new Map<number,Main|Unit>([[0,LM],...site.spects.map(u=>[u.number,u] as [number,Unit])]);
                const now=Date.now();
                const valid=(c:Cell):boolean=>{
                    const src=c.spectator>0?c.spectator:0,u=sources.get(src);
                    if(!u||c.removed||token(u)!==world||!Number.isInteger(c._lmRawId)||c._lmRawId<=0)return false;
                    if(src===0)return c._lmGen===(LM._connectSeq||0);
                    const unit=u as Unit; // nonzero map entries come exclusively from spects
                    return c._lmGen===unit.connectionGeneration&&site.lmSrcContributes(unit,now);
                };
                const food=[...(LM.food||[]),...(LM.foodMulti||[])].filter(valid);
                const cells=(LM.cells||[]).filter(c=>c&&!c.isFood&&valid(c));
                const drawFood=(site.lmFoodDrawList()||[]).filter(c=>!c.removed);
                const drawCells=cells.filter(c=>!c.invisible);
                return {food:check(food,drawFood),cells:check(cells,drawCells),native:health(),
                    allSources:[...sources.values()].map(u=>({src:u.number||0,
                        feed:u===LM||site.lmSrcContributes(u as Unit,now),
                        worldAge:now-(u===LM?LM._lmLastWorldUpdate:(u as Unit)._lmWorldStamp())})),
                    canvas:dr.canvasWidth+'x'+dr.canvasHeight,scale:dr.scale,pixi:!!dr._lmPixi,stats:site.lmFoodStats()};
            };
            const dist=(xs:number[])=>{
                const a=xs.slice().sort((x,y)=>x-y);
                return {n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],
                    p99:a[Math.floor(a.length*.99)],mean:a.reduce((x,y)=>x+y,0)/Math.max(1,a.length)};
            };
            const positions=()=>new Map(LM.cells.filter(c=>c&&!c.removed&&!c.invisible&&!c.isFood&&Number.isInteger(c._lmRawId))
                .map(c=>[c._lmRawId,[c.targetX,c.targetY] as [number,number]] as const));
            type Audit = ReturnType<typeof audit>;
            type Distribution = ReturnType<typeof dist>;
            type Phase = 'native-on-A'|'native-off'|'native-on-B';
            interface Measurement {
                label:Phase; render:Distribution; present:Distribution; raf:Distribution;
                heap0:number; heap1:number; before:Audit; after:Audit;
                moved?:number; frameAudits?:Audit[]; hide?:Distribution; foodStage?:Distribution;
            }
            const measurements:Measurement[]=[]; r.measurements=measurements;
            if(motion)await wait(()=>audit().cells.unique>=300,'moving nonfood fixture populated',15000);
            async function sample(label:Phase):Promise<void>{
                console.debug('[lm-probe]',label); await sleep(1500);
                const before=audit(),startPos=motion?positions():null;
                const rt:number[]=[],px:number[]=[],iv:number[]=[],hide:number[]=[],food:number[]=[];
                const render=dr.renderFrame,present=dr._lmPixiPresent;
                const oldHide=site.lmMbFrameHide,oldFood=site.lmFoodDrawList;
                const frameAudits:Audit[]=[];let lastAudit=0;
                let heap0=NaN;
                // Install and restore wrappers within the same protected scope, including first RAF.
                try{
                    dr.renderFrame=function(this:unknown,...args:unknown[]):unknown{
                        const t=performance.now();
                        try{return render.apply(this,args);}
                        finally{
                            rt.push(performance.now()-t);
                            if(motion&&performance.now()-lastAudit>250){
                                lastAudit=performance.now();frameAudits.push(audit());
                            }
                        }
                    };
                    if(typeof present==='function')dr._lmPixiPresent=function(this:unknown,...args:unknown[]):unknown{
                        const t=performance.now();try{return present.apply(this,args);}finally{px.push(performance.now()-t);}
                    };
                    if(motion&&typeof oldHide==='function')site.lmMbFrameHide=function(this:unknown,...args:unknown[]):unknown{
                        const t=performance.now();try{return oldHide.apply(this,args);}finally{hide.push(performance.now()-t);}
                    };
                    if(motion&&typeof oldFood==='function')site.lmFoodDrawList=function(this:unknown,...args:unknown[]):Cell[]|null|undefined{
                        const t=performance.now();try{return oldFood.apply(this,args);}finally{food.push(performance.now()-t);}
                    };
                    heap0=heapMB();
                    let last=await raf();const end=performance.now()+5000;
                    while(performance.now()<end){const t=await raf();iv.push(t-last);last=t;}
                }finally{
                    dr.renderFrame=render;
                    if(typeof present==='function')dr._lmPixiPresent=present;
                    if(motion&&typeof oldHide==='function')site.lmMbFrameHide=oldHide;
                    if(motion&&typeof oldFood==='function')site.lmFoodDrawList=oldFood;
                }
                let moved=0;
                if(startPos){
                    const endPos=positions();
                    moved=[...startPos].filter(([id,a])=>{
                        const b=endPos.get(id);return b&&Math.hypot(a[0]-b[0],a[1]-b[1])>5;
                    }).length;
                }
                measurements.push({label,...(motion?{moved,frameAudits,hide:dist(hide),foodStage:dist(food)}:{}),
                    render:dist(rt),present:dist(px),raf:dist(iv),heap0,heap1:heapMB(),before,after:audit()});
            }
            await sample('native-on-A'); LM._lmSpecSetMode('off');
            await wait(()=>!site.spects.some(u=>u.nativeWorld)&&site.spects.filter(u=>u.player&&u.active).length===5,'six native off');
            await sample('native-off'); LM._lmSpecSetMode('full');
            await wait(()=>health().native?.status===5&&health().native?.contributes,'six native restored',15000);
            await sample('native-on-B');
            for(const m of measurements){
                const audits=motion?required(m.frameAudits,'missing frame audits'):[m.before,m.after];
                // Original motion loop could pass vacuously when it recorded no frame audits.
                if(motion&&audits.length===0)throw Error('no motion frame audits '+m.label);
                for(const x of audits){
                    for(const t of [x.food,x.cells])if(t.duplicate||t.missing||t.extra)
                        throw Error('identity mismatch '+m.label+' '+JSON.stringify(t));
                    if(!x.allSources.every(u=>u.feed))throw Error('noncontributing source '+m.label);
                    if(m.label!=='native-off'&&((motion&&x.cells.unique<300)||x.food.unique<3000||
                        x.native.native?.status!==5||!x.native.native?.contributes||x.native.covering!==0))
                        throw Error('native workload not valid '+m.label);
                }
                if(motion&&m.label!=='native-off'&&(m.moved??0)<150)throw Error('insufficient motion '+m.label+' '+m.moved);
                if(m.render.n<100||m.present.n<100)throw Error('renderer sample insufficient '+m.label);
            }
        } else {
            const check=(v:unknown,n:string):void=>{if(!v)throw Error(n);};
            site.defaultmapsettings.mbAutoRespawn=false;
            const dr=required(site.drawRender,'renderer unavailable');
            const p2=required(site.spects.find(u=>u.slotId===2),'P2 missing');
            const native=required(site.spects.find(u=>u.nativeWorld),'native missing'),sock=p2.socket;
            const cells=()=>LM.playerCells.filter(c=>!c.removed);
            const own2=()=>LM.playerCellsMulti.filter(c=>c.spectator===p2.number&&!c.removed);
            const mainId=required(cells()[0],'P1 cell missing')._lmRawId,preyId=required(own2()[0],'P2 cell missing')._lmRawId;
            const observations=()=>required(site.lmObsIds(native.number),'native observations missing');
            const ncell=(id:number)=>site.lmObsIds(native.number)?.get(id);
            const live=()=>native._lmFeedOk()&&LM.play&&site.spects.filter(u=>u.player&&u!==p2&&u.active).length===4;
            const snap=()=>({
                main:cells().map(c=>({id:c._lmRawId,x:c.targetX,y:c.targetY,size:c.targetSize})),
                p2:own2().map(c=>({id:c._lmRawId,x:c.targetX,y:c.targetY,size:c.targetSize})),
                focus:site.multiboxPlayerEnabled,cam:[dr.camX,dr.camY,LM.viewScale],
                cursor:[LM.cursorX,LM.cursorY],native:health(),p2state:p2._lmLifeState
            });
            const report:Record<string,unknown>={initial:snap()};r.combat=report;
            let seq=0;
            const combatInput=(q:Record<string,unknown>):Promise<unknown>=>input({...q,id:'combat'+(++seq)});
            async function aim(x:number,y:number):Promise<void>{
                const sx=Math.max(15,Math.min(innerWidth-15,LM.canvasWidth/2+(x-dr.camX)*LM.viewScale));
                const sy=Math.max(80,Math.min(innerHeight-15,LM.canvasHeight/2+(y-dr.camY)*LM.viewScale));
                await combatInput({type:'move',x:sx,y:sy});await sleep(70);
            }
            await wait(()=>(cells()[0]?.targetSize??0)>=190,'P1 fixture mass');
            const oldSize=cells()[0].targetSize,beforeIds=new Set(observations().keys());
            await aim(cells()[0].targetX,cells()[0].targetY-500);
            await combatInput({type:'key',key:'w',code:'KeyW',keyCode:87});
            await wait(()=>(cells()[0]?.targetSize??Infinity)<oldSize&&
                [...observations().values()].some(c=>c.isEjected&&!beforeIds.has(c._lmRawId)),'trusted W eject',5000);
            report.eject={before:oldSize,after:cells()[0].targetSize,
                ids:[...observations().values()].filter(c=>c.isEjected&&!beforeIds.has(c._lmRawId)).map(c=>c._lmRawId)};
            let prey=required(ncell(preyId),'prey observation');
            await aim(prey.targetX,prey.targetY);
            await combatInput({type:'key',key:' ',code:'Space',keyCode:32});
            await wait(()=>cells().length>=2&&cells().some(c=>c._lmRawId!==mainId&&ncell(c._lmRawId)),'trusted Space split',5000);
            report.split=snap();
            const deadline=Date.now()+20000;
            while(p2.active&&Date.now()<deadline){
                const observed=ncell(preyId);if(observed){prey=observed;await aim(prey.targetX,prey.targetY);}
                await sleep(100);
            }
            report.afterAttack=snap();
            await wait(()=>!p2.active&&own2().length===0&&!ncell(preyId),'combat death cleared ownership and native prey',5000);
            check(live(),'other players and native active');report.death=snap();
            await aim(cells()[0].targetX,cells()[0].targetY);A.mbSelectPlayer(2);
            await wait(()=>p2.active&&own2().some(c=>c._lmRawId!==preyId&&ncell(c._lmRawId))&&site.multiboxPlayerEnabled===p2.number,'roster respawn P2',15000);
            check(p2.socket===sock,'respawn changed socket');check(live(),'other players native survived respawn');
            report.respawn=snap();
            await wait(()=>(own2()[0]?.targetSize??0)>=30,'P2 respawn growth');
            const id=own2()[0]._lmRawId,origin={x:own2()[0].targetX,y:own2()[0].targetY};
            const target={x:origin.x,y:origin.y+500},mainIds=cells().map(c=>c._lmRawId).sort().join(',');
            const end=Date.now()+5000;
            while(Date.now()<end&&(own2()[0]?.targetY??Infinity)<origin.y+80){await aim(target.x,target.y);await sleep(100);}
            await wait(()=>(own2()[0]?.targetY??-Infinity)>=origin.y+80&&(ncell(id)?.targetY??-Infinity)>=origin.y+60,'focused P2 trusted mouse movement');
            check(cells().map(c=>c._lmRawId).sort().join(',')===mainIds,'P1 ownership changed');
            check(live()&&p2.socket===sock,'connection changed after P2 move');
            const observed=required(ncell(id),'P2 final native observation missing');
            report.secondaryMotion={id,origin,after:{x:own2()[0].targetX,y:own2()[0].targetY},
                native:{x:observed.targetX,y:observed.targetY}};
        }
        r.ok=true;
    } catch(e:unknown) {
        r.error=e instanceof Error?e.stack||String(e):String(e);
    }
    r.final=snapshot();
    return r;
})()
