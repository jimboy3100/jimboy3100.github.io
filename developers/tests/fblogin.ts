/* Facebook login on agar.io's own servers (package AUTH-FB-LOGIN). The real engine/master/master-client.js
 * and master-oauth.js run against a stub Facebook SDK (no network, no Facebook), a stub page (the login
 * buttons' data-logged-in, toasts, localStorage) and a fake clock:
 *   1. the SDK was in the page before master-oauth.js (a userscript that started late on agar.io): our
 *      init runs once and the Facebook button logs in, instead of "blocked" on every click;
 *   2. before the SDK is ready a click says "still loading"; "blocked" only once its script failed;
 *   3. a cancelled popup keeps the previous loginIntent / context, the login buttons visible;
 *   4. getLoginStatus not connected at load (third-party cookies blocked): the login buttons again.
 * node developers/tests/fblogin.js */
import fs = require('fs');
import path = require('path');

const root = path.join(__dirname, '..', '..');
const masterSrc = (f: string): string => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', f), 'utf8');
const clientSrc = masterSrc('master-client.js');
const oauthSrc = masterSrc('master-oauth.js');

let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' (' + String(info) + ')'));
    if (!c) fail++;
};

/* what the stub SDK answers: FB.login / FB.getLoginStatus */
interface FbAuth { accessToken?: string; expiresIn?: number; userID?: string }
interface FbAnswer { status: string; authResponse?: FbAuth | null }
type FbCb = (r: FbAnswer | null) => void;
/* the stub Facebook SDK: it records every call; the test answers them */
interface FbStub {
    inits: unknown[];
    logins: Array<{ cb: FbCb; opts: unknown }>;
    statuses: Array<{ cb: FbCb; force: boolean }>;
    apis: string[];
    init(o: unknown): void;
    login(cb: FbCb, opts: unknown): void;
    getLoginStatus(cb: FbCb, force?: boolean): void;
    api(p: string): void;
}
function fbStub(): FbStub {
    const fb: FbStub = {
        inits: [], logins: [], statuses: [], apis: [],
        init(o) { fb.inits.push(o); },
        login(cb, opts) { fb.logins.push({ cb, opts }); },
        getLoginStatus(cb, force) { fb.statuses.push({ cb, force: !!force }); },
        api(p) { fb.apis.push(p); }
    };
    return fb;
}
interface Toast { kind: string; msg: string; opts?: { onclick?: () => void } }
interface PageEl { id: string; src?: string; tagName?: string; onload?: () => void; onerror?: () => void; addEventListener(t: string, fn: () => void): void; style: Record<string, string>; parentNode: { insertBefore(): void }; nextSibling: null; click?: () => void }
interface Page {
    s: Record<string, unknown> & { master: Record<string, unknown> & { accessToken: string | null; context: string | null; authGeneration: number; doLoginWithFB(t: string, e?: number): void; logout(): void; refreshSocialToken(force?: boolean, cb?: (ok: boolean) => void): void } };
    fb: FbStub;
    toasts: Toast[];
    logs: string[];
    attrs: Record<string, string>;
    storage: Map<string, string>;
    scripts: PageEl[];
    timers: Array<{ id: number; at: number; fn: () => void }>;
    sent: string[];
    advance(ms: number): void;
    docEvent(type: string, target: object): void;
    stored(): Record<string, unknown>;
}
/* opts.fb: 'before' (the SDK was in the page before master-oauth.js ran), 'none' (not yet);
 * opts.stored: the saved login (storeObjectInfo) of a returning player; opts.host: the page's host */
function page(opts: { fb: 'before' | 'none'; stored?: Record<string, unknown>; host?: string }): Page {
    let now = 1e6, tid = 0;
    const timers: Page['timers'] = [], toasts: Toast[] = [], logs: string[] = [], attrs: Record<string, string> = {}, sent: string[] = [];
    const storage = new Map<string, string>(), scripts: PageEl[] = [], els: Record<string, PageEl> = {};
    const docListeners: Record<string, Array<(e: { target: object; type: string }) => void>> = {};
    const el = (id: string): PageEl => ({ id, style: {}, parentNode: { insertBefore() { } }, nextSibling: null, addEventListener() { } });
    const $ = (sel: string) => ({
        attr(k: string, v?: string) { if (v === undefined) return attrs[sel + ':' + k]; attrs[sel + ':' + k] = String(v); return this; },
        val() { return this; }, text() { return this; }, html() { return this; }, width() { return this; }, on() { return this; }, toggle() { return this; }
    });
    const toast = (kind: string) => (msg: string, _title?: string, o?: Toast['opts']) => { toasts.push({ kind, msg, ...(o ? { opts: o } : {}) }); };
    if (opts.stored) storage.set('storeObjectInfo', JSON.stringify(opts.stored));
    const fb = fbStub();
    const s: Record<string, unknown> = {
        _lmMaster_config: true,
        LMagarioheaders: { endpoint_version: 'v4', master_url: 'master.example', fb_app_id: '677505792353827', gplus_client_id: 'gp1', client_version: 31200, client_version_string: '3.12.0', proto_version: '1', protocolVersion: 23 },
        localStorage: { getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null), setItem: (k: string, v: string) => { storage.set(k, String(v)); }, removeItem: (k: string) => { storage.delete(k); } },
        document: {
            readyState: 'complete',
            addEventListener(t: string, fn: (e: { target: object; type: string }) => void) { (docListeners[t] = docListeners[t] || []).push(fn); },
            getElementById: (id: string) => els[id] || null,
            getElementsByTagName: (t: string) => (t === 'script' ? scripts : []),
            createElement: (tag: string) => { const e = el(''); e.tagName = tag; return e; },
            head: { appendChild(e: PageEl) { scripts.push(e); } }
        },
        location: { hostname: opts.host || 'agar.io', hash: '', pathname: '/', search: '' },
        console: { log: (...a: unknown[]) => { logs.push(a.map(String).join(' ')); }, warn: (...a: unknown[]) => { logs.push(a.map(String).join(' ')); }, error() { } },
        Date: class extends Date { static override now(): number { return now; } },
        setTimeout: (fn: () => void, ms?: number) => { const id = ++tid; timers.push({ id, fn, at: now + (ms || 0) }); return id; },
        clearTimeout: (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
        setInterval: () => 0, clearInterval() { },
        alert: (m: string) => { toasts.push({ kind: 'alert', msg: m }); },
        $, jQuery: $,
        toastr: { info: toast('info'), warning: toast('warning'), error: toast('error') },
        consoleMsgLMMaster: '[Master]',
        _lmMT: (k: string, en: string) => k + ':' + en,
        _lmMTag: () => '',
        _lmRememberMonitorProfile() { }, _lmRefreshMonitorProfile() { }, _lmSetProfileName() { },
        setLevelProgressBar() { }, potionsLogout() { }, fancyCount2: (t: string) => t.length,
        core: { sendFbToken: (t: string) => { sent.push(t); }, sendGplusToken() { } },
        legendmod: { loginConfirmed: false, accessTokenSent: false, serverType: 'agario' }
    };
    s.window = s; s.self = s;
    if (opts.fb === 'before') s.FB = fb;
    /* the page scripts' bare names: the page's (s), else the built-ins */
    const scope = new Proxy(s, {
        has: () => true,
        get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : Reflect.get(globalThis, k))
    });
    (new Function('scope', 'with (scope) {\n' + clientSrc + '\n' + oauthSrc + '\n}') as (sc: unknown) => void)(scope);
    const advance = (ms: number): void => {
        const end = now + ms;
        for (;;) {
            timers.sort((a, b) => a.at - b.at);
            if (!timers.length || timers[0].at > end) break;
            const t = timers.shift()!;
            now = t.at;
            t.fn();
        }
        now = end;
    };
    return {
        s: s as Page['s'], fb, toasts, logs, attrs, storage, scripts, timers, sent, advance,
        docEvent: (type, target) => (docListeners[type] || []).forEach((fn) => fn({ target, type })),
        stored: () => JSON.parse(storage.get('storeObjectInfo') || '{}') as Record<string, unknown>
    };
}
const call = (p: Page, name: string, ...a: unknown[]): unknown => (p.s[name] as (...x: unknown[]) => unknown)(...a);
const hello = (p: Page): string | undefined => p.attrs['#helloContainer:data-logged-in'];
const warned = (p: Page, re: RegExp): number => p.toasts.filter((t) => t.kind === 'warning' && re.test(t.msg)).length;
const ok = (token: string, expiresIn?: number): FbAnswer => ({ status: 'connected', authResponse: { accessToken: token, userID: '42', ...(expiresIn ? { expiresIn } : {}) } });

/* 1. Late SDK: agar.io's bundle (or our loader) had loaded the SDK before master-oauth.js ran, so the SDK
 * called its fbAsyncInit before ours existed. Our init runs at once (FB.init once) and the Facebook
 * button opens the real popup; before, every click said "blocked". */
{
    const p = page({ fb: 'before' });
    const initsAtLoad = p.fb.inits.length;
    call(p, 'facebookLogin');
    const opened = p.fb.logins.length === 1 && !warned(p, /blocked/i);
    if (p.fb.logins[0]) p.fb.logins[0].cb(ok('late-tok'));
    check('1. late SDK (FB in the page before master-oauth.js): our FB.init runs at once, the button opens the popup and logs in',
        initsAtLoad === 1 && opened && p.s.master.accessToken === 'late-tok' && p.s.master.context === 'facebook' && hello(p) === '1',
        JSON.stringify({ initsAtLoad, logins: p.fb.logins.length, toasts: p.toasts, token: p.s.master.accessToken }));
    call(p, 'fbAsyncInit');
    check('    ... the SDK calling fbAsyncInit afterwards does not init it twice', p.fb.inits.length === 1, p.fb.inits.length);
    const q = page({ fb: 'none' });
    q.s.FB = q.fb;
    call(q, 'fbAsyncInit');
    call(q, 'facebookLogin');
    check('    ... the usual order (the SDK after master-oauth.js calls fbAsyncInit): FB.init once, the popup opens',
        q.fb.inits.length === 1 && q.fb.logins.length === 1 && !q.toasts.length, JSON.stringify(q.toasts));
    /* a returning Facebook player; the SDK came later but agar.io's own fbAsyncInit replaced ours: the
     * 10 s check runs our init instead of calling the saved login blocked */
    const r = page({ fb: 'none', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    r.s.FB = r.fb;
    r.advance(10000);
    check('    ... the SDK there after 10 s without calling our fbAsyncInit: our init runs, no "blocked", the saved login is checked',
        r.fb.inits.length === 1 && !warned(r, /blocked/i) && r.fb.statuses.length === 1 && hello(r) === '1', JSON.stringify({ inits: r.fb.inits.length, toasts: r.toasts, statuses: r.fb.statuses.length }));
}

/* 2. Before the SDK is ready a click says "still loading", not "blocked"; "blocked" only once its script
 * failed (error event, or the 10 s check saw it fail). A slow script is not called blocked at 10 s. */
{
    const SDK = 'https://connect.facebook.net/en_US/sdk.js';
    const sdkTag = (p: Page): PageEl => { const e: PageEl = { id: 'facebook-jssdk', src: SDK, style: {}, parentNode: { insertBefore() { } }, nextSibling: null, addEventListener() { } }; p.scripts.push(e); return e; };
    const loading = (p: Page): number => p.toasts.filter((t) => /fbLoading/.test(t.msg)).length;
    const p = page({ fb: 'none' });
    sdkTag(p);
    call(p, 'facebookLogin');
    check('2. a click before the SDK is ready: "still loading", not "blocked"', loading(p) === 1 && !warned(p, /blocked/i), JSON.stringify(p.toasts));
    p.advance(10000);
    call(p, 'facebookLogin');
    check('    ... its script still loading after 10 s (a slow network): still "loading", not "blocked"', loading(p) === 2 && !warned(p, /blocked/i), JSON.stringify(p.toasts));
    p.docEvent('error', { src: SDK });
    call(p, 'facebookLogin');
    check('    ... its script failed (error event): the click says "blocked"', warned(p, /fbBlocked/) === 1, JSON.stringify(p.toasts));
    const r = page({ fb: 'none', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    const tag = sdkTag(r);
    r.advance(10000);
    const slowHello = hello(r);
    r.docEvent('load', tag);
    r.advance(10000);
    call(r, 'facebookLogin');
    check('    ... a returning player: the saved login kept while the script loads; it loaded without window.FB (replaced by a blocker): the login buttons again, "blocked"',
        slowHello === '1' && hello(r) === '0' && warned(r, /fbBlocked/) === 2, [slowHello, hello(r), JSON.stringify(r.toasts)].join(' / '));
    const n = page({ fb: 'none', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    n.advance(10000);
    check('    ... no SDK script in the page at all after 10 s: the login buttons again, one "blocked"', hello(n) === '0' && warned(n, /fbBlocked/) === 1, JSON.stringify(n.toasts));
}

/* 3. A cancelled or blocked popup keeps the previous loginIntent / context (saved only with a token): the
 * next page load does not hide the login buttons of a guest, and a Google player stays a Google player. */
{
    const p = page({ fb: 'before' });
    call(p, 'facebookLogin');
    const during = p.storage.has('storeObjectInfo') ? p.stored() : {};
    p.fb.logins[0]!.cb({ status: 'unknown', authResponse: null });
    const after = p.stored();
    const again = page({ fb: 'none', ...(p.storage.has('storeObjectInfo') ? { stored: p.stored() } : {}) });
    check('3. a guest cancels the Facebook popup: nothing saved as Facebook, the login buttons visible, also after a reload',
        during.context !== 'facebook' && after.context !== 'facebook' && after.loginIntent !== '1' && hello(p) === '0' && hello(again) !== '1',
        JSON.stringify({ during, after, hello: hello(p), reload: hello(again) }));
    const g = page({ fb: 'before', stored: { loginIntent: '1', context: 'google', userInfo: {} } });
    g.s.loggedIn = true;
    call(g, 'facebookLogin');
    g.fb.logins[0]!.cb(null);
    check('    ... a Google player closes the Facebook popup: Google stays the saved login, the session and its menu unchanged',
        g.stored().context === 'google' && g.stored().loginIntent === '1' && hello(g) === '1', JSON.stringify({ stored: g.stored(), hello: hello(g) }));
    call(g, 'facebookLogin');
    g.fb.logins[1]!.cb(ok('fb-ok'));
    check('    ... the popup answers with a token: Facebook is saved then', g.stored().context === 'facebook' && g.stored().loginIntent === '1' && g.s.master.accessToken === 'fb-ok',
        JSON.stringify(g.stored()));
}

/* 4. A returning player whose browser blocks third-party cookies: getLoginStatus answers unknown /
 * not_authorized on every load. The login buttons come back (data-logged-in 0), the saved picture stays as
 * a hint, the session is not marked logged in; one console line, no toast. */
{
    for (const status of ['unknown', 'not_authorized']) {
        const p = page({ fb: 'before', stored: { loginIntent: '1', context: 'facebook', userInfo: { picture: 'https://pic/me.png' } } });
        const shown = hello(p);
        const logs0 = p.logs.length;
        p.fb.statuses[0]!.cb({ status, authResponse: null });
        const lines = p.logs.slice(logs0).filter((l) => /facebook/i.test(l));
        check('4. getLoginStatus ' + status + ' at load: the login buttons again (data-logged-in 0), not logged in, the saved picture kept, one console line and no toast',
            shown === '1' && hello(p) === '0' && !p.s.loggedIn && !p.s.master.accessToken && p.attrs['.agario-profile-picture:src'] === 'https://pic/me.png' &&
            lines.length === 1 && !p.toasts.length && p.stored().context === 'facebook',
            JSON.stringify({ shown, hello: hello(p), lines, toasts: p.toasts }));
    }
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
