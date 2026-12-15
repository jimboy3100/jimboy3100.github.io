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
    /* A translated template with its {name} placeholders replaced by the values of vars. */
    function format(template: string, vars: Record<string, string | number>): string {
        let out = template;
        for (const k of Object.keys(vars))
            out = out.split('{' + k + '}').join(String(vars[k]));
        return out;
    }
    /* A JSON object of an API answer, or null for anything else (arrays included). */
    function record(value: unknown): Record<string, unknown> | null {
        return value !== null && typeof value === 'object' && !Array.isArray(value)
            ? value as Record<string, unknown> : null;
    }
    function escape(value: unknown): string {
        // Match HTML text serialization without allocating a DOM element for each field.
        return value == null ? '' : String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/\u00a0/g, '&nbsp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    /* One spreadsheet-safe CSV cell of an aggregate export: quoted, quotes doubled, a text that a spreadsheet would
     * read as a formula (=, +, -, @ after optional white space) starts with an apostrophe; null is empty. */
    function csvCell(value: string | number | null): string {
        if(value===null)return '';
        let str=String(value);
        if(typeof value==='string'&&/^[\s]*[=+\-@]/.test(str))str="'"+str;
        return '"'+str.replace(/"/g,'""')+'"';
    }
    /* The IP popover of the live and history pages: a unix time as local date and time ('—' without one), a play
     * time in hours and minutes, one label / value row (the value is HTML already) and a country's flag. */
    function popoverTime(ts?: number): string { return ts ? new Date(ts * 1000).toLocaleString() : '—'; }
    function popoverDuration(secs?: number): string { secs = secs || 0; const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60); return h > 0 ? h + 'h ' + m + 'm' : m + 'm'; }
    function popoverRow(label: string, valueHtml: string): string { return '<div class="ip-pop-row"><span class="k">' + escape(label) + '</span><span class="v">' + valueHtml + '</span></div>'; }
    function popoverFlag(cc: string): string { return cc !== 'un' ? '<span class="flag-icon flag-icon-' + cc + '"></span>' : '🌐'; }
    /* The popover pop placed at the anchor a (page coordinates): below it, or above when it does not fit,
     * inside the viewport with an 8 px margin. */
    function placePopover(pop: HTMLElement, a: LmMonitorPopupAnchor): void {
        const w = pop.offsetWidth, ht = pop.offsetHeight, vw = document.documentElement.clientWidth;
        const left = Math.max(window.scrollX + 8, Math.min(a.left, window.scrollX + vw - w - 8));
        const below = a.bottom + 6, above = a.top - ht - 6;
        pop.style.left = left + 'px';
        const top = below + ht <= window.scrollY + window.innerHeight - 8 ? below : above;
        pop.style.top = Math.max(window.scrollY + 8, Math.min(top, window.scrollY + window.innerHeight - ht - 8)) + 'px';
    }
    /* The clan tag column of the live and history pages. Current clients send the tag itself (tagPlain) and its
     * hash (tag: "h:" + FNV-1a 32); a client without the plain tag (an older Legend Mod / Legend Express build
     * still in a browser cache) sends only the hash. Players with the same clan tag have the same hash, so the
     * plain tag is learned from every row that sent both and kept in this browser (lmMonTagHashes) for later
     * visits; a hash nobody sent with its tag stays shown as the hash, marked. Each page makes its store when it
     * loads (the saved tags are read then). */
    function createTags(): LmMonitorTags {
        const TAG_KEY = 'lmMonTagHashes';
        const tags: Record<string, string> = Object.create(null);
        try {
            const parsed = record(JSON.parse(localStorage.getItem(TAG_KEY) || '{}') as unknown);
            if (parsed) for (const [key, value] of Object.entries(parsed)) {
                if (/^h:[0-9a-f]{8}$/.test(key) && typeof value === 'string') tags[key] = value;
            }
        } catch (_) { }
        function learn(rows: readonly LmMonitorTagRow[]): void {
            let changed = false;
            (rows || []).forEach(function (p) {
                if (p && p.tagPlain && /^h:[0-9a-f]{8}$/.test(p.tag || '') && (!Object.prototype.hasOwnProperty.call(tags, p.tag) || tags[p.tag] !== p.tagPlain)) { tags[p.tag] = p.tagPlain; changed = true; }
            });
            if (changed) { try { localStorage.setItem(TAG_KEY, JSON.stringify(tags)); } catch (e) { } }
        }
        function text(p: LmMonitorTagRow): string {
            const learned = !p.tagPlain && p.tag && Object.prototype.hasOwnProperty.call(tags, p.tag) ? tags[p.tag] : '';
            return p.tagPlain || learned || p.tag || '';
        }
        function cell(p: LmMonitorTagRow): string {
            const learned = !p.tagPlain && p.tag && Object.prototype.hasOwnProperty.call(tags, p.tag) ? tags[p.tag] : '';
            const val = p.tagPlain || learned || p.tag || '';
            if (!val) return '';
            const title = p.tagPlain ? '' : learned ? ' title="This player\'s Legend Mod version sends only the hashed tag; the tag is known from another player with the same tag"' : ' title="Hashed tag: this player\'s Legend Mod version sends no plain tag, and no other player with this tag has been seen"';
            return '<span class="tag-badge"' + title + '>' + escape(val) + '</span>';
        }
        return Object.freeze({ learn, cell, text });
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
        if (!Number.isFinite(unix)) {
            return '—';
        }
        const diff = Math.max(0, Math.floor(Date.now() / 1000 - unix));
        if (kind === 'live' && diff < 5) return 'just now';
        if (diff < 60) return diff + 's ago';
        if (diff < 3600) return Math.floor(diff/60) + 'm ago';
        if (kind === 'live' || diff < 86400) return Math.floor(diff/3600) + 'h ago';
        return Math.floor(diff/86400) + 'd ago';
    }
    function formatTime(unix: number | null | undefined): string {
        if (!unix) return '—';
        const d = new Date(unix * 1000);
        if (!Number.isFinite(d.getTime())) {
            return '—';
        }
        return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})+' '+
            d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    }
    function formatDuration(secs: number | null | undefined): string {
        if (!secs || !Number.isFinite(secs) || secs <= 0) {
            return '0s';
        }
        secs = Math.floor(secs);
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
    interface PagerState {
        signature: string;
        onPageClick: (page: number) => void;
        first: Element | undefined;
        count: number;
    }
    const pagerStates = new WeakMap<HTMLElement, PagerState>();
    function renderPagination(containerId: string,totalItems: number,current: number,
        onPageClick: (page: number)=>void,kind: LmMonitorPageKind): void {
        const container=required(containerId);
        const totalPages=Math.ceil(totalItems/PAGE_SIZE);
        if (totalPages <= 1) {
            pagerStates.delete(container);
            if (container.children.length || container.innerHTML) {
                container.innerHTML = '';
            }
            return;
        }
        const prefix = kind === 'live' ? 'site.monitor.' : 'site.monitor.history.';
        const prevLabel = '‹ ' + translate(prefix + 'prev', 'Prev');
        const nextLabel = translate(prefix + 'next', 'Next') + ' ›';
        const signature = JSON.stringify([totalItems, current, kind, prevLabel, nextLabel]);
        const previous = pagerStates.get(container);
        if (previous && previous.signature === signature && previous.first === container.children[0] && previous.count === container.children.length) {
            previous.onPageClick = onPageClick;
            return;
        }
        const state: PagerState = { signature, onPageClick, first: undefined, count: 0 };
        const fragment = document.createDocumentFragment();
        function button(label: string,page: number,disabled: boolean,active=false): HTMLButtonElement {
            const b=document.createElement('button');
            b.type = 'button';
            b.textContent=label;
            b.dataset['page']=String(page);
            b.disabled=disabled;
            if (active) {
                b.className = 'active';
                b.setAttribute('aria-current', 'page');
            }
            b.addEventListener('click', () => {
                if (pagerStates.get(container) === state && state.first === container.children[0] &&
                    state.count === container.children.length && !b.disabled && page >= 0 && page < totalPages) {
                    state.onPageClick(page);
                }
            });
            return b;
        }
        function info(label: string): HTMLSpanElement {
            const span=document.createElement('span');
            span.className='page-info';
            span.textContent=label;
            return span;
        }
        fragment.appendChild(button(prevLabel, current - 1, current === 0));
        for(const p of pages(totalPages,current)) {
            if(p===-1) fragment.appendChild(info('…'));
            else fragment.appendChild(button(String(p+1),p,false,p===current));
        }
        fragment.appendChild(button(nextLabel, current + 1, current === totalPages - 1));
        const from=current*PAGE_SIZE+1;
        const to=Math.min((current+1)*PAGE_SIZE,totalItems);
        fragment.appendChild(info(from+'–'+to+' of '+totalItems));
        const focused = document.activeElement;
        const focusPage = focused?.parentElement === container ? (focused as HTMLButtonElement).dataset['page'] : undefined;
        const focusLabel = focused?.textContent;
        container.replaceChildren(fragment);
        state.first = container.children[0];
        state.count = container.children.length;
        pagerStates.set(container, state);
        if (focusPage !== undefined) {
            const next = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(b => b.dataset['page'] === focusPage && b.textContent === focusLabel);
            const fallback = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(b => b.className === 'active');
            (next && !next.disabled ? next : fallback)?.focus({ preventScroll: true });
        }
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
        const defaultTimeoutMs=typeof options.requestTimeoutMs==='number'&&
            Number.isFinite(options.requestTimeoutMs)&&options.requestTimeoutMs>0
            ?options.requestTimeoutMs:12000;
        const overlay=required('login-overlay');
        const content=required('main-content');
        const error=required('login-error');
        const user=input('login-user');
        const pass=input('login-pass');
        const submit=required('login-btn');
        let bound=false;
        // Local generation counters (never a key or token): loginAttempt drops the answer
        // of a superseded login; sessionEpoch lets only a rejection for the current session
        // invalidate it, so a stale 401 cannot log out a newer validated login.
        // Note: localStorage lacks cross-process compare-and-swap, so we also verify in-memory
        // that shared storage was not already replaced before removing it, and reconcile via
        // window storage events.
        let loginAttempt=0;
        let sessionEpoch=0;
        let sessionAuthorized=false;
        // In-memory session fallback used only for the lifetime of this document when storage
        // access is denied or over quota; never logged or persisted in URLs/globals.
        let memoryKey='';
        let memoryOnly=false;
        interface BudgetState {
            controller: AbortController | null;
            deadlineAt: number;
            timedOut: boolean;
            cancelled: boolean;
        }
        const responseBudgets=new WeakMap<Response,BudgetState>();
        try {localStorage.removeItem('lm_monitor_auth');}catch(_){}
        function tryReadStorage(): { ok: boolean; value: string } {
            try{return {ok:true,value:localStorage.getItem(AUTH_KEY)||''};}
            catch(_){return {ok:false,value:''};}
        }
        function tryWriteStorage(value: string): boolean {
            try{
                localStorage.setItem(AUTH_KEY,value);
                return tryReadStorage().value===value;
            }catch(_){return false;}
        }
        function tryRemoveStorage(): void {
            try{localStorage.removeItem(AUTH_KEY);}catch(_){}
        }
        function monitorKey(): string {
            if(memoryOnly) return memoryKey;
            const stored=tryReadStorage();
            if(stored.ok){
                if(!stored.value) memoryKey='';
                return stored.value;
            }
            return memoryKey;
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
            if(monitorKey()){sessionAuthorized=true;showContent();return true;}
            sessionAuthorized=false;
            if(options.kind==='live') {
                overlay.style.display='flex';content.style.display='none';
            }
            return false;
        }
        function isAuthorized(): boolean {
            return sessionAuthorized&&!!monitorKey();
        }
        function timeoutError(): Error {
            const err=Error('Request timed out');
            err.name='TimeoutError';
            return err;
        }
        function cancelError(): Error {
            const err=Error('Request cancelled');
            err.name='AbortError';
            return err;
        }
        function resolveTimeoutMs(reqOptions?: LmMonitorRequestOptions): number {
            const custom=reqOptions?.timeoutMs;
            return typeof custom==='number'&&Number.isFinite(custom)&&custom>0?custom:defaultTimeoutMs;
        }
        function withDeadline<T>(
            work: (budget: BudgetState) => Promise<T>,
            budget: BudgetState,
            externalSignal?: AbortSignal
        ): Promise<T> {
            if(externalSignal?.aborted||budget.cancelled) {
                budget.cancelled = true;
                budget.controller?.abort();
                return Promise.reject(cancelError());
            }
            const remaining=budget.deadlineAt-Date.now();
            if(remaining<=0) {
                budget.timedOut=true;
                if(budget.controller) try{budget.controller.abort();}catch(_){}
                return Promise.reject(timeoutError());
            }
            let timer: ReturnType<typeof setTimeout> | null=null;
            let onAbort: (() => void) | null=null;
            const deadlinePromise=new Promise<never>((_resolve,reject) => {
                timer=setTimeout(() => {
                    budget.timedOut=true;
                    if(budget.controller) try{budget.controller.abort();}catch(_){}
                    reject(timeoutError());
                },remaining);
                if(externalSignal&&typeof externalSignal.addEventListener==='function') {
                    onAbort=() => {
                        budget.cancelled=true;
                        if(budget.controller) try{budget.controller.abort();}catch(_){}
                        reject(cancelError());
                    };
                    externalSignal.addEventListener('abort',onAbort,{once:true});
                }
            });
            let pending: Promise<T>;
            try {
                pending = work(budget);
            }
            catch (error) {
                pending = Promise.reject(error);
            }
            return Promise.race([pending, deadlinePromise]).finally(() => {
                if(timer!==null) try{clearTimeout(timer);}catch(_){}
                if(externalSignal&&onAbort&&typeof externalSignal.removeEventListener==='function') {
                    try{externalSignal.removeEventListener('abort',onAbort);}catch(_){}
                }
            });
        }
        function createBudget(reqOptions?: LmMonitorRequestOptions): BudgetState {
            const controller=typeof AbortController==='function'?new AbortController():null;
            return {
                controller,
                deadlineAt:Date.now()+resolveTimeoutMs(reqOptions),
                timedOut:false,
                cancelled:false
            };
        }
        function requestWithBudget(url: string,key: string,budget: BudgetState,reqOptions?: LmMonitorRequestOptions): Promise<Response> {
            const destination=new URL(url,origin);
            if(destination.origin!==origin||destination.username||destination.password)
                return Promise.reject(Error('Monitor: refused credential destination'));
            return withDeadline(() => {
                const init: RequestInit={
                    headers:{'x-monitor-key':key},
                    redirect:'error'
                };
                // A JSON body to POST (the Bugs view's admin actions, #254): same key, same fixed origin.
                if(typeof reqOptions?.post==='string'){
                    init.method='POST';
                    init.body=reqOptions.post;
                    init.headers={'x-monitor-key':key,'content-type':'application/json'};
                }
                if(budget.controller) init.signal=budget.controller.signal;
                return fetcher(destination.href,init).catch(err => {
                    if(budget.timedOut) throw timeoutError();
                    if(budget.cancelled) throw cancelError();
                    throw err;
                });
            },budget,reqOptions?.signal);
        }
        function request(url: string,key: string,reqOptions?: LmMonitorRequestOptions): Promise<Response> {
            return requestWithBudget(url,key,createBudget(reqOptions),reqOptions);
        }
        function apiFetch(url: string,reqOptions?: LmMonitorRequestOptions): Promise<Response> {
            const key=monitorKey();
            const epoch=sessionEpoch;
            const wasMemoryOnly=memoryOnly;
            const budget=createBudget(reqOptions);
            return requestWithBudget(url,key,budget,reqOptions).then(r => {
                if(r.status===401) {
                    // Ignore a stale rejection from a superseded local session.
                    if(epoch===sessionEpoch) {
                        const cur=wasMemoryOnly?{ok:false,value:''}:tryReadStorage();
                        const replacedElsewhere=cur.ok&&cur.value!==''&&key!==''&&cur.value!==key;
                        ++sessionEpoch;
                        ++loginAttempt;
                        sessionAuthorized=false;
                        memoryKey='';
                        memoryOnly=false;
                        if(!wasMemoryOnly&&!replacedElsewhere) tryRemoveStorage();
                        showLogin();
                        options.onUnauthorized?.();
                    }
                    throw Error('unauthorized');
                }
                responseBudgets.set(r,budget);
                return r;
            });
        }
        function readJson(response: Response,reqOptions?: LmMonitorRequestOptions): Promise<unknown> {
            const attached=responseBudgets.get(response);
            const budget=attached&&typeof reqOptions?.timeoutMs!=='number'
                ?attached:createBudget(reqOptions);
            return withDeadline(() => response.json(),budget,reqOptions?.signal).catch(err => {
                if(budget.timedOut) throw timeoutError();
                if(budget.cancelled) throw cancelError();
                throw err;
            });
        }
        function apiJson(url: string,reqOptions?: LmMonitorRequestOptions): Promise<unknown> {
            let destination: URL;
            try {
                destination=new URL(url,origin);
                if(destination.origin!==origin||destination.username||destination.password)
                    return Promise.reject(Error('Monitor: refused credential destination'));
            }catch(err){
                return Promise.reject(err);
            }
            const budget=createBudget(reqOptions);
            const key=monitorKey();
            const epoch=sessionEpoch;
            const wasMemoryOnly=memoryOnly;
            return withDeadline(async b => {
                const init: RequestInit={
                    headers:{'x-monitor-key':key},
                    redirect:'error'
                };
                if(b.controller) init.signal=b.controller.signal;
                const r=await fetcher(destination.href,init).catch(err => {
                    if(b.timedOut) throw timeoutError();
                    if(b.cancelled) throw cancelError();
                    throw err;
                });
                if(r.status===401) {
                    if(epoch===sessionEpoch) {
                        const cur=wasMemoryOnly?{ok:false,value:''}:tryReadStorage();
                        const replacedElsewhere=cur.ok&&cur.value!==''&&key!==''&&cur.value!==key;
                        ++sessionEpoch;
                        ++loginAttempt;
                        sessionAuthorized=false;
                        memoryKey='';
                        memoryOnly=false;
                        if(!wasMemoryOnly&&!replacedElsewhere) tryRemoveStorage();
                        showLogin();
                        options.onUnauthorized?.();
                    }
                    throw Error('unauthorized');
                }
                if(!r.ok) throw Error('Monitor request failed ('+r.status+')');
                return r.json();
            },budget,reqOptions?.signal);
        }
        function doLogin(): void {
            const attempt=++loginAttempt;
            const p=pass.value.trim();
            if(user.value.trim()!==options.expectedUsername) {
                error.style.display='block';
                pass.value='';
                return;
            }
            request(validation.href,p).then(r => {
                if(!r.ok) throw Error('bad key');
                if(attempt!==loginAttempt) return;
                ++sessionEpoch;
                sessionAuthorized=true;
                memoryKey=p;
                memoryOnly=!tryWriteStorage(p);
                error.style.display='none';
                showContent();
                options.onAuthorized();
            }).catch(() => {
                if(attempt!==loginAttempt) return;
                error.style.display='block';
                if(options.kind==='live') pass.value='';
            });
        }
        function onStorageEvent(ev: StorageEvent): void {
            if(ev&&ev.storageArea&&typeof localStorage!=='undefined'&&ev.storageArea!==localStorage) return;
            if(!ev||(ev.key!==null&&ev.key!==AUTH_KEY)) return;
            ++sessionEpoch;
            ++loginAttempt;
            sessionAuthorized=false;
            memoryKey='';
            memoryOnly=false;
            // Require current-session validation before rendering new protected data.
            showLogin();
            options.onUnauthorized?.();
        }
        function bind(): void {
            if(bound) return;
            bound=true;
            submit.addEventListener('click',doLogin);
            pass.addEventListener('keydown',e => {if(e.key==='Enter') doLogin();});
            user.addEventListener('keydown',e => {if(e.key==='Enter') pass.focus();});
            if(typeof window.addEventListener==='function') {
                window.addEventListener('storage',onStorageEvent);
            }
        }
        return Object.freeze({monitorKey,checkAuth,isAuthorized,showLogin,apiFetch,readJson,apiJson,doLogin,bind});
    }
    window.LMMonitorCommon=Object.freeze({
        createGate,translate,format,record,escape,csvCell,popoverTime,popoverDuration,popoverRow,popoverFlag,placePopover,createTags,countryCode,parseServer,timeAgo,formatTime,
        formatDuration,toLocalISOString,pages,renderPagination
    });
})();
