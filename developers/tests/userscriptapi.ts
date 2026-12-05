/* Userscript API contract at run time: the public userscripts of ExampleScripts/ (libLM.user.js,
 * LmAddonForDelta.user.js, LMtoAgartool.user.js and the LMtoAgartool.js it injects) run in a vm against a
 * stub page whose Legend Mod globals are the public names of developers/tests/fixtures/public-api.json
 * (public minus addonGlobals, which an addon creates for itself; an object with a members entry has those
 * members only), with a stub browser and the page libraries (jQuery, the agar.io Facebook SDK) and a fake
 * clock. The global object's prototype is a recording proxy, so every read of a window name that neither
 * the stub nor public-api.json provides is seen, also through window[...] and a bare name. It fails when a
 * script reads a name that is in none of them and that is not one of its own globals (created by the script,
 * also read first in the X = X || {} idiom) or one of its host names (the userscript manager's, the Delta
 * mod's that the Delta addon reads behind a check), when a script throws, and when an own or host name of
 * the lists below is no longer read or created (keep the lists exact). Then every Legend Mod name a script
 * was seen to read is taken from the stub in turn: the run must report it, so that removing that name from
 * public-api.json is caught.
 * node developers/tests/userscriptapi.js [--api FILE] [--verbose]
 *   --api FILE  check against FILE (a copy of public-api.json) instead of the fixture */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');

const root = path.join(__dirname, '..', '..');
const argv = process.argv.slice(2);
const apiAt = argv.indexOf('--api');
const API_FILE = apiAt !== -1 && argv[apiAt + 1] ? path.resolve(argv[apiAt + 1]!) : path.join(__dirname, 'fixtures', 'public-api.json');
const VERBOSE = argv.includes('--verbose');
interface PublicApi { public?: Record<string, string[]>; addonGlobals?: Record<string, string[]>; members?: Record<string, string[]> }
const api = JSON.parse(fs.readFileSync(API_FILE, 'utf8')) as PublicApi;
const MEMBERS = api.members || {};
const ADDON_GLOBALS = api.addonGlobals || {};
const LM_NAMES = Object.keys(api.public || {}).filter((n) => !ADDON_GLOBALS[n]).sort();

let fail = 0;
const check = (name: string, ok: boolean, more?: string): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !more ? '' : '\n       ' + more));
    if (!ok) fail++;
};

/* the names a userscript may read that Legend Mod does not provide */
const MANAGER: Record<string, string> = {
    unsafeWindow: 'the userscript manager (absent with @grant none)',
    GM_info: 'the userscript manager', GM_xmlhttpRequest: 'the userscript manager'
};
interface Spec {
    file: string;
    /* the page the userscript @match-es */
    url: string;
    /* the globals the script creates for itself and reads before (X = X || {}, typeof X checks) */
    own: string[];
    /* names (or object.member) of another host the script reads behind a check: name -> whose */
    host: Record<string, string>;
    /* after loading and the timers: drive the script's own entry points */
    exercise?: (page: Page) => void;
    /* the local files the page must have loaded (script elements the script adds) */
    loads?: string[];
    /* selectors the host page answers with an element (besides #id of the elements it has) */
    selectors?: string[];
}

/* ---- the stub page ---- */
interface Timer { id: number; at: number; every: number; fn: () => void }
interface StubSocket { url: string; readyState: number; sent: number; onopen: (() => void) | null; onmessage: ((e: unknown) => void) | null; onclose: (() => void) | null }
const LOCAL_ORIGINS = ['https://jimboy3100.github.io/', 'https://www.legendmod.ml/', 'https://legendmod.ml/'];
const PAGE_IDS = ['overlays', 'chat-box', 'top5-hud', 'menuBg', 'menuPanelColor', 'nick', 'tag', 'server-token', 'gamemode'];

class Page {
    ctx: vm.Context;
    win: Record<string, unknown>;
    /* reads of absent names ('name' or 'object.member'), with the objects their member must appear on */
    absent = new Map<string, Record<PropertyKey, unknown> | null>();
    used = new Set<string>();
    errors: string[] = [];
    /* the errors of the handlers the page drives (stub events, so informational) */
    driven: string[] = [];
    handlers: Array<{ fn: (...a: unknown[]) => unknown; self: unknown; args: unknown[] | null; fired: boolean }> = [];
    loaded: string[] = [];
    external: string[] = [];
    sockets: StubSocket[] = [];
    log: string[] = [];
    preset: Set<string>;
    now = 0;
    nextId = 1;
    timers = new Map<number, Timer>();
    ids = new Map<string, StubEl>();
    elements: StubEl[] = [];
    selectors = new Map<string, StubEl>();

    constructor(spec: Spec, omit: string | null) {
        const page = this;
        const sandbox: Record<string, unknown> = {};
        this.ctx = vm.createContext(sandbox);
        this.win = vm.runInContext('globalThis', this.ctx) as Record<string, unknown>;
        const proto = vm.runInContext('Object.getPrototypeOf(globalThis)', this.ctx) as object;
        const recorder = new Proxy(Object.create(null) as object, {
            get(_t, k, receiver): unknown {
                if (typeof k !== 'string' || Reflect.has(proto, k)) return Reflect.get(proto, k, receiver);
                page.absent.set(k, null);
                return undefined;
            },
            has(_t, k): boolean {
                if (typeof k !== 'string' || Reflect.has(proto, k)) return Reflect.has(proto, k);
                page.absent.set(k, null);
                return false;
            }
        });
        (vm.runInContext('(function (p) { Object.setPrototypeOf(globalThis, p); })', this.ctx) as (p: object) => void)(recorder);

        /* the browser */
        const url = new URL(spec.url);
        const store = (): Record<string, unknown> => {
            const m = new Map<string, string>();
            return {
                getItem: (k: string): string | null => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: unknown): void => { m.set(k, String(v)); },
                removeItem: (k: string): void => { m.delete(k); }, clear: (): void => m.clear(), key: (): null => null, get length(): number { return m.size; }
            };
        };
        const addTimer = (fn: unknown, ms: unknown, every: boolean): number => {
            const id = page.nextId++, d = Math.max(0, Number(ms) || 0);
            if (typeof fn === 'function') page.timers.set(id, { id, at: page.now + d, every: every ? Math.max(4, d) : 0, fn: fn as () => void });
            return id;
        };
        const clear = (id: unknown): void => { page.timers.delete(Number(id)); };
        const quiet = (level: string) => (...a: unknown[]): void => { page.log.push(level + ': ' + a.map(String).join(' ')); };
        class WS implements StubSocket {
            static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
            url: string; readyState = 0; sent = 0; binaryType = 'blob'; protocol = ''; bufferedAmount = 0;
            onopen: (() => void) | null = null; onmessage: ((e: unknown) => void) | null = null;
            onclose: (() => void) | null = null; onerror: (() => void) | null = null;
            constructor(u: unknown) { this.url = String(u); page.sockets.push(this); }
            send(): void { this.sent++; }
            close(): void { this.readyState = 3; }
            addEventListener(): void { }
            removeEventListener(): void { }
        }
        const document = new StubEl(this, '#document');
        const html = document.appendChild(new StubEl(this, 'html'));
        const head = html.appendChild(new StubEl(this, 'head')), body = html.appendChild(new StubEl(this, 'body'));
        for (const id of PAGE_IDS) body.appendChild(Object.assign(new StubEl(this, 'div'), { id }));
        for (const sel of spec.selectors || []) this.selectors.set(sel, body.appendChild(new StubEl(this, /^(\w+)/.exec(sel.split(' ').pop()!)?.[1] || 'div')));
        Object.assign(document, {
            documentElement: html, head, body, readyState: 'complete', cookie: '', title: '', location: null, hidden: false, visibilityState: 'visible',
            createElement: (t: unknown): StubEl => new StubEl(page, String(t)),
            createTextNode: (t: unknown): StubEl => Object.assign(new StubEl(page, '#text'), { textContent: String(t) }),
            getElementById: (id: unknown): StubEl | null => page.ids.get(String(id)) || null
        });
        const browser: Record<string, unknown> = {
            window: this.win, self: this.win, top: this.win, parent: this.win, globalThis: this.win, document,
            location: { href: url.href, origin: url.origin, protocol: url.protocol, host: url.host, hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash, reload(): void { }, assign(): void { }, replace(): void { } },
            navigator: { language: 'en-US', languages: ['en-US'], userAgent: 'Mozilla/5.0 (node vm)', platform: 'Win32', onLine: true, clipboard: { writeText: (): Promise<void> => Promise.resolve() } },
            history: { length: 1, state: null, pushState(): void { }, replaceState(): void { }, back(): void { } },
            screen: { width: 1920, height: 1080 }, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
            console: { log: quiet('log'), info: quiet('info'), warn: quiet('warn'), debug: quiet('debug'), error: quiet('error'), trace: quiet('trace'), group(): void { }, groupEnd(): void { }, table(): void { } },
            localStorage: store(), sessionStorage: store(),
            setTimeout: (fn: unknown, ms: unknown): number => addTimer(fn, ms, false), setInterval: (fn: unknown, ms: unknown): number => addTimer(fn, ms, true),
            clearTimeout: clear, clearInterval: clear,
            requestAnimationFrame: (fn: unknown): number => addTimer(fn, 16, false), cancelAnimationFrame: clear,
            queueMicrotask, structuredClone, URL, URLSearchParams, TextEncoder, TextDecoder, atob, btoa, AbortController,
            performance: { now: (): number => page.now },
            fetch: (): Promise<never> => Promise.reject(new Error('offline test page')),
            XMLHttpRequest: class { readyState = 0; status = 0; responseText = ''; open(): void { } send(): void { } setRequestHeader(): void { } abort(): void { } addEventListener(): void { } },
            MutationObserver: class { constructor(fn: unknown) { page.handler(fn, this, [[], this]); } observe(): void { } disconnect(): void { } takeRecords(): unknown[] { return []; } },
            ResizeObserver: class { observe(): void { } disconnect(): void { } },
            IntersectionObserver: class { observe(): void { } disconnect(): void { } },
            FileReader: class { result: unknown = null; onload: (() => void) | null = null; onerror: (() => void) | null = null; readAsArrayBuffer(): void { } readAsDataURL(): void { } readAsText(): void { } },
            Image: class extends StubEl { constructor() { super(page, 'img'); } },
            Audio: class { play(): Promise<void> { return Promise.resolve(); } pause(): void { } },
            Blob: class { constructor(public parts: unknown[] = []) { } },
            Event: class { constructor(public type: string) { } preventDefault(): void { } stopPropagation(): void { } },
            CustomEvent: class { constructor(public type: string, public detail?: unknown) { } },
            KeyboardEvent: class { constructor(public type: string) { } }, MouseEvent: class { constructor(public type: string) { } },
            Node: StubEl, Element: StubEl, HTMLElement: StubEl,
            HTMLInputElement: class extends StubEl { }, HTMLSelectElement: class extends StubEl { }, HTMLCanvasElement: class extends StubEl { },
            getComputedStyle: (): Record<string, string> => ({ getPropertyValue: '' } as unknown as Record<string, string>),
            matchMedia: (): Record<string, unknown> => ({ matches: false, addListener(): void { }, addEventListener(): void { } }),
            addEventListener: (_t: unknown, fn: unknown): void => { page.handler(fn, page.win); }, removeEventListener(): void { }, dispatchEvent: (): boolean => true, postMessage(): void { },
            alert(): void { }, confirm: (): boolean => false, prompt: (): null => null, open: (): null => null, focus(): void { }, scrollTo(): void { }
        };
        (document as unknown as Record<string, unknown>).location = browser.location;
        /* the page libraries: jQuery (Legend Mod's page), the Facebook SDK (agar.io's page) */
        const jq = permissive(this);
        const pageLibs: Record<string, unknown> = { $: jq, jQuery: jq, FB: permissive(this) };
        Object.assign(sandbox, browser, pageLibs);
        /* Legend Mod's public names, read through a getter (the uses seen) */
        for (const name of LM_NAMES) {
            if (name === omit) continue;
            let value: unknown = name === 'WebSocket' ? WS : MEMBERS[name] ? this.limited(name) : permissive(this);
            Object.defineProperty(sandbox, name, {
                configurable: true, enumerable: true,
                get(): unknown { page.used.add(name); return value; },
                set(v: unknown): void { value = v; }
            });
        }
        this.preset = new Set(Object.keys(sandbox));
    }

    /* an object with a members entry: those members only; a read of another member is recorded */
    limited(obj: string): Record<PropertyKey, unknown> {
        const target: Record<PropertyKey, unknown> = {};
        for (const m of MEMBERS[obj] || []) target[m] = MEMBERS[obj + '.' + m] ? this.limited(obj + '.' + m) : permissive(this);
        const page = this;
        return new Proxy(target, {
            get(t, k, receiver): unknown {
                if (typeof k === 'string' && !Reflect.has(t, k) && k !== 'then') page.absent.set(obj + '.' + k, t);
                return Reflect.get(t, k, receiver);
            }
        });
    }

    /* a script element a script adds: a file of this repository (a Legend Mod address) runs, others are noted */
    loadScript(el: StubEl): void {
        const src = String(el.attrs.src || el.src || '');
        /* a script element runs once, also when it is moved */
        if (!src || el.started) return;
        el.started = true;
        const origin = LOCAL_ORIGINS.find((o) => src.startsWith(o));
        const rel = origin ? decodeURIComponent(src.slice(origin.length).replace(/[?#].*$/, '')) : '';
        if (!rel || !fs.existsSync(path.join(root, rel))) { this.external.push(src); return; }
        this.at(0, () => {
            this.loaded.push(rel);
            this.run(rel);
            const onload = el.onload;
            if (typeof onload === 'function') (onload as () => void).call(el);
        });
    }
    at(ms: number, fn: () => void): void { const id = this.nextId++; this.timers.set(id, { id, at: this.now + ms, every: 0, fn }); }
    run(file: string): void {
        try { vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), this.ctx, { filename: file }); } catch (e) { this.error(file, e); }
    }
    /* a handler a script registers (an element's or the window's listener, a function passed to a library) */
    handler(fn: unknown, self: unknown, args: unknown[] | null = null): void {
        if (typeof fn === 'function' && this.handlers.length < 2000 && !this.handlers.some((h) => h.fn === fn)) this.handlers.push({ fn: fn as (...a: unknown[]) => unknown, self, args, fired: false });
    }
    /* every handler registered so far runs once with a stub event, the timers they start run too */
    async drive(): Promise<void> {
        const errors = this.errors.length;
        for (let round = 0; round < 3; round++) {
            /* the on<event> properties set on elements count as handlers too */
            for (const el of this.elements) for (const k of Object.keys(el)) if (/^on[a-z]+$/.test(k)) this.handler((el as unknown as Record<string, unknown>)[k], el);
            const todo = this.handlers.filter((h) => !h.fired);
            if (!todo.length) break;
            for (const h of todo) {
                h.fired = true;
                try { h.fn.apply(h.self, h.args || [permissive(this)]); } catch (e) { this.error('handler', e); }
            }
            await this.advance(5000);
        }
        this.driven = this.errors.splice(errors);
    }
    eval(code: string): unknown { return vm.runInContext(code, this.ctx); }
    error(where: string, e: unknown): void {
        this.errors.push(where + ': ' + String(e && typeof e === 'object' && 'stack' in e ? (e as { stack?: string }).stack : e).split('\n').slice(0, 3).join(' | '));
    }
    async advance(ms: number): Promise<void> {
        const end = this.now + ms;
        let steps = 0;
        await flush();
        for (;;) {
            let next: Timer | null = null;
            for (const t of this.timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
            if (!next || ++steps > 20000) break;
            this.now = next.at;
            if (next.every) next.at += next.every; else this.timers.delete(next.id);
            try { next.fn(); } catch (e) { this.error('timer at ' + this.now + ' ms', e); }
            /* the promise jobs a timer starts (fetch, its handlers) run between timers, as in the browser */
            if (steps % 25 === 0) await flush(); else await Promise.resolve();
        }
        await flush();
        this.now = end;
    }
}
const flush = (): Promise<void> => new Promise<void>((r) => setImmediate(r));

/* a library of the page or a public name without a members entry: every member exists and is callable */
function permissive(page: Page | null = null): unknown {
    const kids = new Map<PropertyKey, unknown>();
    return new Proxy(function stub(): void { }, {
        get(_t, k): unknown {
            if (kids.has(k)) return kids.get(k);
            if (k === Symbol.toPrimitive || k === 'toString' || k === 'valueOf') return (): string => '';
            if (typeof k !== 'string' || k === 'then') return undefined;
            if (k === 'length') return 0;
            const c = permissive(page);
            kids.set(k, c);
            return c;
        },
        set(_t, k, v): boolean { kids.set(k, v); return true; },
        has(): boolean { return true; },
        apply(_t, self, a): unknown { if (page) for (const x of a) page.handler(x, self); return permissive(page); },
        construct(_t, a): object { if (page) for (const x of a) page.handler(x, null); return permissive(page) as object; }
    });
}

class StubEl {
    page: Page;
    tagName: string; nodeName: string; nodeType = 1;
    id = ''; className = ''; textContent = ''; innerText = ''; value = ''; src = ''; href = ''; type = ''; checked = false; disabled = false;
    parentNode: StubEl | null = null; parentElement: StubEl | null = null;
    children: StubEl[] = []; childNodes: StubEl[] = [];
    attrs: Record<string, string> = {};
    dataset: Record<string, string> = {};
    style: Record<string, unknown> = { setProperty(): void { }, removeProperty(): void { }, getPropertyValue: (): string => '' };
    onload: unknown = null; onerror: unknown = null; onclick: unknown = null; started = false;
    classList: { add(...c: string[]): void; remove(...c: string[]): void; toggle(c: string, on?: boolean): boolean; contains(c: string): boolean };
    html = '';
    constructor(page: Page, tag: string) {
        this.page = page;
        page.elements.push(this);
        this.tagName = tag.toUpperCase(); this.nodeName = this.tagName;
        const set = new Set<string>();
        this.classList = {
            add: (...c: string[]): void => { c.forEach((x) => set.add(x)); }, remove: (...c: string[]): void => { c.forEach((x) => set.delete(x)); },
            toggle: (c: string, on?: boolean): boolean => { const v = on === undefined ? !set.has(c) : on; if (v) set.add(c); else set.delete(c); return v; },
            contains: (c: string): boolean => set.has(c)
        };
    }
    /* markup a script writes: the elements with an id in it exist (getElementById finds them) */
    get innerHTML(): string { return this.html; }
    set innerHTML(v: string) {
        this.html = String(v);
        this.markup(this.html);
    }
    markup(html: string): void {
        for (const m of html.matchAll(/<([a-z][\w-]*)\b[^>]*?\sid\s*=\s*["']([^"']+)["']/gi)) this.appendChild(Object.assign(new StubEl(this.page, m[1]!), { id: m[2]! }));
    }
    get outerHTML(): string { return this.html; }
    get firstChild(): StubEl | null { return this.children[0] || null; }
    get lastChild(): StubEl | null { return this.children[this.children.length - 1] || null; }
    get firstElementChild(): StubEl | null { return this.firstChild; }
    get nextSibling(): null { return null; }
    get offsetWidth(): number { return 0; }
    get offsetHeight(): number { return 0; }
    appendChild<T extends StubEl>(c: T): T {
        if (c.parentNode) c.parentNode.removeChild(c);
        this.children.push(c); this.childNodes = this.children;
        c.parentNode = this; c.parentElement = this;
        if (c.id) this.page.ids.set(c.id, c);
        if (c.tagName === 'SCRIPT') this.page.loadScript(c);
        return c;
    }
    append(...c: unknown[]): void { for (const x of c) if (x instanceof StubEl) this.appendChild(x); }
    prepend(...c: unknown[]): void { this.append(...c); }
    insertBefore<T extends StubEl>(c: T): T { return this.appendChild(c); }
    insertAdjacentElement<T extends StubEl>(_w: string, c: T): T { return this.appendChild(c); }
    insertAdjacentHTML(_w: unknown, html: unknown): void { this.markup(String(html)); }
    removeChild<T extends StubEl>(c: T): T { this.children = this.children.filter((x) => x !== c); this.childNodes = this.children; c.parentNode = null; c.parentElement = null; return c; }
    remove(): void { if (this.parentNode) this.parentNode.removeChild(this); if (this.id && this.page.ids.get(this.id) === this) this.page.ids.delete(this.id); }
    replaceWith(c: unknown): void { if (this.parentNode && c instanceof StubEl) this.parentNode.appendChild(c); this.remove(); }
    cloneNode(): StubEl { return Object.assign(new StubEl(this.page, this.tagName), { className: this.className }); }
    setAttribute(k: string, v: unknown): void { this.attrs[k] = String(v); if (k === 'id') { this.id = String(v); this.page.ids.set(this.id, this); } }
    getAttribute(k: string): string | null { return k in this.attrs ? this.attrs[k]! : null; }
    removeAttribute(k: string): void { delete this.attrs[k]; }
    hasAttribute(k: string): boolean { return k in this.attrs; }
    querySelector(s: unknown): StubEl | null { const m = /^#([\w-]+)$/.exec(String(s)); return m ? this.page.ids.get(m[1]!) || null : this.page.selectors.get(String(s)) || null; }
    querySelectorAll(): StubEl[] { return []; }
    getElementsByTagName(t: unknown): StubEl[] { return String(t).toLowerCase() === 'head' ? [this.page.win.document ? (this.page.win.document as { head: StubEl }).head : this] : []; }
    getElementsByClassName(): StubEl[] { return []; }
    closest(): null { return null; }
    matches(): boolean { return false; }
    contains(c: unknown): boolean { return c === this; }
    getBoundingClientRect(): Record<string, number> { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
    addEventListener(_t: unknown, fn: unknown): void { this.page.handler(fn, this); }
    removeEventListener(): void { }
    dispatchEvent(): boolean { return true; }
    focus(): void { }
    blur(): void { }
    click(): void { }
    select(): void { }
    scrollIntoView(): void { }
    getContext(): null { return null; }
}

/* ---- the userscripts ---- */
const SPECS: Spec[] = [
    {
        file: 'ExampleScripts/libLM.user.js', url: 'https://jimboy3100.github.io/play.html',
        own: [], host: {},
        /* the library's entry point: create a connection, open it, receive a chat message, send one, leave */
        exercise(page: Page): void {
            page.eval("var _lmTestOgar = window.stat.create({ nick: 'Tester', tag: 'LM', serverToken: 'abc' }); _lmTestOgar.onchat = function (ev) { window._lmTestChat = ev; };");
            const ws = page.sockets[0];
            if (!ws) { page.errors.push('libLM: stat.create opened no WebSocket'); return; }
            ws.readyState = 1;
            if (ws.onopen) ws.onopen();
            const msg = 'Tester: hi';
            const buf = page.eval('new ArrayBuffer(' + (10 + 2 * msg.length) + ')') as ArrayBuffer;
            const v = new DataView(buf);
            v.setUint8(0, 0x64); v.setUint8(1, 0x65);
            for (let i = 0; i < msg.length; i++) v.setUint16(10 + 2 * i, msg.charCodeAt(i), true);
            if (ws.onmessage) ws.onmessage({ data: buf });
            page.eval("_lmTestOgar.chatSend('hello'); _lmTestOgar.getPlayerList(); _lmTestOgar.disconnect();");
            const chat = page.eval('window._lmTestChat') as { message?: string } | undefined;
            if (!chat || chat.message !== 'hi') page.errors.push('libLM: the chat message did not arrive (' + JSON.stringify(chat) + ')');
            if (!ws.sent) page.errors.push('libLM: nothing was sent on the socket');
        }
    },
    {
        file: 'ExampleScripts/LMtoAgartool.user.js', url: 'https://agar.io/',
        /* io and ___eio: socket.io (ExampleScripts/socket-io.min.js), which LMtoAgartool.js loads when io is absent */
        own: ['Express', 'ao2t', 'io', '___eio'],
        host: Object.fromEntries(['define', 'exports', 'global', 'chrome', 'attachEvent', 'XDomainRequest', 'BlobBuilder', 'MSBlobBuilder', 'MozBlobBuilder', 'WebKitBlobBuilder']
            .map((n) => [n, 'a feature probe of socket.io (ExampleScripts/socket-io.min.js)'])),
        loads: ['LMexpress/addons/compatibility/LMtoAgartool.js']
    },
    {
        file: 'ExampleScripts/LmAddonForDelta.user.js', url: 'https://agar.io/',
        own: ['__LM_DELTA_CHAT_OBS__'],
        /* Delta's server form and chat */
        selectors: ['select[name="region"]', 'select[name="gamemode"]', 'input[name="serverToken"]', 'input[name="clantag"]', 'input[name="nickA"]', '.chat-messages-container ul.chatmessages'],
        /* (its other Delta names, keyMaster, profiles, settings, theme, leaderboard, are read in Delta's own
         * dialogs, which the stub page does not have) */
        host: Object.assign({}, MANAGER, { app: 'the Delta mod', ApiDelta: 'the Delta mod' })
    }
];

interface Result { missing: string[]; used: string[]; hostRead: Set<string>; created: Set<string>; page: Page }
async function runSpec(spec: Spec, omit: string | null): Promise<Result> {
    const page = new Page(spec, omit);
    current = page;
    page.run(spec.file);
    await page.advance(20000);
    if (spec.exercise) {
        try { spec.exercise(page); } catch (e) { page.error('exercise', e); }
        await page.advance(10000);
    }
    await page.drive();
    const created = new Set(Object.keys(page.win).filter((k) => !page.preset.has(k)));
    const own = new Set(spec.own);
    const hostRead = new Set<string>();
    const missing: string[] = [];
    for (const [name, on] of page.absent) {
        /* a member the script set itself later, an own global the script created */
        if (on ? Reflect.has(on, name.slice(name.lastIndexOf('.') + 1)) : own.has(name) && created.has(name)) continue;
        if (Object.prototype.hasOwnProperty.call(spec.host, name)) { hostRead.add(name); continue; }
        missing.push(name);
    }
    return { missing: missing.sort(), used: [...page.used].sort(), hostRead, created, page };
}

/* a promise a script leaves rejected (the offline fetch): an error of the page that runs */
let current: Page | null = null;
process.on('unhandledRejection', (e: unknown) => { if (current) current.error('unhandled rejection', e); });

(async (): Promise<void> => {
    console.log('public-api: ' + path.relative(root, API_FILE).replace(/\\/g, '/') + ' (' + LM_NAMES.length + ' Legend Mod names in the stub page)');
    for (const spec of SPECS) {
        const r = await runSpec(spec, null);
        const p = r.page;
        if (VERBOSE) {
            console.log('       loaded: ' + (p.loaded.join(', ') || '-') + '; external: ' + (p.external.join(', ') || '-'));
            console.log('       created: ' + [...r.created].sort().join(', '));
            console.log('       console: ' + p.log.slice(0, 20).map((l) => l.slice(0, 160)).join(' / '));
            console.log('       handlers: ' + p.handlers.length + ', their errors with stub events: ' + (p.driven.slice(0, 8).join('\n         ') || 'none'));
        }
        check(spec.file + ': runs without an uncaught error', p.errors.length === 0, p.errors.slice(0, 6).join('\n       '));
        for (const f of spec.loads || []) check(spec.file + ': loads ' + f + ' (run in the same page)', p.loaded.includes(f), 'loaded: ' + (p.loaded.join(', ') || 'nothing'));
        check(spec.file + ': every name it reads exists (Legend Mod: ' + (r.used.join(', ') || 'none') + ')', r.missing.length === 0,
            'read but not in public-api.json, the stub browser or the script\'s own or host names: ' + r.missing.join(', ') +
            '\n       A Legend Mod name it uses: keep it and list it in the public names of developers/tests/fixtures/public-api.json (node developers/tests/publicapi.js --update' +
            '\n       adds the window.X uses it sees; a bare or computed name goes in by hand, tagged examples or addons);' +
            '\n       a name of another host or one the script creates itself: add it to the script\'s host / own list in developers/tests/userscriptapi.ts.');
        const staleHost = Object.keys(spec.host).filter((n) => !MANAGER[n] && !r.hostRead.has(n));
        const staleOwn = spec.own.filter((n) => !r.created.has(n));
        check(spec.file + ': its host names are still read and its own names created', !staleHost.length && !staleOwn.length,
            (staleHost.length ? 'host names no longer read: ' + staleHost.join(', ') : '') + (staleOwn.length ? ' own names not created: ' + staleOwn.join(', ') : ''));
        check(spec.file + ': uses at least one Legend Mod name', r.used.length > 0);
        /* each Legend Mod name it uses, taken away: the run reports it */
        const blind: string[] = [];
        for (const name of r.used) {
            const without = await runSpec(spec, name);
            if (!without.missing.includes(name)) blind.push(name);
        }
        check(spec.file + ': a removed Legend Mod name is reported (' + r.used.length + ' taken away in turn)', blind.length === 0, 'not reported: ' + blind.join(', '));
    }
    if (fail) { console.log(fail + ' failed'); process.exit(1); }
    console.log('userscriptapi ok');
})().catch((e: unknown) => { console.error(e); process.exit(1); });
