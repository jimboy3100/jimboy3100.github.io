/* Shared typed monitor authentication and public-page formatting.
 * No collection, identity enrichment, persistence of monitoring results,
 * new API endpoints or WebSocket protocol. Keep existing server-side enforcement.
 * Existing LMMonitorView retains presentation/ARIA ownership. */
(function (): void {
    'use strict';
    const AUTH_KEY = 'lm_monitor_key';
    const PAGE_SIZE = 50;
    function required(id: string): HTMLElement {
        const node = document.getElementById(id);
        if (!node) throw Error('Monitor: missing #' + id);
        return node;
    }
    function input(id: string): HTMLInputElement {
        const node = required(id);
        if (!(node instanceof HTMLInputElement))
            throw Error('Monitor: invalid input #' + id);
        return node;
    }
    function translate(key: string, english: string): string {
        const s = window.lmT ? window.lmT(key) : '';
        return s && s !== key ? s : english;
    }
    function escape(value: unknown): string {
        const d = document.createElement('div');
        // DOM textContent semantics: null and undefined both render as empty text.
        d.textContent = value == null ? null : String(value);
        return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function countryCode(value: unknown): string {
        const v = String(value || 'un').toLowerCase();
        return /^[a-z]{2}$/.test(v) ? v : 'un';
    }
    /* The short host of a server address that is not agar.io ("wss://host:443/path" -> "host"), else "". */
    function privateServerHost(address: string): string {
        const host = (address.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
            .split(/[/?#]/)[0] || '').replace(/:(443|80)$/, '');
        if (host.indexOf('.') < 0 || /(^|\.)agar\.io(:\d+)?$/.test(host)) return '';
        return host;
    }
    function parseServer(raw: string | null | undefined): LmMonitorServerParts {
        if (!raw || raw.length < 5)
            return {id:'',host:'',region:'',mode:'',display:''};
        try {
            const host = raw.split('&')[0] || '';
            const arena = raw.match(/live-arena-([^.]+)/)?.[1] || '';
            const mode = raw.match(/[&?]m=:?([^&]+)/)?.[1] || '';
            /* A private server (Legend Mod for Delta reports its full address, e.g.
               wss://arctida.ws.imsolo.pro&?r=...&?m=:ffa): its short host is the server and its
               region "Private", as Legend Mod's own private-server rows show. */
            const privateHost = arena ? '' : privateServerHost(host);
            const id = arena || privateHost;
            const region = privateHost ? 'Private' : raw.match(/[&?]r=([^&]+)/)?.[1] || '';
            return {id,host,region,mode,display:raw};
        } catch (_) {
            return {id:'',host:'',region:'',mode:'',display:raw};
        }
    }
    function timeAgo(unix: number, kind: LmMonitorPageKind): string {
        const diff = Math.floor(Date.now()/1000)-unix;
        if (kind === 'live' && diff < 5) return 'just now';
        if (diff < 60) return diff + 's ago';
        if (diff < 3600) return Math.floor(diff/60) + 'm ago';
        if (kind === 'live' || diff < 86400) return Math.floor(diff/3600) + 'h ago';
        return Math.floor(diff/86400) + 'd ago';
    }
    function formatTime(unix: number | null | undefined): string {
        if (!unix) return '—';
        const d = new Date(unix*1000);
        return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})+' '+
            d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    }
    function formatDuration(secs: number | null | undefined): string {
        if (!secs || secs <= 0) return '0s';
        const h = Math.floor(secs/3600);
        const m = Math.floor((secs%3600)/60);
        const s = secs%60;
        if (h>0) return h+'h '+m+'m';
        if (m>0) return m+'m '+s+'s';
        return s+'s';
    }
    function toLocalISOString(d: Date): string {
        const pad = (n: number): string => String(n).padStart(2,'0');
        return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+
            'T'+pad(d.getHours())+':'+pad(d.getMinutes());
    }
    function pages(totalPages: number,current: number): number[] {
        const result: number[] = [];
        if (totalPages<=7) {
            for(let i=0;i<totalPages;i++) result.push(i);
        } else {
            result.push(0);
            let start=Math.max(1,current-2);
            let end=Math.min(totalPages-2,current+2);
            if(current<=3) end=Math.min(5,totalPages-2);
            if(current>=totalPages-4) start=Math.max(1,totalPages-6);
            if(start>1) result.push(-1);
            for(let i=start;i<=end;i++) result.push(i);
            if(end<totalPages-2) result.push(-1);
            result.push(totalPages-1);
        }
        return result;
    }
    function renderPagination(containerId: string,totalItems: number,current: number,
        onPageClick: (page: number)=>void,kind: LmMonitorPageKind): void {
        const container=required(containerId);
        const totalPages=Math.ceil(totalItems/PAGE_SIZE);
        if(totalPages<=1){container.innerHTML='';return;}
        const prefix=kind==='live'?'site.monitor.':'site.monitor.history.';
        const fragment=document.createDocumentFragment();
        function button(label: string,page: number,disabled: boolean,active=false): HTMLButtonElement {
            const b=document.createElement('button');
            // Preserve implicit submit semantics; current markup has no containing form.
            b.textContent=label;
            b.dataset.page=String(page);
            b.disabled=disabled;
            if(active) b.className='active';
            b.addEventListener('click',()=>{
                if(page>=0&&page<totalPages) onPageClick(page);
            });
            return b;
        }
        function info(label: string): HTMLSpanElement {
            const span=document.createElement('span');
            span.className='page-info';
            span.textContent=label;
            return span;
        }
        fragment.appendChild(button('‹ '+translate(prefix+'prev','Prev'),current-1,current===0));
        for(const p of pages(totalPages,current)) {
            if(p===-1) fragment.appendChild(info('…'));
            else fragment.appendChild(button(String(p+1),p,false,p===current));
        }
        fragment.appendChild(button(translate(prefix+'next','Next')+' ›',current+1,current===totalPages-1));
        const from=current*PAGE_SIZE+1;
        const to=Math.min((current+1)*PAGE_SIZE,totalItems);
        fragment.appendChild(info(from+'–'+to+' of '+totalItems));
        container.replaceChildren(fragment);
    }
    function createGate(options: LmMonitorGateOptions): LmMonitorGate {
        // Credential destination is fixed to the already deployed API origin.
        // Do not widen this to arbitrary third-party requests.
        const origin='https://api.legendmod.ml';
        const validation=new URL(options.validationUrl);
        const expectedPath=options.kind==='live'?'/stats':'/history/stats';
        if(validation.origin!==origin||validation.pathname!==expectedPath||
            validation.search||validation.hash||validation.username||validation.password)
            throw Error('Monitor: unexpected validation destination');
        const fetcher=options.fetcher||window.fetch.bind(window);
        const overlay=required('login-overlay');
        const content=required('main-content');
        const error=required('login-error');
        const user=input('login-user');
        const pass=input('login-pass');
        const submit=required('login-btn');
        let bound=false;
        // Local generation counters (never a key or token): loginAttempt drops the answer
        // of a superseded login; sessionEpoch lets only a 401 for the current session
        // invalidate it, so a stale rejection cannot log out a newer validated login.
        let loginAttempt=0;
        let sessionEpoch=0;
        try {localStorage.removeItem('lm_monitor_auth');}catch(_){}
        function monitorKey(): string {
            try{return localStorage.getItem(AUTH_KEY)||'';}catch(_){return '';}
        }
        function showLogin(): void {
            if(options.kind==='live') {
                const activity=document.getElementById('lm-monitor-activity');
                if(activity) activity.hidden=true;
            }
            overlay.style.display='flex';
            content.style.display='none';
        }
        function showContent(): void {
            overlay.style.display='none';
            content.style.display='';
        }
        function checkAuth(): boolean {
            // This is a UI gate, NOT proof of server authorization.
            if(monitorKey()){showContent();return true;}
            if(options.kind==='live') {
                overlay.style.display='flex';content.style.display='none';
            }
            return false;
        }
        function request(url: string,key: string): Promise<Response> {
            const destination=new URL(url,origin);
            if(destination.origin!==origin||destination.username||destination.password)
                return Promise.reject(Error('Monitor: refused credential destination'));
            return fetcher(destination.href,{
                headers:{'x-monitor-key':key},
                redirect:'error'
            });
        }
        function apiFetch(url: string): Promise<Response> {
            const key=monitorKey();
            const epoch=sessionEpoch;
            return request(url,key).then(r=>{
                if(r.status===401){
                    // Ignore a stale rejection from a superseded session.
                    if(epoch===sessionEpoch){
                        ++sessionEpoch;
                        ++loginAttempt;
                        try{localStorage.removeItem(AUTH_KEY);}catch(_){}
                        showLogin();
                        options.onUnauthorized?.();
                    }
                    throw Error('unauthorized');
                }
                return r;
            });
        }
        function doLogin(): void {
            const attempt=++loginAttempt;
            const p=pass.value.trim();
            if(user.value.trim()!==options.expectedUsername){
                error.style.display='block';
                pass.value='';
                return;
            }
            request(validation.href,p).then(r=>{
                if(!r.ok) throw Error('bad key');
                if(attempt!==loginAttempt) return;
                ++sessionEpoch;
                try{localStorage.setItem(AUTH_KEY,p);}catch(_){}
                error.style.display='none';
                showContent();
                options.onAuthorized();
            }).catch(()=>{
                if(attempt!==loginAttempt) return;
                error.style.display='block';
                if(options.kind==='live') pass.value='';
            });
        }
        function bind(): void {
            if(bound)return;
            bound=true;
            submit.addEventListener('click',doLogin);
            pass.addEventListener('keydown',e=>{if(e.key==='Enter')doLogin();});
            user.addEventListener('keydown',e=>{if(e.key==='Enter')pass.focus();});
        }
        return Object.freeze({monitorKey,checkAuth,showLogin,apiFetch,doLogin,bind});
    }
    window.LMMonitorCommon=Object.freeze({
        createGate,translate,escape,countryCode,parseServer,timeAgo,formatTime,
        formatDuration,toLocalISOString,pages,renderPagination
    });
})();
