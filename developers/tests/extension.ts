/* Legend Express extension (LMexpress/extension/content.js): agar.io's own page is stopped at
 * document_start, before the asynchronous on/off switch answers and the page is downloaded, so a
 * slow worker or download can no longer leave the player in the vanilla game. The switch is
 * mirrored in localStorage; an out-of-date mirror costs one reload. Only one Legend Express loader
 * owns a page load (lm-loader-owner); rules_legend.json; the Firefox package (developers/tools/packaging/extension-zip.js).
 * node developers/tests/extension.js */
import fs = require('fs');
import path = require('path');
import vm = require('vm');

interface ManifestContentScript {
    js: string[];
    world?: string;
    run_at: string;
    matches: string[];
}
interface ExtensionManifestJson {
    version: string;
    host_permissions: string[];
    content_scripts: ManifestContentScript[];
    declarative_net_request: {
        rule_resources: Array<{ id: string; path: string; enabled: boolean }>;
    };
    background: {
        service_worker?: string;
        scripts?: string[];
    };
    browser_specific_settings?: {
        gecko: {
            id: string;
            strict_min_version: string;
            data_collection_permissions: { required: string[] };
        };
        gecko_android?: { strict_min_version: string };
    };
    [k: string]: unknown;
}
interface RuleEntry {
    action: {
        type: string;
        redirect?: { regexSubstitution: string };
        responseHeaders?: Array<{ value: string }>;
    };
    condition: {
        regexFilter: string;
        resourceTypes: string[];
    };
}
/* a declarativeNetRequest rule of any rule_resources file, as the scope checks read it */
interface DnrRule {
    id: number;
    action: {
        type: string;
        requestHeaders?: Array<{ header: string; operation: string; value?: string }>;
    };
    condition: {
        urlFilter?: string;
        regexFilter?: string;
        requestDomains?: string[];
        initiatorDomains?: string[];
        resourceTypes?: string[];
    };
}
interface TimerEntry {
    f: (() => void) | null;
    ms: number;
}
interface FakeScriptInfo {
    src: string;
    type: string;
    async: boolean;
    defer: boolean;
    parentNode: { parentNode: Record<string, unknown>; nextSibling: null };
    nextSibling: Record<string, unknown>;
}
interface RunOpts {
    session?: Record<string, string>;
    attr?: string | null;
    search?: string;
    hash?: string;
    writer?: boolean;
    writerFailAt?: number;
    fails?: number;
    release?: ReleaseRecord | Record<string, unknown> | null;
    data?: string;
    slow?: boolean;
    ready?: string;
    scripts?: FakeScriptInfo[];
    initReason?: string | null;
    directWriteFailure?: boolean;
    mirrorDenied?: boolean;
    mirrorSilent?: boolean;
    guardDenied?: boolean;
    guardSilent?: boolean;
    messageThrows?: boolean;
    messageSilent?: boolean;
    ruleSilent?: boolean;
    ruleResponse?: Record<string, unknown>;
    storageThrows?: boolean;
    storageSilent?: boolean;
    storageError?: boolean;
    removeThrows?: boolean;
    removeSilent?: boolean;
}
interface BootRecord {
    info?: string;
    states?: Array<[string, ...unknown[]]>;
    loader?: string;
    timing?: string;
    source?: string;
    conflict?: string;
    release?: string;
}
interface ReleaseRecord {
    html: string;
    time: number;
    sum: number;
    page: string;
    format?: number;
}
interface ExtCtx {
    console: { log(): void; error(): void };
    JSON: JSON;
    Object: ObjectConstructor;
    String: StringConstructor;
    Number: NumberConstructor;
    Date: DateConstructor;
    parseInt: typeof parseInt;
    navigator: { language: string };
    performance: { timeOrigin: number };
    setTimeout: (f: () => void, ms: number) => TimerEntry;
    clearTimeout: (t: TimerEntry | null | undefined) => void;
    location: { pathname: string; search: string; hash: string; href: string; reload(): void };
    history: { state: null; replaceState(s: unknown, t: unknown, u: string): void };
    localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
    sessionStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
    CustomEvent: (this: { type: string; detail: unknown; cancelable: boolean }, type: string, init: { detail?: unknown; cancelable?: boolean }) => void;
    document: {
        documentElement: {
            innerHTML: string;
            appendChild(): void;
            getAttribute(k: string): string | null;
            setAttribute(k: string, v: string): void;
            removeAttribute(k: string): void;
        };
        readyState: string;
        currentScript: null;
        getElementsByTagName(t: string): FakeScriptInfo[];
        createElement(): { style: Record<string, unknown>; innerHTML: string; firstChild: { lastChild: Record<string, unknown> } };
        open(): void;
        write(h: string): void;
        close(): void;
        addEventListener(t: string, fn: () => void): void;
    };
    chrome: {
        runtime: {
            getManifest(): { version: string };
            lastError: { message: string } | null;
            sendMessage(m: { type: string; url?: string }, cb: (res: Record<string, unknown>) => void): void;
        };
        storage: {
            local: {
                get(d: Record<string, unknown>, cb: (res: Record<string, unknown> | undefined) => void): void;
                set(o: Record<string, unknown>): void;
                remove(k: string, cb?: () => void): void;
            };
        };
    };
    window?: ExtCtx;
    LMX_AD_GUARD?: string;
    lmxExtLang?: (v: string | null) => number;
    lmxExtText?: (key: string, lang: number) => string;
    stop?: () => void;
    dispatchEvent?: (e: { type: string; detail: string }) => boolean;
}
interface ExtRunResult {
    log: string[];
    sync: string[];
    ls: Record<string, string>;
    ss: Record<string, string>;
    written: string;
    pages: string[];
    ctx: ExtCtx;
    asked: string[];
    tick: (max?: number) => void;
    saved: () => Record<string, ReleaseRecord> | null;
    attr: () => string | null;
    fire: (t: string) => void;
    boot: () => BootRecord;
}

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'content.js'), 'utf8');
/* the manifest runs texts.js (the generated texts) before content.js, in the same scope */
const texts = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'texts.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'manifest.json'), 'utf8')) as ExtensionManifestJson;
let fail = 0;
const check = (name: string, ok: boolean, info?: string): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (info && !ok ? ' [' + info + ']' : ''));
    if (!ok) fail++;
};

/* opts: session (sessionStorage), attr (html[data-lm-loader] at the start), search, hash, writer (writer.js
 * is loaded: it takes the pages), fails (how many downloads fail), release (the saved release in
 * chrome.storage.local), data (the downloaded page), slow (the download answers after the timers ran),
 * ready (document.readyState, else 'loading'), scripts (agar.io's script elements already in the page) */
function run(pathname: string, stored: Record<string, string> | null, enabled: boolean, opts?: RunOpts): ExtRunResult {
    const o: RunOpts = opts || {};
    const log: string[] = [];
    const ls: Record<string, string> = Object.assign({}, stored || {});
    const ss: Record<string, string> = Object.assign({}, o.session || {});
    const cbState: { storageCb: ((res: Record<string, unknown> | undefined) => void) | null; msgCb: ((res: { error?: string; data?: string }) => void) | null } = { storageCb: null, msgCb: null };
    let written = '';
    let attr: string | null = o.attr || null;
    let fails = o.fails || 0;
    let docListeners: Record<string, () => void> = {};
    const pages: string[] = [];
    let writeResult: string | null = null;
    let writerCalls = 0;
    let asked: string[] = [];
    let saved: Record<string, ReleaseRecord> | null = null;
    const timers: TimerEntry[] = [];
    // Normal simulated traffic runs the short cache/retry timers; long watchdogs are advanced explicitly.
    const runTimers = (max = 2000): void => {
        for (let i = 0; i < 50; i++) {
            const index = timers.findIndex((t) => t.f && t.ms <= max);
            if (index < 0) break;
            const t = timers.splice(index, 1)[0];
            if (t && t.f) t.f();
        }
    };
    const docEl = {
        set innerHTML(_v: string) { log.push('clear'); },
        appendChild() { log.push('loading'); },
        getAttribute: (k: string): string | null => (k === 'data-lm-loader' ? attr : k === 'data-lmx-init-reason' ? o.initReason || null : k === 'data-lmx-write-result' ? writeResult : null),
        setAttribute: (k: string, v: string) => { if (k === 'data-lm-loader') attr = v; if (k === 'data-lmx-write-result') writeResult = v; },
        removeAttribute: (k: string) => { if (k === 'data-lmx-write-result') writeResult = null; }
    };
    const search = o.search || '';
    const hash = o.hash || '';
    const ctx: ExtCtx = {
        console: { log() { }, error() { } }, JSON, Object, String, Number, Date, parseInt, navigator: { language: 'en-US' },
        performance: { timeOrigin: 1700000000123.5 },
        setTimeout: (f, ms) => { const t: TimerEntry = { f, ms }; timers.push(t); return t; },
        clearTimeout: (t) => { if (t) t.f = null; },
        location: { pathname, search, hash, href: 'https://agar.io' + pathname + search + hash, reload() { log.push('reload'); } },
        history: { state: null, replaceState: (_s, _t, u) => { log.push('replace ' + u); ctx.location.href = 'https://agar.io' + u; } },
        localStorage: {
            getItem: (k) => (k in ls ? ls[k] : null),
            setItem: (k, v) => {
                if (k === 'lmExpressEnabled' && o.mirrorDenied) throw Error('Mirror unavailable');
                if (k === 'lmExpressEnabled' && o.mirrorSilent) return;
                ls[k] = String(v);
            }
        },
        sessionStorage: {
            getItem: (k) => (k in ss ? ss[k] : null),
            setItem: (k, v) => {
                if (k.startsWith('lmExpress') && o.guardDenied) throw Error('Guard unavailable');
                if (k.startsWith('lmExpress') && o.guardSilent) return;
                ss[k] = String(v);
            },
            removeItem: (k) => { delete ss[k]; }
        },
        CustomEvent: function (type, init) { this.type = type; this.detail = init.detail; this.cancelable = !!init.cancelable; },
        document: {
            documentElement: docEl, readyState: o.ready || 'loading', currentScript: null,
            getElementsByTagName: (t) => (t === 'script' ? (o.scripts || []) : []),
            createElement: () => ({ style: {}, set innerHTML(_v: string) { }, firstChild: { lastChild: {} } }),
            open() { log.push('open'); if (o.directWriteFailure) throw Error('Document unavailable'); docListeners = {}; pages.push(''); },
            write(h) { written += h; pages[pages.length - 1] += h; log.push('write'); },
            close() { },
            addEventListener: (t, fn) => { docListeners[t] = fn; }
        },
        chrome: {
            runtime: {
                getManifest: () => ({ version: '1.8.4' }), lastError: null,
                sendMessage: (m, cb) => {
                    log.push(m.type);
                    if (o.messageThrows) throw Error('Extension context invalidated');
                    if (m.type === 'syncRules') { if (!o.ruleSilent) cb(o.ruleResponse || { on: false }); }
                    else cbState.msgCb = cb as (res: { error?: string; data?: string }) => void;
                }
            },
            storage: {
                local: {
                    get: (d, cb) => {
                        if (o.storageThrows) throw Error('Extension context invalidated');
                        if ('enabled' in d) { cbState.storageCb = cb; asked = Object.keys(d); }
                        else cb(o.storageError ? undefined : { 'release-2': o.release === undefined ? null : o.release });
                    },
                    set: (obj) => { if ('release-2' in obj) { log.push('save'); saved = obj as Record<string, ReleaseRecord>; } },
                    remove: (_k, cb) => { log.push('drop'); if (o.removeThrows) throw Error('Storage unavailable'); if (cb && !o.removeSilent) cb(); }
                }
            }
        }
    };
    ctx.window = ctx;
    ctx.stop = () => log.push('stop');
    /* writer.js in agar.io's own world: it cancels the event and writes the page itself */
    ctx.dispatchEvent = (e) => {
        if (!o.writer || e.type !== 'lmx-write-page') return true;
        writerCalls++;
        log.push('writer');
        if (o.writerFailAt === writerCalls) return false;
        written += e.detail; pages.push('writer:' + e.detail);
        writeResult = 'ok';
        return false;
    };
    vm.createContext(ctx);
    vm.runInContext(texts, ctx);
    vm.runInContext(src, ctx);
    const sync = log.slice();
    if (cbState.storageCb && !o.storageSilent) {
        if (o.storageError) ctx.chrome.runtime.lastError = { message: 'storage unavailable' };
        cbState.storageCb(o.storageError ? undefined : { enabled: enabled, 'release-2': o.release === undefined ? null : o.release });
        ctx.chrome.runtime.lastError = null;
    }
    if (o.slow) runTimers();
    if (o.storageSilent || o.ruleSilent || o.messageSilent) runTimers(35000);
    if (o.messageThrows) runTimers();
    /* the downloads: the failed ones, each followed by the timer of the next try */
    for (let i = 0; i < 4 && cbState.msgCb; i++) {
        const cb = cbState.msgCb; cbState.msgCb = null;
        cb(fails-- > 0 ? { error: 'status 503' } : { data: o.data === undefined ? '<html><head><script src="https://www.legendmod.ml/LMexpress/LMexpress.js?v=3.700"></script></head><body>LEGEND' + 'x'.repeat(1200) + '</body></html>' : o.data });
        runTimers();
    }
    return {
        log, sync, ls, ss, written, pages, ctx, asked, tick: runTimers, saved: () => saved, attr: () => attr,
        fire: (t: string) => { if (docListeners[t]) docListeners[t](); },
        boot: () => JSON.parse(ss['lmx-boot'] || '{}') as BootRecord
    };
}

const ORIGIN = 1700000000123.5;

const cs = manifest.content_scripts;
check('manifest: writer.js runs first, in agar.io\'s own world, then texts.js and content.js', cs.length === 2 && cs[0].js.join() === 'writer.js' && cs[0].world === 'MAIN' &&
    cs[1].js.join() === 'texts.js,content.js' && !cs[1].world && cs.every((c) => c.run_at === 'document_start' && c.matches.join() === 'https://agar.io/*'));
let r = run('/', {}, true);
check('first visit, switch on: agar.io stopped at once, before the switch answers', r.sync.join() === 'open,write,clear,loading');
/* window.stop() marks agar.io's parser as aborted and the browser then ignores the Legend page's document.write (white page) */
check('agar.io is never stopped with window.stop()', r.log.indexOf('stop') < 0);
check('then the page is fetched and written with the init call naming the extension', r.log.indexOf('fetch') > 0 && /LEGEND/.test(r.written) && /init\("1\.8\.4", "extension"\)/.test(r.written) && r.ls.lmExpressEnabled === '1');
check('the loading screen is shown once', r.log.filter((x) => x === 'loading').length === 1);
check('it names itself owner of this page load (sessionStorage and html attribute)', r.ss['lm-loader-owner'] === 'extension:' + ORIGIN && r.attr() === 'extension:' + ORIGIN);
r = run('/', {}, true, { writer: true });
check('with writer.js (Firefox refuses document.open() from the isolated world): every page goes through it', r.log.indexOf('open') < 0 && r.log.filter((x) => x === 'writer').length === 2 && /LEGEND/.test(r.written));
r = run('/', {}, true, { writer: true, writerFailAt: 1 });
check('writer: unacknowledged initial takeover aborts before fetch or isolated fallback', r.boot().info === 'extension-page-write-failed' && !r.log.includes('open') && !r.log.includes('fetch') && !r.log.includes('clear'));
r = run('/', {}, true, { writer: true, writerFailAt: 2 });
check('writer: unacknowledged final replacement cannot become READY or retry the write', r.boot().info === 'extension-page-write-failed' && !r.log.includes('open') && r.log.filter((x) => x === 'writer').length === 2 && !r.log.includes('reload'));
r.tick(135000); r.fire('lmx-init-ok');
check('writer: failed replacement never arms a readiness watchdog or listener', r.boot().info === 'extension-page-write-failed');
r = run('/', {}, true, { directWriteFailure: true });
check('writer: isolated fallback exception is diagnosed and prevents download', r.boot().info === 'extension-page-write-failed' && !r.log.includes('fetch'));
{
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'writer.js'), 'utf8');
    let handler: ((ev: { detail: string; preventDefault(): void; stopImmediatePropagation(): void }) => void) | undefined;
    let ack: string | null = null;
    let steps: string[] = [];
    let failAt = '';
    let listens = 0;
    const doc = {
        documentElement: { setAttribute(k: string, v: string) { if (k === 'data-lmx-write-result') ack = v; } },
        open() { steps.push('open'); if (failAt === 'open') throw Error('open'); },
        write() { steps.push('write'); if (failAt === 'write') throw Error('write'); },
        close() { steps.push('close'); if (failAt === 'close') throw Error('close'); }
    };
    vm.runInNewContext(source, { document: doc, window: { addEventListener(_name: string, fn: typeof handler) { handler = fn; listens++; } }, console: { error() {} } });
    const attempt = (failure: string): { ack: string | null; steps: string } => {
        ack = null; steps = []; failAt = failure;
        if (handler) handler({ detail: '<html></html>', preventDefault() { steps.push('claim'); }, stopImmediatePropagation() {} });
        return { ack, steps: steps.join() };
    };
    const good = attempt('');
    const failed = ['open', 'write', 'close'].map(attempt);
    check('real writer: claims before writing but acknowledges only after all three calls succeed', good.ack === 'ok' && good.steps === 'claim,open,write,close' && failed.every((x) => x.ack === null));
    check('real writer: listener restored after successful and failed replacements', listens === 5 && attempt('').ack === 'ok');
}
r = run('/legendmod', { lmExpressEnabled: '1' }, true);
check('agar.io/legendmod: stopped at once too', r.sync[0] === 'open' && /LEGEND/.test(r.written));
r = run('/legendmod/', {}, true, { search: '?sip=1.2.3.4:1500', hash: '#ffa' });
check('agar.io/ sent to agar.io/legendmod/ by the rule: the address is agar.io/?query#hash again before it is saved',
    r.sync[0] === 'replace /?sip=1.2.3.4:1500#ffa' && r.ls.url === 'https://agar.io/?sip=1.2.3.4:1500#ffa' && /LEGEND/.test(r.written));
r = run('/', { lmExpressEnabled: '0' }, false);
check('switch off (mirror off): agar.io left alone, nothing fetched', r.log.length === 0 && r.ls.lmExpressEnabled === '0' && !r.ss['lm-loader-owner']);
r = run('/', { lmExpressEnabled: '1' }, false);
check('switched off since the last visit: stopped, then one reload with the mirror corrected', r.sync[0] === 'open' && r.log.indexOf('reload') > 0 && r.log.indexOf('fetch') < 0 && r.ls.lmExpressEnabled === '0');
r = run('/', { lmExpressEnabled: '0' }, true);
/* taking over a page that ran for a while would leave agar.io's scripts, timers and connections running beside Legend Mod */
check('switched on since the last visit: one reload (taken over at its start then), no late takeover', r.sync.length === 0 && r.log.join() === 'reload' && r.ls.lmExpressEnabled === '1');
r = run('/', { lmExpressEnabled: '0' }, true, { session: { lmExpressReload: String(Date.now()) } });
check('...but never a reload loop: reloaded less than 10 s ago, it is taken over late', r.log.slice(0, 4).join() === 'open,write,clear,loading' && /LEGEND/.test(r.written) && r.ss['lm-loader-owner'] === 'extension:' + ORIGIN);
r = run('/legendmod/', { lmExpressEnabled: '0' }, true, { search: '?pass=x', session: { lmExpressReload: String(Date.now()) } });
check('...and then the address is agar.io/?query again too', r.log.indexOf('replace /?pass=x') >= 0 && r.ls.url === 'https://agar.io/?pass=x');
r = run('/legendmod', { lmExpressEnabled: '0' }, false);
check('agar.io/legendmod with the switch off: the agar.io/ rule is switched off first, then back to agar.io', r.log.join() === 'syncRules' && r.ctx.location.href === 'https://agar.io/');
r = run('/legendmod', { lmExpressEnabled: '0' }, false, { ruleResponse: { error: 'denied' } });
check('failed rule disable never navigates into a redirect loop', r.ctx.location.href === 'https://agar.io/legendmod' && /extension-rules-unavailable/.test(r.written) && !r.ss.lmExpressLeft);
r = run('/legendmod', { lmExpressEnabled: '0' }, false, { ruleResponse: { on: true } });
check('switch changed during disable: reload with the current enabled mirror', r.ls.lmExpressEnabled === '1' && r.log.includes('reload'));
r = run('/', {}, true, { storageError: true });
check('storage failure after takeover: visible failure rather than a blank page', /extension-storage-unavailable/.test(r.written) && !!r.boot().states && r.boot().states!.some((s) => s[0] === 'FAILED') && !r.log.includes('fetch'));
r = run('/', {}, true, { storageThrows: true });
check('synchronous storage failure also produces visible recovery', /extension-storage-unavailable/.test(r.written) && !r.log.includes('fetch'));
r = run('/', {}, true, { storageSilent: true });
check('missing storage callback has a bounded failure', /extension-storage-unavailable/.test(r.written) && !r.log.includes('fetch'));
r = run('/legendmod', { lmExpressEnabled: '0' }, false, { ruleSilent: true });
check('missing rules callback has a bounded failure and never navigates', /extension-rules-unavailable/.test(r.written) && r.ctx.location.href === 'https://agar.io/legendmod');
r = run('/', {}, true, { messageThrows: true });
check('invalidated messaging context retries once and fails visibly', r.log.filter((x) => x === 'fetch').length === 2 && /extension-context-unavailable/.test(r.written));
r = run('/', {}, true, { messageSilent: true });
check('missing fetch callbacks retry once and ignore late success', r.log.filter((x) => x === 'fetch').length === 2 && /extension-response-timeout/.test(r.written) && !/LEGEND/.test(r.written));
r = run('/legendmod/', { lmExpressEnabled: '0' }, false, { search: '?sip=x', hash: '#h', session: { lmExpressLeft: String(Date.now()) } });
check('...at most once in 10 s (a rule that could not be switched off makes no loop)', !r.log.includes('syncRules') && /extension-reload-guard/.test(r.written) && !r.log.includes('reload'));
r = run('/', { lmExpressEnabled: '1' }, false, { mirrorDenied: true });
check('denied off mirror: show recovery instead of reloading forever', !r.log.includes('reload') && /extension-switch-mirror-unavailable/.test(r.written));
r = run('/', { lmExpressEnabled: '1' }, false, { mirrorSilent: true });
check('silently dropped mirror write cannot authorize an off reload', !r.log.includes('reload') && /extension-switch-mirror-unavailable/.test(r.written));
r = run('/', { lmExpressEnabled: '1' }, false, { guardDenied: true });
check('unavailable off reload guard prevents blind navigation', !r.log.includes('reload') && /extension-switch-mirror-unavailable/.test(r.written));
r = run('/legendmod/', { lmExpressEnabled: '0' }, false, { guardSilent: true });
check('unpersisted redirect guard prevents loop and shows recovery', !r.log.includes('syncRules') && /extension-reload-guard/.test(r.written));
r = run('/legendmod/', { lmExpressEnabled: '0' }, false, { ruleResponse: { on: true }, mirrorDenied: true });
check('competing switch with denied mirror does not reload', !r.log.includes('reload') && /extension-switch-mirror-unavailable/.test(r.written));
r = run('/', { lmExpressEnabled: '0' }, true, { mirrorDenied: true, guardDenied: true });
check('unavailable on mirror or reload guard uses existing guarded late-start path', !r.log.includes('reload') && /LEGEND/.test(r.written) && r.boot().conflict === 'late-start');
r = run('/legendmod/', { lmExpressEnabled: '1' }, true, { session: { 'lmx-vanilla': 'go:' + Date.now() } });
check('agar.io/normal of the userscript (its note): the extension leaves the page to it', r.log.length === 0 && !r.ss['lm-loader-owner'] && !r.written);
r = run('/legendmod/', { lmExpressEnabled: '1' }, true, { session: { 'lmx-vanilla': 'go:' + (Date.now() - 60000) } });
check('...an old note (over 10 s): Legend Mod as usual', /LEGEND/.test(r.written));
r = run('/shop', {}, true);
check('other agar.io pages: left alone', r.log.length === 0 && !r.ss['lm-loader-owner']);
r = run('/hslo', {}, true);
check('userscript modes (/hslo): left alone, not claimed (the userscript may run them)', r.log.length === 0 && !r.ss['lm-loader-owner'] && r.attr() === null);
r = run('/captcha', {}, true);
check('captcha page: stopped at once, no Legend loading screen, the helper page fetched', r.sync.join() === 'open,write,clear' && r.log.indexOf('fetch') > 0);
r = run('/', {}, true, { fails: 1 });
check('a failed download is tried once more, then the page is written', r.log.filter((x) => x === 'fetch').length === 2 && /LEGEND/.test(r.written) && !/Legend Express<\/title>/.test(r.written));
r = run('/', {}, true, { fails: 5 });
check('two failed downloads: the error page (with Try again), no endless retries', r.log.filter((x) => x === 'fetch').length === 2 && /<title>Legend Express<\/title>/.test(r.written) && /status 503/.test(r.written));
check('...the shared error page (lmxLoadErrorPage): <html lang> of the language, the heading, Try again and the switch-off text',
    /<html lang="en">/.test(r.written) && /<h2 id="lmx-error">/.test(r.written) && /<a style="color:#6cf;" href="[^"]+">[^<]+<\/a> &middot; [^<]+<\/p>/.test(r.written));

/* stages and diagnostics in sessionStorage lmx-boot, the same as the userscript's; the init call's readiness signal */
const stages = (x: ExtRunResult): string => (x.boot().states || []).map((s) => s[0]).join(' ');
r = run('/', {}, true);
check('stages: ROUTING TAKEOVER LOADING INITIALIZING, the extension named, an early start', stages(r) === 'ROUTING TAKEOVER LOADING INITIALIZING' && r.boot().loader === 'extension' && r.boot().timing === 'early' && r.boot().source === 'network');
check('the init call signals readiness (lmx-init-ok / lmx-init-missing, as the userscript\'s)', /lmxStarted\(0\)/.test(r.written) && /lmxInit\("ok"\)/.test(r.written) && /lmxInit\("missing",/.test(r.written) && /boot\.initState/.test(r.written));
/* CE-07: ok only when LM.boot.initState === "ready"; waiting stays pending; thrown init, failed state,
 * missing/replaced-stub without ready state, or timeout emit missing once; replaced root stops polling. */
{
    const code = (/<script(?:\s+[^>]*)?>(\(function \(\) \{ var root = document\.documentElement[\s\S]*?\}\)\(\);)<\/script>/.exec(r.written) || [])[1] || '';
    interface AttrRoot {
        attrs: Record<string, string>;
        setAttribute(k: string, v: string): void;
    }
    interface InitFn {
        (this: InitVmCtx): void;
        _lmStub?: boolean;
        _lmStubFailed?: boolean;
    }
    interface InitVmCtx {
        console: { error(): void };
        Event: (this: { type: string }, t: string) => void;
        setTimeout: (fn: () => void) => { fn: (() => void) | null };
        clearTimeout: (h: { fn: (() => void) | null } | null | undefined) => void;
        init: InitFn | undefined;
        LM: { boot: { initState?: string; requiredFailed?: string } };
        _lmBootStatus?: { stage: string; executionFailed?: number; failed?: number };
        _lmStaticInitPending?: boolean;
        window?: InitVmCtx;
        document?: { documentElement: { setAttribute(k: string, v: string): void }; dispatchEvent(e: { type: string }): void };
    }
    const call = (initFn: InitFn | undefined, opts?: { boot?: { initState?: string; requiredFailed?: string } }) => {
        const timers: Array<{ fn: (() => void) | null }> = [];
        const sig: string[] = [];
        const root: AttrRoot = { attrs: {}, setAttribute(k: string, v: string) { this.attrs[k] = v; } };
        const ctx: InitVmCtx = {
            console: { error() { } },
            Event: function (t) { this.type = t; },
            setTimeout: (fn) => { const h = { fn }; timers.push(h); return h; },
            clearTimeout: (h) => { if (h) h.fn = null; },
            init: initFn,
            LM: { boot: Object.assign({}, opts && opts.boot) }
        };
        ctx.window = ctx;
        ctx.document = { documentElement: root, dispatchEvent: (e) => { sig.push(e.type); } };
        vm.runInNewContext(code, ctx);
        return {
            ctx, root, sig,
            tick(n: number) { while (n-- > 0 && timers.length) { const t = timers.shift(); if (t && t.fn) t.fn(); } },
            pendingTimers() { return timers.filter((t) => !!t.fn).length; }
        };
    };
    const stub = (): InitFn => { const f: InitFn = function () { }; f._lmStub = true; return f; };
    const throwing = call(function () { throw new Error('init failed'); });
    const unavailable = call(undefined);
    const requiredFailed = call(function () {}, { boot: { initState: 'failed', requiredFailed: 'boot/dom-setup.js' } });
    const waiting = call(function () { this.LM.boot.initState = 'waiting'; });
    const becomesReady = call(function () { this.LM.boot.initState = 'waiting'; });
    becomesReady.tick(3); const waitSig = becomesReady.sig.join();
    becomesReady.ctx.LM.boot.initState = 'ready'; becomesReady.tick(1);
    becomesReady.ctx.LM.boot.initState = 'failed'; becomesReady.tick(2);
    const becomesFailed = call(function () { this.LM.boot.initState = 'waiting'; });
    becomesFailed.tick(2); becomesFailed.ctx.LM.boot.initState = 'failed'; becomesFailed.tick(1);
    becomesFailed.ctx.LM.boot.initState = 'ready'; becomesFailed.tick(2);
    const stubNoState = call(stub());
    stubNoState.tick(2); stubNoState.ctx.init = function () { }; stubNoState.tick(3);
    const noStateWaitSig = stubNoState.sig.join();
    stubNoState.ctx.LM.boot.initState = 'ready'; stubNoState.tick(1);
    const staleRoot = call(stub());
    staleRoot.tick(2); staleRoot.ctx.document!.documentElement = { setAttribute() { } }; staleRoot.tick(1);
    const stubFailed = call(stub());
    stubFailed.tick(3); stubFailed.ctx.init!._lmStubFailed = true; stubFailed.tick(1);
    const never = call(stub()); never.tick(1199); const beforeCap = never.sig.length; never.tick(1);
    check('...CE-07 state machine: ready ok, thrown/failed/stubFailed/timeout missing once, waiting/unready stub pending, replaced root stops',
        !!code &&
        throwing.sig.join() === 'lmx-init-missing' && throwing.pendingTimers() === 0 &&
        waiting.sig.join() === '' &&
        waitSig === '' && becomesReady.sig.join() === 'lmx-init-ok' && becomesReady.pendingTimers() === 0 &&
        becomesFailed.sig.join() === 'lmx-init-missing' && becomesFailed.pendingTimers() === 0 &&
        noStateWaitSig === '' && stubNoState.sig.join() === 'lmx-init-ok' &&
        staleRoot.sig.join() === '' && staleRoot.pendingTimers() === 0 &&
        stubFailed.sig.join() === 'lmx-init-missing' &&
        beforeCap === 0 && never.sig.join() === 'lmx-init-missing',
        JSON.stringify([throwing.sig, waiting.sig, becomesReady.sig, becomesFailed.sig, noStateWaitSig, stubNoState.sig, staleRoot.sig, stubFailed.sig, beforeCap, never.sig]));
    const barrier = call(function () { this.LM.boot.initState = 'ready'; this._lmBootStatus = { stage: 'loading' }; });
    barrier.tick(3); const barrierPending = barrier.sig.length;
    barrier.ctx._lmBootStatus!.stage = 'ready'; barrier.tick(1);
    check('shared init waits for the page barrier even when init is ready', barrierPending === 0 && barrier.sig.join() === 'lmx-init-ok');
    const barrierCases: Array<[{ stage: string; executionFailed?: number; failed?: number }, string]> = [
        [{ stage: 'failed', executionFailed: 1 }, 'page execution failed'],
        [{ stage: 'failed', failed: 1 }, 'page resource failed'],
        [{ stage: 'stalled' }, 'page startup stalled'],
        [{ stage: 'failed' }, 'page initialization failed']
    ];
    for (const [status, reason] of barrierCases) {
        const rejected = call(function () { this.LM.boot.initState = 'ready'; this._lmBootStatus = status; });
        check('shared page barrier failure: ' + reason, rejected.sig.join() === 'lmx-init-missing' && rejected.root.attrs['data-lmx-init-reason'] === reason && rejected.pendingTimers() === 0);
    }
    const sixCases: Array<[ReturnType<typeof call>, string]> = [
        [throwing, 'init threw'], [unavailable, 'init unavailable'], [requiredFailed, 'required module failed'],
        [becomesFailed, 'init state failed'], [stubFailed, 'init module failed'], [never, 'init readiness timeout']
    ];
    check('shared init signal distinguishes all six fixed failure categories',
        sixCases.every(([x, reason]) => x.sig.join() === 'lmx-init-missing' && x.root.attrs['data-lmx-init-reason'] === reason) && !becomesReady.root.attrs['data-lmx-init-reason']);
    /* #80 AH6: requiredFailed overrides ready=true, and _lmStaticInitPending holds ok until engine init claims it. */
    const readyDespiteReqFail = call(function () {}, { boot: { initState: 'ready', requiredFailed: 'master/master-client.js' } });
    const waitingPending = call(function () { this._lmStaticInitPending = true; this.LM.boot.initState = 'ready'; });
    const pendBlockedSig = waitingPending.sig.join();
    waitingPending.ctx._lmStaticInitPending = false;
    waitingPending.tick(1);
    check('AH6: requiredFailed beats ready and pending static init defers lmx-init-ok until cleared',
        readyDespiteReqFail.sig.join() === 'lmx-init-missing' && readyDespiteReqFail.root.attrs['data-lmx-init-reason'] === 'required module failed' &&
        pendBlockedSig === '' && waitingPending.sig.join() === 'lmx-init-ok');
}
/* CE-02/CE-09: lmxPrepareOrderedWrite removes parser-blocking <script src=...> from document.write HTML
 * while executing blocking external batches (async = false), inline stages, optional failures, and required abort in order. */
{
    const sharedSrc = fs.readFileSync(path.join(__dirname, '..', 'loader', 'shared.js'), 'utf8');
    interface OrderedSharedCtx {
        performance: { timeOrigin: number };
        Date: DateConstructor;
        String: StringConstructor;
        JSON: JSON;
        lmxPrepareOrderedWrite?: (html: string) => string;
        lmxIsOptionalScriptUrl?: (url: string, opt: boolean) => boolean;
    }
    const sctx: OrderedSharedCtx = { performance: { timeOrigin: 1 }, Date, String, JSON };
    vm.runInNewContext(sharedSrc, sctx);
    const realPlay = fs.readFileSync(path.join(__dirname, '..', '..', 'play.html'), 'utf8');
    const orderedPlay = sctx.lmxPrepareOrderedWrite!(realPlay);
    const liveExtTags = orderedPlay.replace(/<!--[\s\S]*?-->/g, '').match(/<script\b(?![^>]*\bapplication\/x-lmx-pending\b)[^>]*\bsrc\s*=/gi) || [];
    check('CE-02/CE-09: play.html transformed by lmxPrepareOrderedWrite has zero live parser-blocking <script src>',
        liveExtTags.length === 0 && /id="lmx-script-runner"/.test(orderedPlay) && orderedPlay.indexOf('"application/ld+json"') > 0 && orderedPlay.indexOf("boot.id = 'lm-boot'") > 0);
    check('CE-02/CE-09: inline-only HTML is returned unchanged by lmxPrepareOrderedWrite',
        sctx.lmxPrepareOrderedWrite!('<html><body><script>window.x=1;</script></body></html>') === '<html><body><script>window.x=1;</script></body></html>');

    interface SimParent {
        replaceChild(newNode: SimNode, oldNode: SimNode): void;
        removeChild(n: SimNode): void;
    }
    interface SimNode {
        tagName?: string;
        attrs: Record<string, string>;
        textContent?: string;
        parentNode: SimParent | null;
        replaceWith?: null;
        async?: boolean;
        defer?: boolean;
        src?: string;
        charset?: string;
        integrity?: string;
        crossOrigin?: string;
        text?: string;
        _text?: string;
        isConnected?: boolean;
        getAttribute?(k: string): string | null;
        setAttribute?(k: string, v: string): void;
        addEventListener?(t: string, fn: () => void): void;
        removeEventListener?(t: string, fn: () => void): void;
        fire?(t: string): void;
    }
    interface SimRoot {
        attrs: Record<string, string>;
        getAttribute(k: string): string | null;
        setAttribute(k: string, v: string): void;
    }
    interface RunnerVmCtx {
        Event: (this: { type: string }, t: string) => void;
        setTimeout: (fn: () => void, ms: number) => { fn: (() => void) | null; ms: number };
        clearTimeout: (h: { fn: (() => void) | null } | null | undefined) => void;
        document: {
            documentElement: SimRoot;
            querySelectorAll(): SimNode[];
            createElement(): SimNode;
            dispatchEvent(e: { type: string }): void;
        };
        window?: RunnerVmCtx;
        LM?: { boot: { initState?: string; requiredFailed?: string } };
        _lmBootStatus?: { stage: string };
    }
    function simulateOrdered(htmlInput: string) {
        const htmlOut = sctx.lmxPrepareOrderedWrite!(htmlInput);
        const markers: SimNode[] = [];
        const markerRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
        let m: RegExpExecArray | null;
        while ((m = markerRe.exec(htmlOut))) {
            const attrs: Record<string, string> = {};
            const attrRe = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
            let am: RegExpExecArray | null;
            while ((am = attrRe.exec(m[1]))) {
                attrs[am[1].toLowerCase()] = am[2] !== undefined ? am[2] : (am[3] !== undefined ? am[3] : (am[4] !== undefined ? am[4] : ''));
            }
            if ('data-lmx-script' in attrs) {
                const node: SimNode = {
                    tagName: 'SCRIPT', attrs, textContent: m[2], parentNode: null,
                    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
                    replaceWith: null
                };
                node.parentNode = {
                    replaceChild(newNode, oldNode) {
                        const idx = markers.indexOf(oldNode);
                        if (idx >= 0) markers[idx] = newNode;
                        newNode.parentNode = this;
                    },
                    removeChild(n) { n.parentNode = null; }
                };
                markers.push(node);
            }
        }
        const runnerMatch = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(htmlOut);
        check('CE-02/CE-09: lmx-script-runner appended', !!runnerMatch);
        const created: SimNode[] = [];
        const executed: string[] = [];
        const timers: Array<{ fn: (() => void) | null; ms: number }> = [];
        const root: SimRoot = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
        const sig: string[] = [];
        const rctx: RunnerVmCtx = {
            Event: function (t) { this.type = t; },
            setTimeout: (fn, ms) => { const h = { fn, ms }; timers.push(h); return h; },
            clearTimeout: (h) => { if (h) h.fn = null; },
            document: {
                documentElement: root,
                querySelectorAll: () => markers.filter((n) => n.attrs && 'data-lmx-script' in n.attrs),
                createElement() {
                    const listeners: Record<string, Array<() => void>> = {};
                    const el: SimNode = {
                        attrs: {}, async: true, defer: false, src: '', text: '', parentNode: null,
                        setAttribute(k, v) { this.attrs[k] = String(v); },
                        addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
                        removeEventListener(t, fn) { if (listeners[t]) listeners[t] = listeners[t].filter((f) => f !== fn); },
                        fire(t) { (listeners[t] || []).slice().forEach((f) => f()); }
                    };
                    Object.defineProperty(el, 'text', {
                        get() { return (this as SimNode)._text || ''; },
                        set(v: string) { (this as SimNode)._text = v; }
                    });
                    created.push(el);
                    return el;
                },
                dispatchEvent: (e) => { sig.push(e.type); }
            }
        };
        rctx.window = rctx;
        markers.forEach((mk) => {
            mk.parentNode = {
                replaceChild(newNode, _oldNode) {
                    newNode.parentNode = this;
                    if (newNode._text) executed.push('inline:' + newNode._text.trim());
                },
                removeChild(n) { n.parentNode = null; }
            };
        });
        vm.runInNewContext(runnerMatch![1], rctx);
        return { htmlOut, rctx, created, executed, timers, root, sig };
    }

    const sample = '<html><head><script>/*before*/</script>' +
        '<script src="https://www.legendmod.ml/lib/jquery-3.7.1.min.js?v=1" charset="utf-8"></script>' +
        '<script src="https://cdn.jsdelivr.net/npm/twemoji.min.js" integrity="sha384-abc" crossorigin="anonymous"></script>' +
        '<script>inlineStep1();</script>' +
        '<script src="https://www.legendmod.ml/LMexpress/addons/opt.js" data-optional></script>' +
        '<script src="https://www.legendmod.ml/LMexpress/LMexpress.js?v=1" nonce="n1"></script>' +
        '<script src="https://www.google.com/recaptcha/api.js?a=1&amp;render=explicit" async defer></script>' +
        '<script>window.init("1.9");</script>' +
        '</head><body></body></html>';
    const sim = simulateOrdered(sample);
    check('CE-02/CE-09: batch 0 spawns blocking ext scripts first (async=false, preserves attrs) without running inline1 prematurely',
        sim.created.length === 2 && sim.created[0].async === false && sim.created[0].charset === 'utf-8' &&
        sim.created[1].integrity === 'sha384-abc' && sim.created[1].crossOrigin === 'anonymous' && sim.executed.length === 0);
    sim.created[0].fire!('load');
    sim.created[1].fire!('error'); /* CDN optional script error must NOT abort! */
    check('CE-02/CE-09: optional CDN failure continues to inline1 then batch 1 (preserves attrs)',
        sim.executed.join() === 'inline:inlineStep1();' && sim.created.length === 5 &&
        sim.created[4].attrs.nonce === 'n1');
    sim.created[3].fire!('error'); /* data-optional addon error must NOT abort! */
    sim.created[4].fire!('load');
    check('CE-02/CE-09: batch 1 settles -> non-blocking recaptcha (& decoded) and inline2 run',
        sim.created.length === 7 && sim.created[5].src === 'https://www.google.com/recaptcha/api.js?a=1&render=explicit' &&
        sim.created[5].async === true && sim.created[5].defer === true &&
        sim.executed.join(',') === 'inline:inlineStep1();,inline:window.init("1.9");' && sim.sig.length === 0);

    const reqFail = simulateOrdered(sample);
    reqFail.created[0].fire!('error'); /* jquery required script error MUST abort */
    check('CE-02/CE-09: required script error aborts later stages and signals required module failed',
        reqFail.executed.length === 0 && reqFail.created[1].parentNode === null &&
        reqFail.rctx.LM!.boot.initState === 'failed' &&
        reqFail.rctx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/lib/jquery-3.7.1.min.js?v=1' &&
        reqFail.root.attrs['data-lmx-init-reason'] === 'required module failed' &&
        reqFail.sig.join() === 'lmx-init-missing');

    const reqTimeout = simulateOrdered(sample);
    reqTimeout.timers[0].fn!();
    check('CE-02/CE-09: stalled required batch times out boundedly and signals required module failed',
        reqTimeout.executed.length === 0 && reqTimeout.root.attrs['data-lmx-init-reason'] === 'required module failed' && reqTimeout.sig.join() === 'lmx-init-missing');

    /* #81 Comment 6 & 7: language script policy alignment, missing/duplicate markers, stale root & barrier stop */
    const langHtml = '<html><head>' +
        '<script src="https://www.legendmod.ml/languages/lm-i18n.js?v=3.7091"></script>' +
        '<script src="https://www.legendmod.ml/languages/lm-en.js?v=3.7091"></script>' +
        '<script src="https://www.legendmod.ml/languages/lm-el.js?v=3.7091"></script>' +
        '<script src="https://evil.example/LMexpress/evil.js"></script>' +
        '</head><body></body></html>';
    const langFail = simulateOrdered(langHtml);
    check('CE-09/Comment 7: lm-i18n.js and lm-en.js are required; other languages and untrusted hosts are optional',
        langFail.created.length === 4 && !sctx.lmxIsOptionalScriptUrl!('https://www.legendmod.ml/languages/lm-i18n.js?v=1', false) &&
        !sctx.lmxIsOptionalScriptUrl!('https://jimboy3100.github.io/languages/lm-en.js?v=1', false) &&
        sctx.lmxIsOptionalScriptUrl!('https://www.legendmod.ml/languages/lm-el.js?v=1', false) &&
        sctx.lmxIsOptionalScriptUrl!('https://evil.example/LMexpress/LMexpress.js', false));
    langFail.created[0].fire!('error');
    check('CE-09/Comment 7: failing lm-i18n.js aborts ordered loader as required module failed',
        langFail.rctx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/languages/lm-i18n.js?v=3.7091' && langFail.sig.join() === 'lmx-init-missing');

    const missMarkerOut = sctx.lmxPrepareOrderedWrite!(sample).replace(/data-lmx-script="0"/, 'data-removed="0"');
    const missRunner = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(missMarkerOut)![1];
    const missRoot: SimRoot = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
    const missSig: string[] = [];
    const missCtx: {
        Event: (this: { type: string }, t: string) => void;
        LM: { boot?: { requiredFailed?: string } };
        setTimeout: (fn: () => void, ms: number) => { fn: () => void; ms: number };
        clearTimeout: () => void;
        document: { documentElement: SimRoot; querySelectorAll(): unknown[]; createElement(): Record<string, unknown>; dispatchEvent(e: { type: string }): void };
        window?: unknown;
    } = {
        Event: function (t) { this.type = t; },
        LM: {},
        setTimeout: (fn, ms) => ({ fn, ms }), clearTimeout() { },
        document: { documentElement: missRoot, querySelectorAll: () => [], createElement: () => ({}), dispatchEvent: (e) => { missSig.push(e.type); } }
    };
    missCtx.window = missCtx;
    vm.runInNewContext(missRunner, missCtx);
    check('CE-09/Comment 6: missing required marker aborts instead of skipping required script',
        missCtx.LM.boot!.requiredFailed === 'https://www.legendmod.ml/lib/jquery-3.7.1.min.js?v=1' && missSig.join() === 'lmx-init-missing');

    const dupHtml = '<html><head><script src="https://www.legendmod.ml/lib/jquery-3.7.1.min.js?v=1"></script></head><body></body></html>';
    const dupOut = sctx.lmxPrepareOrderedWrite!(dupHtml).replace('</body>', '<script type="application/x-lmx-pending" data-lmx-script="0"></script></body>');
    const dupSim = {
        sigs: [] as string[],
        root: { attrs: {} as Record<string, string>, getAttribute(k: string) { return this.attrs[k] || null; }, setAttribute(k: string, v: string) { this.attrs[k] = v; } }
    };
    const dupMarkers = [
        { getAttribute: () => '0', parentNode: { replaceChild() { }, removeChild() { } } },
        { getAttribute: () => '0', parentNode: { replaceChild() { }, removeChild() { } } }
    ];
    const dupCtx: {
        Event: (this: { type: string }, t: string) => void;
        setTimeout: () => Record<string, unknown>;
        clearTimeout: () => void;
        document: { documentElement: SimRoot; querySelectorAll(): typeof dupMarkers; createElement(): Record<string, unknown>; dispatchEvent(e: { type: string }): void };
        window?: unknown;
        LM?: { boot: { requiredFailed?: string } };
    } = {
        Event: function (t) { this.type = t; }, setTimeout: () => ({}), clearTimeout() { },
        document: { documentElement: dupSim.root, querySelectorAll: () => dupMarkers, createElement: () => ({}), dispatchEvent: (e) => { dupSim.sigs.push(e.type); } }
    };
    dupCtx.window = dupCtx;
    vm.runInNewContext(/<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(dupOut)![1], dupCtx);
    check('CE-09/Comment 6: duplicate marker for required script aborts cleanly',
        dupCtx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/lib/jquery-3.7.1.min.js?v=1' && dupSim.sigs.join() === 'lmx-init-missing');

    const staleSim = simulateOrdered(sample);
    const newRoot: SimRoot = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
    staleSim.rctx.document.documentElement = newRoot;
    staleSim.created[0].fire!('load');
    check('CE-09/Comment 6: stale root on load cancels batch timer cleanly without mutating new root or dispatching init-missing',
        staleSim.timers[0].fn === null && staleSim.executed.length === 0 && staleSim.sig.length === 0 && Object.keys(newRoot.attrs).length === 0);

    const staleTimerSim = simulateOrdered(sample);
    const newRoot2: SimRoot = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
    staleTimerSim.rctx.document.documentElement = newRoot2;
    staleTimerSim.timers[0].fn!();
    check('CE-09/Comment 6: stale root on batch timer aborts silently without dispatching init-missing',
        staleTimerSim.executed.length === 0 && staleTimerSim.sig.length === 0 && Object.keys(newRoot2.attrs).length === 0);

    const failedBarrier = simulateOrdered(sample);
    failedBarrier.rctx._lmBootStatus = { stage: 'failed' };
    failedBarrier.created[0].fire!('error');
    check('CE-09/Comment 6: active play.html failed barrier stops runner silently without overwriting failure category',
        failedBarrier.sig.length === 0 && !failedBarrier.root.attrs['data-lmx-init-reason']);

    /* #81 Comment 14: validate full required marker plan upfront & revalidate before every replaceChild */
    const missLateOut = sctx.lmxPrepareOrderedWrite!(sample).replace(/data-lmx-script="4"/, 'data-removed="4"');
    const missLateCreated: Array<{ attrs: Record<string, string>; setAttribute(k: string, v: string): void; addEventListener(): void }> = [];
    const missLateSig: string[] = [];
    const missLateRoot: SimRoot = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
    const missLateCtx: {
        Event: (this: { type: string }, t: string) => void;
        setTimeout: (fn: () => void, ms: number) => { fn: () => void; ms: number };
        clearTimeout: () => void;
        document: { documentElement: SimRoot; querySelectorAll(): unknown[]; createElement(): unknown; dispatchEvent(e: { type: string }): void };
        window?: unknown;
        LM?: { boot: { requiredFailed?: string; initState?: string } };
    } = {
        Event: function (t) { this.type = t; },
        setTimeout: (fn, ms) => ({ fn, ms }), clearTimeout() { },
        document: {
            documentElement: missLateRoot,
            querySelectorAll: () => ['0', '1', '2', '3', '5', '6'].map((id) => ({
                getAttribute: () => id,
                textContent: id === '2' ? 'inlineStep1();' : id === '6' ? 'window.init("1.9");' : '',
                parentNode: { replaceChild() { }, removeChild() { } }
            })),
            createElement: () => {
                const el = { attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, addEventListener() { } };
                missLateCreated.push(el);
                return el;
            },
            dispatchEvent: (e) => { missLateSig.push(e.type); }
        }
    };
    missLateCtx.window = missLateCtx;
    vm.runInNewContext(/<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(missLateOut)![1], missLateCtx);
    check('CE-09/Comment 14: missing later required marker aborts upfront before inserting earlier script 0',
        missLateCreated.length === 0 &&
        missLateCtx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=1' &&
        missLateCtx.LM!.boot.initState === 'failed' && missLateSig.join() === 'lmx-init-missing');

    const dupLateOut = sctx.lmxPrepareOrderedWrite!(sample).replace('</body>', '<script type="application/x-lmx-pending" data-lmx-script="4"></script></body>');
    const dupLateCreated: unknown[] = [];
    const dupLateSig: string[] = [];
    const dupLateRoot: SimRoot = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
    const dupLateCtx: {
        Event: (this: { type: string }, t: string) => void;
        setTimeout: () => Record<string, unknown>;
        clearTimeout: () => void;
        document: { documentElement: SimRoot; querySelectorAll(): unknown[]; createElement(): unknown; dispatchEvent(e: { type: string }): void };
        window?: unknown;
        LM?: { boot: { requiredFailed?: string } };
    } = {
        Event: function (t) { this.type = t; },
        setTimeout: () => ({}), clearTimeout() { },
        document: {
            documentElement: dupLateRoot,
            querySelectorAll: () => ['0', '1', '2', '3', '4', '4', '5', '6'].map((id) => ({
                getAttribute: () => id,
                parentNode: { replaceChild() { }, removeChild() { } }
            })),
            createElement: () => { const el = { setAttribute() { }, addEventListener() { } }; dupLateCreated.push(el); return el; },
            dispatchEvent: (e) => { dupLateSig.push(e.type); }
        }
    };
    dupLateCtx.window = dupLateCtx;
    vm.runInNewContext(/<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(dupLateOut)![1], dupLateCtx);
    check('CE-09/Comment 14: duplicate later required marker aborts upfront before inserting earlier script 0',
        dupLateCreated.length === 0 &&
        dupLateCtx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=1' &&
        dupLateSig.join() === 'lmx-init-missing');

    interface MidParent {
        replaceChild(newNode: MidNode): void;
        removeChild(n: MidNode): void;
    }
    interface MidNode {
        isConnected?: boolean;
        attrs?: Record<string, string>;
        async?: boolean;
        defer?: boolean;
        parentNode?: MidParent | null;
        _src?: string;
        _text?: string;
        src?: string;
        textContent?: string;
        getAttribute?(): string;
        setAttribute?(k: string, v: string): void;
        addEventListener?(t: string, fn: () => void): void;
        removeEventListener?(): void;
        fire?(t: string): void;
    }
    const runMidDetach = (detachMode: 'prevStep' | 'onSrcSet') => {
        const out = sctx.lmxPrepareOrderedWrite!(sample);
        const markers: Record<string, MidNode> = {};
        const order = ['0', '1', '2', '3', '4', '5', '6'];
        const executed: string[] = [];
        const insertedSrc: string[] = [];
        const sig: string[] = [];
        const els: MidNode[] = [];
        const root = {
            attrs: {} as Record<string, string>,
            getAttribute(k: string) { return this.attrs[k] || null; },
            setAttribute(k: string, v: string) { this.attrs[k] = v; },
            contains(n: MidNode | null) { return !!n && n.isConnected !== false; }
        };
        order.forEach((id) => {
            markers[id] = {
                isConnected: true,
                getAttribute: () => id,
                textContent: id === '2' ? 'inlineStep1();' : id === '6' ? 'window.init("1.9");' : '',
                parentNode: {
                    replaceChild(newNode) {
                        newNode.parentNode = this;
                        if (newNode.src) insertedSrc.push(newNode.src);
                        if (newNode._text) executed.push(newNode._text.trim());
                        if (detachMode === 'prevStep' && id === '3') markers['4'].isConnected = false;
                    },
                    removeChild(n) { n.parentNode = null; }
                }
            };
        });
        const ctx: {
            Event: (this: { type: string }, t: string) => void;
            setTimeout: (fn: () => void, ms: number) => { fn: () => void; ms: number };
            clearTimeout: () => void;
            document: {
                documentElement: typeof root;
                querySelectorAll(): MidNode[];
                createElement(): MidNode;
                dispatchEvent(e: { type: string }): void;
            };
            window?: unknown;
            LM?: { boot: { requiredFailed?: string } };
        } = {
            Event: function (t) { this.type = t; },
            setTimeout: (fn, ms) => ({ fn, ms }), clearTimeout() { },
            document: {
                documentElement: root,
                querySelectorAll: () => order.map((id) => markers[id]),
                createElement: () => {
                    const l: Record<string, Array<() => void>> = {};
                    const el: MidNode = {
                        attrs: {}, async: true, defer: false, parentNode: null,
                        setAttribute(k, v) { this.attrs![k] = v; },
                        addEventListener(t, fn) { (l[t] = l[t] || []).push(fn); },
                        removeEventListener() { },
                        fire(t) { (l[t] || []).slice().forEach((f) => f()); }
                    };
                    Object.defineProperty(el, 'src', {
                        get() { return (this as MidNode)._src || ''; },
                        set(v: string) {
                            (this as MidNode)._src = v;
                            if (detachMode === 'onSrcSet' && /jquery-3\.7\.1/.test(v)) markers['0'].isConnected = false;
                        }
                    });
                    Object.defineProperty(el, 'text', { get() { return (this as MidNode)._text || ''; }, set(v: string) { (this as MidNode)._text = v; } });
                    els.push(el);
                    return el;
                },
                dispatchEvent: (e) => { sig.push(e.type); }
            }
        };
        ctx.window = ctx;
        vm.runInNewContext(/<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(out)![1], ctx);
        if (detachMode === 'prevStep') { els[0].fire!('load'); els[1].fire!('load'); }
        return { ctx, executed, insertedSrc, sig, els };
    };
    const detachPrev = runMidDetach('prevStep');
    const detachSrcSet = runMidDetach('onSrcSet');
    check('CE-09/Comment 14: marker detached mid-batch before replaceChild aborts cleanly without running init',
        !detachPrev.insertedSrc.includes('https://www.legendmod.ml/LMexpress/LMexpress.js?v=1') &&
        detachPrev.els[3].parentNode === null &&
        detachPrev.executed.join() === 'inlineStep1();' &&
        detachPrev.ctx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=1' &&
        detachPrev.sig.join() === 'lmx-init-missing');
    check('CE-09/Comment 14: per-insertion revalidation right before replaceChild stops detached script 0',
        detachSrcSet.insertedSrc.length === 0 && detachSrcSet.executed.length === 0 &&
        detachSrcSet.ctx.LM!.boot.requiredFailed === 'https://www.legendmod.ml/lib/jquery-3.7.1.min.js?v=1' &&
        detachSrcSet.sig.join() === 'lmx-init-missing');
}
/* Real modules/boot/init.js state transitions (ready, missing/throwing mandatory step, bounded wait, single observer, stale root, requiredFailed) */
{
    const initMod = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'boot', 'init.js'), 'utf8');
    interface MockObserver {
        cb: () => void;
        disconnected: boolean;
        observed: unknown;
        observe(target: unknown): void;
        disconnect(): void;
    }
    interface BootVmCtx {
        console: { log(): void; error(): void };
        localStorage: { getItem(): null; setItem(): void };
        MutationObserver: (this: MockObserver, cb: () => void) => MockObserver;
        setTimeout: (fn: () => void, ms: number) => { fn: (() => void) | null; ms: number };
        clearTimeout: (t: { fn: (() => void) | null } | null | undefined) => void;
        $: () => {
            val(): string;
            text(): unknown;
            html(): unknown;
            css(): unknown;
            blur(): void;
            tooltip(): void;
            children(): { show(): void };
            show(): void;
            hide(): void;
            change(): void;
        };
        LM: {
            boot: {
                buildDom?: (() => void) | undefined;
                bindEvents?: (() => void) | undefined;
                requiredFailed?: string;
                initState?: string;
                initError?: string;
            };
        };
        _built?: boolean;
        _bound?: boolean;
        LMstarted?: boolean;
        init?: (v: string, l: string) => void;
        startLM?: (v: string, l: string) => void;
        window?: BootVmCtx;
        document?: {
            documentElement: { id: string } | null;
            getElementById(id: string): Record<string, unknown> | null;
            addEventListener(): void;
            removeEventListener(): void;
        };
    }
    function runBoot(opts?: { msgBox?: boolean; noBuildDom?: boolean; throwDom?: boolean; noBindEvents?: boolean; requiredFailed?: string; noRoot?: boolean }) {
        const o = opts || {};
        let msgBox = !!o.msgBox;
        const observers: MockObserver[] = [];
        const timers: Array<{ fn: (() => void) | null; ms: number }> = [];
        const rootA = { id: 'rootA' };
        const rootB = { id: 'rootB' };
        const ctx: BootVmCtx = {
            console: { log() { }, error() { } },
            localStorage: { getItem: () => null, setItem() { } },
            MutationObserver: function (cb) {
                const obs: MockObserver = { cb, disconnected: false, observed: null, observe(target) { this.observed = target; }, disconnect() { this.disconnected = true; } };
                observers.push(obs);
                return obs;
            },
            setTimeout: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
            clearTimeout: (t) => { if (t) t.fn = null; },
            $: () => ({ val: () => '', text() { return this; }, html() { return this; }, css() { return this; }, blur() { }, tooltip() { }, children: () => ({ show() { } }), show() { }, hide() { }, change() { } }),
            LM: {
                boot: Object.assign({
                    buildDom: o.noBuildDom ? undefined : (o.throwDom ? () => { throw new Error('dom boom'); } : () => { ctx._built = true; }),
                    bindEvents: o.noBindEvents ? undefined : () => { ctx._bound = true; }
                }, o.requiredFailed ? { requiredFailed: o.requiredFailed } : {})
            }
        };
        ctx.window = ctx;
        ctx.document = {
            documentElement: o.noRoot ? null : rootA,
            getElementById: (id) => (id === 'message-box' && msgBox ? {} : null),
            addEventListener() { },
            removeEventListener() { }
        };
        vm.createContext(ctx);
        vm.runInContext(initMod, ctx);
        return {
            ctx, observers, timers, rootA, rootB,
            setMsgBox(v: boolean) { msgBox = v; },
            fireObserver() { observers.forEach((obs) => { if (!obs.disconnected) obs.cb(); }); },
            fireTimers() { while (timers.length) { const t = timers.shift(); if (t && t.fn) t.fn(); } }
        };
    }
    const syncOk = runBoot({ msgBox: true }); syncOk.ctx.init!('1.9.2', 'extension');
    const failDom = runBoot({ msgBox: true, throwDom: true }); failDom.ctx.init!('1.9.2', 'extension'); failDom.ctx.startLM!('1.9.2', 'extension');
    const noDomMod = runBoot({ msgBox: true, noBuildDom: true }); noDomMod.ctx.init!('1.9.2', 'extension');
    const waited = runBoot({ msgBox: false }); waited.ctx.init!('1.9.2', 'extension'); waited.ctx.init!('1.9.2', 'extension');
    const waitState = waited.ctx.LM.boot.initState;
    waited.setMsgBox(true); waited.fireObserver();
    const timedOut = runBoot({ msgBox: false }); timedOut.ctx.init!('1.9.2', 'extension'); timedOut.fireTimers();
    const stale = runBoot({ msgBox: false }); stale.ctx.init!('1.9.2', 'extension'); stale.ctx.document!.documentElement = stale.rootB; stale.setMsgBox(true); stale.fireObserver();
    const reqFail = runBoot({ msgBox: true, requiredFailed: 'boot/dom-setup.js' }); reqFail.ctx.init!('1.9.2', 'extension');
    check('modules/boot/init.js: real init tracks ready, failed on error/missing owner/timeout/requiredFailed, single observer on documentElement',
        syncOk.ctx.LM.boot.initState === 'ready' && !!syncOk.ctx._built && !!syncOk.ctx._bound &&
        failDom.ctx.LM.boot.initState === 'failed' && /dom boom/.test(failDom.ctx.LM.boot.initError || '') &&
        noDomMod.ctx.LM.boot.initState === 'failed' &&
        waitState === 'waiting' && waited.observers.length === 1 && waited.observers[0].observed === waited.rootA && waited.ctx.LM.boot.initState === 'ready' && waited.observers[0].disconnected &&
        timedOut.ctx.LM.boot.initState === 'failed' && timedOut.observers[0].disconnected &&
        stale.ctx.LM.boot.initState === 'waiting' && stale.observers[0].disconnected &&
        reqFail.ctx.LM.boot.initState === 'failed' && !reqFail.ctx.LMstarted);
}
r.fire('lmx-init-ok');
check('...READY when init ran', stages(r) === 'ROUTING TAKEOVER LOADING INITIALIZING READY');
r.tick(135000);
check('readiness watchdog is cancelled after a valid signal', / READY$/.test(stages(r)));
r = run('/', {}, true);
r.tick(135000);
check('missing readiness signal is diagnosed without rewriting or reloading', / FAILED$/.test(stages(r)) && r.boot().info === 'init signal timeout' && r.pages.length === 2 && !r.log.includes('reload'));
r.fire('lmx-init-ok');
check('late readiness signal can recover the diagnostic', / READY$/.test(stages(r)));
r = run('/', {}, true);
r.fire('lmx-init-missing');
check('...FAILED (init missing) for legacy signals without a category', / FAILED$/.test(stages(r)) && r.boot().info === 'init missing');
r = run('/', {}, true, { initReason: 'required module failed' }); r.fire('lmx-init-missing');
check('extension diagnostics preserve recognized readiness failure categories', / FAILED$/.test(stages(r)) && r.boot().info === 'required module failed');
r = run('/', {}, true, { initReason: 'arbitrary page text' }); r.fire('lmx-init-missing');
check('extension diagnostics reject arbitrary page-supplied reason text', r.boot().info === 'init missing');
r = run('/', {}, true, { fails: 5 });
check('two failed downloads: FAILED with the reason', / FAILED$/.test(stages(r)) && /status 503/.test(r.boot().info || ''));
r = run('/', { lmExpressEnabled: '0' }, true);
check('switched on since the last visit: RECOVERY (one reload)', stages(r) === 'ROUTING RECOVERY' && r.boot().info === 'late');
r = run('/', { lmExpressEnabled: '0' }, true, { session: { lmExpressReload: String(Date.now()) } });
check('...taken over late after it: a late start recorded', r.boot().timing === 'late' && r.boot().conflict === 'late-start' && /TAKEOVER LOADING INITIALIZING$/.test(stages(r)));
r = run('/captcha', {}, true);
check('captcha page: READY once written', / READY$/.test(stages(r)));

/* agar.io's head already ran (Firefox runs the content scripts in an agar.io tab already open when the extension is
 * installed, enabled or updated; a switch turned on late): its AdinPlay tag may start its ad SDK after the takeover,
 * and its interstitial (no ad unit: GPT's "defineOutOfPageSlot(undefined, 5)") is switched off in agar.io's world,
 * in the takeover page and first in the Legend page's <head>; an early start writes no such script */
const AD_GUARD = '<script>try { if (window.aiptag) window.aiptag.disableInterstitialAd = true; } catch (e) { }</script>';
const agarHead = (): FakeScriptInfo => { const html = {}; const head = { parentNode: html, nextSibling: null }; return { src: '', type: '', async: false, defer: false, parentNode: head, nextSibling: {} }; };
const HEADED = '<!doctype html><html><head><title>x</title><script src="https://www.legendmod.ml/LMexpress/LMexpress.js?v=3.700"></script></head><body>LEGEND' + 'x'.repeat(1200) + '</body></html>';
const guardIn = (page: string): boolean => page.indexOf(AD_GUARD) >= 0;
r = run('/', {}, true, { data: HEADED, scripts: [agarHead()] });
check('agar.io\'s inline head script ran (partial): the takeover page switches AdinPlay\'s interstitial off', r.pages[0] === '<!DOCTYPE html><html><head>' + AD_GUARD + '</head><body></body></html>' && r.boot().timing === 'partial');
check('...and the Legend page again, first in its <head> (before its own scripts), once', r.pages[1].indexOf('<head>' + AD_GUARD + '<title>') > 0 && r.pages[1].split(AD_GUARD).length === 2 && /LEGEND/.test(r.pages[1]));
r = run('/', {}, true, { data: HEADED, scripts: [agarHead()], writer: true });
check('...with writer.js both go through it (agar.io\'s own world, Firefox)', r.log.indexOf('open') < 0 && r.pages.length === 2 && r.pages.every((p) => /^writer:/.test(p) && guardIn(p)));
r = run('/', {}, true, { data: HEADED, ready: 'complete' });
check('agar.io\'s whole page ran (content scripts run in an open tab): late, guarded', r.boot().timing === 'late' && guardIn(r.pages[0]) && guardIn(r.pages[1]));
r = run('/legendmod/', {}, true, { data: HEADED, ready: 'interactive' });
check('...at agar.io/legendmod/ too (the rule\'s target)', guardIn(r.pages[0]) && guardIn(r.pages[1]));
r = run('/captcha', {}, true, { ready: 'complete' });
check('...and the captcha page\'s takeover', guardIn(r.pages[0]));
r = run('/', { lmExpressEnabled: '0' }, true, { data: HEADED, session: { lmExpressReload: String(Date.now()) } });
check('switched on since the last visit, taken over late (no reload): guarded too', r.boot().timing === 'late' && guardIn(r.pages[0]) && guardIn(r.pages[1]));
r = run('/', {}, true, { data: HEADED });
check('an early start (nothing of agar.io ran): no script in the takeover page, none added to the Legend page', r.boot().timing === 'early' && !/<script/i.test(r.pages[0]) && !guardIn(r.pages[1]));
r = run('/', {}, true, { data: HEADED, scripts: [Object.assign(agarHead(), { async: true })] });
check('...an extension\'s own (async) script is not agar.io\'s: early', r.boot().timing === 'early' && !guardIn(r.pages.join('')));
r = run('/shop', {}, true, { ready: 'complete' });
check('other agar.io pages: left alone, even late', r.log.length === 0);
/* the switch is set only on agar.io's own aiptag: never made, never replaced (agar.io's head expects its cmd queue) */
const guardCode = AD_GUARD.replace(/<\/?script>/g, '');
const noTag: { window?: unknown } = {}; noTag.window = noTag; vm.runInNewContext(guardCode, noTag);
const cmd: unknown[] = [];
const tag: { cmd: unknown[]; disableInterstitialAd?: boolean } = { cmd };
const withTag: { aiptag: typeof tag; window?: unknown } = { aiptag: tag }; withTag.window = withTag; vm.runInNewContext(guardCode, withTag);
check('the guard: no aiptag made where agar.io had none; agar.io\'s own aiptag kept, with its cmd queue, switch set', !('aiptag' in noTag) &&
    withTag.aiptag === tag && tag.cmd === cmd && tag.disableInterstitialAd === true && Object.keys(tag).join() === 'cmd,disableInterstitialAd');
check('the guard is the shared LMX_AD_GUARD (developers/loader/shared.js), the same as the userscript\'s', r.ctx.LMX_AD_GUARD === AD_GUARD);
r = run('/', {}, true, { session: { 'lm-loader-owner': 'userscript:' + ORIGIN, 'lmx-boot': '{"loader":"userscript"}' } });
check('a page of the userscript: its own lmx-boot record is left as it is', r.ss['lmx-boot'] === '{"loader":"userscript"}');
r = run('/shop', {}, true);
check('other agar.io pages: no lmx-boot record', !('lmx-boot' in r.ss));

/* the release cache (as the userscript's): the last Legend page in chrome.storage.local, record from the shared part */
const sharedSrc = fs.readFileSync(path.join(__dirname, '..', 'loader', 'shared.js'), 'utf8');
interface SharedReleaseCtx {
    performance: { timeOrigin: number };
    Date: DateConstructor;
    String: StringConstructor;
    JSON: JSON;
    LMX_FRESH_WAIT_MS?: number;
    lmxMakeRelease?: (html: string, page: string) => ReleaseRecord;
    lmxUsableRelease?: (rec: ReleaseRecord, page: string) => boolean;
    lmxChecksum?: (html: string) => number;
    lmxReleaseId?: (rec: ReleaseRecord) => { sum: number; [k: string]: unknown };
}
const sharedCtx: SharedReleaseCtx = { performance: { timeOrigin: 1 }, Date, String, JSON };
vm.runInNewContext(sharedSrc, sharedCtx);
const PAGE = 'https://www.legendmod.ml/play.html?2';
const legendHtml = (tag: string, v: string): string => '<!doctype html><html><head><script src="https://www.legendmod.ml/LMexpress/LMexpress.js?v=' + v + '"></script></head><body>' + tag + 'x'.repeat(1200) + '</body></html>';
const savedRelease = (tag: string, extra?: Partial<ReleaseRecord>): ReleaseRecord => Object.assign(sharedCtx.lmxMakeRelease!(legendHtml(tag, '3.700'), PAGE), extra || {});
const FRESH = legendHtml('FRESHPAGE', '3.701');
r = run('/', {}, true, { data: FRESH });
check('release cache: the saved release is asked for with the switch on the Legend page only', r.asked.join() === 'enabled,release-2' && run('/captcha', {}, true).asked.join() === 'enabled');
check('release cache: no saved release: the download is written and saved for the next visit', /FRESHPAGE/.test(r.written) && r.boot().source === 'network' && r.boot().release === '3.701' &&
    !!r.saved() && r.saved()!['release-2'].html === FRESH && sharedCtx.lmxUsableRelease!(r.saved()!['release-2'], PAGE));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), data: FRESH, slow: true });
check('release cache: a download slower than ' + sharedCtx.LMX_FRESH_WAIT_MS + ' ms: the saved release starts at once (fast init)', /CACHEDPAGE/.test(r.written) && !/FRESHPAGE/.test(r.written) && r.boot().source === 'cache' && r.boot().release === '3.700' && /init\("1\.8\.4", "extension"\)/.test(r.written));
check('...and the new release is saved for the next visit', !!r.saved() && r.saved()!['release-2'].html === FRESH);
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), data: FRESH });
check('release cache: a quick download wins: a new release at once', /FRESHPAGE/.test(r.written) && !/CACHEDPAGE/.test(r.written) && r.boot().source === 'network' && !!r.saved());
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), fails: 5 });
check('release cache: server down (network failure): the saved release, no error page, no second try', /CACHEDPAGE/.test(r.written) && !/Legend Express<\/title>/.test(r.written) && r.log.filter((x) => x === 'fetch').length === 1 && r.boot().source === 'cache');
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE', { time: Date.now() - 4 * 24 * 3600 * 1000 }), data: FRESH, slow: true });
check('release cache: a saved release older than 3 days does not run before the download', /FRESHPAGE/.test(r.written) && !/CACHEDPAGE/.test(r.written));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE', { time: Date.now() - 4 * 24 * 3600 * 1000 }), fails: 5 });
check('...but still when the download fails (stale)', /CACHEDPAGE/.test(r.written) && r.boot().source === 'stale');
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE', { sum: 1 }), data: FRESH, slow: true });
check('release cache: a damaged saved release (checksum) is dropped, never run', r.log.indexOf('drop') >= 0 && /FRESHPAGE/.test(r.written) && !/CACHEDPAGE/.test(r.written) && r.boot().conflict === 'cache-damaged');
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE', { page: 'https://www.legendmod.ml/play.html?1' }), fails: 5 });
check('release cache: a release of another page address (pageVersion) is not used', !/CACHEDPAGE/.test(r.written) && /<title>Legend Express<\/title>/.test(r.written));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), data: '<html><body>portal login</body></html>' });
check('release cache: a download that is not a Legend page (a portal) gives way to the saved release', /CACHEDPAGE/.test(r.written) && !/portal/.test(r.written) && !r.saved());
r = run('/', {}, true, { data: '<html><body>portal login</body></html>' });
check('invalid download without cache: retry once, fail visibly, never write portal HTML', r.log.filter((x) => x === 'fetch').length === 2 && !/portal login/.test(r.written) && /invalid-legend-page/.test(r.written) && / FAILED$/.test(stages(r)) && !r.saved());
r = run('/', {}, true, { data: '' });
check('empty successful download: same bounded failure, no invalid init', r.log.filter((x) => x === 'fetch').length === 2 && / FAILED$/.test(stages(r)) && !/INITIALIZING/.test(stages(r)));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), fails: 5 });
r.fire('lmx-init-missing');
check('release cache: a saved release that does not start the mod is dropped and the page loaded once more', r.log.slice(-2).join() === 'drop,reload' && / RECOVERY$/.test(stages(r)) && r.boot().info === 'cache');
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), fails: 5, removeThrows: true });
r.fire('lmx-init-missing');
check('cache removal exception does not trigger a futile reload', !r.log.includes('reload') && r.boot().info === 'cache removal unavailable');
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), fails: 5, removeSilent: true });
r.fire('lmx-init-missing'); r.tick(10000);
check('cache removal timeout is bounded without a futile reload', !r.log.includes('reload') && r.boot().info === 'cache removal unavailable');
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), fails: 5, session: { lmExpressCacheReload: String(Date.now()) } });
r.fire('lmx-init-missing');
check('...at most once in 10 s (no reload loop): dropped, FAILED', r.log.indexOf('reload') < 0 && r.log.indexOf('drop') >= 0 && / FAILED$/.test(stages(r)));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), fails: 5, session: { lmExpressCacheReload: String(Date.now() - 130000), lmExpressCacheRecoveryPending: '1' } });
r.fire('lmx-init-missing');
check('cache recovery remains bounded even after a two-minute init failure', !r.log.includes('reload') && / FAILED$/.test(stages(r)));
r = run('/', {}, true, { session: { lmExpressCacheRecoveryPending: '1' } });
r.fire('lmx-init-ok');
check('successful init re-arms future cache recovery', !r.ss.lmExpressCacheRecoveryPending && / READY$/.test(stages(r)));
r = run('/', {}, true, { data: FRESH });
r.fire('lmx-init-missing');
check('release cache: a downloaded page that does not start: no reload, nothing dropped', r.log.indexOf('reload') < 0 && r.log.indexOf('drop') < 0 && / FAILED$/.test(stages(r)));
const v1Old = savedRelease('OLD', { format: 1 }); v1Old.sum = sharedCtx.lmxChecksum!(v1Old.html);
check('release cache: prior format v1 without initState contract is rejected', !sharedCtx.lmxUsableRelease!(v1Old, PAGE));

/* the single-owner record: "<extension|userscript>:<performance.timeOrigin>" */
r = run('/', {}, true, { session: { 'lm-loader-owner': 'userscript:' + ORIGIN } });
check('the userscript owns this page load (sessionStorage): the extension does nothing at all', r.log.length === 0 && r.ss['lm-loader-owner'] === 'userscript:' + ORIGIN && r.attr() === null);
r = run('/', {}, true, { attr: 'userscript:' + ORIGIN });
check('the userscript owns this page load (html attribute only): the extension does nothing at all', r.log.length === 0 && !r.ss['lm-loader-owner']);
r = run('/', { lmExpressEnabled: '1' }, false, { session: { 'lm-loader-owner': 'userscript:' + ORIGIN } });
check('...not even the reload of an out-of-date switch', r.log.length === 0);
r = run('/legendmod', { lmExpressEnabled: '0' }, false, { session: { 'lm-loader-owner': 'userscript:' + ORIGIN } });
check('...nor the way back to agar.io with the switch off', r.log.length === 0 && r.ctx.location.href === 'https://agar.io/legendmod');
r = run('/', {}, true, { session: { 'lm-loader-owner': 'userscript:1699999999999.5' } });
check('a record of an earlier page load (another timeOrigin): taken over, record replaced', /LEGEND/.test(r.written) && r.ss['lm-loader-owner'] === 'extension:' + ORIGIN);
r = run('/', {}, true, { session: { 'lm-loader-owner': 'extension:' + ORIGIN } });
check('its own record: taken over as usual', /LEGEND/.test(r.written));
r = run('/', {}, true, { ready: 'complete', session: { 'lm-loader-owner': 'extension:' + ORIGIN }, attr: 'extension:' + ORIGIN });
check('its own record of this page load after the page was parsed (Firefox ran it again in an open tab): the running page is left alone', r.log.length === 0 && !r.written);
r = run('/', { lmExpressEnabled: '0' }, true, { session: { lmExpressReload: String(Date.now()) } });
check('switched on late: claimed when it takes over', r.ss['lm-loader-owner'] === 'extension:' + ORIGIN);

/* rules_legend.json: only agar.io/ itself (Legend Mod's address), only the top page */
const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'rules_legend.json'), 'utf8')) as RuleEntry[];
const redirect = rules.find((x) => x.action.type === 'redirect')!;
const header = rules.find((x) => x.action.type === 'modifyHeaders')!;
const ruleRe = new RegExp(redirect.condition.regexFilter);
const headerRe = new RegExp(header.condition.regexFilter);
const sub = (u: string): string => u.replace(ruleRe, redirect.action.redirect!.regexSubstitution.replace(/\\(\d)/g, '$$$1'));
check('rule: agar.io/ and agar.io/?query go to agar.io/legendmod/ with the query', ruleRe.test('https://agar.io/') && sub('https://agar.io/') === 'https://agar.io/legendmod/' &&
    sub('https://agar.io/?sip=1.2.3.4:1500&pass=x') === 'https://agar.io/legendmod/?sip=1.2.3.4:1500&pass=x');
check('rule: nothing else of agar.io (other modes, agar.io\'s files, the auth and captcha pages)', !['https://agar.io/normal', 'https://agar.io/hslo', 'https://agar.io/legendmod', 'https://agar.io/legendmod/',
    'https://agar.io/captcha', 'https://agar.io/agario.core.js', 'https://agar.io/mc/agario.js', 'https://agar.io/bundle_end.b1b02ab7da05e612b2ea.js', 'https://agar.io/index.html', 'https://www.agar.io/',
    'https://agar.io.evil.example/', 'http://agar.io/', 'https://accounts.google.com/?r=https://agar.io/'].some((u) => ruleRe.test(u)));
check('rule: top page only (never agar.io in a frame of another mod, never scripts or XHR)', redirect.condition.resourceTypes.join() === 'main_frame');
check('header rule: UTF-8 only on the Legend and captcha pages (agar.io\'s 404 page has no charset)', ['https://agar.io/legendmod/', 'https://agar.io/legendmod/?sip=1', 'https://agar.io/legendmod', 'https://agar.io/captcha'].every((u) => headerRe.test(u)) &&
    !['https://agar.io/', 'https://agar.io/hslo', 'https://agar.io/legendmodx', 'https://agar.io/captcha.js', 'https://agar.io/agario.core.js'].some((u) => headerRe.test(u)) &&
    header.condition.resourceTypes.join() === 'main_frame,sub_frame' && header.action.responseHeaders!.length === 1 && /charset=utf-8/.test(header.action.responseHeaders![0].value));
check('manifest: the rule set is declared and enabled; the rule follows the switch (background.js)', manifest.declarative_net_request.rule_resources.some((x) => x.id === 'legend_page' && x.path === 'rules_legend.json' && x.enabled) &&
    /updateEnabledRulesets/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'background.js'), 'utf8')));

/* SEC-02: the network rules act only for the pages the extension runs on. A rule that rewrites headers or
 * redirects names its initiators (hosts of the content scripts), or touches only top pages and frames;
 * otherwise any site the player visits could open WebSockets that pass these servers' Origin check. Every
 * host permission is used by a content script, a rule or the worker's fetch allowlist (isAllowedUrl). */
const extDir = path.join(__dirname, '..', '..', 'LMexpress', 'extension');
const ruleSets = manifest.declarative_net_request.rule_resources.map((x) => ({ id: x.id, rules: JSON.parse(fs.readFileSync(path.join(extDir, x.path), 'utf8')) as DnrRule[] }));
const allRules = ruleSets.flatMap((set) => set.rules.map((rule) => ({ set: set.id, rule })));
/* host of a match pattern / host permission; sub: the pattern also covers its subdomains (*.host) */
const patternHost = (p: string): { host: string; sub: boolean } | null => {
    const m = /^(?:\*|https?|wss?):\/\/(\*\.)?([a-z0-9.-]+)\/.*$/.exec(p);
    return m ? { host: m[2], sub: !!m[1] } : null;
};
const hostIn = (host: string, p: { host: string; sub: boolean } | null): boolean => !!p && (host === p.host || (p.sub && host.endsWith('.' + p.host)));
const csHosts = cs.flatMap((x) => x.matches).map(patternHost);
/* the hosts a rule's requests go to; sub: the condition also matches their subdomains */
const ruleHosts = (rule: DnrRule): Array<{ host: string; sub: boolean }> => {
    const c = rule.condition;
    const out = (c.requestDomains || []).map((host) => ({ host, sub: true }));
    const filter = c.urlFilter ? /^\|\|([a-z0-9.-]+)/.exec(c.urlFilter) : null;
    if (filter) out.push({ host: filter[1], sub: true });
    const regex = c.regexFilter ? /^\^https?:\/\/((?:[a-z0-9-]|\\\.)+)\//.exec(c.regexFilter) : null;
    if (regex) out.push({ host: regex[1].replace(/\\\./g, '.'), sub: false });
    return out;
};
const frameOnly = (rule: DnrRule): boolean => !!rule.condition.resourceTypes && rule.condition.resourceTypes.length > 0 &&
    rule.condition.resourceTypes.every((t) => t === 'main_frame' || t === 'sub_frame');
const scoped = (rule: DnrRule): boolean => (rule.action.type !== 'modifyHeaders' && rule.action.type !== 'redirect') || frameOnly(rule) ||
    (!!rule.condition.initiatorDomains && rule.condition.initiatorDomains.length > 0);
check('SEC-02 rule scope: a header or redirect rule for any initiator and request type is refused; frame-only and agar.io-initiated ones pass',
    !scoped({ id: 9, action: { type: 'modifyHeaders' }, condition: { requestDomains: ['senpa.io'], resourceTypes: ['websocket'] } }) &&
    !scoped({ id: 9, action: { type: 'redirect' }, condition: { urlFilter: '||agar.io/' } }) &&
    !scoped({ id: 9, action: { type: 'modifyHeaders' }, condition: { urlFilter: '||agar.io/', initiatorDomains: [] } }) &&
    scoped({ id: 9, action: { type: 'modifyHeaders' }, condition: { regexFilter: '^https://agar\\.io/', resourceTypes: ['main_frame', 'sub_frame'] } }) &&
    scoped({ id: 9, action: { type: 'modifyHeaders' }, condition: { requestDomains: ['senpa.io'], initiatorDomains: ['agar.io'], resourceTypes: ['websocket'] } }));
const unscoped = allRules.filter((x) => !scoped(x.rule)).map((x) => x.set + '#' + x.rule.id);
check('SEC-02: every modifyHeaders / redirect rule of every rule set has initiatorDomains or is main_frame/sub_frame only', allRules.length >= 4 && unscoped.length === 0, unscoped.join(' '));
const strayInitiators = allRules.flatMap((x) => (x.rule.condition.initiatorDomains || []).filter((h) => !csHosts.some((p) => hostIn(h, p))).map((h) => x.set + '#' + x.rule.id + ':' + h));
check('SEC-02: every initiatorDomains host is a host the content scripts run on', allRules.some((x) => !!x.rule.condition.initiatorDomains) && strayInitiators.length === 0, strayInitiators.join(' '));
const bgSource = fs.readFileSync(path.join(extDir, 'background.js'), 'utf8');
const allowedMatch = /const allowedOrigins = (\[[^\]]*\]);/.exec(bgSource);
const allowedHosts = allowedMatch ? (JSON.parse(allowedMatch[1].replace(/'/g, '"')) as string[]).map((o) => new URL(o).hostname) : [];
const usedHosts = csHosts.filter((p): p is { host: string; sub: boolean } => !!p).map((p) => p.host)
    .concat(allRules.flatMap((x) => ruleHosts(x.rule).map((h) => h.host).concat(x.rule.condition.initiatorDomains || [])), allowedHosts);
const unusedPermissions = manifest.host_permissions.filter((hp) => !usedHosts.some((h) => hostIn(h, patternHost(hp))));
check('SEC-02: every host permission is used by a content script, a rule or isAllowedUrl (background.js allowedOrigins)',
    allowedHosts.length === 2 && manifest.host_permissions.length > 0 && unusedPermissions.length === 0, unusedPermissions.join(' '));
/* Chrome applies a header or redirect rule only where the extension has host access to the request and its initiator */
const uncovered = allRules.flatMap((x) => ruleHosts(x.rule).filter((h) => !manifest.host_permissions.some((hp) => {
    const p = patternHost(hp);
    return !!p && (h.sub ? p.sub && hostIn(h.host, p) : hostIn(h.host, p));
})).map((h) => h.host).concat((x.rule.condition.initiatorDomains || []).filter((h) => !manifest.host_permissions.some((hp) => hostIn(h, patternHost(hp))))));
check('SEC-02: every host a rule acts on (with its subdomains where the rule matches them) and every initiator has a host permission', uncovered.length === 0, uncovered.join(' '));
const originRules = (ruleSets.find((x) => x.id === 'sigmally_origin') || { rules: [] }).rules;
check('SEC-02: the Origin rules only set Origin on WebSockets opened from agar.io, to Sigmally and Senpa only',
    originRules.length === 2 && originRules.every((r) => r.action.type === 'modifyHeaders' && (r.action.requestHeaders || []).map((h) => h.header).join() === 'Origin' &&
        (r.condition.resourceTypes || []).join() === 'websocket' && (r.condition.initiatorDomains || []).join() === 'agar.io') &&
    originRules.flatMap(ruleHosts).map((h) => h.host).sort().join() === 'senpa.io,sigmally.com');
/* mi.com was a Senpa alias in the rules: Legend Mod's client connects mi.com addresses to senpa.io, so no rule or permission needs it */
check('SEC-02: no mi.com rule or host permission; the client turns a mi.com Senpa address into senpa.io before it connects',
    !manifest.host_permissions.some((hp) => /mi\.com/.test(hp)) && !allRules.some((x) => JSON.stringify(x.rule.condition).includes('mi.com')) &&
    /* (the Senpa adapter's connect step, ARCH-A8) */
    /url = url\.replace\('mi\.com', 'senpa\.io'\);\s*conn\.ws = url;/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'protocols', 'senpa.js'), 'utf8')));

/* the Firefox package: same files, the manifest differs only where Firefox needs it */
const extZip = require(path.join(__dirname, '..', 'tools', 'packaging', 'extension-zip.js')) as {
    firefoxManifest(m: ExtensionManifestJson): ExtensionManifestJson;
    packageFiles(dir: string, prefix: string): string[];
};
const ff = extZip.firefoxManifest(manifest);
check('Firefox manifest: background as an event page, an add-on id, data collection declared', ff.background.scripts!.join() === 'background.js' && !ff.background.service_worker &&
    /@/.test(ff.browser_specific_settings!.gecko.id) && ff.browser_specific_settings!.gecko.data_collection_permissions.required.join() === 'none' && parseFloat(ff.browser_specific_settings!.gecko.strict_min_version) >= 128);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
check('Firefox manifest: everything else unchanged', Object.keys(manifest).every((k) => k === 'background' || same(manifest[k], ff[k])) && !manifest.browser_specific_settings);
const pkg = extZip.packageFiles(path.join(__dirname, '..', '..', 'LMexpress', 'extension'), '');
check('package: every file the manifest names, nothing Chrome writes into the folder, no .ts sources', ['writer.js', 'texts.js', 'content.js', 'background.js', 'popup.html', 'popup.js', 'rules_legend.json', 'rules_sigmally.json', 'manifest.json', '_locales/en/messages.json'].every((f) => pkg.includes(f)) &&
    !pkg.some((f) => f.startsWith('_metadata') || f.endsWith('.ts')));

/* the committed packages are a fresh, reproducible build: the committed bytes of every file (LF where git
 * stores LF, whatever core.autocrlf did to the checkout), in a fixed order, with one fixed timestamp */
interface PackZipEntry { name: string; data: Buffer; mtime: Date }
interface PackZipTarget { rel: string; entries: PackZipEntry[] }
interface PackZipApi {
    extensionTargets(): { targets: PackZipTarget[] };
    checkTargets(targets: PackZipTarget[]): { rel: string; diffs: string[] }[];
    zipBytes(entries: PackZipEntry[]): Buffer;
}
const packZip: PackZipApi = require(path.join(__dirname, '..', 'tools', 'packaging', 'extension-zip.js'));
const packTargets = packZip.extensionTargets().targets;
const packStale = packZip.checkTargets(packTargets).filter((r) => r.diffs.length);
check('packages: LegendExpressExtension.zip and -firefox.zip equal a fresh build (rebuild: node developers/tools/packaging/extension-zip.js)',
    !packStale.length, packStale.map((r) => r.rel + ': ' + r.diffs.join(', ')).join('; '));
const packAgain = packZip.extensionTargets().targets;
check('packages: two builds give the same bytes', packTargets.length === 2 && packTargets.every((t, i) =>
    packZip.zipBytes(t.entries).equals(packZip.zipBytes(packAgain[i].entries))));
check('packages: one fixed entry time, entries in the sorted package order', packTargets.every((t) =>
    t.entries.every((e) => e.mtime.getTime() === packTargets[0].entries[0].mtime.getTime()) && t.entries.map((e) => e.name).join('\n') === pkg.join('\n')));
const flipLast = (b: Buffer): Buffer => Buffer.concat([b.subarray(0, b.length - 1), Buffer.from([b[b.length - 1] ^ 1])]);
const packOneByte = packTargets.map((t) => ({ rel: t.rel, entries: t.entries.map((e) => e.name === 'popup.html' ? { ...e, data: flipLast(e.data) } : e) }));
check('packages: one changed source byte fails the check and names the file', packZip.checkTargets(packOneByte).every((r) => r.diffs.join() === 'popup.html'));
const packCrlf = packTargets[0].entries.filter((e) => /\.(js|json|html)$/.test(e.name) && e.data.includes('\r\n'));
check('packages: text files go in with the LF bytes git stores, whatever core.autocrlf checked out', !packCrlf.length, packCrlf.map((e) => e.name).join(', '));
const [major, minor] = manifest.version.split('.').map(Number);
check('manifest version 1.9 or newer (the version LMexpress.js compares)', major > 1 || (major === 1 && minor >= 9));

const extLocaleMap: Record<string, string> = { pt: 'pt_BR', id: 'id', ja: 'ja', it: 'it' };
for (const [i, c] of ['pt', 'id', 'ja', 'it'].entries()) {
    const n = i + 13;
    const r2 = run('/', { languagemod: String(n) }, true);
    check(c + ': stored language accepted', r2.ctx.lmxExtLang!(String(n)) === n);
    check(c + ': actual loading translation', r2.ctx.lmxExtText!('boot.loading', n) !== r2.ctx.lmxExtText!('boot.loading', 1));
    r2.ctx.navigator.language = c === 'pt' ? 'pt-BR' : c + '-XX';
    check(c + ': a browser in this language gets it (no stored language)', r2.ctx.lmxExtLang!(null) === n);
    /* Chrome's own locale folder (store page, chrome://extensions) */
    const loc = extLocaleMap[c];
    const msg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', '_locales', loc, 'messages.json'), 'utf8')) as { description?: { message?: string } };
    check(c + ': _locales/' + loc + ' description', !!(msg.description && msg.description.message));
}
r = run('/', {}, true);
r.ctx.navigator.language = 'in-ID';
check('old Indonesian code "in": Indonesian', r.ctx.lmxExtLang!(null) === 14);
r.ctx.navigator.language = 'el-GR';
check('the first twelve unchanged: Greek browser -> 2', r.ctx.lmxExtLang!(null) === 2 && r.ctx.lmxExtLang!('12') === 12);
r.ctx.navigator.language = 'sv-SE';
check('an unsupported browser language: English', r.ctx.lmxExtLang!(null) === 1);

/* the userscript loader (Tampermonkey): its own language pick, run as written */
const us = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'LMexpress.user.js'), 'utf8');
const usLang = /var lmxLang = \(function \(\) \{[\s\S]*?\r?\n\}\)\(\);/.exec(us);
check('userscript: lmxLang found', !!usLang);
const pick = (nav: string, stored: string | null): number => vm.runInNewContext(usLang![0] + ';lmxLang', {
    navigator: { language: nav }, localStorage: { getItem: (k: string) => (k === 'languagemod' ? stored : null) }, parseInt, String
}) as number;
if (usLang) {
    check('userscript: pt-BR / id / ja / it browsers get 13-16', pick('pt-BR', null) === 13 && pick('id-ID', null) === 14 && pick('ja-JP', null) === 15 && pick('it-IT', null) === 16);
    check('userscript: "in" is Indonesian, unknown is English, stored wins', pick('in', null) === 14 && pick('sv', null) === 1 && pick('ja-JP', '2') === 2 && pick('fr-FR', null) === 5);
}

interface UsScriptEl {
    src: string;
    type: string;
    async: boolean;
    defer: boolean;
    parentNode: UsRootNode;
    nextSibling: Record<string, unknown>;
}
interface UsRootNode {
    getAttribute(k: string): string | null;
    setAttribute(k: string, v: string): void;
    nextSibling: null;
    parentNode?: unknown;
}
interface UsReq {
    url: string;
    onload: (res: { status: number; finalUrl: string; responseText: string }) => void;
    onerror: (err: string) => void;
}
interface UsOpts {
    session?: Record<string, string>;
    nav?: string;
    noSession?: boolean;
    search?: string;
    guardDenied?: boolean;
    guardSilent?: boolean;
    initReason?: string | null;
    syncInit?: string | null;
    runRetry?: boolean;
    saved?: ReleaseRecord | null;
    deferUrl?: string;
    _deferredReq?: UsReq;
    failUrl?: string;
    scriptsMap?: Record<string, string>;
    data?: string;
    noDeleteSync?: boolean;
    deleteThrows?: boolean;
    gmAsyncDelete?: boolean;
    gmDeleteSilent?: boolean;
    gmDeleteReject?: boolean;
    withWindow?: boolean;
}
/* the userscript run as written in a stand-in agar.io page: scripts (what agar.io's parser has put in
 * so far), the downloads it makes and the page it writes */
/* opts: session (sessionStorage at the start), nav (the navigation type), noSession (sessionStorage throws) */
function runUs(pathname: string, scripts: ((html: UsRootNode) => UsScriptEl)[] | null, opts?: UsOpts) {
    const o: UsOpts = opts || {};
    const ss: Record<string, string> = Object.assign({}, o.session || {});
    const gets: string[] = [];
    const writes: string[] = [];
    const listeners: Record<string, Array<() => void>> = {};
    const winListeners: Record<string, Array<() => void>> = {};
    const timers: Array<{ fn: (() => void) | null; ms: number }> = [];
    const loc = {
        pathname, href: 'https://agar.io' + pathname + (o.search || ''), origin: 'https://agar.io', search: o.search || '', hash: '',
        reload() { gets.push('reload'); }, replace(u: string) { gets.push('replace ' + u); }
    };
    const storage = {
        getItem: (k: string): string | null => (k in ss ? ss[k] : null),
        setItem: (k: string, v: string) => {
            if (o.guardDenied && k.startsWith('lmxUser')) throw new Error('denied');
            if (o.guardSilent && k.startsWith('lmxUser')) return;
            ss[k] = String(v);
        },
        removeItem: (k: string) => { delete ss[k]; }
    };
    const blocked = (): never => { throw new Error('SecurityError'); };
    const session = o.noSession ? { getItem: blocked, setItem: blocked, removeItem: blocked } : storage;
    let initAttr: string | null = null;
    let initReason: string | null = o.initReason || null;
    const makeRoot = (): UsRootNode => ({
        getAttribute: (k) => (k === 'data-lmx-init' ? initAttr : k === 'data-lmx-init-reason' ? initReason : null),
        setAttribute: (k, v) => { if (k === 'data-lmx-init') initAttr = v; if (k === 'data-lmx-init-reason') initReason = v; },
        nextSibling: null
    });
    const html = makeRoot();
    const doc = {
        readyState: 'loading', documentElement: html, currentScript: null, getElementById: () => null,
        getElementsByTagName: () => (scripts || []).map((f) => f(html)),
        addEventListener(t: string, fn: () => void) { (listeners[t] = listeners[t] || []).push(fn); },
        removeEventListener(t: string, fn: () => void) { if (listeners[t]) listeners[t] = listeners[t].filter((x) => x !== fn); },
        open() { Object.keys(listeners).forEach((k) => { delete listeners[k]; }); Object.keys(winListeners).forEach((k) => { delete winListeners[k]; }); },
        write(h: string) { writes.push(h); if (o.syncInit) initAttr = o.syncInit; },
        close() { }
    };
    html.parentNode = doc;
    const agarPage = '<!doctype html><html><head><script>window.aiptag = {};</script><base href=""><script src="bundle_commons.js"></script></head><body></body></html>';
    const ctx: {
        document: typeof doc;
        location: typeof loc;
        history: { state: null; replaceState(st: unknown, t: unknown, u: string): void };
        localStorage: typeof storage;
        sessionStorage: typeof storage;
        navigator: { language: string };
        performance: { timeOrigin: number; now(): number; getEntriesByType(): Array<{ type: string }> };
        console: { log(): void; warn(): void; error(): void };
        setTimeout: (fn: () => void, ms: number) => { fn: (() => void) | null; ms: number };
        clearTimeout: (t: { fn: (() => void) | null } | null | undefined) => void;
        addEventListener: (t: string, fn: () => void) => void;
        removeEventListener: (t: string, fn: () => void) => void;
        JSON: JSON;
        Date: DateConstructor;
        Math: Math;
        String: StringConstructor;
        Object: ObjectConstructor;
        RegExp: RegExpConstructor;
        parseInt: typeof parseInt;
        GM_info: { script: { version: string } };
        GM_getValue: (k: string) => ReleaseRecord | null;
        GM_setValue: () => void;
        GM_xmlhttpRequest: (req: UsReq) => void;
        GM_deleteValue?: () => void;
        GM?: {
            info: { script: { version: string } };
            getValue: () => Promise<ReleaseRecord | null>;
            setValue: () => Promise<void>;
            deleteValue: () => Promise<void>;
        };
        window?: unknown;
        extraRan?: boolean;
    } = {
        document: doc, location: loc,
        history: { state: null, replaceState: (_st, _t, u) => { gets.push('address ' + u); loc.href = 'https://agar.io' + u; loc.pathname = u.split('?')[0]; } },
        localStorage: storage, sessionStorage: session, navigator: { language: 'en' },
        performance: { timeOrigin: 1, now: () => 0, getEntriesByType: () => [{ type: o.nav || 'navigate' }] },
        console: { log() { }, warn() { }, error() { } },
        setTimeout: (fn, ms) => { const t = { fn, ms }; if (ms === 1500 && o.runRetry) fn(); else timers.push(t); return t; },
        clearTimeout: (t) => { if (t) t.fn = null; },
        addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
        removeEventListener(t, fn) { if (winListeners[t]) winListeners[t] = winListeners[t].filter((x) => x !== fn); },
        JSON, Date, Math, String, Object, RegExp, parseInt,
        GM_info: { script: { version: '1.9' } }, GM_getValue: (k) => (k === 'release-2' && o.saved) || null, GM_setValue() { },
        GM_xmlhttpRequest: (req) => {
            gets.push(req.url);
            if (o.deferUrl && req.url === o.deferUrl) { o._deferredReq = req; return; }
            if (o.failUrl && req.url === o.failUrl) { req.onload({ status: 500, finalUrl: req.url, responseText: 'err' }); return; }
            if (o.scriptsMap && req.url in o.scriptsMap) { req.onload({ status: 200, finalUrl: req.url, responseText: o.scriptsMap[req.url] }); return; }
            req.onload({ status: 200, finalUrl: req.url, responseText: req.url === 'https://agar.io/' ? agarPage : (o.data === undefined ? FRESH : o.data) });
        }
    };
    if (!o.noDeleteSync) ctx.GM_deleteValue = () => { if (o.deleteThrows) throw new Error('delete denied'); gets.push('drop'); };
    if (o.gmAsyncDelete) ctx.GM = { info: ctx.GM_info, getValue: () => Promise.resolve(o.saved || null), setValue() { return Promise.resolve(); }, deleteValue: () => o.gmDeleteSilent ? new Promise(() => { }) : o.gmDeleteReject ? Promise.reject(new Error('denied')) : (gets.push('drop'), Promise.resolve()) };
    if (o.withWindow) ctx.window = ctx;
    vm.runInNewContext(us, ctx);
    const boot = (): BootRecord => JSON.parse(ss['lmx-boot'] || '{}') as BootRecord;
    return {
        gets, writes, ss, ctx, makeRoot, bootObj: boot,
        get boot() { return boot(); },
        fire(t: string) { (listeners[t] || []).slice().forEach((fn) => fn()); },
        fireWin(t: string) { (winListeners[t] || []).slice().forEach((fn) => fn()); },
        tick(ms: number) { timers.slice().forEach((t) => { if (t.fn && t.ms === ms) { const fn = t.fn; t.fn = null; fn(); } }); }
    };
}
/* agar.io serves its game only at "/" (/normal is its 404 page): /normal sends the tab there with a note,
 * and that load leaves agar.io's own page alone (nothing downloaded or written) */
const now = Date.now();
for (const p of ['/normal', '/Normal/']) {
    const n = runUs(p, null);
    check('userscript ' + p + ': sends the tab to agar.io/ with the note, nothing written', n.gets.join() === 'replace https://agar.io/' && !n.writes.length && /^go:\d+$/.test(n.ss['lmx-vanilla'] || ''));
}
const v = runUs('/', null, { session: { 'lmx-vanilla': 'go:' + now } });
check('userscript /: with the note agar.io\'s page is left as it is (no takeover, no download)', !v.writes.length && !v.gets.length && v.ss['lmx-vanilla'] === 'on' && v.boot.info === 'vanilla');
check('userscript /: a reload of that page stays without the mod', !runUs('/', null, { session: { 'lmx-vanilla': 'on' }, nav: 'reload' }).writes.length);
const back = runUs('/', null, { session: { 'lmx-vanilla': 'on' } });
check('userscript /: another visit loads Legend Mod and drops the note', back.writes.length > 0 && back.gets.indexOf('https://www.legendmod.ml/play.html?2') >= 0 && !('lmx-vanilla' in back.ss));
const old = runUs('/', null, { session: { 'lmx-vanilla': 'go:' + (now - 60000) } });
check('userscript /: an old note (over 10 s) loads Legend Mod', old.gets.indexOf('https://www.legendmod.ml/play.html?2') >= 0);
/* where the tab cannot go to agar.io/ untouched, agar.io's game page is downloaded and written as before */
const cases: Array<[string, string, UsOpts]> = [
    ['/legendmod/ (the extension\'s redirect of agar.io/)', '/legendmod/', { session: { 'lmx-vanilla': 'go:' + now } }],
    ['/normal without sessionStorage', '/normal', { noSession: true }],
    ['/normal again within 10 s', '/normal', { session: { 'lmx-vanilla': 'go:' + now } }]
];
for (const [name, p, o] of cases) {
    const n = runUs(p, null, o);
    const page = n.writes[n.writes.length - 1] || '';
    check('userscript ' + name + ': agar.io\'s game page is downloaded and written (not its 404 page left)', n.gets.join() === 'https://agar.io/' && page.indexOf('window.aiptag') > 0 && (!!o.noSession || n.boot.states!.map((x) => x[0]).pop() === 'READY'));
    check('userscript ' + name + ': its relative links resolve against agar.io/', page.indexOf('<head><base href="https://agar.io/"><script>window.aiptag') > 0);
}
/* a start after agar.io's inline head scripts ran (they start its ad SDK and pixel) is not on time */
const el = (props: Partial<UsScriptEl>, parent?: string) => (html: UsRootNode): UsScriptEl => {
    const head = { parentNode: html as unknown as Record<string, unknown>, nextSibling: null };
    return Object.assign({ src: '', type: '', async: false, defer: false, parentNode: parent === 'html' ? (html as unknown as { parentNode: Record<string, unknown>; nextSibling: null }) : head, nextSibling: {} }, props);
};
const timingOf = (scripts: ((html: UsRootNode) => UsScriptEl)[]): string | undefined => runUs('/', scripts).boot.timing;
check('userscript: agar.io\'s inline head script ran: partial', timingOf([el({})]) === 'partial');
check('userscript: agar.io\'s blocking https script ran: partial', timingOf([el({ src: 'https://agar.io/bundle_start.js', type: 'text/javascript' })]) === 'partial');
check('userscript: nothing of agar.io yet: early', timingOf([]) === 'early');
check('userscript: an extension\'s inline script (createElement, so async): early', timingOf([el({ async: true })]) === 'early');
check('userscript: an inline script put in <html> at document start: early', timingOf([el({}, 'html')]) === 'early');
check('userscript: an ordered data: script, JSON data, a module: early', timingOf([el({ src: 'data:text/javascript,1' }), el({ type: 'application/ld+json' }), el({ type: 'module' })]) === 'early');
/* agar.io's AdinPlay tag may already be downloading on a partial start: its interstitial (no ad unit, GPT's
 * "defineOutOfPageSlot(undefined, 5)") is switched off in the takeover screen; an early start writes no script */
const adOff = /<head><meta charset="utf-8"><script>try \{ if \(window\.aiptag\) window\.aiptag\.disableInterstitialAd = true;/;
check('userscript: a partial start switches off AdinPlay\'s interstitial at the takeover', adOff.test(runUs('/', [el({})]).writes[0] || ''));
check('userscript: an early start: no script in the takeover screen', !/<script/i.test(runUs('/', []).writes[0] || ''));

/* one bootstrap: developers/loader/shared.js is in both loaders as developers/loader/build.js writes it. The
 * region text is compared here (quick); the full compile of developers/loader/*.ts against the committed
 * outputs is generated.js's loader-shared check (developers/loader/build.js --check), asserted below. */
const loaderBuild = require(path.join(__dirname, '..', 'loader', 'build.js')) as { region(sharedSource?: string): string; TARGETS: string[] };
const repoRoot = path.join(__dirname, '..', '..');
const lfText = (rel: string): string => fs.readFileSync(path.join(repoRoot, rel), 'utf8').replace(/\r\n/g, '\n');
const sharedOut = lfText('developers/loader/shared.js');
const sharedRegion = loaderBuild.region(sharedOut) + '/* lmx-shared:end */';
const regionCount = (rel: string): number => lfText(rel).split(sharedRegion).length - 1;
const staleLoaders = loaderBuild.TARGETS.filter(rel => regionCount(rel) !== 1);
check('shared bootstrap: both loaders carry developers/loader/shared.js as generated',
    sharedOut.startsWith('// GENERATED by developers/loader/build.js from developers/loader/shared.ts\n') &&
    loaderBuild.TARGETS.length === 2 && staleLoaders.length === 0, staleLoaders.join());
const generatedRows: unknown = JSON.parse(lfText('developers/tests/fixtures/generated.json'));
const loaderShared = generatedRows && typeof generatedRows === 'object' && 'generators' in generatedRows &&
    Array.isArray(generatedRows.generators) ? generatedRows.generators.find((g: unknown) =>
        !!g && typeof g === 'object' && 'id' in g && g.id === 'loader-shared') : undefined;
check('shared bootstrap: generated.js keeps the full loader compile (loader-shared: developers/loader/build.js --check)',
    !!loaderShared && typeof loaderShared === 'object' && 'check' in loaderShared &&
    JSON.stringify(loaderShared.check) === '["developers/loader/build.js","--check"]');
/* the shared owner records, seen from the userscript */
const extOwned = runUs('/', null, { session: { 'lm-loader-owner': 'extension:1' } });
check('userscript: the extension owns this page load: nothing written or downloaded', !extOwned.writes.length && !extOwned.gets.length && extOwned.ss['lm-loader-owner'] === 'extension:1');
const earlier = runUs('/', null, { session: { 'lm-loader-owner': 'extension:0.5' } });
check('userscript: a record of an earlier page load: taken over, record replaced', earlier.writes.length > 0 && earlier.ss['lm-loader-owner'] === 'userscript:1');
/* the shared init call: the same readiness signal as the extension's, without a loader name */
const legendWrite = back.writes[back.writes.length - 1] || '';
check('userscript: the init call signals readiness like the extension\'s', /window\.init\("1\.9"\); lmxStarted\(0\)/.test(legendWrite) && /lmxInit\("ok"\)/.test(legendWrite) && /lmxInit\("missing",/.test(legendWrite) && /data-lmx-init/.test(legendWrite));
/* CE-01a: synchronous data-lmx-init attribute before listener fires reaches READY */
const syncReadyUs = runUs('/', null, { syncInit: 'ok' });
check('userscript CE-01a: synchronous data-lmx-init=ok settles READY', syncReadyUs.boot.states!.map((x) => x[0]).pop() === 'READY');

/* both loaders, the userscript first, at the extension's redirect target agar.io/legendmod/: the address is agar.io/ again */
const both = runUs('/legendmod/', null, { search: '?sip=1.2.3.4:1500' });
check('userscript at agar.io/legendmod/ (the extension\'s redirect): the address is agar.io/?query again before the link is saved',
    both.gets[0] === 'address /?sip=1.2.3.4:1500' && (JSON.parse(both.ss['lm-launch-url']) as { url: string }).url === 'https://agar.io/?sip=1.2.3.4:1500' && both.gets.indexOf(PAGE) > 0);
check('userscript at agar.io/legendmod (typed, no slash) and agar.io/: the address is left as it is', ['/legendmod', '/'].every((p) => !runUs(p, null).gets.some((g) => /^address /.test(g))));
/* the userscript's release cache with the shared record (its download here is not a Legend page) */
const usCached = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), data: '<html>portal login</html>' });
check('userscript: the saved release (shared record) is used when the download is not a Legend page', /CACHEDPAGE/.test(usCached.writes[usCached.writes.length - 1] || '') && usCached.boot.source === 'cache' && usCached.boot.release === '3.700');
const usDamaged = runUs('/', null, { saved: savedRelease('CACHEDPAGE', { sum: 1 }) });
check('userscript: a damaged saved release is dropped, never run', usDamaged.gets.indexOf('drop') >= 0 && !/CACHEDPAGE/.test(usDamaged.writes.join('')) && usDamaged.boot.conflict === 'cache-damaged');
const invalidUs = runUs('/', null, { data: '<html>portal login</html>', runRetry: true });
check('userscript: invalid fresh HTML is never injected or initialized', !/portal login|data-lmx-init/.test(invalidUs.writes.join('')) && invalidUs.boot.source !== 'network' && invalidUs.gets.filter((u) => u === PAGE).length === 2 && invalidUs.boot.states!.map((x) => x[0]).pop() === 'FAILED' && /invalid-legend-page/.test(invalidUs.writes.join('')));
check('userscript: the shared error page (lmxLoadErrorPage): no <html lang>, the heading, Try again and the vanilla agar.io link',
    /<html><head>/.test(invalidUs.writes.join('')) && /<h2 id="lmx-error">/.test(invalidUs.writes.join('')) &&
    /<a style="color:#6cf;" href="[^"]+">[^<]+<\/a> &middot; <a style="color:#6cf;" href="https:\/\/agar\.io\/normal">/.test(invalidUs.writes.join('')));
const retryUs = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), session: { 'lmx-boot-retry': '1' } });
check('userscript: explicit Reload bypasses cached release', /FRESHPAGE/.test(retryUs.writes.join('')) && !/CACHEDPAGE/.test(retryUs.writes.join('')) && !('lmx-boot-retry' in retryUs.ss));
/* #81 Comments 4 & 5: userscript ordered DOM write, bounded cache recovery, drop error/timeout, readiness watchdog, mode.extra gating & userscript throw -> FAILED */
check('userscript CE-09: writeLegendPage rewrites parser-blocking scripts via lmxPrepareOrderedWrite',
    /<script id="lmx-script-runner">/.test(legendWrite) && !/<script\b[^>]*\bsrc\s*=/.test(legendWrite));
const usCacheFail = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), data: '<html>bad</html>' });
usCacheFail.fire('lmx-init-missing');
check('userscript: failed cached page drops cache, marks lmxUserCacheRecoveryPending and reloads once',
    usCacheFail.gets.includes('drop') && usCacheFail.gets.includes('reload') && usCacheFail.ss.lmxUserCacheRecoveryPending === '1' && usCacheFail.boot.states!.map((x) => x[0]).pop() === 'RECOVERY');
const usCacheLoop = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), data: '<html>bad</html>', session: { lmxUserCacheReload: String(Date.now() - 130000), lmxUserCacheRecoveryPending: '1' } });
usCacheLoop.fire('lmx-init-missing');
check('userscript: cache recovery stays bounded past 60 s and does not loop on second init failure',
    usCacheLoop.gets.includes('drop') && !usCacheLoop.gets.includes('reload') && usCacheLoop.boot.states!.map((x) => x[0]).pop() === 'FAILED');
const usCacheClear = runUs('/', null, { session: { lmxUserCacheRecoveryPending: '1' } });
usCacheClear.fire('lmx-init-ok');
check('userscript: READY clears lmxUserCacheRecoveryPending for future sessions',
    !usCacheClear.ss.lmxUserCacheRecoveryPending && usCacheClear.boot.states!.map((x) => x[0]).pop() === 'READY');
const usDropErr = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), data: '<html>bad</html>', deleteThrows: true });
usDropErr.fire('lmx-init-missing');
check('userscript: cache deletion throw diagnoses FAILED without futile reload',
    !usDropErr.gets.includes('reload') && usDropErr.boot.states!.map((x) => x[0]).pop() === 'FAILED' && usDropErr.boot.info === 'cache removal unavailable');
const usDropTimeout = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), data: '<html>bad</html>', noDeleteSync: true, gmAsyncDelete: true, gmDeleteSilent: true });
usDropTimeout.fire('lmx-init-missing');
usDropTimeout.tick(10000);
check('userscript: stalled GM.deleteValue times out boundedly at 10 s without reload',
    !usDropTimeout.gets.includes('reload') && usDropTimeout.boot.info === 'cache removal unavailable');
const usTimeout = runUs('/', null, {});
usTimeout.tick(135000);
check('userscript: 135000 ms readiness timeout diagnoses FAILED without reload and still accepts late READY',
    usTimeout.boot.states!.map((x) => x[0]).pop() === 'FAILED' && usTimeout.boot.info === 'init signal timeout' && !usTimeout.gets.includes('reload'));
usTimeout.fire('lmx-init-ok');
check('userscript: late lmx-init-ok recovers READY after timeout',
    usTimeout.boot.states!.map((x) => x[0]).pop() === 'READY');
const usExtraFail = runUs('/neo', null, { scriptsMap: { 'https://jimboy3100.github.io/LMexpress/addons/compatibility/Neoprivate.js': 'this.extraRan = true;' } });
usExtraFail.fire('lmx-init-missing');
usExtraFail.tick(5000);
check('userscript: mode.extra never runs after init failure',
    !usExtraFail.ctx.extraRan && !usExtraFail.gets.some((u) => /Neoprivate\.js/.test(u)));
const usExtraHide = runUs('/mobile', null, { withWindow: true, scriptsMap: { 'https://www.legendmod.ml/LMexpress/addons/gamepad.user.js': 'extraRan = true;' } });
usExtraHide.fire('lmx-init-ok');
usExtraHide.fireWin('pagehide');
usExtraHide.tick(5000);
check('userscript: mode.extra cancels on pagehide after READY',
    !usExtraHide.ctx.extraRan && !usExtraHide.gets.some((u) => /gamepad\.user\.js/.test(u)));
const usExtraOk = runUs('/neo', null, { withWindow: true, scriptsMap: { 'https://jimboy3100.github.io/LMexpress/addons/compatibility/Neoprivate.js': '/*ran*/' } });
usExtraOk.tick(5000);
const prematureExtra = usExtraOk.gets.some((u) => /Neoprivate\.js/.test(u));
usExtraOk.fire('lmx-init-ok');
usExtraOk.tick(5000);
check('userscript: mode.extra waits for READY before 5000 ms timer and runs once live',
    !prematureExtra && usExtraOk.gets.some((u) => /Neoprivate\.js/.test(u)));
const deferExtraOpts: UsOpts = { withWindow: true, deferUrl: 'https://www.legendmod.ml/LMexpress/addons/gamepad.user.js' };
const usDeferExtra = runUs('/mobile', null, deferExtraOpts);
usDeferExtra.fire('lmx-init-ok');
usDeferExtra.tick(5000);
usDeferExtra.fireWin('pagehide');
if (deferExtraOpts._deferredReq) deferExtraOpts._deferredReq.onload({ status: 200, finalUrl: deferExtraOpts._deferredReq.url, responseText: 'extraRan = true;' });
check('userscript: deferred mode.extra fetch (opts.deferUrl) arriving after pagehide does not run',
    !!deferExtraOpts._deferredReq && !usDeferExtra.ctx.extraRan);
const deferPlayOpts: UsOpts = { withWindow: true, deferUrl: PAGE, saved: savedRelease('CACHEDPAGE'), data: FRESH };
const usDeferPlay = runUs('/', null, deferPlayOpts);
usDeferPlay.fireWin('pagehide');
usDeferPlay.tick(sharedCtx.LMX_FRESH_WAIT_MS!);
if (deferPlayOpts._deferredReq) deferPlayOpts._deferredReq.onload({ status: 200, finalUrl: PAGE, responseText: FRESH });
check('userscript: deferred play.html fetch (opts.deferUrl) aborted on pagehide ignores late response and cache timer',
    !!deferPlayOpts._deferredReq && usDeferPlay.writes.length === 1 && !/CACHEDPAGE|FRESHPAGE/.test(usDeferPlay.writes.join('')));
const usScriptThrow = runUs('/hslo', null, { scriptsMap: { 'https://hslo.io/install.user.js': 'throw new Error("boom");' } });
check('userscript: thrown /hslo evaluation marks FAILED instead of READY',
    usScriptThrow.boot.states!.map((x) => x[0]).pop() === 'FAILED' && usScriptThrow.boot.info === 'script-error' && /script-error/.test(usScriptThrow.writes.join('')));
const retryFailUs = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), failUrl: PAGE, runRetry: true, session: { 'lmx-boot-retry': '1' } });
check('userscript: explicit Reload bypasses cached release without deleting valid CACHE_KEY',
    !retryFailUs.gets.includes('drop') && !/CACHEDPAGE/.test(retryFailUs.writes.join('')) &&
    retryFailUs.boot.conflict === 'manual-retry' && !('lmx-boot-retry' in retryFailUs.ss));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), session: { 'lmx-boot-retry': '1' }, data: FRESH, slow: true });
check('extension: explicit Reload bypasses cached release', /FRESHPAGE/.test(r.written) && !/CACHEDPAGE/.test(r.written) && !('lmx-boot-retry' in r.ss));
r = run('/', {}, true, { release: savedRelease('CACHEDPAGE'), session: { 'lmx-boot-retry': '1' }, fails: 5 });
check('extension: explicit Reload bypasses cached release without deleting valid CACHE_KEY',
    !r.log.includes('drop') && !/CACHEDPAGE/.test(r.written) && r.boot().conflict === 'manual-retry' && !('lmx-boot-retry' in r.ss));
/* the userscript's version: managers update an install by @version; the fallbacks name the same version */
const usVersion = (/\/\/ @version\s+(\S+)/.exec(us) || [])[1];
check('userscript @version 1.9.2 (1.9.2: AdinPlay interstitial off on a late start), the same in its GM_info fallbacks', usVersion === '1.9.2' &&
    (us.match(/version: '([\d.]+)' \}/g) || []).join() === "version: '1.9.2' }" && /\|\| '1\.9\.2'\);/.test(us));
/* git keeps the extension packages byte for byte (no line-ending conversion of the zips) */
const attrs = fs.readFileSync(path.join(__dirname, '..', '..', '.gitattributes'), 'utf8');
check('.gitattributes: *.zip binary', /^\*\.zip\s+binary\s*$/m.test(attrs));

/* Exercise the actual popup with asynchronous storage responses. */
{
    const popupSource = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'popup.js'), 'utf8');
    const popupHtml = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'popup.html'), 'utf8');
    interface PopupNode {
        disabled: boolean;
        checked: boolean;
        hidden?: boolean;
        textContent?: string;
        style: Record<string, string>;
        dataset: Record<string, string>;
        attrs: Record<string, string>;
        getAttribute(k: string): string | null;
        setAttribute(k: string, v: string): void;
        removeAttribute(k: string): void;
        addEventListener(type: string, cb: () => void): void;
    }
    const nodes: Record<string, PopupNode> = {};
    const reads: Record<string, (res: Record<string, unknown>) => void> = {};
    const writes: Array<{ value: { enabled?: boolean }; cb: () => void }> = [];
    const callbacks: Record<string, () => void> = {};
    const timers = new Map<number, { fn: () => void; ms: number }>();
    const messages: Array<{ message: { type: string }; cb: (res: Record<string, unknown>) => void }> = [];
    let start: (() => void) | undefined;
    let nextTimer = 0;
    let storageChanged: ((changes: Record<string, { oldValue: unknown; newValue: unknown }>, area: string) => void) | undefined;
    const runtime: { getManifest(): { version: string }; lastError: { message: string } | undefined; sendMessage(message: { type: string }, cb: (res: Record<string, unknown>) => void): void } = {
        getManifest: () => ({ version: manifest.version }), lastError: undefined, sendMessage(message, cb) { messages.push({ message, cb }); }
    };
    const node = (id: string): PopupNode => nodes[id] || (nodes[id] = {
        disabled: id === 'extensionToggle', checked: false, style: {}, dataset: {},
        attrs: id === 'play' ? { href: 'https://agar.io/' } : {},
        getAttribute(k) { return this.attrs[k] ?? null; },
        setAttribute(k, v) { this.attrs[k] = v; },
        removeAttribute(k) { delete this.attrs[k]; },
        addEventListener(type, cb) { callbacks[id + ':' + type] = cb; }
    });
    const ctx = {
        document: { documentElement: {}, querySelectorAll: () => [], getElementById: node, addEventListener(_type: string, cb: () => void) { start = cb; } },
        lmxExtLang: (v: unknown) => v || 1,
        lmxExtText: (key: string, lang: unknown) => key + ':' + String(lang),
        LMX_EXT_CODES: ['en', 'el'],
        window: { setTimeout(fn: () => void, ms: number) { timers.set(++nextTimer, { fn, ms }); return nextTimer; } },
        clearTimeout(id: number) { timers.delete(id); },
        chrome: {
            runtime,
            storage: {
                onChanged: { addListener(fn: typeof storageChanged) { storageChanged = fn; } },
                local: {
                    get(keys: string[], cb: (res: Record<string, unknown>) => void) { reads[keys[0]] = cb; },
                    set(value: { enabled?: boolean }, cb: () => void) { writes.push({ value, cb }); }
                }
            }
        }
    };
    vm.runInNewContext(popupSource, ctx); start!();
    const toggle = node('extensionToggle');
    const hint = node('reloadHint');
    check('popup: actual installed version displayed and switch disabled until storage loads', node('extensionVersion').textContent === manifest.version && toggle.disabled && /aria-labelledby="extensionToggleLabel" disabled/.test(popupHtml));
    const popupTranslations = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'src', 'lmx.json'), 'utf8')) as Record<string, Record<string, string>>;
    const localeCodes = ['en', 'el', 'es', 'bg', 'fr', 'ar', 'zh', 'ru', 'de', 'tr', 'pl', 'nl', 'pt', 'id', 'ja', 'it'];
    const popupKeys = [...popupHtml.matchAll(/data-i18n(?:-alt)?="([^"]+)"/g)].map((x) => x[1]).concat(['lmx.ext.stateEnabled', 'lmx.ext.stateDisabled', 'lmx.ext.stateSaving', 'lmx.ext.stateError', 'lmx.ext.playNow', 'lmx.ext.noAnswer']);
    check('popup: all visible strings have translations in all 16 supported languages', popupKeys.every((k) => localeCodes.every((c) => typeof popupTranslations[k]?.[c] === 'string' && !!popupTranslations[k][c].trim())));
    check('popup: starts in loading state, not falsely enabled', node('extensionState').dataset.state === 'loading' && /openAgario:1/.test(node('playLabel').textContent || '') && node('play').dataset.mode === 'pending' && !node('play').getAttribute('href') && node('play').getAttribute('aria-disabled') === 'true');
    check('popup: all four native links retain their destinations and safe new-tab semantics', [['website', 'https://www.legendmod.ml'], ['library', 'https://github.com/jimboy3100/jimboy3100.github.io/'], ['donate', 'https://www.buymeacoffee.com/legendmod']].every(([id, url]) => popupHtml.includes('<a id="' + id + '" class="link-button" href="' + url + '" target="_blank" rel="noopener noreferrer"')) && popupHtml.includes('<a id="play" class="link-button" data-href="https://agar.io/" target="_blank" rel="noopener noreferrer" role="link" aria-disabled="true"'));
    check('popup: opening requests the canonical ruleset synchronization', messages.length === 1 && messages[0].message.type === 'syncRules');
    messages.shift()!.cb({ on: true });
    check('popup: shows confirmed enabled preference', node('extensionState').dataset.state === 'enabled' && /playNow:1/.test(node('playLabel').textContent || '') && node('play').dataset.mode === 'legend' && node('play').getAttribute('href') === 'https://agar.io/' && !node('play').getAttribute('aria-disabled') && timers.size === 0);
    toggle.checked = false; callbacks['extensionToggle:change']();
    check('popup: disables switch while write is pending', toggle.disabled && writes[0].value.enabled === false && node('extensionState').dataset.state === 'saving' && !node('play').getAttribute('href') && node('play').getAttribute('aria-disabled') === 'true');
    runtime.lastError = { message: 'denied' }; writes[0].cb(); runtime.lastError = undefined;
    messages.shift()!.cb({ on: true });
    check('popup: failed storage write restores the last saved value', toggle.checked && !toggle.disabled && /noAnswer:1/.test(hint.textContent || '') && hint.dataset.tone === 'error' && node('extensionState').dataset.state === 'enabled');
    reads.languagemod({ languagemod: 2 });
    check('popup: delayed language response preserves the error message', /noAnswer:2/.test(hint.textContent || '') && /stateEnabled:2/.test(node('extensionStateText').textContent || '') && /playNow:2/.test(node('playLabel').textContent || ''));
    toggle.checked = false; callbacks['extensionToggle:change'](); writes[1].cb();
    check('popup: successful storage write alone cannot unlock Play', toggle.disabled && node('extensionState').dataset.state === 'saving' && !node('play').getAttribute('href'));
    messages.shift()!.cb({ on: false });
    check('popup: successful write shows reload hint in chosen language', !toggle.checked && !toggle.disabled && /reloadHint:2/.test(hint.textContent || '') && hint.dataset.tone === 'info' && node('extensionState').dataset.state === 'disabled' && /openAgario:2/.test(node('playLabel').textContent || '') && node('play').dataset.mode === 'neutral' && node('play').getAttribute('href') === 'https://agar.io/');
    toggle.checked = true; callbacks['extensionToggle:change']();
    const saveTimeout = [...timers.values()][0]; saveTimeout.fn();
    check('popup: missing save callback exits pending state without claiming a confirmed preference', saveTimeout.ms === 5000 && toggle.disabled && node('extensionState').dataset.state === 'error' && node('play').getAttribute('href') === 'https://agar.io/' && hint.dataset.tone === 'error');
    writes[2].cb();
    check('popup: late save callback cannot overwrite the timeout state', toggle.disabled && node('extensionState').dataset.state === 'error');
    check('popup: timed-out write cannot initiate a new ruleset operation', messages.length === 0);
    start!();
    const readTimeout = [...timers.values()][0]; readTimeout.fn(); messages.shift()!.cb({ on: true });
    check('popup: missing initial rule response and late response leave a bounded, neutral error state', readTimeout.ms === 5000 && toggle.disabled && node('extensionState').dataset.state === 'error' && node('play').dataset.mode === 'neutral' && node('play').getAttribute('href') === 'https://agar.io/');
    start!(); messages.shift()!.cb({ on: true });
    toggle.checked = false; callbacks['extensionToggle:change'](); writes[3].cb(); messages.shift()!.cb({ error: 'rules denied' });
    check('popup: ruleset failure cannot masquerade as a successful preference change', toggle.disabled && node('extensionState').dataset.state === 'error' && hint.dataset.tone === 'error');
    start!(); messages.shift()!.cb({ on: false });
    toggle.checked = true; callbacks['extensionToggle:change'](); writes[4].cb(); messages.shift()!.cb({ on: false });
    check('popup: competing preference changes display the actual applied state', !toggle.checked && !toggle.disabled && node('extensionState').dataset.state === 'disabled' && hint.dataset.tone === 'error');
    storageChanged!({ enabled: { oldValue: false, newValue: false } }, 'local');
    storageChanged!({ enabled: { oldValue: false, newValue: true } }, 'sync');
    check('popup: unrelated or unchanged storage notifications do not trigger sync', messages.length === 0);
    storageChanged!({ enabled: { oldValue: false, newValue: true } }, 'local');
    check('popup: external preference change immediately suspends launch', messages.length === 1 && toggle.disabled && !node('play').getAttribute('href'));
    storageChanged!({ enabled: { oldValue: true, newValue: false } }, 'local');
    messages.shift()!.cb({ on: true });
    check('popup: a change during confirmation requires fresh worker evidence', messages.length === 1 && toggle.disabled && !node('play').getAttribute('href'));
    messages.shift()!.cb({ on: false });
    check('popup: external changes settle to the confirmed current preference', !toggle.disabled && !toggle.checked && node('extensionState').dataset.state === 'disabled' && !!node('retryPreference').hidden);
    storageChanged!({ enabled: { oldValue: false, newValue: true } }, 'local');
    messages.shift()!.cb({ error: 'unavailable' });
    check('popup: recovery action appears only when the preference is unavailable', !node('retryPreference').hidden && toggle.disabled);
    callbacks['retryPreference:click'](); callbacks['retryPreference:click']();
    check('popup: retry only starts one read-only synchronization', messages.length === 1 && !!node('retryPreference').hidden && writes.length === 5 && !node('play').getAttribute('href'));
    messages.shift()!.cb({ on: true });
    check('popup: successful retry restores confirmed controls and clears obsolete error', toggle.checked && !toggle.disabled && !!node('retryPreference').hidden && hint.style.display === 'none');
}

/* Exercise the real service worker with deferred rule writes and a stub network. */
async function verifyWorker(): Promise<void> {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'background.js'), 'utf8');
    interface WorkerReply {
        on?: boolean;
        error?: string;
        data?: string;
    }
    interface WorkerSender {
        id: string;
        url: string;
    }
    interface RuleChange {
        enableRulesetIds?: string[];
        disableRulesetIds?: string[];
    }
    let handler: ((message: { type: string; url?: string }, from: WorkerSender, resolve: (res: WorkerReply) => void) => void) | undefined;
    let enabled = true;
    let storageError = false;
    const calls: RuleChange[] = [];
    const pending: Array<(error?: { message: string }) => void> = [];
    const requests: Array<{ url: string; opts: { credentials?: string; redirect?: string } }> = [];
    let deferRead = false;
    let throwRead = false;
    let throwRule = false;
    const deferredReads: Array<(res: { enabled: boolean }) => void> = [];
    const timers = new Map<number, { fn: () => void; ms: number }>();
    let nextTimer = 0;
    const event = { addListener() {} };
    const runtime: {
        id: string;
        getURL(p: string): string;
        lastError: { message: string } | undefined;
        onInstalled: typeof event;
        onStartup: typeof event;
        onMessage: { addListener(fn: NonNullable<typeof handler>): void };
    } = {
        id: 'test-extension', getURL: (p) => 'chrome-extension://test-extension/' + p, lastError: undefined,
        onInstalled: event, onStartup: event, onMessage: { addListener(fn) { handler = fn; } }
    };
    const ctx = {
        URL, AbortController,
        setTimeout(fn: () => void, ms: number) { timers.set(++nextTimer, { fn, ms }); return nextTimer; },
        clearTimeout(id: number) { timers.delete(id); },
        console: { error() {} },
        chrome: {
            runtime,
            storage: {
                local: {
                    get(_keys: unknown, cb: (res: { enabled: boolean } | undefined) => void) {
                        if (throwRead) throw Error('Storage unavailable');
                        if (deferRead) { deferredReads.push(cb as (res: { enabled: boolean }) => void); return; }
                        runtime.lastError = storageError ? { message: 'storage denied' } : undefined;
                        cb(storageError ? undefined : { enabled });
                        runtime.lastError = undefined;
                    }
                },
                onChanged: event
            },
            declarativeNetRequest: {
                updateEnabledRulesets(change: RuleChange, cb: () => void) {
                    if (throwRule) throw Error('Rules unavailable');
                    calls.push(change);
                    pending.push((error) => { runtime.lastError = error; cb(); runtime.lastError = undefined; });
                }
            }
        },
        fetch: async (url: string, opts: { credentials?: string; redirect?: string }) => {
            requests.push({ url, opts });
            return { ok: true, url, text: async () => 'page' };
        }
    };
    vm.runInNewContext(source, ctx);
    const sender: WorkerSender = { id: runtime.id, url: 'https://agar.io/legendmod/' };
    const send = (message: { type: string; url?: string }, from = sender): Promise<WorkerReply> => new Promise((resolve) => handler!(message, from, resolve));
    const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
    const a = send({ type: 'syncRules' });
    await tick();
    enabled = false;
    const b = send({ type: 'syncRules' });
    await tick();
    check('worker: rule changes cannot overlap', calls.length === 1 && calls[0].enableRulesetIds![0] === 'legend_page');
    pending.shift()!();
    const first = await a;
    await tick();
    check('worker: queued rule change reads current storage', first.on === true && calls.length === 2 && calls[1].disableRulesetIds![0] === 'legend_page');
    pending.shift()!({ message: 'rules denied' });
    check('worker: failed rule write does not acknowledge success', (await b).error === 'rules denied');
    const c = send({ type: 'syncRules' });
    await tick(); pending.shift()!();
    check('worker: rule queue recovers after failure', (await c).on === false);
    const popupSender: WorkerSender = { id: runtime.id, url: runtime.getURL('popup.html') };
    const popupSync = send({ type: 'syncRules' }, popupSender);
    await tick(); pending.shift()!();
    check('worker: authentic popup uses the existing serialized rule synchronization', (await popupSync).on === false && calls.length === 4);
    check('worker: popup cannot fetch pages or impersonate another extension page', !!(await send({ type: 'fetch', url: 'https://www.legendmod.ml/play.html?2' }, popupSender)).error && !!(await send({ type: 'syncRules' }, { id: runtime.id, url: runtime.getURL('other.html') })).error && requests.length === 0);
    storageError = true;
    check('worker: storage failure does not alter rules', !!(await send({ type: 'syncRules' })).error && calls.length === 4);
    storageError = false;
    deferRead = true;
    const stalled = send({ type: 'syncRules' }); await tick();
    const watchdog = [...timers.values()][0]; watchdog.fn();
    check('worker: stalled preference read has a bounded failure', watchdog.ms === 3000 && (await stalled).error === 'Extension switch read timed out' && calls.length === 4);
    deferRead = false; enabled = true;
    const recovery = send({ type: 'syncRules' }); await tick();
    deferredReads.shift()!({ enabled: false });
    check('worker: late timed-out read cannot issue an obsolete network write', calls.length === 5 && pending.length === 1 && calls[4].enableRulesetIds![0] === 'legend_page');
    pending.shift()!();
    check('worker: retry succeeds after a read timeout', (await recovery).on === true);
    throwRead = true;
    check('worker: synchronous read exception settles without a rule write', !!(await send({ type: 'syncRules' })).error && calls.length === 5);
    throwRead = false; deferRead = true; throwRule = true;
    const writeException = send({ type: 'syncRules' }); await tick(); deferredReads.shift()!({ enabled: true });
    check('worker: network API throw inside async storage callback settles the queue', !!(await writeException).error && calls.length === 5);
    deferRead = false; throwRule = false;
    const afterException = send({ type: 'syncRules' }); await tick(); pending.shift()!();
    check('worker: next request succeeds after asynchronous callback exception', (await afterException).on === true && calls.length === 6);
    const play = 'https://www.legendmod.ml/play.html?2';
    check('worker: permitted public page fetched without credentials or redirects', (await send({ type: 'fetch', url: play })).data === 'page' &&
        requests.length === 1 && requests[0].opts.credentials === 'omit' && requests[0].opts.redirect === 'error');
    const rejected = ['http://www.legendmod.ml/play.html', 'https://www.legendmod.ml:444/play.html', 'https://www.legendmod.ml/other.html', 'https://evil.example/play.html', 'https://www.legendmod.ml/play.html?other=x', 'https://a@www.legendmod.ml/play.html'];
    const results = await Promise.all(rejected.map((url) => send({ type: 'fetch', url })));
    check('worker: rejects unrelated pages, origins, credentials and ports', results.every((res) => res.error) && requests.length === 1);
    check('worker: rejects messages outside the intended page context', !!(await send({ type: 'fetch', url: play }, { id: runtime.id, url: 'https://evil.example/' })).error &&
        !!(await send({ type: 'syncRules' }, { id: 'other', url: sender.url })).error && requests.length === 1);
}
/* #81 Comments 8 & 9: release-cache identity ownership & stale-fetch race in both loaders */
const asyncDeferChecks: Array<() => Promise<void>> = [];
{
    const extSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'extension', 'content.js'), 'utf8');
    const usSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'LMexpress.user.js'), 'utf8');
    interface SharedEnv {
        lmxMakeRelease(html: string, page: string): ReleaseRecord;
        lmxReleaseId(rec: ReleaseRecord): { sum: number; [k: string]: unknown };
        LMX_FRESH_WAIT_MS: number;
    }
    const sharedEnv = {} as SharedEnv;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'loader', 'shared.js'), 'utf8'), sharedEnv);
    const makeRel = (tag: string): ReleaseRecord => {
        const html = '<!doctype html><html><head><script src="https://www.legendmod.ml/LMexpress/LMexpress.js?v=1.9.1"></script></head><body>' +
            tag + '<script>window.__boot="' + tag + '";</script>' + 'x'.repeat(1100) + '</body></html>';
        return sharedEnv.lmxMakeRelease(html, 'https://www.legendmod.ml/play.html?2');
    };
    const relA = makeRel('REL_A');
    const relB = makeRel('REL_B');

    interface DefDocEl {
        attrs: Record<string, string>;
        getAttribute(k: string): string | null;
        setAttribute(k: string, v: string): void;
        appendChild(): void;
        removeAttribute(): void;
    }
    interface DefStorageListener {
        (changes: Record<string, { newValue: ReleaseRecord | null }>, area: string): void;
    }
    const runExtDeferred = (initSaved: ReleaseRecord | null, ssInit: Record<string, string> = {}, opts: { writeFail?: boolean; bootStatus?: Record<string, unknown> | null } = {}) => {
        let timerId = 0;
        let stored: ReleaseRecord | null = initSaved;
        let sets = 0;
        let removes = 0;
        let written = '';
        const ss: Record<string, string> = { ...ssInit };
        const ls: Record<string, string> = {};
        const timers: Array<{ id: number; fn: (() => void) | null; ms: number }> = [];
        const listeners: Record<string, () => void> = {};
        const winListeners: Record<string, Array<() => void>> = {};
        const msgQueue: Array<{ m: { type: string }; cb: (res: { data?: string; error?: string }) => void }> = [];
        const log: string[] = [];
        const storageListeners: DefStorageListener[] = [];
        const ctx: {
            URL: typeof URL;
            performance: { timeOrigin: number; now(): number; getEntriesByType(): Array<{ type: string }> };
            CustomEvent: (this: { type: string; detail: unknown; cancelable: boolean }, t: string, o?: { detail?: unknown; cancelable?: boolean }) => void;
            location: { href: string; origin: string; hostname: string; pathname: string; search: string; hash: string; reload(): void };
            navigator: { language: string };
            document: {
                readyState: string;
                documentElement: DefDocEl;
                open(): void;
                write(s: string): void;
                close(): void;
                clear(): void;
                createElement(): { style: Record<string, unknown>; firstChild: { lastChild: Record<string, unknown> } };
                getElementsByTagName(): unknown[];
                getElementById(): null;
                addEventListener(t: string, fn: () => void): void;
                removeEventListener(t: string, fn: () => void): void;
                dispatchEvent(): boolean;
            };
            window: {
                _lmBootStatus: Record<string, unknown> | null;
                dispatchEvent(): boolean;
                addEventListener(t: string, fn: () => void): void;
                removeEventListener(t: string, fn: () => void): void;
            } | null;
            localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
            sessionStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
            chosenLanguage: string;
            lmxExtLang: () => number;
            lmxExtText: (k: string) => string;
            LMX_EXT_CODES: string[];
            console: { log(): void; warn(): void; error(): void };
            setTimeout(fn: () => void, ms: number): number;
            clearTimeout(id: number): void;
            chrome: {
                runtime: {
                    id: string;
                    getManifest(): { version: string };
                    lastError: undefined;
                    sendMessage(m: { type: string }, cb: (res: { data?: string; error?: string }) => void): void;
                };
                storage: {
                    onChanged: { addListener(fn: DefStorageListener): void; removeListener(fn: DefStorageListener): void };
                    local: {
                        get(_d: unknown, cb: (res: { enabled: boolean; 'release-2': ReleaseRecord | null }) => void): void;
                        set(obj: { 'release-2'?: ReleaseRecord | null }, cb?: () => void): void;
                        remove(_k: unknown, cb?: (x: string) => void): void;
                    };
                };
            };
        } = {
            URL, performance: { timeOrigin: ORIGIN, now: () => 0, getEntriesByType: () => [{ type: 'navigate' }] },
            CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; this.cancelable = !!(o && o.cancelable); },
            location: { href: 'https://agar.io/', origin: 'https://agar.io', hostname: 'agar.io', pathname: '/', search: '', hash: '', reload() { log.push('reload'); } },
            navigator: { language: 'en' },
            document: {
                readyState: 'loading',
                documentElement: {
                    attrs: {},
                    getAttribute(k) { return this.attrs[k] || null; },
                    setAttribute(k, v) { this.attrs[k] = v; },
                    appendChild() { },
                    removeAttribute() { }
                },
                open() { if (opts.writeFail) throw new Error('write failed'); }, write(s) { written = s; }, close() { }, clear() { },
                createElement: () => ({ style: {}, firstChild: { lastChild: {} } }),
                getElementsByTagName: () => [],
                getElementById: () => null,
                addEventListener(t, fn) { listeners[t] = fn; },
                removeEventListener(t, fn) { if (listeners[t] === fn) delete listeners[t]; },
                dispatchEvent() { return true; }
            },
            window: null,
            localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } },
            sessionStorage: { getItem: (k) => (k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); }, removeItem: (k) => { delete ss[k]; } },
            chosenLanguage: 'en', lmxExtLang: () => 1, lmxExtText: (k) => k, LMX_EXT_CODES: ['en'],
            console: { log() { }, warn() { }, error() { } },
            setTimeout(fn, ms) { const id = ++timerId; timers.push({ id, fn, ms }); return id; },
            clearTimeout(id) { const t = timers.find((x) => x.id === id); if (t) t.fn = null; },
            chrome: {
                runtime: {
                    id: 'ext-id',
                    getManifest: () => ({ version: '1.9.1' }),
                    lastError: undefined,
                    sendMessage(m, cb) { msgQueue.push({ m, cb }); }
                },
                storage: {
                    onChanged: {
                        addListener(fn) { storageListeners.push(fn); },
                        removeListener(fn) { const i = storageListeners.indexOf(fn); if (i >= 0) storageListeners.splice(i, 1); }
                    },
                    local: {
                        get(_d, cb) { cb({ enabled: true, 'release-2': stored }); },
                        set(obj, cb) { if ('release-2' in obj) { sets++; stored = obj['release-2'] ?? null; } if (cb) cb(); },
                        remove(_k, cb) { removes++; stored = null; if (cb) cb(''); }
                    }
                }
            }
        };
        ctx.window = {
            _lmBootStatus: opts.bootStatus || null,
            dispatchEvent() { return true; },
            addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
            removeEventListener(t, fn) { if (winListeners[t]) winListeners[t] = winListeners[t].filter((f) => f !== fn); }
        };
        vm.createContext(ctx);
        vm.runInNewContext(extSrc, ctx);
        const tickMs = (ms: number): void => {
            for (const t of timers.splice(0)) {
                if (t.fn && t.ms === ms) t.fn();
                else if (t.fn) timers.push(t);
            }
        };
        return {
            ss, msgQueue, log,
            setExternal: (v: ReleaseRecord) => { stored = v; },
            emitStorage: (v: ReleaseRecord) => { stored = v; storageListeners.slice().forEach((fn) => fn({ 'release-2': { newValue: v } }, 'local')); },
            swapRoot: () => { ctx.document.documentElement = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; }, appendChild() { }, removeAttribute() { } }; },
            stored: () => stored, sets: () => sets, removes: () => removes, written: () => written,
            pagehideCount: () => (winListeners.pagehide || []).length,
            storageListenerCount: () => storageListeners.length,
            tickFresh: () => tickMs(sharedEnv.LMX_FRESH_WAIT_MS),
            tickRetry: () => tickMs(1500),
            tickWatchdog: () => tickMs(135000),
            fire: (t: string) => { if (listeners[t]) listeners[t](); },
            fireWin: (t: string) => (winListeners[t] || []).slice().forEach((fn) => fn()),
            boot: () => JSON.parse(ss['lmx-boot'] || '{}') as BootRecord
        };
    };

    /* Ext 1: slow replacement B arrives while warm A runs -> later failure of A preserves B */
    const exPreserve = runExtDeferred(relA);
    exPreserve.tickFresh();
    const fetch1 = exPreserve.msgQueue.find((x) => x.m.type === 'fetch')!;
    fetch1.cb({ data: relB.html });
    const storedAfterB = exPreserve.stored();
    exPreserve.fire('lmx-init-missing');
    const failedRec = JSON.parse(exPreserve.ss['lmx-failed-release'] || 'null') as { sum: number } | null;
    check('extension c8/c9: failure of older cached release A preserves freshly saved replacement B and records failed identity',
        !!storedAfterB && storedAfterB.sum === relB.sum && !!exPreserve.stored() && exPreserve.stored()!.sum === relB.sum &&
        exPreserve.removes() === 0 && exPreserve.log.includes('reload') && !!failedRec && failedRec.sum === relA.sum);

    /* Ext 1b: another tab saves B via storage.onChanged while Tab 1 runs A -> failure of A preserves B */
    const exCrossTab = runExtDeferred(relA);
    exCrossTab.tickFresh();
    exCrossTab.emitStorage(relB);
    exCrossTab.fire('lmx-init-missing');
    check('extension c8/c9: cross-tab replacement B observed via storage.onChanged is preserved when Tab 1 fails on A',
        !!exCrossTab.stored() && exCrossTab.stored()!.sum === relB.sum && exCrossTab.removes() === 0 && exCrossTab.log.includes('reload'));

    /* Ext 2: per-tab failed release A is rejected while distinct B is accepted */
    const exQuarantine = runExtDeferred(relA, { 'lmx-failed-release': JSON.stringify(sharedEnv.lmxReleaseId(relA)) });
    exQuarantine.tickFresh();
    check('extension c8/c9: tab refuses cached copy matching failed release identity A',
        exQuarantine.written().indexOf('REL_A') < 0 && exQuarantine.boot().conflict === 'cache-init-failed');
    const exAcceptB = runExtDeferred(relB, { 'lmx-failed-release': JSON.stringify(sharedEnv.lmxReleaseId(relA)) });
    exAcceptB.tickFresh();
    check('extension c8/c9: tab allows distinct cached replacement B despite failed A identity',
        exAcceptB.written().indexOf('REL_B') >= 0 && exAcceptB.boot().source === 'cache');

    /* Ext 3: late fetch arriving AFTER A fails cannot re-save A or overwrite failed state */
    const exLate = runExtDeferred(relA);
    exLate.tickFresh();
    const fetchLate = exLate.msgQueue.find((x) => x.m.type === 'fetch')!;
    const setsBeforeFail = exLate.sets();
    exLate.fire('lmx-init-missing');
    fetchLate.cb({ data: relA.html });
    check('extension c8/c9: stale fetch callback arriving after failure/recovery cannot re-save failed A',
        exLate.removes() === 1 && exLate.stored() === null && exLate.sets() === setsBeforeFail);

    /* Userscript equivalents */
    const runUsDeferred = (initSaved: ReleaseRecord | null, ssInit: Record<string, string> = {}, opts: { writeFailAfter?: number; syncPeekVal?: ReleaseRecord; gmAsyncOnly?: boolean } = {}) => {
        let timerId = 0;
        let stored: ReleaseRecord | null = initSaved;
        let sets = 0;
        let deletes = 0;
        let written = '';
        let writesOk = 0;
        let gmCid = 0;
        const ss: Record<string, string> = { ...ssInit };
        const ls: Record<string, string> = {};
        const timers: Array<{ id: number; fn: (() => void) | null; ms: number }> = [];
        const listeners: Record<string, () => void> = {};
        const winListeners: Record<string, Array<() => void>> = {};
        const xhrReqs: UsReq[] = [];
        const log: string[] = [];
        const gmWatchers: Record<string, Record<number, (k: string, o: ReleaseRecord, n: ReleaseRecord, remote: boolean) => void>> = {};
        const ctx: {
            URL: typeof URL;
            performance: { timeOrigin: number; now(): number; getEntriesByType(): Array<{ type: string }> };
            location: { href: string; hostname: string; pathname: string; search: string; hash: string; reload(): void; replace(u: string): void };
            navigator: { language: string };
            document: {
                readyState: string;
                documentElement: { attrs: Record<string, string>; getAttribute(k: string): string | null; setAttribute(k: string, v: string): void; removeAttribute(): void };
                open(): void;
                write(s: string): void;
                close(): void;
                getElementsByTagName(): unknown[];
                getElementById(): null;
                addEventListener(t: string, fn: () => void): void;
                removeEventListener(t: string, fn: () => void): void;
                dispatchEvent(): void;
            };
            window: unknown;
            localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
            sessionStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
            console: { log(): void; warn(): void; error(): void };
            setTimeout(fn: () => void, ms: number): number;
            clearTimeout(id: number): void;
            addEventListener?: (t: string, fn: () => void) => void;
            removeEventListener?: (t: string, fn: () => void) => void;
            GM_info?: { script: { version: string; handler: string } };
            GM_getValue?: () => ReleaseRecord | null;
            GM_setValue?: (_k: string, v: ReleaseRecord) => void;
            GM_deleteValue?: () => void;
            GM?: {
                info: { script: { version: string; handler: string } };
                getValue: () => Promise<ReleaseRecord | null>;
                setValue: (_k: string, v: ReleaseRecord) => Promise<void>;
                deleteValue: () => Promise<void>;
            };
            GM_addValueChangeListener: (k: string, fn: (k: string, o: ReleaseRecord, n: ReleaseRecord, remote: boolean) => void) => number;
            GM_removeValueChangeListener: (id: number) => void;
            GM_xmlhttpRequest: (o: UsReq) => void;
            GM_registerMenuCommand: () => void;
        } = {
            URL, performance: { timeOrigin: ORIGIN, now: () => 0, getEntriesByType: () => [{ type: 'navigate' }] },
            location: { href: 'https://agar.io/', hostname: 'agar.io', pathname: '/', search: '', hash: '', reload() { log.push('reload'); }, replace(u) { log.push('replace:' + u); } },
            navigator: { language: 'en' },
            document: {
                readyState: 'loading',
                documentElement: {
                    attrs: {},
                    getAttribute(k) { return this.attrs[k] || null; },
                    setAttribute(k, v) { this.attrs[k] = v; },
                    removeAttribute() { }
                },
                open() { if (opts.writeFailAfter != null && writesOk >= opts.writeFailAfter) throw new Error('write failed'); },
                write(s) { writesOk++; written = s; },
                close() { },
                getElementsByTagName: () => [],
                getElementById: () => null,
                addEventListener(t, fn) { listeners[t] = fn; },
                removeEventListener(t, fn) { if (listeners[t] === fn) delete listeners[t]; },
                dispatchEvent() { }
            },
            window: null,
            localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } },
            sessionStorage: { getItem: (k) => (k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); }, removeItem: (k) => { delete ss[k]; } },
            console: { log() { }, warn() { }, error() { } },
            setTimeout(fn, ms) { const id = ++timerId; timers.push({ id, fn, ms }); return id; },
            clearTimeout(id) { const t = timers.find((x) => x.id === id); if (t) t.fn = null; },
            ...(opts.gmAsyncOnly
                ? {
                    GM: {
                        info: { script: { version: '1.9.2', handler: 'GM4' } },
                        getValue: () => Promise.resolve(stored),
                        setValue: (_k, v) => { sets++; stored = v; return Promise.resolve(); },
                        deleteValue: () => { deletes++; stored = null; return Promise.resolve(); }
                    }
                }
                : {
                    GM_info: { script: { version: '1.9.2', handler: 'TM' } },
                    GM_getValue: () => (opts.syncPeekVal !== undefined ? opts.syncPeekVal : stored),
                    GM_setValue: (_k, v) => { sets++; stored = v; },
                    GM_deleteValue: () => { deletes++; stored = null; }
                }),
            GM_addValueChangeListener: (k, fn) => { const id = ++gmCid; (gmWatchers[k] = gmWatchers[k] || {})[id] = fn; return id; },
            GM_removeValueChangeListener: (id) => { for (const k in gmWatchers) delete gmWatchers[k][id]; },
            GM_xmlhttpRequest: (o) => { xhrReqs.push(o); },
            GM_registerMenuCommand: () => { }
        };
        ctx.window = ctx;
        ctx.addEventListener = (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); };
        ctx.removeEventListener = (t, fn) => { if (winListeners[t]) winListeners[t] = winListeners[t].filter((f) => f !== fn); };
        vm.createContext(ctx);
        vm.runInNewContext(usSrc, ctx);
        const tickMs = (ms: number): void => {
            for (const t of timers.splice(0)) {
                if (t.fn && t.ms === ms) t.fn();
                else if (t.fn) timers.push(t);
            }
        };
        return {
            ss, xhrReqs, log,
            setExternal: (v: ReleaseRecord) => { stored = v; },
            emitValueChange: (v: ReleaseRecord) => { stored = v; for (const fn of Object.values(gmWatchers['release-2'] || {})) fn('release-2', relA, v, true); },
            swapRoot: () => { ctx.document.documentElement = { attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() { } }; },
            stored: () => stored, sets: () => sets, deletes: () => deletes, written: () => written,
            pagehideCount: () => (winListeners.pagehide || []).length,
            tickFresh: () => tickMs(sharedEnv.LMX_FRESH_WAIT_MS),
            tickRetry: () => tickMs(1500),
            tickWatchdog: () => tickMs(135000),
            fire: (t: string) => { if (listeners[t]) listeners[t](); },
            fireWin: (t: string) => (winListeners[t] || []).slice().forEach((fn) => fn()),
            boot: () => JSON.parse(ss['lmx-boot'] || '{}') as BootRecord
        };
    };

    const usPreserve = runUsDeferred(relA);
    usPreserve.tickFresh();
    usPreserve.xhrReqs[0].onload({ status: 200, finalUrl: 'https://www.legendmod.ml/play.html', responseText: relB.html });
    usPreserve.fire('lmx-init-missing');
    const usFailedRec = JSON.parse(usPreserve.ss['lmx-failed-release'] || 'null') as { sum: number } | null;
    check('userscript c8/c9: failure of warm A preserves slow replacement B in storage and records failed identity',
        !!usPreserve.stored() && usPreserve.stored()!.sum === relB.sum && usPreserve.deletes() === 0 &&
        usPreserve.log.includes('reload') && !!usFailedRec && usFailedRec.sum === relA.sum);

    /* Cross-tab update in storage (external tab saved B while Tab 1 ran A) */
    const usCrossTab = runUsDeferred(relA);
    usCrossTab.tickFresh();
    usCrossTab.setExternal(relB);
    usCrossTab.fire('lmx-init-missing');
    check('userscript c8/c9: cross-tab replacement B in storage is not deleted when Tab 1 fails on A',
        !!usCrossTab.stored() && usCrossTab.stored()!.sum === relB.sum && usCrossTab.deletes() === 0 && usCrossTab.log.includes('reload'));

    const usQuarantine = runUsDeferred(relA, { 'lmx-failed-release': JSON.stringify(sharedEnv.lmxReleaseId(relA)) });
    usQuarantine.tickFresh();
    const usAcceptB = runUsDeferred(relB, { 'lmx-failed-release': JSON.stringify(sharedEnv.lmxReleaseId(relA)) });
    usAcceptB.tickFresh();
    check('userscript c8/c9: tab refuses cached copy matching failed release A and accepts distinct B',
        usQuarantine.written().indexOf('REL_A') < 0 && usQuarantine.boot().conflict === 'cache-init-failed' &&
        usAcceptB.written().indexOf('REL_B') >= 0 && usAcceptB.boot().source === 'cache',
        JSON.stringify({ qConflict: usQuarantine.boot().conflict, qHasA: usQuarantine.written().indexOf('REL_A') >= 0, aSrc: usAcceptB.boot().source, aHasB: usAcceptB.written().indexOf('REL_B') >= 0 }));

    const usLate = runUsDeferred(relA);
    usLate.tickFresh();
    const setsBeforeUsFail = usLate.sets();
    usLate.fire('lmx-init-missing');
    usLate.xhrReqs[0].onload({ status: 200, finalUrl: 'https://www.legendmod.ml/play.html', responseText: relA.html });
    check('userscript c8/c9: stale fetch callback arriving after failure/recovery cannot re-save failed A',
        usLate.deletes() === 1 && usLate.stored() === null && usLate.sets() === setsBeforeUsFail && usLate.pagehideCount() === 0);

    /* #81 remaining gaps: bypass preserves valid CACHE_KEY, and pagehide/storage listeners detach on READY/FAILED/write-failed/cleanup */
    const exBypass = runExtDeferred(relA, { 'lmx-boot-retry': '1' });
    exBypass.tickFresh();
    exBypass.msgQueue.find((x) => x.m.type === 'fetch')!.cb({ error: 'status 503' });
    exBypass.tickRetry();
    exBypass.msgQueue.filter((x) => x.m.type === 'fetch')[1].cb({ error: 'status 503' });
    check('extension #81: bypass preserves valid CACHE_KEY and cleans up pagehide on network FAILED',
        exBypass.removes() === 0 && !!exBypass.stored() && exBypass.stored()!.sum === relA.sum &&
        exBypass.written().indexOf('REL_A') < 0 && exBypass.boot().conflict === 'manual-retry' &&
        exBypass.pagehideCount() === 0 && exBypass.storageListenerCount() === 0);

    const exReady = runExtDeferred(relA);
    exReady.tickFresh();
    exReady.fire('lmx-init-ok');
    const exReadyClean = exReady.pagehideCount() === 0 && exReady.storageListenerCount() === 0 && exReady.boot().states!.at(-1)![0] === 'READY';
    exReady.msgQueue.find((x) => x.m.type === 'fetch')!.cb({ data: relB.html });
    check('extension #81: READY detaches pagehide/storage listeners while slow network update still saves',
        exReadyClean && !!exReady.stored() && exReady.stored()!.sum === relB.sum);

    const exWriteFail = runExtDeferred(relA, {}, { writeFail: true });
    exWriteFail.tickFresh();
    check('extension #81: write-failed cleans up pagehide/storage listeners',
        exWriteFail.pagehideCount() === 0 && exWriteFail.storageListenerCount() === 0 && exWriteFail.boot().info === 'extension-page-write-failed');

    const exHide = runExtDeferred(relA);
    exHide.fireWin('pagehide');
    exHide.tickFresh();
    exHide.msgQueue.find((x) => x.m.type === 'fetch')!.cb({ data: relB.html });
    check('extension #81: pagehide cleanup removes listener and suppresses subsequent cache/fetch writes',
        exHide.pagehideCount() === 0 && exHide.storageListenerCount() === 0 &&
        exHide.written().indexOf('REL_A') < 0 && exHide.written().indexOf('REL_B') < 0);

    const usBypass = runUsDeferred(relA, { 'lmx-boot-retry': '1' });
    usBypass.tickFresh();
    usBypass.xhrReqs[0].onerror('net');
    usBypass.tickRetry();
    usBypass.xhrReqs[1].onerror('net');
    check('userscript #81: bypass preserves valid CACHE_KEY and cleans up pagehide on network FAILED',
        usBypass.deletes() === 0 && !!usBypass.stored() && usBypass.stored()!.sum === relA.sum &&
        usBypass.written().indexOf('REL_A') < 0 && usBypass.boot().conflict === 'manual-retry' && usBypass.pagehideCount() === 0);

    const usReady = runUsDeferred(relA);
    usReady.tickFresh();
    usReady.fire('lmx-init-ok');
    const usReadyClean = usReady.pagehideCount() === 0 && usReady.boot().states!.at(-1)![0] === 'READY';
    usReady.xhrReqs[0].onload({ status: 200, finalUrl: 'https://www.legendmod.ml/play.html', responseText: relB.html });
    check('userscript #81: READY detaches pagehide listener while slow network update still saves',
        usReadyClean && !!usReady.stored() && usReady.stored()!.sum === relB.sum);

    const usWriteFail = runUsDeferred(relA, {}, { writeFailAfter: 1 });
    usWriteFail.tickFresh();
    check('userscript #81: write-failed cleans up pagehide listener',
        usWriteFail.pagehideCount() === 0 && usWriteFail.boot().info === 'userscript-page-write-failed');

    const usHide = runUsDeferred(relA);
    usHide.fireWin('pagehide');
    usHide.tickFresh();
    check('userscript #81: pagehide cleanup removes listener and suppresses subsequent writes',
        usHide.pagehideCount() === 0 && usHide.written().indexOf('REL_A') < 0);

    /* #81 c11/c12: masked externalSaved B in userscript, stale root settlement/watchdog, and terminal barrier quarantine */
    const usExtMask = runUsDeferred(relA, {}, { syncPeekVal: relA });
    usExtMask.tickFresh();
    usExtMask.xhrReqs[0].onload({ status: 200, finalUrl: 'https://www.legendmod.ml/play.html', responseText: relA.html });
    usExtMask.emitValueChange(relB);
    usExtMask.fire('lmx-init-missing');
    check('userscript #81 c11: same-A refresh does not mask externalSaved B when A fails',
        usExtMask.deletes() === 0 && !!usExtMask.stored() && usExtMask.stored()!.sum === relB.sum && usExtMask.log.includes('reload'));

    const exExtNoNotify = runExtDeferred(relA);
    exExtNoNotify.tickFresh();
    exExtNoNotify.setExternal(relB);
    exExtNoNotify.fire('lmx-init-missing');
    check('extension #81 c11: external B saved without onChanged notification is preserved when A fails',
        exExtNoNotify.removes() === 0 && !!exExtNoNotify.stored() && exExtNoNotify.stored()!.sum === relB.sum && exExtNoNotify.log.includes('reload'));

    const usExtNoNotify = runUsDeferred(relA);
    usExtNoNotify.tickFresh();
    usExtNoNotify.setExternal(relB);
    usExtNoNotify.fire('lmx-init-missing');
    check('userscript #81 c11: external B saved without value-change notification is preserved when A fails',
        usExtNoNotify.deletes() === 0 && !!usExtNoNotify.stored() && usExtNoNotify.stored()!.sum === relB.sum && usExtNoNotify.log.includes('reload'));

    const usAsyncNoNotify = runUsDeferred(relA, {}, { gmAsyncOnly: true });
    /* Async GM.getValue resolves in a microtask inside verifyWorker below. */
    asyncDeferChecks.push(async (): Promise<void> => {
        await Promise.resolve();
        usAsyncNoNotify.tickFresh();
        usAsyncNoNotify.setExternal(relB);
        usAsyncNoNotify.fire('lmx-init-missing');
        await new Promise((resolve) => setImmediate(resolve));
        check('userscript #81 c11: async GM manager external B without notification is preserved when A fails',
            usAsyncNoNotify.deletes() === 0 && !!usAsyncNoNotify.stored() && usAsyncNoNotify.stored()!.sum === relB.sum && usAsyncNoNotify.log.includes('reload'));
    });

    const exStaleRoot = runExtDeferred(relA);
    exStaleRoot.tickFresh();
    exStaleRoot.swapRoot();
    exStaleRoot.fire('lmx-init-ok');
    check('extension #81 c12: stale replacement root blocks late lmx-init-ok from marking READY or clearing failed quarantine',
        exStaleRoot.boot().states!.at(-1)![0] !== 'READY');

    const usStaleRoot = runUsDeferred(relA);
    usStaleRoot.tickFresh();
    usStaleRoot.swapRoot();
    usStaleRoot.fire('lmx-init-ok');
    check('userscript #81 c12: stale replacement root blocks late lmx-init-ok from marking READY',
        usStaleRoot.boot().states!.at(-1)![0] !== 'READY');

    const exBarrierTimeout = runExtDeferred(relA, {}, { bootStatus: { stage: 'failed', reason: 'required-resource-failed', failed: 1, executionFailed: 0 } });
    exBarrierTimeout.tickFresh();
    exBarrierTimeout.tickWatchdog();
    const barrierFailedRec = JSON.parse(exBarrierTimeout.ss['lmx-failed-release'] || 'null') as { sum: number } | null;
    check('extension #81 c12: terminal page barrier quarantines broken cached release on readiness watchdog without auto-reload',
        !exBarrierTimeout.log.includes('reload') && exBarrierTimeout.boot().states!.at(-1)![0] === 'FAILED' &&
        exBarrierTimeout.boot().info === 'required-resource-failed' && !!barrierFailedRec && barrierFailedRec.sum === relA.sum);
}
verifyWorker().then(async () => {
    for (const runAsyncCheck of asyncDeferChecks) await runAsyncCheck();
    const usDropReject = runUs('/', null, { saved: savedRelease('CACHEDPAGE'), data: '<html>bad</html>', noDeleteSync: true, gmAsyncDelete: true, gmDeleteReject: true });
    usDropReject.fire('lmx-init-missing');
    await new Promise((resolve) => setImmediate(resolve));
    check('userscript: rejected GM.deleteValue (opts.gmDeleteReject) settles FAILED without reload',
        !usDropReject.gets.includes('reload') && usDropReject.boot.states!.map((x) => x[0]).pop() === 'FAILED' && usDropReject.boot.info === 'cache removal unavailable');
    console.log(fail ? fail + ' FAILED' : 'all extension checks passed');
    process.exitCode = fail ? 1 : 0;
}).catch((e) => { console.error(e); process.exitCode = 1; });
