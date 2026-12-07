/* Facebook login on agar.io's own servers (package AUTH-FB-LOGIN). The real engine/master/master-client.js
 * and master-oauth.js run against a stub Facebook SDK (no network, no Facebook), a stub page (the login
 * buttons' data-logged-in, toasts, localStorage) and a fake clock:
 *   1. the SDK was in the page before master-oauth.js (a userscript that started late on agar.io): our
 *      init runs once and the Facebook button logs in, instead of "blocked" on every click;
 *   2. before the SDK is ready a click says "still loading"; "blocked" only once its script failed;
 *   3. a cancelled popup keeps the previous loginIntent / context, the login buttons visible;
 *   4. getLoginStatus not connected at load (third-party cookies blocked): the login buttons again;
 *   5. the token refresh follows expiresIn; a failed refresh keeps the token and shows one toast;
 *   6. the main Facebook button while a multibox unit waits logs in the main player;
 *   7. a popup answer dropped by a logout or a newer login: a console line, "interrupted" after a click;
 *   8. the popup's token goes out at once on an open connection with its client key;
 *   9. a page whose boot failed: the Facebook button and logout() show a "reload the page" notice (AUTH-FB-2).
 * 10-12. (#130) the UID ban list (modules/admin/ban-system.js, modules/server/snez-api.js, bannedUID.js): list
 *      loading, the restriction panel, admin add/remove.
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
/* the fields of window.master the checks read */
interface MasterView { accessToken: string | null; context: string | null }
const isMaster = (x: unknown): x is MasterView => !!x && typeof x === 'object' && 'accessToken' in x && 'context' in x;
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
/* list[i], or an Error naming what is missing */
function nth<T>(list: T[], i: number, what: string): T {
    const v = list[i];
    if (v === undefined) throw new Error('no ' + what + ' #' + i);
    return v;
}
interface Page {
    s: Record<string, unknown>;
    /* window.master (master-client.js) */
    m(): MasterView;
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
function page(opts: { fb: 'before' | 'none'; stored?: Record<string, unknown>; host?: string; bootStatus?: Record<string, unknown>; boot?: Record<string, unknown> }): Page {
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
        localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, String(v)); }, removeItem: (k: string) => { storage.delete(k); } },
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
        _lmG1e: (v: unknown) => String(v == null ? '' : v),
        /* agar-identity.js's owner of the account identity (STATE-9a): writes the names onto the page */
        lmIdentitySet: (partial: Record<string, unknown>) => { const keys = Object.keys(partial); for (const k of keys) s[k] = partial[k]; return keys; },
        _lmRememberMonitorProfile() { }, _lmRefreshMonitorProfile() { }, _lmSetProfileName() { },
        setLevelProgressBar() { }, potionsLogout() { }, fancyCount2: (t: string) => t.length,
        core: { sendFbToken: (t: string) => { sent.push(t); }, sendGplusToken() { } },
        legendmod: { loginConfirmed: false, accessTokenSent: false, serverType: 'agario' }
    };
    s.window = s; s.self = s;
    if (opts.fb === 'before') s.FB = fb;
    /* the loader's boot status (_lmBootStatus) and LM.boot when the page's boot failed */
    if (opts.bootStatus) s._lmBootStatus = opts.bootStatus;
    if (opts.boot) s.LM = { boot: opts.boot };
    /* the page scripts' bare names: the page's (s), else the built-ins */
    const scope = new Proxy(s, {
        has: () => true,
        get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : Reflect.get(globalThis, k))
    });
    Reflect.apply(new Function('scope', 'with (scope) {\n' + clientSrc + '\n' + oauthSrc + '\n}'), undefined, [scope]);
    const advance = (ms: number): void => {
        const end = now + ms;
        for (;;) {
            timers.sort((a, b) => a.at - b.at);
            const t = timers[0];
            if (!t || t.at > end) break;
            timers.shift();
            now = t.at;
            t.fn();
        }
        now = end;
    };
    return {
        s, fb,
        m: () => { const m = s.master; if (!isMaster(m)) throw new Error('window.master was not created'); return m; }, toasts, logs, attrs, storage, scripts, timers, sent, advance,
        docEvent: (type, target) => (docListeners[type] || []).forEach((fn) => fn({ target, type })),
        stored: () => { const v: unknown = JSON.parse(storage.get('storeObjectInfo') || '{}'); return isRecord(v) ? v : {}; }
    };
}
const call = (p: Page, name: string, ...a: unknown[]): unknown => {
    const f = p.s[name];
    if (typeof f !== 'function') throw new Error('window.' + name + ' is not a function');
    return Reflect.apply(f, undefined, a);
};
/* the click handler of a toast (toastr's onclick option) */
const clickOf = (t: Toast | undefined): (() => void) | null => (t && t.opts && t.opts.onclick) || null;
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
        initsAtLoad === 1 && opened && p.m().accessToken === 'late-tok' && p.m().context === 'facebook' && hello(p) === '1',
        JSON.stringify({ initsAtLoad, logins: p.fb.logins.length, toasts: p.toasts, token: p.m().accessToken }));
    const lo = p.fb.logins[0] && p.fb.logins[0].opts;
    check('    ... the popup asks what agar.io\'s own client asks (agario/bundle_start.js): public_profile,email,user_friends, auth_type rerequest',
        isRecord(lo) && lo.scope === 'public_profile,email,user_friends' && lo.auth_type === 'rerequest', JSON.stringify(lo));
    call(p, 'fbAsyncInit');
    check('    ... the SDK calling fbAsyncInit afterwards does not init it twice', p.fb.inits.length === 1, p.fb.inits.length);
    /* a returning Facebook player: the saved login is checked once, not again when the SDK calls fbAsyncInit */
    const rp = page({ fb: 'before', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    call(rp, 'fbAsyncInit');
    rp.fb.statuses.forEach((x) => x.cb({ status: 'unknown', authResponse: null }));
    check('    ... nor checks the saved login twice (one getLoginStatus, one console line)',
        rp.fb.statuses.length === 1 && rp.logs.filter((x) => /not available at load/.test(x)).length === 1, rp.fb.statuses.length);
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
    nth(p.fb.logins, 0, 'FB.login').cb({ status: 'unknown', authResponse: null });
    const after = p.stored();
    const again = page({ fb: 'none', ...(p.storage.has('storeObjectInfo') ? { stored: p.stored() } : {}) });
    check('3. a guest cancels the Facebook popup: nothing saved as Facebook, the login buttons visible, also after a reload',
        during.context !== 'facebook' && after.context !== 'facebook' && after.loginIntent !== '1' && hello(p) === '0' && hello(again) !== '1',
        JSON.stringify({ during, after, hello: hello(p), reload: hello(again) }));
    const g = page({ fb: 'before', stored: { loginIntent: '1', context: 'google', userInfo: {} } });
    g.s.loggedIn = true;
    call(g, 'facebookLogin');
    nth(g.fb.logins, 0, 'FB.login').cb(null);
    check('    ... a Google player closes the Facebook popup: Google stays the saved login, the session and its menu unchanged',
        g.stored().context === 'google' && g.stored().loginIntent === '1' && hello(g) === '1', JSON.stringify({ stored: g.stored(), hello: hello(g) }));
    call(g, 'facebookLogin');
    nth(g.fb.logins, 1, 'FB.login').cb(ok('fb-ok'));
    check('    ... the popup answers with a token: Facebook is saved then', g.stored().context === 'facebook' && g.stored().loginIntent === '1' && g.m().accessToken === 'fb-ok',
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
        nth(p.fb.statuses, 0, 'FB.getLoginStatus').cb({ status, authResponse: null });
        const lines = p.logs.slice(logs0).filter((l) => /facebook/i.test(l));
        check('4. getLoginStatus ' + status + ' at load: the login buttons again (data-logged-in 0), not logged in, the saved picture kept, one console line and no toast',
            shown === '1' && hello(p) === '0' && !p.s.loggedIn && !p.m().accessToken && p.attrs['.agario-profile-picture:src'] === 'https://pic/me.png' &&
            lines.length === 1 && !p.toasts.length && p.stored().context === 'facebook',
            JSON.stringify({ shown, hello: hello(p), lines, toasts: p.toasts }));
    }
}

/* 5. The token refresh follows the token's own lifetime (authResponse.expiresIn, minus 60 s), not a 5-minute
 * check; a failed silent refresh keeps the current token and shows ONE toast whose click opens the popup. */
{
    const p = page({ fb: 'before' });
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB.login').cb(ok('tok-1', 3600));
    p.advance(3539 * 1000);
    const early = p.fb.statuses.length;
    p.advance(1000);
    const due = p.fb.statuses.filter((x) => x.force).length;
    check('5. the refresh runs 60 s before the token expires (expiresIn 3600: at 3540 s), a fresh status (force)', early === 0 && due === 1, early + ' / ' + due);
    nth(p.fb.statuses, 0, 'FB.getLoginStatus').cb(ok('tok-2', 7200));
    p.advance(7139 * 1000);
    const early2 = p.fb.statuses.length;
    p.advance(1000);
    check('    ... the refreshed token is used and its own expiresIn schedules the next refresh (at 7140 s)', p.m().accessToken === 'tok-2' && early2 === 1 && p.fb.statuses.length === 2,
        JSON.stringify({ tok: p.m().accessToken, early2, n: p.fb.statuses.length }));
    const toasts0 = p.toasts.length;
    nth(p.fb.statuses, 1, 'FB.getLoginStatus').cb({ status: 'unknown', authResponse: null });
    const renew = p.toasts.slice(toasts0);
    check('    ... the silent refresh fails: the current token kept, ONE toast offering to log in again',
        p.m().accessToken === 'tok-2' && p.m().context === 'facebook' && renew.length === 1 && /fbRenew/.test(nth(renew, 0, 'toast').msg) && !!clickOf(renew[0]),
        JSON.stringify(renew));
    p.advance(24 * 3600 * 1000);
    const logins0 = p.fb.logins.length;
    const click = clickOf(renew[0]);
    if (click) click();
    check('    ... no further refresh or toast afterwards; the toast\'s click opens the Facebook popup (inside that click)', p.toasts.length === toasts0 + 1 && p.fb.statuses.length === 2 && p.fb.logins.length === logins0 + 1,
        JSON.stringify({ toasts: p.toasts.length - toasts0, statuses: p.fb.statuses.length, logins: p.fb.logins.length - logins0 }));
    /* a logout while the silent refresh waits for Facebook: its failed answer offers no Facebook login again */
    const q = page({ fb: 'before' });
    call(q, 'facebookLogin');
    nth(q.fb.logins, 0, 'FB.login').cb(ok('tok-1', 3600));
    q.advance(3540 * 1000);
    const qm = q.s.master, logout = isRecord(qm) ? qm.logout : null;
    if (typeof logout === 'function') Reflect.apply(logout, qm, []);
    const qToasts = q.toasts.length;
    nth(q.fb.statuses, 0, 'FB.getLoginStatus').cb({ status: 'unknown', authResponse: null });
    check('    ... a logout while the refresh waited: its failed answer shows no "log in again" toast',
        typeof logout === 'function' && !q.m().accessToken && !q.toasts.slice(qToasts).some((t) => /fbRenew/.test(t.msg)), JSON.stringify(q.toasts.slice(qToasts)));
}

/* 6. Multibox: while a unit waits for its login (window.MultiPending, up to 60 s), the main Facebook button
 * logs in the MAIN player; the unit's Facebook wait is let go with a short notice. Only the unit's own flow
 * (master.facebookLogin("multibox"), spect.js) logs a unit in. */
{
    interface Req { unit: unknown; id: number; provider: string }
    const p = page({ fb: 'before' });
    const done: Req[] = [], cancelled: Req[] = [];
    const unit = { name: 'P2' };
    Object.assign(p.s, {
        MultiPending: unit,
        lmMbLoginReq: (provider: string): Req | null => (p.s.MultiPending ? { unit: p.s.MultiPending, id: 1, provider } : null),
        lmMbLoginDone: (r: Req | null): boolean => { if (r) done.push(r); return !!r; },
        lmMbLoginCancelled: (r: Req | null): boolean => { if (!r || r.provider !== 'facebook' || p.s.MultiPending !== r.unit) return false; cancelled.push(r); p.s.MultiPending = null; return true; }
    });
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB.login').cb(ok('main-tok'));
    const mm = p.s.master;
    check('6. the main Facebook button while a unit waits: the MAIN player logs in, the unit gets nothing, its wait let go with a notice',
        p.m().accessToken === 'main-tok' && p.m().context === 'facebook' && isRecord(mm) && !mm.accessTokenFB && !done.length && cancelled.length === 1 &&
        p.toasts.filter((t) => /fbUnitCancelled/.test(t.msg)).length === 1, JSON.stringify({ token: p.m().accessToken, done: done.length, cancelled: cancelled.length, toasts: p.toasts }));
    p.s.MultiPending = unit;
    if (isRecord(mm) && typeof mm.facebookLogin === 'function') Reflect.apply(mm.facebookLogin, mm, ['multibox']);
    nth(p.fb.logins, 1, 'FB.login').cb(ok('unit-tok'));
    check('    ... the unit\'s own flow (master.facebookLogin("multibox")): its token goes to the unit, the main player keeps its login',
        p.m().accessToken === 'main-tok' && isRecord(mm) && mm.accessTokenFB === 'unit-tok' && done.length === 1, JSON.stringify({ token: p.m().accessToken, done: done.length }));
}

/* 7. An answer dropped because the login generation moved on (a logout, a newer login) while the popup was
 * open: one console line, and a short "interrupted, try again" notice when the player's own click (not a
 * newer one) had logged in. */
{
    const interrupted = (p: Page): number => p.toasts.filter((t) => /fbInterrupted/.test(t.msg)).length;
    const p = page({ fb: 'before' });
    call(p, 'facebookLogin');
    p.s._isUserManualLogout = true;
    call(p, 'logout');
    p.s._isUserManualLogout = false;
    const logs0 = p.logs.length;
    nth(p.fb.logins, 0, 'FB.login').cb(ok('late-tok'));
    const lines = p.logs.slice(logs0).filter((l) => /dropped/i.test(l));
    check('7. a logout while the Facebook popup was open, then the popup logs in: dropped (not logged in), one console line, one "interrupted" notice',
        p.m().accessToken !== 'late-tok' && lines.length === 1 && interrupted(p) === 1, JSON.stringify({ token: p.m().accessToken, lines, toasts: p.toasts }));
    const q = page({ fb: 'before' });
    call(q, 'facebookLogin');
    call(q, 'facebookLogin');
    nth(q.fb.logins, 0, 'FB.login').cb(ok('first-tok'));
    const quiet = !interrupted(q) && q.m().accessToken !== 'first-tok';
    nth(q.fb.logins, 1, 'FB.login').cb(ok('second-tok'));
    check('    ... two clicks: the first popup\'s answer dropped without a notice (a newer click replaced it), the second logs in',
        quiet && !interrupted(q) && q.m().accessToken === 'second-tok', JSON.stringify({ token: q.m().accessToken, toasts: q.toasts }));
    const c = page({ fb: 'before' });
    call(c, 'facebookLogin');
    call(c, 'logout');
    nth(c.fb.logins, 0, 'FB.login').cb({ status: 'unknown', authResponse: null });
    check('    ... a popup cancelled after a logout: no notice (nothing was lost)', !interrupted(c), JSON.stringify(c.toasts));
}

/* 8. After the popup logs in, the token goes out at once on an open connection whose 241 client key is
 * there, not only at the next Play (setNick); a connection still opening gets it from its 241 packet's
 * master.login(). The stub core sends like sendAccessToken: only when open with a key, once per connection. */
{
    const p = page({ fb: 'before' });
    const lm = { loginConfirmed: false, accessTokenSent: false, serverType: 'agario', open: true, clientKey: true };
    p.s.legendmod = lm;
    const tried: string[] = [];
    p.s.core = { sendFbToken: (t: string) => { tried.push(t); if (lm.open && lm.clientKey && !lm.accessTokenSent) { lm.accessTokenSent = true; p.sent.push(t); } }, sendGplusToken() { } };
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB.login').cb(ok('now-tok'));
    check('8. the popup logs in on an open connection with its client key: the token is sent at once, not at the next Play',
        p.sent.join() === 'now-tok', JSON.stringify({ sent: p.sent, tried }));
    const q = page({ fb: 'before' });
    const lq = { loginConfirmed: false, accessTokenSent: false, serverType: 'agario', open: true, clientKey: false };
    q.s.legendmod = lq;
    q.s.core = { sendFbToken: (t: string) => { if (lq.open && lq.clientKey && !lq.accessTokenSent) { lq.accessTokenSent = true; q.sent.push(t); } }, sendGplusToken() { } };
    call(q, 'facebookLogin');
    nth(q.fb.logins, 0, 'FB.login').cb(ok('wait-tok'));
    const early = q.sent.length;
    lq.clientKey = true;
    const mq = q.s.master;
    if (isRecord(mq) && typeof mq.login === 'function') Reflect.apply(mq.login, mq, []);
    check('    ... before the client key: nothing sent yet; the 241 packet\'s master.login() sends it', early === 0 && q.sent.join() === 'wait-tok', JSON.stringify({ early, sent: q.sent }));
    const r = page({ fb: 'before' });
    r.s.legendmod = { loginConfirmed: true, accessTokenSent: true, serverType: 'agario' };
    call(r, 'facebookLogin');
    nth(r.fb.logins, 0, 'FB.login').cb(ok('again-tok'));
    check('    ... a connection already logged in: no second token on it (agar.io drops a session that gets one)', !r.sent.length, JSON.stringify(r.sent));
}

/* 9. (AUTH-FB-2) The page's boot failed (a required script failed or threw, or the loader stalled) after
 * master-client.js ran: master-oauth.js stops (no FB.init, the page stays failed), but the Facebook button
 * (master.facebookLogin()) and logout() answer with a "reload the page" notice instead of a TypeError
 * with no message. */
{
    const unavailable = (p: Page): number => warned(p, /misc\.login\.unavailableReload/);
    for (const [label, bs] of [['executionFailed=1', { stage: 'loading', failed: 0, executionFailed: 1, optionalFailed: 0 }],
        ['failed=1', { stage: 'loading', failed: 1, executionFailed: 0, optionalFailed: 0 }],
        ['stage=stalled', { stage: 'stalled', failed: 0, executionFailed: 0, optionalFailed: 0 }]] as const) {
        const p = page({ fb: 'before', bootStatus: bs, stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
        const m = p.s.master;
        let threw = '';
        try {
            if (!isRecord(m) || typeof m.facebookLogin !== 'function') throw new Error('master.facebookLogin is missing');
            Reflect.apply(m.facebookLogin, m, []);
        } catch (e) { threw = String(e); }
        check('9. boot failed (' + label + '): master-oauth.js stops (no FB.init, the page stays failed), the Facebook button shows ONE "reload the page" notice, no error',
            !threw && p.fb.inits.length === 0 && !p.fb.logins.length && p.s._lmMasterBootReady === false && unavailable(p) === 1,
            JSON.stringify({ threw, inits: p.fb.inits.length, ready: p.s._lmMasterBootReady, toasts: p.toasts }));
        const gen0 = isRecord(m) ? Number(m.authGeneration || 0) : 0;
        let lthrew = '';
        try { call(p, 'logout'); } catch (e) { lthrew = String(e); }
        check('    ... logout() works: the saved login forgotten, the login buttons back, older login answers invalidated, the notice',
            !lthrew && !p.storage.has('storeObjectInfo') && hello(p) === '0' && isRecord(m) && Number(m.authGeneration || 0) === gen0 + 1 && unavailable(p) === 2,
            JSON.stringify({ lthrew, stored: p.storage.get('storeObjectInfo'), hello: hello(p), toasts: p.toasts }));
    }
    const q = page({ fb: 'before', boot: { requiredFailed: true } });
    let qthrew = '';
    try { call(q, 'facebookLogin'); q.s._lmQuietLogout = true; call(q, 'logout'); } catch (e) { qthrew = String(e); }
    check('    ... LM.boot.requiredFailed (master-client.js did not run either): window.facebookLogin and logout exist, a quiet logout shows nothing',
        !qthrew && unavailable(q) === 1 && q.fb.inits.length === 0, JSON.stringify({ qthrew, toasts: q.toasts }));
    const o = page({ fb: 'before', bootStatus: { stage: 'loading', failed: 0, executionFailed: 0, optionalFailed: 1 } });
    call(o, 'facebookLogin');
    check('    ... only an optional script failed: master-oauth.js runs as usual (FB.init, the popup opens)',
        o.fb.inits.length === 1 && o.fb.logins.length === 1 && !unavailable(o), JSON.stringify({ inits: o.fb.inits.length, toasts: o.toasts }));
}

/* 10. (#130) The UID ban list: the real modules/server/snez-api.js, modules/admin/ban-system.js and
 * LMexpress/bannedUID.js against a stub page (a small element tree, localStorage, toasts) and a stub
 * XMLHttpRequest the checks answer: one list loader with one request at a time and a request generation;
 * a list answer replaces the list only when it is valid (errors, 403, 5xx, timeouts and malformed answers
 * keep the last one and mark it stale); admin add/remove is checked first, waits for the server and does
 * not append locally; a banned browser keeps its page and gets one restriction panel that can go again. */
class BanEl {
    id = ''; textContent = ''; className = ''; type = ''; href = ''; target = ''; rel = ''; disabled = false;
    style = { cssText: '' };
    attrs: Record<string, string> = {};
    children: BanEl[] = [];
    parentNode: BanEl | null = null;
    listeners: Record<string, Array<(e: { stopPropagation(): void }) => void>> = {};
    constructor(readonly tagName: string) { }
    get firstChild(): BanEl | null { return this.children[0] || null; }
    setAttribute(k: string, v: string): void { this.attrs[k] = String(v); }
    addEventListener(t: string, fn: (e: { stopPropagation(): void }) => void): void { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    appendChild(c: BanEl): BanEl { c.parentNode = this; this.children.push(c); return c; }
    removeChild(c: BanEl): BanEl { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    focus(): void { }
    click(): void { for (const fn of this.listeners.click || []) fn({ stopPropagation() { } }); }
}
class BanXhr {
    static sent: BanXhr[] = [];
    method = ''; url = ''; status = 0; responseText = ''; timeout = 0; body: string | null = null;
    headers: Record<string, string> = {};
    onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null; onabort: (() => void) | null = null;
    open(m: string, u: string): void { this.method = m; this.url = u; }
    setRequestHeader(k: string, v: string): void { this.headers[k] = v; }
    send(b?: string): void { this.body = b === undefined ? null : b; BanXhr.sent.push(this); }
}
interface BanAdmin {
    loadBannedUIDs(onLoaded?: () => void): void;
    resyncBanList(): void;
    checkBannedUID(): void;
    addBannedUID(uid: string): void;
    removeBannedUID(uid: string | null): void;
    banListStatus(): { loaded: boolean; fresh: boolean; checking: boolean; busy: boolean };
}
const banSrc = (f: string): string => fs.readFileSync(path.join(root, f), 'utf8');
function banPage(stored: Record<string, string>, uid: string) {
    BanXhr.sent = [];
    const xhrs = BanXhr.sent, toasts: Toast[] = [], logs: string[] = [], hooks: Record<string, (d: { uid: string }) => void> = {};
    const storage = new Map<string, string>(Object.entries(stored));
    const body = new BanEl('body');
    body.appendChild(new BanEl('div')).id = 'helloContainer';
    const find = (n: BanEl, id: string): BanEl | null => {
        if (n.id === id) return n;
        for (const c of n.children) { const f = find(c, id); if (f) return f; }
        return null;
    };
    let reloads = 0;
    const toast = (kind: string) => (msg: string): void => { toasts.push({ kind, msg }); };
    const s: Record<string, unknown> = {
        localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, String(v)); }, removeItem: (k: string) => { storage.delete(k); } },
        document: { body, getElementById: (id: string) => find(body, id), createElement: (tag: string) => new BanEl(tag) },
        location: { reload: () => { reloads++; } },
        XMLHttpRequest: BanXhr,
        toastr: { info: toast('info'), success: toast('success'), warning: toast('warning'), error: toast('error') },
        _lmxT: (k: string, v?: unknown) => k + (v === undefined ? '' : ' ' + JSON.stringify(v)),
        _lmxE: (k: string) => k,
        _lmEscHtml: (v: unknown) => String(v == null ? '' : v).replace(/[&<>"'`]/g, (c) => '&#' + c.charCodeAt(0) + ';'),
        _lmHooks: { on: (n: string, fn: (d: { uid: string }) => void) => { hooks[n] = fn; } },
        PremiumUsers() { },
        confirm: () => false, prompt: () => null,
        agarioUID: uid,
        console: { log() { }, warn: (...a: unknown[]) => { logs.push(a.map(String).join(' ')); }, error() { } }
    };
    s.window = s;
    s.lmWinGet = (n: string): unknown => s[n];
    s.lmWinSet = (n: string, v: unknown): void => { s[n] = v; };
    const scope = new Proxy(s, {
        has: () => true,
        get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : Reflect.get(globalThis, k))
    });
    const run = (src: string): void => { Reflect.apply(new Function('scope', 'with (scope) {\n' + src + '\n}'), undefined, [scope]); };
    run(banSrc('LMexpress/modules/server/snez-api.js'));
    run(banSrc('LMexpress/modules/admin/ban-system.js'));
    const admin = (): BanAdmin => {
        const lm = s.LM;
        if (!isRecord(lm) || !isRecord(lm.admin)) throw new Error('LM.admin is missing');
        return lm.admin as unknown as BanAdmin;
    };
    const last = (): BanXhr => nth(xhrs, xhrs.length - 1, 'request');
    return {
        s, xhrs, toasts, logs, storage, hooks, admin, last, run,
        find: (id: string) => find(body, id),
        reloads: () => reloads,
        list: () => { const l = s.bannedUserUIDs; return Array.isArray(l) ? l.join() : 'none'; },
        reply: (x: BanXhr, status: number, text?: string): void => { x.status = status; x.responseText = text || ''; (status ? x.onload : x.onerror)?.call(x); },
        expire: (x: BanXhr): void => { x.ontimeout?.call(x); }
    };
}
{
    const p = banPage({}, '');
    p.admin().loadBannedUIDs();
    p.admin().loadBannedUIDs();
    const arr = p.s.bannedUserUIDs;
    check('10. ban list: two loads send ONE GET (with an 8 s deadline)', p.xhrs.length === 1 && p.last().method === 'GET' && p.last().timeout === 8000, p.xhrs.length);
    p.reply(p.last(), 200, JSON.stringify(['aaaa-1111', 'bbbb-2222', 'cccc-3333']));
    p.admin().resyncBanList();
    p.reply(p.last(), 200, JSON.stringify(['aaaa-1111', 'cccc-3333']));
    check('    ... [A,B,C] then [A,C]: B is gone, in the same window.bannedUserUIDs array, the list is fresh',
        p.list() === 'aaaa-1111,cccc-3333' && p.s.bannedUserUIDs === arr && p.admin().banListStatus().fresh, p.list());
    const bad: Array<[string, number, string]> = [['malformed JSON', 200, '[1,'], ['an object with a non-numeric key', 200, '{"x":"aaaa-1111"}'],
        ['a string', 200, '"aaaa-1111"'], ['403', 403, 'Forbidden'], ['500', 500, ''], ['a network error', 0, ''], ['a timeout', -1, ''],
        ['50001 entries', 200, JSON.stringify(Array.from({ length: 50001 }, (_, i) => 'uid-' + i + '-xxxx'))]];
    const kept: string[] = [];
    for (const [label, status, text] of bad) {
        p.admin().resyncBanList();
        if (status < 0) p.expire(p.last()); else p.reply(p.last(), status, text);
        if (p.list() !== 'aaaa-1111,cccc-3333' || p.admin().banListStatus().fresh || p.s.AgarBannedUIDsAdded !== true) kept.push(label + ': ' + p.list());
    }
    check('    ... ' + bad.map((b) => b[0]).join(', ') + ': the last list stays, marked stale, never an empty list', !kept.length, kept.join('; '));
    p.admin().resyncBanList();
    p.reply(p.last(), 200, '{"0":"aaaa-1111","2":"dddd-4444","3":null}');
    check('    ... numeric keys with holes (PHP) are a list; an entry that is no UID is skipped and counted',
        p.list() === 'aaaa-1111,dddd-4444' && p.admin().banListStatus().fresh && p.logs.some((l) => /ban list: 1 /.test(l)), p.list() + ' ' + p.logs.join('|'));
    p.admin().resyncBanList();
    const older = p.last();
    p.admin().resyncBanList();
    const newer = p.last();
    p.reply(newer, 200, '["eeee-5555"]');
    p.reply(older, 200, '["ffff-6666"]');
    check('    ... an older answer after a newer request is dropped', p.list() === 'eeee-5555', p.list());
    p.admin().resyncBanList();
    p.reply(p.last(), 404, 'Not Found');
    check('    ... 404 (nothing stored) is the empty list', p.list() === '' && p.admin().banListStatus().fresh, p.list());
}
{
    const p = banPage({ bannedUID: 'true', bannedUIDFor: 'bbbb-2222' }, '');
    p.run(banSrc('LMexpress/bannedUID.js'));
    p.run(banSrc('LMexpress/bannedUID.js'));
    const panels = (p.find('helloContainer')?.parentNode?.children || []).filter((c) => c.id === 'lm-ban-notice').length;
    check('11. a flagged browser: bannedUID.js shows ONE restriction panel (title as text), the page stays, one list check',
        panels === 1 && !!p.find('helloContainer') && p.find('lm-ban-notice-title')?.textContent === 'lmx.ex.banTitle' && p.xhrs.length === 1 &&
        p.find('lm-ban-notice-text')?.textContent === 'lmx.ex.banNotice' &&
        p.find('lm-ban-notice-status')?.textContent === 'lmx.ex.banChecking', JSON.stringify({ panels, xhrs: p.xhrs.length }));
    const appeal = p.find('lm-ban-notice-appeal');
    check('    ... the panel says the player is banned and links the appeal: the Legend Mod Discord (new tab, noopener noreferrer)',
        !!appeal && appeal.tagName === 'a' && appeal.href === 'https://discord.com/invite/JUfpR9k' && appeal.target === '_blank' &&
        appeal.rel === 'noopener noreferrer' && appeal.textContent === 'lmx.ex.banDiscord', JSON.stringify(appeal && { href: appeal.href, rel: appeal.rel }));
    p.reply(p.last(), 500, '');
    const again = p.find('lm-ban-notice-again');
    check('    ... the list cannot be loaded: the panel stays and says so, the flag stays',
        p.find('lm-ban-notice-status')?.textContent === 'lmx.ex.banUnavailable' && p.storage.get('bannedUID') === 'true' && !!again && !again.disabled);
    again?.click();
    check('    ... Check again loads it again (the button waits)', p.xhrs.length === 2 && !!again?.disabled, p.xhrs.length);
    p.reply(p.last(), 200, '["aaaa-1111"]');
    check('    ... a fresh list without the banned account: flag and panel go, no reload, the page is still there',
        !p.find('lm-ban-notice') && !p.storage.has('bannedUID') && !p.storage.has('bannedUIDFor') && p.reloads() === 0 && !!p.find('helloContainer'));
}
{
    const p = banPage({}, 'bbbb-2222');
    p.admin().loadBannedUIDs(() => p.admin().checkBannedUID());
    p.reply(p.last(), 200, '["bbbb-2222"]');
    check('    ... a listed account: the panel shows, the flag names the account',
        !!p.find('lm-ban-notice') && p.storage.get('bannedUID') === 'true' && p.storage.get('bannedUIDFor') === 'bbbb-2222' && !!p.find('helloContainer'));
    const q = banPage({}, 'aaaa-1111');
    q.admin().loadBannedUIDs();
    q.reply(q.last(), 200, '["bbbb-2222"]');
    const before = !q.find('lm-ban-notice');
    q.s.agarioUID = 'bbbb-2222';
    q.hooks.accountChanged?.({ uid: 'bbbb-2222' });
    check('    ... a later login of a listed account (accountChanged): the panel, from the loaded list (no request)', before && !!q.find('lm-ban-notice') && q.xhrs.length === 1);
}
{
    const p = banPage({ lmBanAdminKey: 'test-key' }, 'zzzz-0000');
    p.admin().loadBannedUIDs();
    p.reply(p.last(), 200, '["aaaa-1111"]');
    p.admin().addBannedUID('  bbbb-2222 ');
    p.admin().addBannedUID('bbbb-2222');
    check('12. admin add: the list is loaded first, a second click waits, nothing is appended locally',
        p.xhrs.length === 2 && p.last().method === 'GET' && p.list() === 'aaaa-1111' && p.admin().banListStatus().busy, p.xhrs.length + ' ' + p.list());
    p.reply(p.last(), 200, '["aaaa-1111","cccc-3333"]');
    const post = p.last();
    check('    ... then ONE POST of that list plus the UID; no "added" before the answer',
        post.method === 'POST' && post.body === JSON.stringify(['aaaa-1111', 'cccc-3333', 'bbbb-2222']) && post.timeout === 8000 && !p.toasts.some((t) => t.kind === 'success'), post.body);
    p.reply(post, 200, '');
    check('    ... 200: one "added" toast, the list has it, and it is loaded again',
        p.toasts.filter((t) => t.kind === 'success' && /banAdded/.test(t.msg)).length === 1 && p.list() === 'aaaa-1111,cccc-3333,bbbb-2222' && p.last().method === 'GET' && !p.admin().banListStatus().busy,
        JSON.stringify(p.toasts));
    p.reply(p.last(), 200, '["aaaa-1111","cccc-3333","bbbb-2222"]');
    p.admin().removeBannedUID('cccc-3333');
    p.reply(p.last(), 200, '["aaaa-1111","cccc-3333","bbbb-2222"]');
    p.expire(p.last());
    check('    ... remove with no answer (timeout): "not known" warning, no "removed", the list unchanged until it is loaded again',
        p.toasts.some((t) => t.kind === 'warning' && /banUncertain/.test(t.msg)) && !p.toasts.some((t) => /banRemoved/.test(t.msg)) && p.list() === 'aaaa-1111,cccc-3333,bbbb-2222' && p.last().method === 'GET');
    p.reply(p.last(), 200, '["aaaa-1111","bbbb-2222"]');
    check('    ... the reload shows what the server stored', p.list() === 'aaaa-1111,bbbb-2222', p.list());
    const n = p.xhrs.length;
    for (const v of ['abc', '', '        ', 'null', 'ab\u0001c-defgh', 'x'.repeat(201) + '-y']) p.admin().addBannedUID(v);
    p.admin().addBannedUID('zzzz-0000');
    check('    ... bad UIDs (short, empty, spaces, placeholder, control character, too long) and an unconfirmed own UID send nothing',
        p.xhrs.length === n && p.toasts.filter((t) => /banBadUid/.test(t.msg)).length === 6, p.xhrs.length - n);
    p.admin().removeBannedUID('qqqq-9999');
    p.reply(p.last(), 200, '["aaaa-1111","bbbb-2222"]');
    check('    ... removing a UID that is not on the list: no POST, a notice', p.last().method === 'GET' && p.toasts.some((t) => /banNotOnList/.test(t.msg)));
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
