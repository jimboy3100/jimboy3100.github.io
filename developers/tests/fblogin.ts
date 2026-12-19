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
 * 10-13. (#130) the UID ban list (modules/admin/ban-system.js, modules/server/snez-api.js, bannedUID.js): the
 *      legacy list loading, the restriction panel, admin add/remove through the moderation store (POSTs with
 *      the admin key and an Idempotency-Key), the own status from GET /moderation/me and its legacy fallback;
 *      12b. the admin tools' unlock (admin.js): only an admin key the server accepts, no password in the client.
 * 14. (#130) the server side: server/lm-server/moderation.js (the store behind /moderation/* and the relay's
 *      restriction event) and its legacy import, on an in-memory SQLite (node:sqlite) with a fake clock; strict
 *      bodies and list parameters, a write that fails half way commits nothing, a restart keeps the replays.
 * 15. the relay of server/lm-server/server.js on fake ws / http / geoip-lite modules and better-sqlite3 on
 *      node:sqlite: malformed messages throw nothing, a close leaves no entry, the learned clan tags stay capped.
 * node developers/tests/fblogin.js */
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourceAst = require('./lib/source-ast');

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
    /* each FB.api call's path and answer callback (its first function argument), for the test to answer */
    apiCbs: Array<{ p: string; cb: (r: unknown) => void }>;
    init(o: unknown): void;
    login(cb: FbCb, opts: unknown): void;
    getLoginStatus(cb: FbCb, force?: boolean): void;
    api(p: string, ...rest: unknown[]): void;
}
function fbStub(): FbStub {
    const fb: FbStub = {
        inits: [], logins: [], statuses: [], apis: [], apiCbs: [],
        init(o) { fb.inits.push(o); },
        login(cb, opts) { fb.logins.push({ cb, opts }); },
        getLoginStatus(cb, force) { fb.statuses.push({ cb, force: !!force }); },
        api(p, ...rest) {
            fb.apis.push(p);
            const cb = rest.find((a): a is (r: unknown) => void => typeof a === 'function');
            if (cb) fb.apiCbs.push({ p, cb });
        }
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
    /* the toasts toastr.clear took away */
    cleared: object[];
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
function page(opts: { fb: 'before' | 'none'; stored?: Record<string, unknown>; pacc?: Record<string, unknown>; host?: string; bootStatus?: Record<string, unknown>; boot?: Record<string, unknown>; noIdentity?: boolean }): Page {
    let now = 1e6, tid = 0;
    const timers: Page['timers'] = [], toasts: Toast[] = [], cleared: object[] = [], logs: string[] = [], attrs: Record<string, string> = {}, sent: string[] = [];
    const storage = new Map<string, string>(), scripts: PageEl[] = [], els: Record<string, PageEl> = {};
    const docListeners: Record<string, Array<(e: { target: object; type: string }) => void>> = {};
    const el = (id: string): PageEl => ({ id, style: {}, parentNode: { insertBefore() { } }, nextSibling: null, addEventListener() { } });
    const $ = (sel: string) => ({
        attr(k: string, v?: string) { if (v === undefined) return attrs[sel + ':' + k]; attrs[sel + ':' + k] = String(v); return this; },
        val() { return this; }, text() { return this; }, html() { return this; }, width() { return this; }, on() { return this; }, toggle() { return this; }
    });
    const toast = (kind: string) => (msg: string, _title?: string, o?: Toast['opts']): object => { const t: Toast = { kind, msg, ...(o ? { opts: o } : {}) }; toasts.push(t); return t; };
    if (opts.stored) storage.set('storeObjectInfo', JSON.stringify(opts.stored));
    if (opts.pacc) storage.set('lmMbProfileAcc', JSON.stringify(opts.pacc));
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
        toastr: { info: toast('info'), warning: toast('warning'), error: toast('error'), clear: (t?: object) => { if (t) cleared.push(t); } },
        consoleMsgLMMaster: '[Master]',
        _lmMT: (k: string, en: string) => k + ':' + en,
        _lmMTag: () => '',
        _lmMEsc: (v: unknown) => String(v == null ? '' : v),
        _lmRememberMonitorProfile() { }, _lmRefreshMonitorProfile() { }, _lmSetProfileName() { },
        potionsLogout() { }, fancyCount2: (t: string) => t.length,
        core: { sendFbToken: (t: string) => { sent.push(t); }, sendGplusToken() { } },
        legendmod: { loginConfirmed: false, accessTokenSent: false, serverType: 'agario' }
    };
    if (!opts.noIdentity) {
        /* agar-identity.js's owner of the account identity (STATE-9a): writes the names onto the page */
        s['lmIdentitySet'] = (partial: Record<string, unknown>) => { const keys = Object.keys(partial); for (const k of keys) s[k] = partial[k]; return keys; };
        s['setLevelProgressBar'] = () => { };
    }
    s['window'] = s; s['self'] = s;
    if (opts.fb === 'before') s['FB'] = fb;
    /* the loader's boot status (_lmBootStatus) and LM.boot when the page's boot failed */
    if (opts.bootStatus) s['_lmBootStatus'] = opts.bootStatus;
    if (opts.boot) s['LM'] = { boot: opts.boot };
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
        m: () => { const m = s['master']; if (!isMaster(m)) throw new Error('window.master was not created'); return m; }, toasts, cleared, logs, attrs, storage, scripts, timers, sent, advance,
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
        isRecord(lo) && lo['scope'] === 'public_profile,email,user_friends' && lo['auth_type'] === 'rerequest', JSON.stringify(lo));
    call(p, 'fbAsyncInit');
    check('    ... the SDK calling fbAsyncInit afterwards does not init it twice', p.fb.inits.length === 1, p.fb.inits.length);
    /* a returning Facebook player: the saved login is checked once, not again when the SDK calls fbAsyncInit */
    const rp = page({ fb: 'before', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    call(rp, 'fbAsyncInit');
    rp.fb.statuses.forEach((x) => x.cb({ status: 'unknown', authResponse: null }));
    check('    ... nor checks the saved login twice (one getLoginStatus, one console line)',
        rp.fb.statuses.length === 1 && rp.logs.filter((x) => /not available at load/.test(x)).length === 1, rp.fb.statuses.length);
    const q = page({ fb: 'none' });
    q.s['FB'] = q.fb;
    call(q, 'fbAsyncInit');
    call(q, 'facebookLogin');
    check('    ... the usual order (the SDK after master-oauth.js calls fbAsyncInit): FB.init once, the popup opens',
        q.fb.inits.length === 1 && q.fb.logins.length === 1 && !q.toasts.length, JSON.stringify(q.toasts));
    /* a returning Facebook player; the SDK came later but agar.io's own fbAsyncInit replaced ours: the
     * 10 s check runs our init instead of calling the saved login blocked */
    const r = page({ fb: 'none', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    r.s['FB'] = r.fb;
    r.advance(10000);
    check('    ... the SDK there after 10 s without calling our fbAsyncInit: our init runs, no "blocked", the saved login is checked',
        r.fb.inits.length === 1 && !warned(r, /blocked/i) && r.fb.statuses.length === 1 && hello(r) === '1', JSON.stringify({ inits: r.fb.inits.length, toasts: r.toasts, statuses: r.fb.statuses.length }));
}

/* #290 R4-01: an implicit startup uses the saved identity, not whichever
 * account the SDK happens to return. Explicit main HUD login remains allowed. */
{
    const saved = { loginIntent: '1', context: 'facebook', userInfo: { socialId: 'f:42' } };
    const p = page({ fb: 'before', stored: saved });
    const answerOther = { status: 'connected', authResponse: { accessToken: 'fixture-other', userID: '99', expiresIn: 3600 } };
    nth(p.fb.statuses, 0, 'startup status').cb(answerOther);
    const rejected = !p.m().accessToken && hello(p) === '0' &&
        call(p, 'lmMbPaccMainSavedId') === 'f:42' && call(p, 'lmMbPaccMainState') === 'reauth' &&
        JSON.stringify(p.stored()) === JSON.stringify(saved);
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'explicit login').cb(answerOther);
    const explicit = p.m().accessToken === 'fixture-other' && call(p, 'lmMbPaccMainSavedId') === 'f:99' &&
        hello(p) === '1' && call(p, 'lmMbPaccMainState') === null;
    const q = page({ fb: 'before', stored: saved });
    nth(q.fb.statuses, 0, 'matching startup').cb(ok('fixture-same', 3600));
    check('#290 R4-01: Facebook startup rejects another identity, matching startup and explicit switching succeed',
        rejected && explicit && q.m().accessToken === 'fixture-same' && call(q, 'lmMbPaccMainSavedId') === 'f:42');
}

/* #290 R5: the realm's logout ends its session, but not the independent
 * official reservation/P1 policy. A Guest without a live session also retires
 * its implicit provider intent on realm departure. */
{
    const saved = { loginIntent: '1', context: 'facebook', userInfo: { socialId: 'f:42' } };
    const p = page({ fb: 'before', stored: saved });
    let mode = 'guest';
    p.s['lmMbPaccMainMode'] = () => mode;
    p.s['lmMbPaccMainReset'] = () => { mode = 'auto'; };
    call(p, 'logout', { lmIntended: true, lmRealmSwitch: true });
    const retained = mode === 'guest' && call(p, 'lmMbPaccMainSavedId') === 'f:42' &&
        p.stored()['loginIntent'] === '0' && !p.m().accessToken;
    const r = page({ fb: 'before', stored: p.stored() });
    const reload = call(r, 'lmMbPaccMainSavedId') === 'f:42' && r.fb.statuses.length === 0;
    let returnedMode = 'auto';
    r.s['lmMbPaccMainMode'] = () => returnedMode;
    const needsSignIn = call(r, 'lmMbPaccMainState') === 'reauth';
    returnedMode = 'guest';
    const guestNeutral = call(r, 'lmMbPaccMainState') === null && call(r, 'lmMbPaccMainSavedId') === 'f:42';
    returnedMode = 'auto';
    call(r, 'logout');
    const released = call(r, 'lmMbPaccMainSavedId') === '' && call(r, 'lmMbPaccMainState') === null;
    check('#290 R6-04: returning to official Automatic with a retained reservation requires explicit sign-in; Guest is neutral and explicit logout releases it',
        reload && needsSignIn && guestNeutral && released);
    const q = page({ fb: 'before', stored: saved });
    call(q, 'lmMbPaccRealmLeave');
    nth(q.fb.statuses, 0, 'old startup').cb(ok('old-answer'));
    check('#290 R5: realm departure preserves official reservation and Guest preference but retires implicit login intent; explicit main logout releases reservation',
        retained && reload && released && call(q, 'lmMbPaccMainSavedId') === 'f:42' &&
        q.stored()['loginIntent'] === '0' && !q.m().accessToken);
}

/* A real main provider callback must respect the current secondary ownership check
 * before writing P1's provider, credentials, login intent or account UI. */
{
    const p = page({ fb: 'before' });
    let reserved = true, seen = '';
    p.s['lmMbAccMainAllowed'] = (provider: string, token: string, id: string) => {
        seen = [provider, token, id].join(':');
        return !reserved;
    };
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB login').cb(ok('reserved'));
    const blocked = seen === 'facebook:reserved:42' && !p.m().accessToken && !p.m().context &&
        hello(p) === '0' && p.sent.length === 0 && p.fb.apis.length === 0 && p.stored()['loginIntent'] !== '1';
    reserved = false;
    call(p, 'facebookLogin');
    nth(p.fb.logins, 1, 'FB login').cb(ok('free'));
    check('Profile login queue: main Facebook callback refuses a reserved secondary account before any main mutation, then signs in normally after release',
        blocked && p.m().accessToken === 'free' && p.m().context === 'facebook' && hello(p) === '1', JSON.stringify({ blocked, context: p.m().context, hello: hello(p) }));
}

/* Profile-driven P1 transitions exercise the real OAuth and master owners against a
 * deterministic same-arena transport. No provider requests beyond the stub SDK. */
{
    const p = page({ fb: 'before' });
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB login').cb(ok('base-fb', 3600));
    const m = p.m() as MasterView & { _lmFbUserId?: string; login(): void; setNick(): boolean; _lmRefusedLogout(reason: number): void; doLoginWithFB(t: string, exp?: number, uid?: string, keep?: boolean): void };
    const lm = p.s['legendmod'] as Record<string, unknown>, core = p.s['core'] as Record<string, unknown>;
    const ws = 'wss://arena.agar.io', sockets: Array<{ readyState: number }> = [{ readyState: 1 }];
    const connections: Array<{ url: string; token: string | null; context: string | null }> = [];
    let binding: { k: string; id?: string } | null = { k: 'acc', id: 'g:b' };
    let p1Mode: 'auto' | 'guest' = 'auto';
    let otherOwns = true, carry = 'keep', resets = 0;
    const account = { id: 'g:b', provider: 'google', name: 'B', token: 'jwt.b', exp: 4.6e6, rev: 1 };
    let baseBank: typeof account | null = null;
    const actualId = () => m.context === 'facebook' && m.accessToken ? 'f:42' : m.context === 'google' && m.accessToken ? 'g:b' : '';
    Object.assign(lm, { ws, socket: sockets[0], _connectSeq: 1, _lmConnState: 'live', clientKey: 1, play: false,
        loginConfirmed: true, accessTokenSent: true, _lmAuthAccountId: 'f:42',
        isSocketOpen: () => (lm['socket'] as { readyState: number }).readyState === 1,
        _lmMbCarryFor: () => carry });
    Object.assign(p.s, {
        lmMbAccMainId: actualId,
        lmMbAccMainSentId: () => lm['isSocketOpen'] instanceof Function && (lm['isSocketOpen'] as () => boolean)() ? lm['_lmAuthAccountId'] || '' : '',
        lmMbAccJwt: () => ({ sub: 'b', exp: 4600, picture: '' }),
        lmMbAccById: (id: string) => id === account.id ? account : baseBank && id === baseBank.id ? baseBank : null,
        lmMbAccValid: (a: typeof account, now: number) => a.exp - 120000 > now,
        lmMbAccSecondaryUser: (id: string) => id === account.id && otherOwns ? 'P2' : '',
        lmMbProfileIdx: () => 0,
        lmMbPaccGet: () => binding,
        lmMbPaccMainMode: () => p1Mode,
        lmMbPaccMainReset: () => { p1Mode = 'auto'; },
        lmMbUnits: () => [{}],
        LM_MB_ACC_OLD_AGE: 2700000, LM_MB_ACC_SKEW: 120000,
        _clearAccountDomainRuntime: () => { resets++; p.s['loggedIn'] = false; },
        lmMbPaccRefresh() {}
    });
    const send = (token: string) => { p.sent.push(token); lm['accessTokenSent'] = true; lm['_lmAuthAccountId'] = actualId(); };
    Object.assign(core, {
        connect(url: string) {
            connections.push({ url, token: m.accessToken, context: m.context });
            (lm['socket'] as { readyState: number }).readyState = 2;
            const sock = { readyState: 0 }; sockets.push(sock);
            Object.assign(lm, { socket: sock, _connectSeq: Number(lm['_connectSeq']) + 1, _lmConnState: 'connecting',
                clientKey: null, loginConfirmed: false, accessTokenSent: false, _lmAuthAccountId: '' });
        }, sendFbToken: send, sendGplusToken: send
    });
    const apply = (play = false) => call(p, 'lmMbPaccMainApply', play) === true;
    const ready = () => {
        for (const sock of sockets) sock.readyState = 3;
        (lm['socket'] as { readyState: number }).readyState = 1;
        lm['_lmConnState'] = 'live'; lm['clientKey'] = 1;
        m.login();
        lm['loginConfirmed'] = !!m.accessToken;
    };
    p.sent.length = 0;
    const storageBefore = JSON.stringify(p.stored());
    // #290: assigning a secondary profile ({ k: 'acc', id: 'g:b' }) to P1 never adopts its secondary account or reconnects P1.
    const secondaryIgnored = !apply() && connections.length === 0 && m.accessToken === 'base-fb';
    lm['play'] = true;
    p1Mode = 'guest';
    const living = !apply() && connections.length === 0 && m.accessToken === 'base-fb';
    lm['play'] = false; carry = 'move';
    const unsafe = !apply() && apply(true) && connections.length === 0 && call(p, 'lmMbPaccMainChanging') === true;
    carry = 'keep';
    const guest = apply() && connections.length === 1 && m.accessToken === null && hello(p) === '0' && p.sent.length === 0 &&
        call(p, 'lmMbPaccMainRetiringId') === 'f:42';
    const waiting = m.setNick() === false && call(p, 'lmMbPaccMainChanging') === true && connections.length === 1;
    ready();
    const released = call(p, 'lmMbPaccMainRetiringId') === '' && p.sent.length === 0;
    check('Profile P1 transition (#290): secondary binding leaves P1 untouched; live cell and unsafe carry stay untouched; explicit P1 Guest preserves store, retires main id, and Play waits without extra reconnect',
        secondaryIgnored && living && unsafe && guest && waiting && released && JSON.stringify(p.stored()) === storageBefore,
        JSON.stringify({ secondaryIgnored, living, unsafe, guest, waiting, released, connections: connections.length }));
    // Switching back to Automatic restores the original Facebook login without adopting secondary bindings.
    p1Mode = 'auto';
    const auto = apply() && Number(connections.length) === 2 && m.accessToken === 'base-fb' && p.sent.length === 0;
    // Browsing another card while P1 Automatic is already settled does nothing.
    const rapid = apply() && Number(connections.length) === 2;
    ready();
    const baseRestored = p.sent.join() === 'base-fb';
    check('Profile P1 transition (#290): P1 Automatic restores the original main Facebook login without rewriting saved preference or adopting secondary account bindings',
        auto && rapid && baseRestored && JSON.stringify(p.stored()) === storageBefore && connections.every((c) => c.url === ws) && resets === 2,
        JSON.stringify({ auto, rapid, baseRestored, resets, connections: connections.length }));
    p1Mode = 'guest';
    const againGuest = apply(); ready();
    baseBank = { id: 'f:42', provider: 'facebook', name: 'A', token: 'base-fb', exp: 0, rev: 2 };
    p1Mode = 'auto';
    const invalidGuest = !apply() && m.accessToken === null; ready();
    const expiredNeedsSignIn = call(p, 'lmMbPaccMainState') === 'reauth' && call(p, 'lmMbPaccMainSavedId') === 'f:42';
    const warnedOnce = warned(p, /mainRestoreFailed/) === 1;
    apply();
    check('#290 R4-02: expired retained credential is never reused, retains its identity, and shows Reauth without repeated warnings',
        againGuest && invalidGuest && m.accessToken === null && hello(p) === '0' && expiredNeedsSignIn && warnedOnce && warned(p, /mainRestoreFailed/) === 1);
    // A real renewed bank record is usable. Explicit removal invalidates only the future Auto choice, not a live socket.
    baseBank.exp = 4.6e6;
    const renewed = apply() && m.accessToken === 'base-fb'; ready();
    p1Mode = 'guest';
    const tempGuest = apply() && m.accessToken === null; ready();
    const beforeRemove = connections.length;
    baseBank = null;
    if (typeof p.s['lmMbPaccMainRemoved'] === 'function') call(p, 'lmMbPaccMainRemoved', 'f:42');
    const untouched = connections.length === beforeRemove && m.accessToken === null;
    p1Mode = 'auto';
    const removedGuest = !apply() && m.accessToken === null;
    const removedStore = p.stored();
    const removedReload = page({ fb: 'before', stored: removedStore });
    check('Profile P1 Auto: removal preserves current session and cannot revive the removed saved login, including after reload',
        renewed && tempGuest && untouched && removedGuest && m.accessToken === null && call(p, 'lmMbPaccMainSavedId') === '' &&
        removedStore['loginIntent'] === '0' && call(removedReload, 'lmMbPaccMainSavedId') === '' && removedReload.fb.statuses.length === 0);

    // Exercise the real deferred Play owner, not a second fake spawn scheduler.
    type DeferredApp = { _lmQuickReq?: unknown; _lmQuickOnConnect(c: unknown, g: number, u: string): void;
        _lmQuickOnSocket(c: unknown, g: number, sock: unknown): void; _lmQuickWake(c: unknown): void;
        _lmQuickNotifySpawn(c: unknown): void; _lmQuickCancel(why: string): void;
        _lmBackgroundPlayDispatch: boolean; _lmManualPlayDispatch?: boolean; _lmProfilePlayDispatch?: boolean };
    const app = { _lmBackgroundPlayDispatch: true } as DeferredApp;
    const reg = { selectCount: 9, selectWhy: 'switch-respawn', noteP1Focus() { focusMarks++; }, clearP1Focus() { focusMarks = 0; } };
    let spawns = 0, onPlays = 0, focusMarks = 0, solo = false;
    Object.assign(app, { onPlay() { onPlays++; }, showMenu() {}, unlockButtons() {} });
    Object.assign(p.s, { application: app, ogario: lm, defaultmapsettings: { quickResp: false, autoResp: false },
        lmMbPlayers: reg, lmMbUnits: () => solo ? [] : [{}], lmMbLiving: () => !solo,
        _lmMergeDescriptors: Object.assign, lmT: (k: string) => k });
    const respawnSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-respawn.js'), 'utf8');
    const scope = new Proxy(p.s, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined :
        typeof k === 'string' && k in t ? t[k] : Reflect.get(globalThis, k) });
    Reflect.apply(new Function('scope', 'with (scope) {\n' + respawnSrc + '\n}'), undefined, [scope]);
    const oldConnect = core['connect'] as (url: string) => void;
    core['connect'] = (url: string) => {
        app._lmQuickOnConnect(lm, Number(lm['_connectSeq']) + 1, url);
        oldConnect(url);
        if (solo) { reg.selectWhy = 'session'; reg.selectCount++; }
        app._lmQuickOnSocket(lm, Number(lm['_connectSeq']), lm['socket']);
    };
    core['sendNick'] = () => {
        spawns++; lm['_lmLastSpawnDispatch'] = { kind: 'sent' };
        return true;
    };
    core['sendFbToken'] = core['sendGplusToken'] = (token: string) => { if (!lm['accessTokenSent']) send(token); };
    lm['_lmSpawnReady'] = () => (lm['isSocketOpen'] as () => boolean)() && !!lm['clientKey'];
    lm['_lmLife'] = 1;
    // Restore main base-fb session for deferred-Play P1 Guest -> Automatic tests
    baseBank = { id: 'f:42', provider: 'facebook', name: 'A', token: 'base-fb', exp: 4.6e6, rev: 3 };
    m.doLoginWithFB('base-fb', 3600, '42', true);
    ready();
    p1Mode = 'guest';
    const deferred = m.setNick() === false && !!app._lmQuickReq && spawns === 0;
    const joined = m.setNick() === false && spawns === 0;
    ready();
    app._lmQuickWake(lm);
    const exactlyOnce = Number(spawns) === 1 && onPlays === 1 && focusMarks === 1;
    lm['play'] = true; lm['_lmLife'] = 2; app._lmQuickNotifySpawn(lm);
    const settled = !app._lmQuickReq;
    check('Profile P1 continuation: explicit Tab/Play with Quick Respawn disabled waits for Guest transition, joins duplicate presses and spawns exactly once with the survivor focus mark', deferred && joined && exactlyOnce && settled,
        JSON.stringify({ deferred, joined, exactlyOnce, settled, spawns, focusMarks, onPlays }));
    lm['play'] = false; p1Mode = 'auto'; app._lmBackgroundPlayDispatch = false; solo = true;
    const soloPlanned = m.setNick() === false && !!app._lmQuickReq;
    ready(); lm['loginConfirmed'] = false;
    app._lmQuickWake(lm);
    const beforeConfirm = spawns === 1 && !!app._lmQuickReq;
    lm['loginConfirmed'] = true;
    app._lmQuickWake(lm);
    const soloOnce = Number(spawns) === 2 && onPlays === 2;
    lm['play'] = true; lm['_lmLife'] = 3; app._lmQuickNotifySpawn(lm);
    check('Profile P1 continuation: solo Automatic restore waits for confirmed login and preserves user Play', soloPlanned && beforeConfirm && soloOnce && !app._lmQuickReq, JSON.stringify({ soloPlanned, beforeConfirm, soloOnce, spawns }));
    lm['play'] = false; p1Mode = 'guest';
    const stalePlanned = m.setNick() === false && !!app._lmQuickReq;
    p1Mode = 'auto';
    ready(); app._lmQuickWake(lm);
    const staleCancelled = !app._lmQuickReq && Number(spawns) === 2;
    check('Profile P1 continuation: a newer P1 mode change cancels the queued Play before spawn', stalePlanned && staleCancelled);
    apply(); ready();
    p1Mode = 'guest';
    const focusPlanned = m.setNick() === false && !!app._lmQuickReq;
    reg.selectWhy = 'switch'; reg.selectCount++;
    ready(); app._lmQuickWake(lm);
    check('Profile P1 continuation: a newer user focus choice cancels the old Play', focusPlanned && !app._lmQuickReq && Number(spawns) === 2);

    // #240: a profile-selected Automatic reconnect may receive a key long before its login answer.
    // A later explicit Play must wait, even if the reconnect started from the badge without a Play.
    p1Mode = 'auto';
    const unconfirmedReconnect = apply();
    ready(); lm['loginConfirmed'] = false;
    const beforeUnconfirmed = spawns, beforeUnconfirmedConnects = connections.length;
    const queuedUnconfirmed = m.setNick() === false && !!app._lmQuickReq && spawns === beforeUnconfirmed;
    p.advance(15001);
    const deadlineRetired = !app._lmQuickReq && spawns === beforeUnconfirmed;
    const expiredHeld = m.setNick() === false && !app._lmQuickReq &&
        spawns === beforeUnconfirmed && connections.length === beforeUnconfirmedConnects &&
        call(p, 'lmMbPaccMainState') === 'reauth';
    lm['loginConfirmed'] = true;
    const noImplicitSpawn = spawns === beforeUnconfirmed && !app._lmQuickReq;
    const explicitAfterConfirm = m.setNick() === true && spawns === beforeUnconfirmed + 1;
    check('#240: keyed Automatic transition waits for confirmation, expires once without guest spawn or retry loop, and permits a later explicit confirmed Play',
        unconfirmedReconnect && queuedUnconfirmed && deadlineRetired && expiredHeld && noImplicitSpawn && explicitAfterConfirm,
        JSON.stringify({ unconfirmedReconnect, queuedUnconfirmed, deadlineRetired, expiredHeld, noImplicitSpawn, explicitAfterConfirm }));

    // #290 review Finding 5: P1 Guest persists in lmMbProfileAcc without erasing storeObjectInfo,
    // blocks main login token send on reload before socket login, restores on Automatic, and resets on manual HUD login/logout.
    const reloadStore: Record<string, string> = { storeObjectInfo: JSON.stringify({ loginIntent: '1', context: 'facebook', userInfo: {} }) };
    const mbCtx: Record<string, unknown> = {
        console, Math, Date, Number, String, Object, Array, JSON, parseInt,
        localStorage: {
            getItem: (k: string) => Object.prototype.hasOwnProperty.call(reloadStore, k) ? reloadStore[k]! : null,
            setItem: (k: string, v: string) => { reloadStore[k] = String(v); },
            removeItem: (k: string) => { delete reloadStore[k]; }
        },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        master: { context: 'facebook', accessToken: 'tok.reloaded' },
        legendmod: { serverType: 'agario', isLegendWorld: false, play: false, _connectSeq: 1, clientKey: 1, ws, loginConfirmed: false, accessTokenSent: false, isSocketOpen: () => true },
        application: {},
        profiles: [{ nick: 'P1', clanTag: '', skinURL: '' }],
        lmT: (k: string) => k, _lmMEsc: (s: string) => String(s), toastr: null, LM: {},
        lmMbProfileIdx: () => 0, lmMbAccRefresh() {}
    };
    mbCtx['window'] = mbCtx;
    vm.createContext(mbCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8'), mbCtx);
    (mbCtx['lmMbPaccMainSet'] as (m: 'auto' | 'guest') => boolean)('guest');
    const persistedGuest = /"p1":"guest"/.test(reloadStore['lmMbProfileAcc'] || '') && /facebook/.test(reloadStore['storeObjectInfo'] || '');
    const mbCtx2: Record<string, unknown> = Object.assign({}, mbCtx, {
        window: undefined, lmMbPaccMainApply: () => { p1Mode = 'guest'; apply(); }
    });
    mbCtx2['window'] = mbCtx2;
    vm.createContext(mbCtx2);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8'), mbCtx2);
    const loadedGuestMode = (mbCtx2['lmMbPaccMainMode'] as () => string)() === 'guest';
    p.s['lmMbPaccMainMode'] = mbCtx2['lmMbPaccMainMode'];
    p.sent.length = 0;
    lm['accessTokenSent'] = false; lm['loginConfirmed'] = false; lm['_lmAuthAccountId'] = '';
    m.accessToken = 'base-fb'; m.context = 'facebook';
    m.login();
    const reloadBlockedSend = p.sent.length === 0 && m.accessToken === null && /facebook/.test(JSON.stringify(p.stored()));
    (mbCtx2['lmMbPaccMainSet'] as (m: 'auto' | 'guest') => boolean)('auto');
    p.s['lmMbPaccMainMode'] = () => 'auto';
    apply(); ready();
    const autoRestoredAfterReload = p.sent.join() === 'base-fb' && !/"p1":"guest"/.test(reloadStore['lmMbProfileAcc'] || '');
    (mbCtx2['lmMbPaccMainSet'] as (m: 'auto' | 'guest') => boolean)('guest');
    (mbCtx2['lmMbPaccMainReset'] as () => void)();
    const resetClearsP1 = (mbCtx2['lmMbPaccMainMode'] as () => string)() === 'auto' && !/"p1":"guest"/.test(reloadStore['lmMbProfileAcc'] || '');
    check('#290 review Finding 5: P1 Guest persists across reload in lmMbProfileAcc without erasing storeObjectInfo, blocks login token send until Automatic restores main login, and resets on HUD login/logout',
        persistedGuest && loadedGuestMode && reloadBlockedSend && autoRestoredAfterReload && resetClearsP1,
        JSON.stringify({ persistedGuest, loadedGuestMode, reloadBlockedSend, autoRestoredAfterReload, resetClearsP1, sent: p.sent }));

    // #290 boot reload regression: earlyRestore() and FB.getLoginStatus startup stay suppressed while p1:'guest' is set,
    // without calling paccMainForget() to wipe p1:'guest'; switching back to Automatic invokes FB.getLoginStatus and logs in.
    const pBoot = page({
        fb: 'before',
        stored: { loginIntent: '1', context: 'facebook', userInfo: { picture: 'https://example.com/p.png', socialId: 'f:42' } },
        pacc: { v: 1, p1: 'guest', b: { '2': { k: 'acc', id: 'g:b' } } }
    });
    const bootGuestHello = hello(pBoot);
    const bootStatuses = pBoot.fb.statuses.length;
    const bootGuestPacc = pBoot.storage.get('lmMbProfileAcc') || '';
    const pBootLm = pBoot.s['legendmod'] as Record<string, unknown>;
    Object.assign(pBootLm, { ws, socket: { readyState: 1 }, _connectSeq: 1, _lmConnState: 'live', clientKey: 1, play: false, loginConfirmed: false, serverType: 'agario', isSocketOpen: () => true });
    let restoreRefreshes = 0;
    pBoot.s['core'] = { connect() {}, sendFbToken: (token: string) => {
        pBoot.sent.push(token); pBootLm['accessTokenSent'] = true;
    } };
    pBoot.s['lmMbAccMainId'] = () => pBoot.m().accessToken ? 'f:42' : '';
    pBoot.s['lmMbAccMainSentId'] = () => pBootLm['accessTokenSent'] ? 'f:42' : '';
    pBoot.s['lmMbPaccRefresh'] = () => { restoreRefreshes++; };
    pBoot.s['_clearAccountDomainRuntime'] = () => {};
    pBoot.s['lmMbProfileIdx'] = () => 0;
    pBoot.s['lmMbPaccGet'] = () => null;
    let bootP1Mode: 'auto' | 'guest' = 'guest';
    pBoot.s['lmMbPaccMainMode'] = () => bootP1Mode;
    pBoot.s['lmMbPaccMainReset'] = () => { bootP1Mode = 'auto'; };
    const savedDuringGuest = call(pBoot, 'lmMbPaccMainSavedId') === 'f:42';
    bootP1Mode = 'auto';
    pBootLm['play'] = true;
    const deferredAlive = call(pBoot, 'lmMbPaccMainApply', false) === false && pBoot.fb.statuses.length === 0;
    pBootLm['play'] = false;
    let recovered = 0;
    Object.assign(pBootLm, { _lmConnState: 'gave-up', clientKey: 0, isSocketOpen: () => false,
        _lmReopenLost: () => { recovered++; pBootLm['_lmConnState'] = 'connecting'; } });
    const recoveryMaster = pBoot.m() as MasterView & { setNick(): boolean };
    const recoveryHeld = recoveryMaster.setNick() === false && recovered === 1 && pBoot.fb.statuses.length === 0;
    Object.assign(pBootLm, { _connectSeq: 2, _lmConnState: 'live', clientKey: 1, isSocketOpen: () => true });
    const deferredPlay = call(pBoot, 'lmMbPaccMainApply', true) === true;
    check('#290 R3-01: an Automatic preference cannot block normal Play recovery of a gave-up socket',
        recoveryHeld && call(pBoot, 'lmMbPaccMainState') === 'connecting');
    const askedAuto = pBoot.fb.statuses.length === 1;
    const noDuplicate = call(pBoot, 'lmMbPaccMainApply', true) === true && pBoot.fb.statuses.length === 1;
    if (askedAuto) pBoot.fb.statuses[0]!.cb({ status: 'connected', authResponse: { accessToken: 'fb-boot-restored', userID: '42', expiresIn: 3600 } });
    const bootRestoredTok = (pBoot.m() as MasterView).accessToken;
    check('#290 boot reload guard: persisted p1 guest skips earlyRestore and startup SDK login without wiping guest choice, and Automatic restores via provider',
        bootGuestHello !== '1' && bootStatuses === 0 && /"p1":"guest"/.test(bootGuestPacc) &&
        savedDuringGuest && deferredAlive && deferredPlay && askedAuto && noDuplicate && bootRestoredTok === 'fb-boot-restored' && hello(pBoot) === '1' &&
        JSON.stringify(pBoot.stored()).includes('f:42'),
        JSON.stringify({ bootGuestHello, bootStatuses, bootGuestPacc, deferredAlive, deferredPlay, askedAuto, noDuplicate, bootRestoredTok }));
    const providerHold = call(pBoot, 'lmMbPaccMainApply', true) === true &&
        call(pBoot, 'lmMbPaccMainState') === 'connecting';
    const refreshBeforeDeadline = restoreRefreshes;
    pBoot.advance(15001);
    const providerExpired = call(pBoot, 'lmMbPaccMainState') === 'reauth' &&
        restoreRefreshes > refreshBeforeDeadline &&
        call(pBoot, 'lmMbPaccMainApply', true) === true && pBoot.fb.statuses.length === 1;
    pBootLm['loginConfirmed'] = true;
    const providerConfirmed = call(pBoot, 'lmMbPaccMainApply', true) === false &&
        call(pBoot, 'lmMbPaccMainState') === null;
    check('#240 PACC-R22/R23: provider restoration holds Play until matching server confirmation; expiry refreshes status without another click or provider request; late confirmation permits explicit Play',
        providerHold && providerExpired && providerConfirmed, JSON.stringify({ providerHold, providerExpired, providerConfirmed, refreshBeforeDeadline, restoreRefreshes }));
    // A persisted Agar.io Guest choice must not suppress the native EL login path.
    bootP1Mode = 'guest';
    pBootLm['serverType'] = 'expandingland';
    pBootLm['isLegendWorld'] = true;
    pBootLm['loginConfirmed'] = false;
    pBoot.s['core'] = { connect() {}, sendFbToken: (token: string) => pBoot.sent.push(token), sendGplusToken: (token: string) => pBoot.sent.push(token) };
    const nativeMaster = pBoot.m() as MasterView & { login(): void };
    nativeMaster.context = 'google'; nativeMaster.accessToken = 'native-google';
    nativeMaster.login();
    pBootLm['serverType'] = 'agario'; pBootLm['isLegendWorld'] = false;
    const sentBeforeReturn = pBoot.sent.length;
    let guestApply = 0;
    // This scenario exercises master.login's routing, not the already tested account-transition owner.
    pBoot.s['lmMbPaccMainApply'] = () => { guestApply++; return false; };
    nativeMaster.login();
    check('#290 R2-01: Agar.io Guest never suppresses native EL login, but still suppresses main token sends on Agar.io',
        pBoot.sent.includes('native-google') && pBoot.sent.length === sentBeforeReturn && guestApply === 1);

    // Independent returning-player fixtures, using only the stub provider.
    const restoring = (readyFb: boolean) => {
        const q = page({ fb: readyFb ? 'before' : 'none',
            stored: { loginIntent: '1', context: 'facebook', userInfo: { socialId: 'f:42' } },
            pacc: { v: 1, p1: 'guest', b: {} } });
        const cl = q.s['legendmod'] as Record<string, unknown>;
        Object.assign(cl, { ws, socket: { readyState: 1 }, _connectSeq: 1, _lmConnState: 'live',
            clientKey: 1, play: false, loginConfirmed: false, isSocketOpen: () => true });
        q.s['core'] = { connect() {} };
        q.s['_clearAccountDomainRuntime'] = () => {};
        q.s['lmMbProfileIdx'] = () => 0;
        q.s['lmMbPaccGet'] = () => null;
        q.s['lmMbPaccMainMode'] = () => 'auto';
        q.s['lmMbPaccMainReset'] = () => {};
        call(q, 'lmMbPaccMainApply', false);
        return { q, cl };
    };
    const old = restoring(true);
    Object.assign(old.cl, { serverType: 'expandingland', isLegendWorld: true, _connectSeq: 2 });
    old.q.fb.statuses[0]!.cb(ok('stale-agar'));
    const staleDropped = !old.q.m().accessToken;
    const late = restoring(false);
    Object.assign(late.cl, { serverType: 'expandingland', isLegendWorld: true, _connectSeq: 2 });
    late.q.s['FB'] = late.q.fb;
    call(late.q, 'fbAsyncInit');
    const nativeAsked = late.q.fb.statuses.length === 1;
    if (nativeAsked) late.q.fb.statuses[0]!.cb(ok('native-fb'));
    check('#290 R3-02: stale Agar.io provider response is rejected; native EL startup is not held by Agar.io restoration',
        staleDropped && nativeAsked && late.q.m().accessToken === 'native-fb');

    const unanswered = restoring(true);
    let unansweredRefreshes = 0;
    unanswered.q.s['lmMbPaccRefresh'] = () => { unansweredRefreshes++; };
    unanswered.q.advance(15001);
    const passiveTimeout = unansweredRefreshes === 1 && call(unanswered.q, 'lmMbPaccMainState') === 'reauth';
    unanswered.q.fb.statuses[0]!.cb(ok('late-restore'));
    check('#240 PACC-R23: unanswered restoration refreshes reauth status at its deadline; late provider answer stays retired',
        passiveTimeout && !unanswered.q.m().accessToken && unanswered.q.fb.statuses.length === 1,
        JSON.stringify({ passiveTimeout, unansweredRefreshes }));

    const expired = restoring(true);
    expired.q.advance(15001);
    let expiredSpawns = 0;
    (expired.q.s['core'] as Record<string, unknown>)['sendNick'] = () => { expiredSpawns++; return true; };
    const expiredMaster = expired.q.m() as MasterView & { setNick(): boolean };
    const heldFirst = expiredMaster.setNick() === false;
    const heldAgain = expiredMaster.setNick() === false;
    const failureStable = heldFirst && heldAgain && expiredSpawns === 0 &&
        expired.q.fb.statuses.length === 1 && call(expired.q, 'lmMbPaccMainState') === 'reauth' &&
        call(expired.q, 'lmMbPaccMainSavedId') === 'f:42';
    expired.q.s['lmMbPaccMainMode'] = () => 'guest';
    expired.q.s['lmMbAccMainId'] = () => '';
    expired.q.s['lmMbAccMainSentId'] = () => '';
    const explicitGuest = expiredMaster.setNick() === true && expiredSpawns === 1 &&
        call(expired.q, 'lmMbPaccMainState') === null && expired.q.fb.statuses.length === 1;
    check('#240 PACC-R24: repeated Play after a failed Automatic restoration does not silently spawn Guest; explicit Guest still plays',
        failureStable && explicitGuest, JSON.stringify({ heldFirst, heldAgain, failureStable, explicitGuest, expiredSpawns }));

    // A settled failed restoration must not become an ordinary Guest merely
    // because the same realm replaced its socket. A fresh explicit login can supersede it.
    const reconnected = restoring(true);
    reconnected.q.fb.statuses[0]!.cb({ status: 'connected', authResponse: { accessToken: 'different-account', userID: '99', expiresIn: 3600 } });
    Object.assign(reconnected.cl, { _connectSeq: 2, socket: { readyState: 1 } });
    let reconnectSpawns = 0;
    (reconnected.q.s['core'] as Record<string, unknown>)['sendNick'] = () => { reconnectSpawns++; return true; };
    const reconnectMaster = reconnected.q.m() as MasterView & { setNick(): boolean };
    const heldAcrossReconnect = reconnectMaster.setNick() === false && reconnectMaster.setNick() === false &&
        reconnectSpawns === 0 && reconnected.q.fb.statuses.length === 1 &&
        call(reconnected.q, 'lmMbPaccMainState') === 'reauth' && call(reconnected.q, 'lmMbPaccMainSavedId') === 'f:42';
    call(reconnected.q, 'logout');
    const releasedAfterLogout = reconnectMaster.setNick() === true && reconnectSpawns === 1 &&
        call(reconnected.q, 'lmMbPaccMainSavedId') === '';
    check('#240 PACC-R25: settled restoration failure survives same-realm socket replacement; explicit logout releases it',
        heldAcrossReconnect && releasedAfterLogout, JSON.stringify({ heldAcrossReconnect, releasedAfterLogout, reconnectSpawns }));

    const mismatch = restoring(true);
    const pendingState = call(mismatch.q, 'lmMbPaccMainState') === 'connecting';
    mismatch.q.fb.statuses[0]!.cb({ status: 'connected', authResponse: { accessToken: 'different-account', userID: '99', expiresIn: 3600 } });
    const refusedDifferent = !mismatch.q.m().accessToken && call(mismatch.q, 'lmMbPaccMainState') === 'reauth' &&
        call(mismatch.q, 'lmMbPaccMainSavedId') === 'f:42';
    mismatch.q.s['lmMbPaccMainMode'] = () => 'guest';
    check('#290 R3-04: known restore failure is red/reauth, pending is connecting, Guest hides stale failure; saved main identity is not silently replaced',
        pendingState && refusedDifferent && call(mismatch.q, 'lmMbPaccMainState') === null);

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
        during['context'] !== 'facebook' && after['context'] !== 'facebook' && after['loginIntent'] !== '1' && hello(p) === '0' && hello(again) !== '1',
        JSON.stringify({ during, after, hello: hello(p), reload: hello(again) }));
    const g = page({ fb: 'before', stored: { loginIntent: '1', context: 'google', userInfo: {} } });
    g.s['loggedIn'] = true;
    call(g, 'facebookLogin');
    nth(g.fb.logins, 0, 'FB.login').cb(null);
    check('    ... a Google player closes the Facebook popup: Google stays the saved login, the session and its menu unchanged',
        g.stored()['context'] === 'google' && g.stored()['loginIntent'] === '1' && hello(g) === '1', JSON.stringify({ stored: g.stored(), hello: hello(g) }));
    call(g, 'facebookLogin');
    nth(g.fb.logins, 1, 'FB.login').cb(ok('fb-ok'));
    check('    ... the popup answers with a token: Facebook is saved then', g.stored()['context'] === 'facebook' && g.stored()['loginIntent'] === '1' && g.m().accessToken === 'fb-ok',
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
            shown === '1' && hello(p) === '0' && !p.s['loggedIn'] && !p.m().accessToken && p.attrs['.agario-profile-picture:src'] === 'https://pic/me.png' &&
            lines.length === 1 && !p.toasts.length && p.stored()['context'] === 'facebook',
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
    const qm = q.s['master'], logout = isRecord(qm) ? qm['logout'] : null;
    if (typeof logout === 'function') Reflect.apply(logout, qm, []);
    const qToasts = q.toasts.length;
    nth(q.fb.statuses, 0, 'FB.getLoginStatus').cb({ status: 'unknown', authResponse: null });
    check('    ... a logout while the refresh waited: its failed answer shows no "log in again" toast',
        typeof logout === 'function' && !q.m().accessToken && !q.toasts.slice(qToasts).some((t) => /fbRenew/.test(t.msg)), JSON.stringify(q.toasts.slice(qToasts)));
    /* a logout while the "log in again" toast is up (it never times out): the toast goes with the session, and the
     * next Facebook login may offer it again */
    const r = page({ fb: 'before' });
    call(r, 'facebookLogin');
    nth(r.fb.logins, 0, 'FB.login').cb(ok('tok-1', 3600));
    r.advance(3540 * 1000);
    nth(r.fb.statuses, 0, 'FB.getLoginStatus').cb({ status: 'unknown', authResponse: null });
    const rToast = r.toasts.filter((t) => /fbRenew/.test(t.msg));
    const rm = r.s['master'], rLogout = isRecord(rm) ? rm['logout'] : null;
    if (typeof rLogout === 'function') Reflect.apply(rLogout, rm, []);
    check('    ... a logout with that toast showing: the toast is taken away with the session (not left for the next account)',
        typeof rLogout === 'function' && rToast.length === 1 && r.cleared.length === 1 && r.cleared[0] === rToast[0], JSON.stringify({ toasts: rToast.length, cleared: r.cleared.length }));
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
        lmMbLoginReq: (provider: string): Req | null => (p.s['MultiPending'] ? { unit: p.s['MultiPending'], id: 1, provider } : null),
        lmMbLoginDone: (r: Req | null): boolean => { if (r) done.push(r); return !!r; },
        lmMbLoginCancelled: (r: Req | null): boolean => { if (!r || r.provider !== 'facebook' || p.s['MultiPending'] !== r.unit) return false; cancelled.push(r); p.s['MultiPending'] = null; return true; }
    });
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB.login').cb(ok('main-tok'));
    const mm = p.s['master'];
    check('6. the main Facebook button while a unit waits: the MAIN player logs in, the unit gets nothing, its wait let go with a notice',
        p.m().accessToken === 'main-tok' && p.m().context === 'facebook' && isRecord(mm) && !mm['accessTokenFB'] && !done.length && cancelled.length === 1 &&
        p.toasts.filter((t) => /fbUnitCancelled/.test(t.msg)).length === 1, JSON.stringify({ token: p.m().accessToken, done: done.length, cancelled: cancelled.length, toasts: p.toasts }));
    p.s['MultiPending'] = unit;
    if (isRecord(mm) && typeof mm['facebookLogin'] === 'function') Reflect.apply(mm['facebookLogin'], mm, ['multibox']);
    nth(p.fb.logins, 1, 'FB.login').cb(ok('unit-tok'));
    check('    ... the unit\'s own flow (master.facebookLogin("multibox")): its token goes to the unit, the main player keeps its login',
        p.m().accessToken === 'main-tok' && isRecord(mm) && mm['accessTokenFB'] === 'unit-tok' && done.length === 1, JSON.stringify({ token: p.m().accessToken, done: done.length }));
}

/* 7. An answer dropped because the login generation moved on (a logout, a newer login) while the popup was
 * open: one console line, and a short "interrupted, try again" notice when the player's own click (not a
 * newer one) had logged in. */
{
    const interrupted = (p: Page): number => p.toasts.filter((t) => /fbInterrupted/.test(t.msg)).length;
    const p = page({ fb: 'before' });
    call(p, 'facebookLogin');
    p.s['_isUserManualLogout'] = true;
    call(p, 'logout');
    p.s['_isUserManualLogout'] = false;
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
    p.s['legendmod'] = lm;
    const tried: string[] = [];
    p.s['core'] = { sendFbToken: (t: string) => { tried.push(t); if (lm.open && lm.clientKey && !lm.accessTokenSent) { lm.accessTokenSent = true; p.sent.push(t); } }, sendGplusToken() { } };
    call(p, 'facebookLogin');
    nth(p.fb.logins, 0, 'FB.login').cb(ok('now-tok'));
    check('8. the popup logs in on an open connection with its client key: the token is sent at once, not at the next Play',
        p.sent.join() === 'now-tok', JSON.stringify({ sent: p.sent, tried }));
    const q = page({ fb: 'before' });
    const lq = { loginConfirmed: false, accessTokenSent: false, serverType: 'agario', open: true, clientKey: false };
    q.s['legendmod'] = lq;
    q.s['core'] = { sendFbToken: (t: string) => { if (lq.open && lq.clientKey && !lq.accessTokenSent) { lq.accessTokenSent = true; q.sent.push(t); } }, sendGplusToken() { } };
    call(q, 'facebookLogin');
    nth(q.fb.logins, 0, 'FB.login').cb(ok('wait-tok'));
    const early = q.sent.length;
    lq.clientKey = true;
    const mq = q.s['master'];
    if (isRecord(mq) && typeof mq['login'] === 'function') Reflect.apply(mq['login'], mq, []);
    check('    ... before the client key: nothing sent yet; the 241 packet\'s master.login() sends it', early === 0 && q.sent.join() === 'wait-tok', JSON.stringify({ early, sent: q.sent }));
    const r = page({ fb: 'before' });
    r.s['legendmod'] = { loginConfirmed: true, accessTokenSent: true, serverType: 'agario' };
    call(r, 'facebookLogin');
    nth(r.fb.logins, 0, 'FB.login').cb(ok('again-tok'));
    check('    ... a connection already logged in: no second token on it (agar.io drops a session that gets one)', !r.sent.length, JSON.stringify(r.sent));
    /* Google (GIS / gapi.auth2 call master.doLoginWithGPlus): the same, its token went out only at the next Play */
    const g = page({ fb: 'before' });
    const lg = { loginConfirmed: false, accessTokenSent: false, serverType: 'agario', open: true, clientKey: true };
    g.s['legendmod'] = lg;
    const gSent: string[] = [];
    g.s['core'] = { sendFbToken() { }, sendGplusToken: (t: string) => { if (lg.open && lg.clientKey && !lg.accessTokenSent) { lg.accessTokenSent = true; gSent.push(t); } } };
    const mg = g.s['master'];
    if (isRecord(mg) && typeof mg['doLoginWithGPlus'] === 'function') Reflect.apply(mg['doLoginWithGPlus'], mg, ['g-tok']);
    check('    ... a Google login on an open connection with its client key: its token is sent at once too',
        gSent.join() === 'g-tok' && g.m().context === 'google', JSON.stringify({ sent: gSent, context: g.m().context }));
    /* a logout forgets the Facebook friends of its account: opcode 103 of the next account sent them (sendFBIDS) */
    const f = page({ fb: 'before' });
    call(f, 'facebookLogin');
    nth(f.fb.logins, 0, 'FB.login').cb(ok('a-tok'));
    const mf = f.s['master'];
    if (isRecord(mf)) mf['fbUsers'] = [{ id: 'friend-of-a' }];
    f.s['_isUserManualLogout'] = true;
    let badgeResets = 0;
    f.s['_lmBadgesReset'] = () => { badgeResets++; };
    /* the account's last game: its challenge results and an open Challenges window */
    f.s['_lmLastChallengeEvaluation'] = { metThresholdCount: 2, knownThresholdCount: 5 };
    f.s['_lmLastGameOverField'] = { gameSessionStats: { timeTotal: 60 } };
    const fDoc = f.s['document'] as { getElementById(id: string): unknown };
    const fGet = fDoc.getElementById;
    let challengesClosed = 0;
    fDoc.getElementById = (id: string): unknown => (id === 'lm-challenges-modal' ? { remove() { challengesClosed++; } } : fGet(id));
    call(f, 'logout');
    fDoc.getElementById = fGet;
    check('    ... a logout forgets the account\'s Facebook friends (the next account\'s opcode 103 sent them)',
        isRecord(mf) && Array.isArray(mf['fbUsers']) && mf['fbUsers'].length === 0, JSON.stringify(isRecord(mf) ? mf['fbUsers'] : null));
    /* #205: and its badges (button, window) and daily trophy line in the profile stats (history-badges.js) */
    check('    ... a logout removes the account\'s badges and daily trophy line from the profile stats (_lmBadgesReset, once)',
        badgeResets === 1, String(badgeResets));
    /* #205: and its last game's challenge results; an open Challenges window (which showed them) closes */
    check('    ... a logout forgets the account\'s last challenge results (_lmLastChallengeEvaluation, _lmLastGameOverField) and closes an open Challenges window',
        f.s['_lmLastChallengeEvaluation'] === null && !('_lmLastGameOverField' in f.s) && challengesClosed === 1,
        JSON.stringify({ evaluation: f.s['_lmLastChallengeEvaluation'], gameOver: f.s['_lmLastGameOverField'], challengesClosed }));
    /* #257 FB-R06: the Facebook friends go out once per connection and login when the server acknowledged
     * the login (opcode 103) and the /me/friends answer came, in either order. The real _lmOp103,
     * _lmFbIdsSync and sendFBIDS (packet-dispatcher.js, ws-actions.js) on the page's legendmod. */
    {
        const wsA = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-actions.js'), 'utf8'), 'ws-actions.js');
        const pdA = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/packet-dispatcher.js'), 'utf8'), 'packet-dispatcher.js');
        interface FbLm { _connectSeq: number; _lmOp103(d: DataView): void; _lmFbIdsSync(): void }
        const mkLm = (pg: Page): { lm: FbLm; sends: string[] } => {
            const sends: string[] = [];
            const methods = (new Function('window', 'application', 'unescape', 'encodeURIComponent',
                'return ({' + wsA.symbol('sendFBIDS') + ',\n' + wsA.symbol('_lmFbIdsSync') + ',\n' + pdA.symbol('_lmOp103') + '});') as (...a: unknown[]) => object)(
                pg.s, { FacebookIDs: null }, unescape, encodeURIComponent);
            const lm = Object.assign({ loginConfirmed: false, accessTokenSent: false, serverType: 'agario', _connectSeq: 1,
                createView: (n: number) => new DataView(new ArrayBuffer(n)),
                sendMessage: (v: DataView) => { sends.push(String.fromCharCode(...new Uint8Array(v.buffer, 1, v.byteLength - 2))); } }, methods) as unknown as FbLm;
            pg.s['legendmod'] = lm;
            return { lm, sends };
        };
        const ack = (lm: FbLm): void => { lm._lmOp103(new DataView(new ArrayBuffer(1))); };
        const friendsCb = (pg: Page): ((r: unknown) => void) => {
            const c = pg.fb.apiCbs.filter((x) => x.p === '/me/friends').pop();
            if (!c) throw new Error('no /me/friends request');
            return c.cb;
        };
        /* acknowledgement first, the list after it (the gap: it was never sent), then no repeat; a new connection sends again */
        const a = page({ fb: 'before' }), A = mkLm(a);
        call(a, 'facebookLogin'); nth(a.fb.logins, 0, 'FB.login').cb(ok('a-tok'));
        ack(A.lm); const beforeList = A.sends.length;
        friendsCb(a)({ data: [{ id: '7' }, { id: '8' }] }); const afterList = A.sends.join('/');
        ack(A.lm); A.lm._lmFbIdsSync(); const noRepeat = A.sends.length === 1;
        A.lm._connectSeq = 2; ack(A.lm); const reconnect = A.sends.join('/');
        /* the list first, the acknowledgement after it */
        const b = page({ fb: 'before' }), B = mkLm(b);
        call(b, 'facebookLogin'); nth(b.fb.logins, 0, 'FB.login').cb(ok('b-tok'));
        friendsCb(b)({ data: [{ id: '9' }] }); const noAckYet = B.sends.length === 0;
        ack(B.lm); const listFirst = B.sends.join('/');
        /* an answer without a list (an error): the list we have (empty) goes, once */
        const c = page({ fb: 'before' }), C = mkLm(c);
        call(c, 'facebookLogin'); nth(c.fb.logins, 0, 'FB.login').cb(ok('c-tok'));
        ack(C.lm); friendsCb(c)({ error: { message: 'no permission' } }); const failed = C.sends.length === 1 && C.sends[0] === '';
        /* an answer of the account before a logout and a new login sends nothing; the new account's list goes once */
        const d = page({ fb: 'before' }), Dd = mkLm(d);
        call(d, 'facebookLogin'); nth(d.fb.logins, 0, 'FB.login').cb(ok('d1-tok'));
        const oldCb = friendsCb(d);
        d.s['_isUserManualLogout'] = true; call(d, 'logout'); d.s['_isUserManualLogout'] = false;
        call(d, 'facebookLogin'); nth(d.fb.logins, 1, 'FB.login').cb(ok('d2-tok'));
        ack(Dd.lm);
        oldCb({ data: [{ id: 'old' }] }); const staleIgnored = Dd.sends.length === 0;
        friendsCb(d)({ data: [{ id: 'new' }] }); const newAccount = Dd.sends.join('/');
        check('#257 FB-R06 Facebook friends: sent once when both the acknowledgement (103) and the list are there, in either order (a list after 103 was never sent); no repeat on the same connection, again on a new one; a failed list sends the empty one once; an old account\'s late answer sends nothing',
            beforeList === 0 && afterList === '7|8' && noRepeat && reconnect === '7|8/7|8' && noAckYet && listFirst === '9' && failed && staleIgnored && newAccount === 'new',
            JSON.stringify({ beforeList, afterList, noRepeat, reconnect, noAckYet, listFirst, failed, staleIgnored, newAccount, dSends: Dd.sends }));
    }
    /* a full storage: saving the login threw inside the popup's answer, before the login itself ran */
    const full = page({ fb: 'before' });
    const ls = full.s['localStorage'];
    if (isRecord(ls)) ls['setItem'] = () => { throw new Error('QuotaExceededError'); };
    call(full, 'facebookLogin');
    let thrown = '';
    try { nth(full.fb.logins, 0, 'FB.login').cb(ok('full-tok')); } catch (e) { thrown = String(e); }
    check('    ... a full storage: the popup still logs in (only the saved login for the next visit is lost)',
        !thrown && full.m().accessToken === 'full-tok' && full.m().context === 'facebook' && hello(full) === '1', JSON.stringify({ thrown, tok: full.m().accessToken, hello: hello(full) }));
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
        const m = p.s['master'];
        let threw = '';
        try {
            if (!isRecord(m) || typeof m['facebookLogin'] !== 'function') throw new Error('master.facebookLogin is missing');
            Reflect.apply(m['facebookLogin'], m, []);
        } catch (e) { threw = String(e); }
        check('9. boot failed (' + label + '): master-oauth.js stops (no FB.init, the page stays failed), the Facebook button shows ONE "reload the page" notice, no error',
            !threw && p.fb.inits.length === 0 && !p.fb.logins.length && p.s['_lmMasterBootReady'] === false && unavailable(p) === 1,
            JSON.stringify({ threw, inits: p.fb.inits.length, ready: p.s['_lmMasterBootReady'], toasts: p.toasts }));
        const gen0 = isRecord(m) ? Number(m['authGeneration'] || 0) : 0;
        let lthrew = '';
        try { call(p, 'logout'); } catch (e) { lthrew = String(e); }
        check('    ... logout() works: the saved login forgotten, the login buttons back, older login answers invalidated, the notice',
            !lthrew && !p.storage.has('storeObjectInfo') && hello(p) === '0' && isRecord(m) && Number(m['authGeneration'] || 0) === gen0 + 1 && unavailable(p) === 2,
            JSON.stringify({ lthrew, stored: p.storage.get('storeObjectInfo'), hello: hello(p), toasts: p.toasts }));
    }
    const q = page({ fb: 'before', boot: { requiredFailed: true } });
    let qthrew = '';
    try { call(q, 'facebookLogin'); q.s['_lmQuietLogout'] = true; call(q, 'logout'); } catch (e) { qthrew = String(e); }
    check('    ... LM.boot.requiredFailed (master-client.js did not run either): window.facebookLogin and logout exist, a quiet logout shows nothing',
        !qthrew && unavailable(q) === 1 && q.fb.inits.length === 0, JSON.stringify({ qthrew, toasts: q.toasts }));
    const o = page({ fb: 'before', bootStatus: { stage: 'loading', failed: 0, executionFailed: 0, optionalFailed: 1 } });
    call(o, 'facebookLogin');
    check('    ... only an optional script failed: master-oauth.js runs as usual (FB.init, the popup opens)',
        o.fb.inits.length === 1 && o.fb.logins.length === 1 && !unavailable(o), JSON.stringify({ inits: o.fb.inits.length, toasts: o.toasts }));
}

/* 9b. (owner 2026-12-16) Logged out on agar.io, the Profiles tab kept the old account's level, XP, Claim All, rewards
 * and potions: the account reset (agar-auth.js _clearAccountDomainRuntime) and the logout wrapper that runs it were
 * defined for Legend Mod's own sites only. The reset is defined on every host now and agar.io's logout
 * (master-oauth.js) runs it once; a server switch (which ran it already) does not run it again; on the own sites
 * the wrapper keeps running it (not master-oauth.js). */
{
    const resets = (p: Page): string[] => { const r: string[] = []; p.s['_clearAccountDomainRuntime'] = (d: unknown) => { r.push(String(d)); }; return r; };
    const a = page({ fb: 'before', stored: { loginIntent: '1', context: 'facebook', userInfo: {} } }), ra = resets(a);
    a.s['_isUserManualLogout'] = true; call(a, 'logout'); a.s['_isUserManualLogout'] = false;
    const b = page({ fb: 'before' }), rb = resets(b);
    b.s['_isChangingToPrivateServer'] = true; call(b, 'logout');
    const c = page({ fb: 'before', host: 'www.legendmod.ml' }), rc = resets(c);
    c.s['legendModFromWebsite'] = true; call(c, 'logout');
    check('9b. agar.io: a logout runs the account reset once (the old account\'s level, rewards, potions cleared), a server switch\'s logout not again (its flag spent), the own sites\' wrapper keeps it',
        ra.join() === 'logout' && hello(a) === '0' && rb.length === 0 && b.s['_isChangingToPrivateServer'] === false && rc.length === 0,
        JSON.stringify({ ra, rb, flag: b.s['_isChangingToPrivateServer'], rc }));
    /* the real reset of agar-auth.js on agar.io: defined (it was not), and it empties the account the Profiles tab shows */
    const authSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8');
    const ids: Record<string, unknown> = {};
    const user: Record<string, unknown> = { level: 101, xp: 408237, coins: 5, potions: { 1: { id: 'common' } }, rewards: [1], quests: [1], displayName: 'Old' };
    const w: Record<string, unknown> = {
        legendmod: { user }, application: { user },
        lmIdentitySet: (o: Record<string, unknown>) => { Object.assign(ids, o); return Object.keys(o); }
    };
    const docStub = { getElementById: () => null, dispatchEvent() { return true; } };
    const lsStub = { getItem: () => null, setItem() { }, removeItem() { } };
    const jq = () => ({ empty() { return this; } });
    let defined = false, rerr = '';
    try {
        Reflect.apply(new Function('window', 'location', 'document', 'localStorage', '$', 'CustomEvent', 'setTimeout', 'console', authSrc),
            undefined, [w, { hostname: 'agar.io' }, docStub, lsStub, jq, class { constructor(public type: string) { } }, () => 0, { log() { }, warn() { } }]);
        defined = typeof w['_clearAccountDomainRuntime'] === 'function';
        if (defined) (w['_clearAccountDomainRuntime'] as (d: string) => void)('logout');
    } catch (e) { rerr = String(e); }
    const pots = user['potions'] as Record<string, unknown>;
    check('    ... agar-auth.js defines the reset on agar.io too, and it empties the old account: level, XP, coins, potions, rewards, quests, the identity\'s level',
        defined && !rerr && user['level'] === 0 && user['xp'] === 0 && user['coins'] === 0 && Object.keys(pots).length === 0 &&
        (user['rewards'] as unknown[]).length === 0 && (user['quests'] as unknown[]).length === 0 && user['displayName'] === '' && ids['agarioLEVEL'] === 0 && ids['agarioUID'] === '',
        JSON.stringify({ defined, rerr, user, ids }));
}

/* Early OAuth before core-06.js (agar-identity.js lmIdentitySet) or core-07.js (setLevelProgressBar) runs:
 * play.html loads master-oauth.js and injects facebook-jssdk before core-06.js, so FB.getLoginStatus -> init()
 * can resolve while window.lmIdentitySet is still undefined. */
{
    const e = page({ fb: 'before', noIdentity: true, stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
    e.s['userid'] = '42';
    let initErr = '', meErr = '', logoutErr = '';
    try { nth(e.fb.statuses, 0, 'FB.getLoginStatus').cb(ok('early-tok', 3600)); } catch (err) { initErr = String(err); }
    const loggedAtInit = e.s['loggedIn'];
    try {
        const meCb = e.fb.apiCbs.find((c) => c.p === '/me');
        if (meCb) meCb.cb({ id: '42', first_name: 'Early', last_name: 'User', gender: '' });
    } catch (err) { meErr = String(err); }
    try { e.s['_isUserManualLogout'] = true; call(e, 'logout'); e.s['_isUserManualLogout'] = false; } catch (err) { logoutErr = String(err); }
    check('9b2. early Facebook login before core-06.js/core-07.js: init(), doFB() and logout() do not throw when lmIdentitySet/setLevelProgressBar are absent yet',
        !initErr && !meErr && !logoutErr && loggedAtInit === true && e.s['loggedIn'] === false && e.m().accessToken === null && hello(e) === '0',
        JSON.stringify({ initErr, meErr, logoutErr, loggedAtInit, loggedAfterLogout: e.s['loggedIn'], tok: e.m().accessToken, hello: hello(e) }));
}

/* 9c. (owner 2026-12-16) The menu showed Play As Guest alone, no Login And Play, the Google / Facebook panel always
 * shown: the loaders on agar.io ran their saved play.html of the release before (the single Play button of #240)
 * while its ?v= addresses brought this release's scripts and styles. The first core script (history-badges.js,
 * window.OgVer) loads such a page again once, past the saved copy (lmx-boot-retry); once per release and tab;
 * not for a page of this release or a newer one. */
{
    const hbSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'stats', 'history-badges.js'), 'utf8');
    const a0 = hbSrc.indexOf('window.OgVer = '), a1 = hbSrc.indexOf('\n})();', a0);
    const cut = a0 >= 0 && a1 > a0 ? hbSrc.slice(a0, a1 + 6) : '';
    /* the old code has no such check: nothing to run (the test fails below, not with an error) */
    const head = cut.indexOf('lm-stale-page-reload') >= 0 ? cut : '';
    const ogVer = Number((/window\.OgVer = ([\d.]+);/.exec(hbSrc) || ['', '0'])[1]);
    /* the page's release: data-lm-release of its first core tag (3.711 on, no URL query), or the version query of
     * that tag's address on a page saved before (old: true) */
    const run = (pageV: string, ss: Map<string, string>, old?: boolean): number => {
        let reloads = 0;
        const w: Record<string, unknown> = {};
        const url = 'https://www.legendmod.ml/LMexpress/engine/bundle/core-01.js';
        const tag = { src: old && pageV ? url + '?v=' + pageV : url, getAttribute: (k: string) => (k === 'data-lm-release' && !old && pageV ? pageV : null) };
        Reflect.apply(new Function('window', 'document', 'sessionStorage', 'location', 'console', head), undefined, [w,
            { querySelector: (q: string) => (q === 'script[data-lm-core]' ? tag : null) },
            { getItem: (k: string) => ss.get(k) ?? null, setItem: (k: string, v: string) => { ss.set(k, String(v)); } },
            { reload: () => { reloads++; } }, { warn() { } }]);
        return reloads;
    };
    const older = (ogVer - 0.0007).toFixed(4), ss = new Map<string, string>();
    const r1 = run(older, ss), retry = ss.get('lmx-boot-retry'), r2 = run(older, ss);
    const same = run(String(ogVer), new Map()), newer = run((ogVer + 0.01).toFixed(3), new Map()), none = run('', new Map());
    const oldSaved = run(older, new Map(), true), oldSame = run(String(ogVer), new Map(), true);
    check('9c. a saved page of an older release running this release\'s scripts: loaded again once past the saved copy; not twice, not for this release, a newer page or no release; a page saved before 3.711 (release in its version query) the same',
        !!head && r1 === 1 && retry === '1' && r2 === 0 && same === 0 && newer === 0 && none === 0 && oldSaved === 1 && oldSame === 0,
        JSON.stringify({ head: !!head, ogVer, older, r1, retry, r2, same, newer, none, oldSaved, oldSame }));
}

/* 9d. (owner 2026-12-16) On agar.io the menu showed the saved Google login (no login buttons) while P1's badge read
 * "Guest" and the game played as a guest: gapi.auth2 loaded but its silent sign-in never gave a token (Chrome's
 * FedCM switched off for the site: "Uncaught [object Object]" from gapi). Nothing corrected the menu, so the
 * Google button stayed hidden. After the 15 s startup wait the login buttons come back with one notice; a real
 * Google login in time keeps the menu as it is. */
{
    const gapiPage = (): Page => {
        const p = page({ fb: 'none', stored: { loginIntent: '1', context: 'google', userInfo: {} } });
        const auth = { attachClickHandler() { }, currentUser: { listen() { }, get() { } }, isSignedIn: { get: () => false }, signIn() { return null; }, signOut() { } };
        p.s['gapi'] = { load: (_n: string, cb: () => void) => { cb(); }, auth2: { init: () => auth } };
        call(p, 'gapiAsyncInit');
        return p;
    };
    const p = gapiPage();
    const shownAtLoad = hello(p);
    p.advance(15000);
    const again = p.toasts.filter((t) => /googleAgain/.test(t.msg)).length;
    p.advance(60000);
    const q = gapiPage();
    const qm = q.s['master'];
    if (isRecord(qm) && typeof qm['doLoginWithGPlus'] === 'function') Reflect.apply(qm['doLoginWithGPlus'], qm, ['g-tok']);
    q.advance(15000);
    check('9d. agar.io, a saved Google login whose silent sign-in gave no token: the login buttons come back after 15 s with one notice; a Google login in time keeps the menu',
        shownAtLoad === '1' && hello(p) === '0' && again === 1 && p.toasts.filter((t) => /googleAgain/.test(t.msg)).length === 1 && !warned(p, /blocked/i) &&
        hello(q) === '1' && !q.toasts.some((t) => /googleAgain/.test(t.msg)) && q.m().context === 'google',
        JSON.stringify({ shownAtLoad, hello: hello(p), again, toasts: p.toasts, q: hello(q), qToasts: q.toasts }));
}
{
    /* #290: Google sign-in failure toasts distinguish cancellation, blocked popup, init/cookie, expiry, network, and generic failure */
    let onFail: ((err: { error?: string }) => void) | null = null;
    const gErrPage = () => {
        const p = page({ fb: 'none' });
        const doc = p.s['document'] as { getElementById: (id: string) => unknown };
        const origGet = doc.getElementById;
        const gBtn = { id: 'gplusLogin', addEventListener() { }, style: {} };
        doc.getElementById = (id: string) => id === 'gplusLogin' ? gBtn : origGet(id);
        const auth = { attachClickHandler(_b: unknown, _o: unknown, _ok: unknown, fail: (err: { error?: string }) => void) { onFail = fail; }, currentUser: { listen() { }, get() { } }, isSignedIn: { get: () => false }, signIn() { return null; }, signOut() { } };
        p.s['gapi'] = { load: (_n: string, cb: () => void) => { cb(); }, auth2: { init: () => auth } };
        call(p, 'gapiAsyncInit');
        return p;
    };
    const ep = gErrPage();
    const fire = (error: string) => { if (onFail) onFail({ error }); return (ep.toasts[ep.toasts.length - 1] || {}).msg || ''; };
    const mCancel1 = fire('popup_closed_by_user'), mCancel2 = fire('access_denied');
    const mPopup = fire('popup_blocked_by_browser'), mInit = fire('idpiframe_initialization_failed');
    const mExp = fire('token_expired'), mNet = fire('network_error'), mOther = fire('unknown_provider_err');
    check('9e. (#290) Google sign-in failures distinguish cancelled, popup-blocked, init, expiry, network, and generic without false popup/cookie claims',
        /googleCancelled/.test(mCancel1) && /googleCancelled/.test(mCancel2) &&
        /googlePopupBlocked/.test(mPopup) && /googleInitFailed/.test(mInit) &&
        /googleExpired/.test(mExp) && /googleNetwork/.test(mNet) &&
        /googleFailed/.test(mOther) && !/third-party cookies/i.test(mOther),
        JSON.stringify({ mCancel1, mCancel2, mPopup, mInit, mExp, mNet, mOther }));
}

/* #290 R4-01: exercise both real Google callback owners with synthetic
 * identity-only fixture tokens and local SDK stubs (no provider traffic). */
{
    const fixtureToken = (sub: string) => 'fixture.' + Buffer.from(JSON.stringify({ sub, exp: 4600 })).toString('base64url') + '.fixture';
    const googlePage = (gis: boolean, guestRestore = false) => {
        const p = page({ fb: 'none', host: gis ? 'legendmod.ml' : 'agar.io',
            stored: { loginIntent: '1', context: 'google', userInfo: { socialId: 'g:42' } },
            ...(guestRestore ? { pacc: { v: 1, p1: 'guest', b: {} } } : {}) });
        let click: () => void = () => { throw new Error('Google click was not bound'); };
        let answer: (sub: string) => void = () => { throw new Error('Google callback was not bound'); };
        const doc = p.s['document'] as { getElementById: (id: string) => unknown };
        const origGet = doc.getElementById;
        const btn = { id: 'gplusLogin', style: {}, addEventListener(t: string, f: () => void) { if (t === 'click') click = f; } };
        doc.getElementById = (id: string) => id === 'gplusLogin' ? btn : origGet(id);
        if (gis) {
            p.s['google'] = { accounts: { id: {
                initialize(cfg: { callback: (v: { credential: string }) => void }) {
                    answer = (sub: string) => cfg.callback({ credential: fixtureToken(sub) });
                }, prompt() {}, cancel() {}
            } } };
            call(p, 'gapiAsyncInit');
            const script = p.scripts.find((v) => v.src?.indexOf('/gsi/client') !== -1 && !!v.onload);
            if (!script?.onload) throw new Error('GIS fixture script not found');
            script.onload();
        } else {
            const user = (sub: string) => ({ getAuthResponse: () => ({ id_token: fixtureToken(sub) }),
                getBasicProfile: () => ({ getImageUrl: () => '', getGivenName: () => 'Fixture', getFamilyName: () => '' }),
                getId: () => sub });
            let current = user('42');
            const auth = { attachClickHandler() {}, currentUser: {
                listen(cb: (v: ReturnType<typeof user>) => void) { answer = (sub: string) => { current = user(sub); cb(current); }; },
                get: () => current
            }, isSignedIn: { get: () => true }, signIn() { return null; }, signOut() {} };
            p.s['gapi'] = { load: (_n: string, cb: () => void) => cb(), auth2: { init: () => auth, getAuthInstance: () => auth } };
            call(p, 'gapiAsyncInit');
        }
        return { p, answer: (sub: string) => answer(sub), click: () => click() };
    };
    for (const gis of [false, true]) {
        const a = googlePage(gis);
        a.answer('99');
        const rejected = !a.p.m().accessToken && hello(a.p) === '0' && call(a.p, 'lmMbPaccMainSavedId') === 'g:42' &&
            call(a.p, 'lmMbPaccMainState') === 'reauth';
        a.click(); a.answer('99');
        const switched = a.p.m().accessToken === fixtureToken('99') && call(a.p, 'lmMbPaccMainSavedId') === 'g:99' &&
            call(a.p, 'lmMbPaccMainState') === null;
        const b = googlePage(gis);
        b.answer('42');
        check('#290 R4-01: ' + (gis ? 'GIS' : 'GAPI') + ' matching startup and explicit switching succeed; other implicit identity is rejected',
            rejected && switched && b.p.m().accessToken === fixtureToken('42') && call(b.p, 'lmMbPaccMainSavedId') === 'g:42');

        const restored = googlePage(gis, true), p = restored.p;
        const lm = p.s['legendmod'] as Record<string, unknown>;
        let refreshes = 0;
        Object.assign(lm, { ws: 'wss://fixture.invalid', socket: { readyState: 1 }, _connectSeq: 1,
            _lmConnState: 'live', clientKey: 1, play: false, loginConfirmed: false, isSocketOpen: () => true });
        Object.assign(p.s, {
            core: { connect() {}, sendGplusToken: (token: string) => { p.sent.push(token); lm['accessTokenSent'] = true; } },
            _clearAccountDomainRuntime() {}, lmMbProfileIdx: () => 0, lmMbPaccGet: () => null,
            lmMbPaccMainMode: () => 'auto', lmMbPaccMainReset() {},
            lmMbAccMainId: () => p.m().accessToken === fixtureToken('42') ? 'g:42' : '',
            lmMbAccMainSentId: () => lm['accessTokenSent'] ? 'g:42' : '',
            lmMbPaccRefresh() { refreshes++; }
        });
        const heldAtRequest = call(p, 'lmMbPaccMainApply', true) === true;
        if (gis) restored.answer('42'); // GAPI's existing signed-in user answers synchronously.
        const heldAfterAnswer = p.m().accessToken === fixtureToken('42') &&
            call(p, 'lmMbPaccMainApply', true) === true && call(p, 'lmMbPaccMainState') === 'connecting';
        lm['loginConfirmed'] = true;
        const confirmed = call(p, 'lmMbPaccMainApply', true) === false && call(p, 'lmMbPaccMainState') === null;
        const settledRefreshes = refreshes;
        p.advance(15001);
        check('#240 PACC-R22/R23: ' + (gis ? 'GIS' : 'GAPI') + ' Automatic restore holds Play after SDK success, matching confirmation retires the deadline refresh',
            heldAtRequest && heldAfterAnswer && confirmed && refreshes === settledRefreshes,
            JSON.stringify({ heldAtRequest, heldAfterAnswer, confirmed, refreshes, settledRefreshes }));
    }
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
    click(): void { for (const fn of this.listeners['click'] || []) fn({ stopPropagation() { } }); }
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
    addBannedUID(uid: string, opts?: { reason?: unknown; durationMs?: unknown }): void;
    removeBannedUID(uid: string | null, opts?: { reason?: unknown }): void;
    banListStatus(): { loaded: boolean; fresh: boolean; checking: boolean; busy: boolean };
    UIDcontroller(): void;
    onRelayRestriction(data: unknown): void;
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
    s['window'] = s;
    s['lmWinGet'] = (n: string): unknown => s[n];
    s['lmWinSet'] = (n: string, v: unknown): void => { s[n] = v; };
    const scope = new Proxy(s, {
        has: () => true,
        get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : Reflect.get(globalThis, k))
    });
    const run = (src: string): void => { Reflect.apply(new Function('scope', 'with (scope) {\n' + src + '\n}'), undefined, [scope]); };
    run(banSrc('LMexpress/modules/utils/_namespace.js'));
    run(banSrc('LMexpress/modules/server/snez-api.js'));
    run(banSrc('LMexpress/modules/admin/ban-system.js'));
    const admin = (): BanAdmin => {
        const lm = s['LM'];
        if (!isRecord(lm) || !isRecord(lm['admin'])) throw new Error('LM.admin is missing');
        return lm['admin'] as unknown as BanAdmin;
    };
    const last = (): BanXhr => nth(xhrs, xhrs.length - 1, 'request');
    return {
        s, xhrs, toasts, logs, storage, hooks, admin, last, run,
        find: (id: string) => find(body, id),
        reloads: () => reloads,
        list: () => { const l = s['bannedUserUIDs']; return Array.isArray(l) ? l.join() : 'none'; },
        reply: (x: BanXhr, status: number, text?: string): void => { x.status = status; x.responseText = text || ''; (status ? x.onload : x.onerror)?.call(x); },
        expire: (x: BanXhr): void => { x.ontimeout?.call(x); }
    };
}
{
    const p = banPage({}, '');
    p.admin().loadBannedUIDs();
    p.admin().loadBannedUIDs();
    const arr = p.s['bannedUserUIDs'];
    check('10. ban list: two loads send ONE GET (with an 8 s deadline)', p.xhrs.length === 1 && p.last().method === 'GET' && p.last().timeout === 8000, p.xhrs.length);
    p.reply(p.last(), 200, JSON.stringify(['aaaa-1111', 'bbbb-2222', 'cccc-3333']));
    p.admin().resyncBanList();
    p.reply(p.last(), 200, JSON.stringify(['aaaa-1111', 'cccc-3333']));
    check('    ... [A,B,C] then [A,C]: B is gone, in the same window.bannedUserUIDs array, the list is fresh',
        p.list() === 'aaaa-1111,cccc-3333' && p.s['bannedUserUIDs'] === arr && p.admin().banListStatus().fresh, p.list());
    const bad: Array<[string, number, string]> = [['malformed JSON', 200, '[1,'], ['an object with a non-numeric key', 200, '{"x":"aaaa-1111"}'],
        ['a string', 200, '"aaaa-1111"'], ['403', 403, 'Forbidden'], ['500', 500, ''], ['a network error', 0, ''], ['a timeout', -1, ''],
        ['50001 entries', 200, JSON.stringify(Array.from({ length: 50001 }, (_, i) => 'uid-' + i + '-xxxx'))]];
    const kept: string[] = [];
    for (const [label, status, text] of bad) {
        p.admin().resyncBanList();
        if (status < 0) p.expire(p.last()); else p.reply(p.last(), status, text);
        if (p.list() !== 'aaaa-1111,cccc-3333' || p.admin().banListStatus().fresh || p.s['AgarBannedUIDsAdded'] !== true) kept.push(label + ': ' + p.list());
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
    const me = p.last();
    check('    ... that check asks the moderation store for the flagged account only (GET /moderation/me, 8 s deadline)',
        me.method === 'GET' && me.url === 'https://api.legendmod.ml/moderation/me?provider=agar&subject=bbbb-2222' && me.timeout === 8000, me.url);
    p.reply(me, 0);
    check('    ... the store never answered (network error): the legacy list is loaded instead', p.xhrs.length === 2 && /lm-settings$/.test(p.last().url), p.last().url);
    p.reply(p.last(), 500, '');
    const again = p.find('lm-ban-notice-again');
    check('    ... neither can be loaded: the panel stays and says so, the flag stays',
        p.find('lm-ban-notice-status')?.textContent === 'lmx.ex.banUnavailable' && p.storage.get('bannedUID') === 'true' && !!again && !again.disabled);
    again?.click();
    check('    ... Check again asks the store again (the button waits)', p.xhrs.length === 3 && /\/moderation\/me\?/.test(p.last().url) && !!again?.disabled, p.xhrs.length);
    p.reply(p.last(), 200, JSON.stringify({ provider: 'agar', subjectId: 'bbbb-2222', restricted: false, restrictions: [], revision: 4, serverTime: 1 }));
    check('    ... the store says the account is not restricted: flag and panel go, no reload, the page is still there',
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
    q.s['agarioUID'] = 'bbbb-2222';
    q.hooks['accountChanged']?.({ uid: 'bbbb-2222' });
    check('    ... a later login of a listed account (accountChanged): the panel at once from the loaded list, and ONE own-status request',
        before && !!q.find('lm-ban-notice') && q.xhrs.length === 2 && /subject=bbbb-2222$/.test(q.last().url), q.xhrs.length);
    q.hooks['accountChanged']?.({ uid: 'bbbb-2222' });
    check('    ... the same account again while that request runs: no second request', q.xhrs.length === 2, q.xhrs.length);
}
{
    const p = banPage({ lmBanAdminKey: 'test-key' }, 'zzzz-0000');
    p.admin().addBannedUID('  bbbb-2222 ');
    p.admin().addBannedUID('bbbb-2222');
    const post = p.last();
    const opKey = post.headers['idempotency-key'] || '';
    check('12. admin add: ONE POST /moderation/bans (admin key header, Idempotency-Key, the trimmed UID), a second click waits, no "added" before the answer',
        p.xhrs.length === 1 && post.method === 'POST' && post.url === 'https://api.legendmod.ml/moderation/bans' && post.headers['x-lm-admin'] === 'test-key' &&
        /^[A-Za-z0-9_-]{8,100}$/.test(opKey) && post.body === JSON.stringify({ provider: 'agar', subjectId: 'bbbb-2222', scope: 'service' }) && post.timeout === 8000 &&
        p.admin().banListStatus().busy && !p.toasts.some((t) => t.kind === 'success'), post.body);
    p.reply(post, 0);
    check('    ... no answer: "not known" warning, no "added", the admin rows are loaded again',
        p.toasts.some((t) => t.kind === 'warning' && /banUncertain/.test(t.msg)) && !p.toasts.some((t) => /banAdded/.test(t.msg)) &&
        p.last().method === 'GET' && /\/moderation\/bans\?status=active/.test(p.last().url) && !p.admin().banListStatus().busy);
    p.reply(p.last(), 200, JSON.stringify({ items: [], nextCursor: null }));
    p.admin().addBannedUID('bbbb-2222');
    check('    ... the retry of that add sends the SAME Idempotency-Key (the server commits it once)', p.last().method === 'POST' && p.last().headers['idempotency-key'] === opKey);
    p.reply(p.last(), 201, JSON.stringify({ restriction: { id: '11111111-2222-4333-8444-555555555555', subjectId: 'bbbb-2222', revision: 1 } }));
    check('    ... 201 (committed): one "added" toast, the rows loaded again',
        p.toasts.filter((t) => t.kind === 'success' && /banAdded/.test(t.msg)).length === 1 && p.last().method === 'GET', JSON.stringify(p.toasts));
    p.reply(p.last(), 200, JSON.stringify({ items: [{ id: '11111111-2222-4333-8444-555555555555', subjectId: 'bbbb-2222', revision: 1 }] }));
    p.admin().addBannedUID('bbbb-2222');
    check('    ... a new add of the same UID gets a new Idempotency-Key', p.last().headers['idempotency-key'] !== opKey);
    p.reply(p.last(), 409, JSON.stringify({ error: 'subject already restricted' }));
    check('    ... 409 (already restricted): a notice, no "added"', p.toasts.filter((t) => /banAdded/.test(t.msg)).length === 1 && p.toasts.some((t) => /banBadUid/.test(t.msg)));
    p.reply(p.last(), 200, JSON.stringify({ items: [] }));
    p.admin().removeBannedUID('bbbb-2222');
    check('    ... remove: the UID\'s active restriction is looked up first', p.last().method === 'GET' && /status=active&limit=1&subject=bbbb-2222$/.test(p.last().url), p.last().url);
    p.reply(p.last(), 200, JSON.stringify({ items: [{ id: '11111111-2222-4333-8444-555555555555', subjectId: 'bbbb-2222', revision: 1 }] }));
    const revoke = p.last();
    check('    ... then ONE POST .../revoke of that id with its revision',
        revoke.method === 'POST' && revoke.url === 'https://api.legendmod.ml/moderation/bans/11111111-2222-4333-8444-555555555555/revoke' &&
        revoke.body === JSON.stringify({ expectedRevision: 1 }) && revoke.headers['x-lm-admin'] === 'test-key', revoke.url);
    p.expire(revoke);
    check('    ... remove with no answer (timeout): "not known" warning, no "removed"',
        p.toasts.filter((t) => /banUncertain/.test(t.msg)).length === 2 && !p.toasts.some((t) => /banRemoved/.test(t.msg)));
    p.reply(p.last(), 200, JSON.stringify({ items: [] }));
    const n = p.xhrs.length;
    for (const v of ['abc', '', '        ', 'null', 'ab\u0001c-defgh', 'x'.repeat(201) + '-y']) p.admin().addBannedUID(v);
    p.admin().addBannedUID('zzzz-0000');
    check('    ... bad UIDs (short, empty, spaces, placeholder, control character, too long) and an unconfirmed own UID send nothing',
        p.xhrs.length === n && p.toasts.filter((t) => /banBadUid/.test(t.msg)).length === 7, p.xhrs.length - n);
    p.admin().removeBannedUID('qqqq-9999');
    p.reply(p.last(), 200, JSON.stringify({ items: [] }));
    check('    ... removing a UID that has no active restriction: no POST, a notice', p.last().method === 'GET' && p.toasts.some((t) => /banNotOnList/.test(t.msg)));
    p.s['AdminRights'] = 1;
    p.admin().addBannedUID('cccc-3333');
    p.reply(p.last(), 403, JSON.stringify({ error: 'wrong admin key' }));
    check('    ... 403 (wrong key): the stored key is forgotten, "wrong key", the admin tools lose their rights',
        !p.storage.has('lmBanAdminKey') && p.toasts.some((t) => /banWrongKey/.test(t.msg)) && p.s['AdminRights'] === 0);
}
{
    /* the modal's reason and duration (add), the revoke reason, and its rows as text (BAN-12) */
    const p = banPage({ lmBanAdminKey: 'test-key' }, 'zzzz-0000');
    p.s['Option'] = function (this: { text: string; value: string }, text: string, value: string) { this.text = text; this.value = value; };
    const sel = Object.assign(new BanEl('select'), { options: [] as Array<{ text: string; value: string }>, value: '', title: '' });
    sel.id = 'ss-select-BannedUIDS';
    p.find('helloContainer')?.parentNode?.appendChild(sel);
    p.admin().addBannedUID('bbbb-2222', { reason: ' cheat\u0001ing ', durationMs: '86400000' });
    const add = p.last();
    p.reply(add, 201, JSON.stringify({ restriction: { id: '11111111-2222-4333-8444-555555555555', subjectId: 'bbbb-2222', revision: 1 } }));
    p.reply(p.last(), 200, JSON.stringify({ items: [
        { id: '11111111-2222-4333-8444-555555555555', subjectId: 'bbbb-2222', revision: 1, reason: '<img src=x onerror=alert(1)>', createdAt: 1_000_000, expiresAt: 87_400_000 },
        { id: '11111111-2222-4333-8444-666666666666', subjectId: 'cccc-3333', revision: 1, reason: '', createdAt: 1_000_000, expiresAt: null }] }));
    const o = sel.options;
    check('12c. admin add with a reason and a duration: ONE POST with the cleaned reason and durationMs; the rows show reason, expiry or permanent, created time, as text',
        add.body === JSON.stringify({ provider: 'agar', subjectId: 'bbbb-2222', scope: 'service', reason: 'cheat ing', durationMs: 86400000 }) &&
        o.length === 2 && o[0]?.value === 'bbbb-2222' && o[0].text.indexOf('bbbb-2222 | <img src=x onerror=alert(1)> | lmx.ex.banUntil') === 0 && /lmx\.ex\.banSince/.test(o[0].text) &&
        o[1]?.value === 'cccc-3333' && o[1].text.indexOf('cccc-3333 | lmx.ex.banNoReason | lmx.ex.banPermanent | lmx.ex.banSince') === 0,
        add.body + ' ' + JSON.stringify(o));
    p.admin().addBannedUID('dddd-4444', { reason: '', durationMs: 12345 });
    check('    ... a duration that is not one of the choices and an empty reason: a permanent add with no reason',
        p.last().body === JSON.stringify({ provider: 'agar', subjectId: 'dddd-4444', scope: 'service' }), p.last().body);
    p.reply(p.last(), 201, JSON.stringify({ restriction: { id: '11111111-2222-4333-8444-777777777777', subjectId: 'dddd-4444', revision: 1 } }));
    p.reply(p.last(), 200, JSON.stringify({ items: [] }));
    p.admin().removeBannedUID('bbbb-2222', { reason: 'appeal accepted' });
    p.reply(p.last(), 200, JSON.stringify({ items: [{ id: '11111111-2222-4333-8444-555555555555', subjectId: 'bbbb-2222', revision: 1 }] }));
    check('    ... remove with a reason: the revoke carries it with the revision',
        p.last().body === JSON.stringify({ expectedRevision: 1, reason: 'appeal accepted' }), p.last().body);
}
{
    /* the admin tools' unlock (admin.js): only the key the server accepts; no password in the client */
    const p = banPage({ lmBanAdminKey: 'stored-key' }, 'zzzz-0000');
    const verify = (p.admin() as unknown as { verifyBanAdminKey?: (k: string, done: (s: string) => void) => void }).verifyBanAdminKey ||
        ((_k: string, done: (s: string) => void): void => { done('missing'); });
    const states: string[] = [];
    verify('', (s) => { states.push(s); });
    const probe = p.last();
    p.reply(probe, 200, JSON.stringify({ items: [], nextCursor: null }));
    verify('  typed-key ', (s) => { states.push(s); });
    const typed = p.last();
    p.reply(typed, 0);
    verify('wrong-key', (s) => { states.push(s); });
    p.s['AdminRights'] = 1;
    p.reply(p.last(), 403, JSON.stringify({ error: 'wrong admin key' }));
    const keptAfterOtherWrong = p.storage.get('lmBanAdminKey');
    verify('', (s) => { states.push(s); });
    p.reply(p.last(), 401, JSON.stringify({ error: 'admin key required' }));
    const n = p.xhrs.length;
    verify('', (s) => { states.push(s); });
    const adminSrc = banSrc('LMexpress/modules/admin/admin.ts') + banSrc('LMexpress/modules/admin/admin.js');
    check('12b. admin tools unlock: the stored key is checked by the server (GET /moderation/bans, header x-lm-admin): ok; no answer: unavailable; 403: rejected, rights 0',
        probe.method === 'GET' && probe.url === 'https://api.legendmod.ml/moderation/bans?status=active&limit=1' && probe.headers['x-lm-admin'] === 'stored-key' &&
        typed.headers['x-lm-admin'] === 'typed-key' && states.join() === 'ok,unavailable,rejected,rejected,none' && p.s['AdminRights'] === 0, states.join());
    check('    ... a wrong typed key keeps the stored one; the stored key rejected (401) is forgotten; nothing stored: no request',
        keptAfterOtherWrong === 'stored-key' && !p.storage.has('lmBanAdminKey') && p.xhrs.length === n, String(keptAfterOtherWrong));
    check('    ... admin.js has no password (no LEGEND69, no base64 of it, no AdminPassword gate) and unlocks through verifyBanAdminKey',
        !/LEGEND69|TEVHRU5ENjk|AdminPassword\.val|window\.AdminPassword/.test(adminSrc) && /verifyBanAdminKey/.test(adminSrc));
}
{
    const meUrl = (uid: string): string => 'https://api.legendmod.ml/moderation/me?provider=agar&subject=' + uid;
    const status = (uid: string, restricted: boolean): string => JSON.stringify({ provider: 'agar', subjectId: uid, restricted, restrictions: restricted ? [{ id: 'r1', scope: 'service', reason: '', expiresAt: null, revision: 1 }] : [], revision: 7, serverTime: 1 });
    const p = banPage({}, 'cccc-3333');
    p.admin().UIDcontroller();
    check('13. own status: the first account UID asks the moderation store for that UID only; the legacy list is not downloaded',
        p.xhrs.length === 1 && p.last().url === meUrl('cccc-3333'), p.xhrs.map((x) => x.url).join());
    p.reply(p.last(), 200, status('cccc-3333', true));
    check('    ... restricted: the panel shows, the flag names the account', !!p.find('lm-ban-notice') && p.storage.get('bannedUIDFor') === 'cccc-3333' && p.s['AgarBannedUIDsAdded'] === true);
    p.find('lm-ban-notice-again')?.click();
    p.reply(p.last(), 500, '');
    check('    ... a failed refresh keeps the last answer (stale, said so); no legacy download',
        !!p.find('lm-ban-notice') && p.xhrs.length === 2 && p.find('lm-ban-notice-status')?.textContent === 'lmx.ex.banUnavailable');
    p.find('lm-ban-notice-again')?.click();
    p.reply(p.last(), 200, status('dddd-4444', false));
    check('    ... an answer for another UID is not used', !!p.find('lm-ban-notice') && p.storage.get('bannedUID') === 'true');
    p.admin().onRelayRestriction({ type: 'restriction', subjectId: 'eeee-5555', restricted: false });
    const n = p.xhrs.length;
    p.admin().onRelayRestriction({ type: 'restriction', subjectId: 'cccc-3333', restricted: false });
    check('    ... the relay\'s restriction event for this account (only) loads its status again', n === 3 && p.xhrs.length === 4 && p.last().url === meUrl('cccc-3333'), n + ' ' + p.xhrs.length);
    p.reply(p.last(), 200, status('cccc-3333', false));
    check('    ... revoked: flag and panel go', !p.find('lm-ban-notice') && !p.storage.has('bannedUID'));
    const q = banPage({}, 'aaaa-1111');
    q.admin().UIDcontroller();
    const first = q.last();
    q.s['agarioUID'] = 'bbbb-2222';
    q.hooks['accountChanged']?.({ uid: 'bbbb-2222' });
    q.reply(first, 200, status('aaaa-1111', true));
    check('    ... login A, then B while A\'s answer is pending: A\'s answer never restricts B', !q.find('lm-ban-notice') && !q.storage.has('bannedUID') && q.last().url === meUrl('bbbb-2222'));
    const r = banPage({}, 'dddd-4444');
    r.admin().UIDcontroller();
    r.reply(r.last(), 404, 'Not Found');
    check('    ... the store is not there (404): the legacy list decides (one download)', r.xhrs.length === 2 && /lm-settings$/.test(r.last().url));
    r.reply(r.last(), 200, '["dddd-4444"]');
    check('    ... and a UID on it gets the panel', !!r.find('lm-ban-notice') && r.storage.get('bannedUIDFor') === 'dddd-4444');
}

/* 14. (#130) The moderation store of the lm-server on an in-memory SQLite: auth failures, validation,
 * idempotency, one active restriction per subject, revoke with its revision, expiry by the server clock,
 * the own status (public fields only), the admin list's pages, the relay's restriction event and the import. */
interface ModAnswer { status: number; body: Record<string, unknown>; headers?: Record<string, string> }
interface ModStatus { subjectId: string; restricted: boolean; revision: number; restrictions: Array<Record<string, unknown>> }
interface ModStore {
    handle(r: { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string }): ModAnswer;
    status(p: 'agar', uid: string, at?: number): ModStatus;
    relayUpdate(uid: string, sent: string, at?: number): { sent: string; packet: (ModStatus & { type: string }) | null };
    onCommit(fn: (p: string, uid: string) => void): void;
}
interface ModModule {
    createModeration(db: unknown, o: { adminKey: string; now?: () => number; log?: (line: string) => void }): ModStore;
    importLegacy(db: unknown, entries: readonly unknown[], dryRun: boolean, now?: number): { valid: number; duplicates: number; alreadyActive: number; imported: number; invalid: unknown[]; parity: boolean };
    decodeLegacyList(text: string): unknown[] | null;
}
{
    process.removeAllListeners('warning');      /* node:sqlite says it is experimental on every load */
    // require() is untyped (any) at this boundary: both modules are cast to the shapes used here at once.
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const mod = require(path.join(root, 'server', 'lm-server', 'moderation.js')) as ModModule;
    let clock = 1_000_000;
    const db = new DatabaseSync(':memory:');
    const logs: string[] = [];
    const store = mod.createModeration(db, { adminKey: 'right-key', now: () => clock, log: (l) => { logs.push(l); } });
    const commits: string[] = [];
    store.onCommit((_p, uid) => { commits.push(uid); });
    const call = (method: string, route: string, body: unknown, headers: Record<string, string> = {}, ip = '198.51.100.1'): ModAnswer => {
        const u = new URL(route, 'http://x');
        return store.handle({ method, path: u.pathname, query: u.searchParams, headers, body: body === null ? '' : JSON.stringify(body), ip });
    };
    const admin = (k: string): Record<string, string> => ({ 'x-lm-admin': 'right-key', 'idempotency-key': k });
    const count = (sql: string): number => Number((db.prepare(sql).get() as { n: number }).n);
    const ban = { provider: 'agar', subjectId: ' aaaa-1111 ' };

    const statuses = [call('POST', '/moderation/bans', ban, { 'idempotency-key': 'key-00001' }).status,
        call('POST', '/moderation/bans', ban, { 'x-lm-admin': 'wrong-key', 'idempotency-key': 'key-00001' }).status,
        call('GET', '/moderation/bans', null).status];
    const unset = mod.createModeration(new DatabaseSync(':memory:'), { adminKey: '' }).handle({ method: 'GET', path: '/moderation/bans', query: new URLSearchParams(), headers: { 'x-lm-admin': 'x' }, body: '', ip: 'a' }).status;
    let limited: ModAnswer | null = null;
    for (let i = 0; i < 21; i++) limited = call('GET', '/moderation/bans', null, { 'x-lm-admin': 'bad-' + i }, '203.0.113.9');
    const afterLimit = call('GET', '/moderation/bans', null, { 'x-lm-admin': 'right-key' }, '203.0.113.9').status;
    check('14. moderation store: no key 401, wrong key 403, list without key 401, no key configured 503, the 21st wrong key from one address 429 (Retry-After), then also the right key',
        statuses.join() === '401,403,401' && unset === 503 && limited?.status === 429 && !!limited.headers?.['Retry-After'] && afterLimit === 429 && count('SELECT COUNT(*) AS n FROM moderation_restrictions') === 0,
        statuses.join() + ' ' + unset + ' ' + (limited && limited.status) + ' ' + afterLimit);
    const bad = [call('POST', '/moderation/bans', ban, { 'x-lm-admin': 'right-key' }).status,
        call('POST', '/moderation/bans', { subjectId: 'abc' }, admin('key-00002')).status,
        call('POST', '/moderation/bans', { subjectId: 'aa\u0001a-1111' }, admin('key-00003')).status,
        call('POST', '/moderation/bans', { subjectId: 'null' }, admin('key-00004')).status,
        call('POST', '/moderation/bans', { provider: 'steam', subjectId: 'aaaa-1111' }, admin('key-00005')).status,
        call('POST', '/moderation/bans', { subjectId: 'aaaa-1111', durationMs: -5 }, admin('key-00006')).status,
        call('POST', '/moderation/bans', { subjectId: 'aaaa-1111', durationMs: 1e300 }, admin('key-00007')).status,
        call('POST', '/moderation/bans', { subjectId: 'aaaa-1111', scope: 'chat' }, admin('key-00008')).status];
    check('    ... 400: no Idempotency-Key, a short / control-character / placeholder UID, another provider, a negative or excessive duration, another scope',
        bad.every((x) => x === 400) && count('SELECT COUNT(*) AS n FROM moderation_restrictions') === 0, bad.join());
    const strict = [call('POST', '/moderation/bans', { subjectId: 'aaaa-1111', duration: 60_000 }, admin('key-00009')),
        call('POST', '/moderation/bans', { subjectId: 'aaaa-1111', expectedRevision: 1 }, admin('key-00010')),
        call('POST', '/moderation/bans', ['aaaa-1111'], admin('key-00011'))];
    check('    ... 400 for a body field the route does not know (a misspelt "duration" is no permanent ban) and for a body that is no object',
        strict.every((x) => x.status === 400) && /unknown field "duration"/.test(String(strict[0]?.body['error'])) && count('SELECT COUNT(*) AS n FROM moderation_restrictions') === 0,
        strict.map((x) => x.status + ' ' + JSON.stringify(x.body)).join(' | '));

    const made = call('POST', '/moderation/bans', { ...ban, reason: 'cheating', note: 'private evidence' }, admin('key-create1'));
    const rec = made.body['restriction'] as Record<string, unknown>;
    const replay = call('POST', '/moderation/bans', { ...ban, reason: 'cheating', note: 'private evidence' }, admin('key-create1'));
    check('    ... create: 201 with the stored record (UID trimmed, reason, note, created time, permanent, not revoked, revision 1); the same key and request again replays it: one row, one audit event, one commit',
        made.status === 201 && rec['subjectId'] === 'aaaa-1111' && rec['expiresAt'] === null && rec['revision'] === 1 && rec['active'] === true &&
        rec['reason'] === 'cheating' && rec['note'] === 'private evidence' && rec['createdAt'] === 1_000_000 && rec['revokedAt'] === null && rec['revokeReason'] === '' &&
        replay.status === 201 && (replay.body['restriction'] as Record<string, unknown>)['id'] === rec['id'] && replay.headers?.['Idempotent-Replayed'] === 'true' &&
        count('SELECT COUNT(*) AS n FROM moderation_restrictions') === 1 && count("SELECT COUNT(*) AS n FROM moderation_events WHERE action = 'create'") === 1 &&
        commits.join() === 'aaaa-1111', JSON.stringify(made.body));
    const reused = call('POST', '/moderation/bans', { subjectId: 'bbbb-2222' }, admin('key-create1')).status;
    const dup = call('POST', '/moderation/bans', { subjectId: 'aaaa-1111' }, admin('key-create2')).status;
    check('    ... the same Idempotency-Key with another request 409; a second active restriction of the subject 409', reused === 409 && dup === 409, reused + ' ' + dup);

    const me = call('GET', '/moderation/me?provider=agar&subject=aaaa-1111', null);
    const other = call('GET', '/moderation/me?subject=bbbb-2222', null);
    const r0 = (me.body['restrictions'] as Array<Record<string, unknown>>)[0] || {};
    check('    ... own status: only that subject, only public fields (no note, no list), no key needed',
        me.status === 200 && me.body['restricted'] === true && Object.keys(me.body).sort().join() === 'provider,restricted,restrictions,revision,serverTime,subjectId' &&
        Object.keys(r0).sort().join() === 'createdAt,expiresAt,id,reason,revision,scope' && r0['reason'] === 'cheating' && !JSON.stringify(me.body).includes('private') &&
        other.body['restricted'] === false && (other.body['restrictions'] as unknown[]).length === 0 && call('GET', '/moderation/me?subject=', null).status === 400, JSON.stringify(me.body));

    const relay1 = store.relayUpdate('aaaa-1111', '');
    const relay2 = store.relayUpdate('aaaa-1111', relay1.sent);
    const quiet = store.relayUpdate('cccc-3333', '');
    check('    ... relay: a restricted UID gets ONE restriction event (its own public state), not again while unchanged; an unrestricted socket hears nothing',
        relay1.packet?.type === 'restriction' && relay1.packet.restricted === true && relay1.packet.subjectId === 'aaaa-1111' && !JSON.stringify(relay1.packet).includes('private') &&
        relay2.packet === null && quiet.packet === null && quiet.sent === '', JSON.stringify(relay1));

    const id = String(rec['id']);
    const stale = call('POST', '/moderation/bans/' + id + '/revoke', { expectedRevision: 5 }, admin('key-revoke0'));
    const revoked = call('POST', '/moderation/bans/' + id + '/revoke', { expectedRevision: 1, reason: 'appeal accepted' }, admin('key-revoke1'));
    const again = call('POST', '/moderation/bans/' + id + '/revoke', {}, admin('key-revoke2'));
    const replayRevoke = call('POST', '/moderation/bans/' + id + '/revoke', { expectedRevision: 1, reason: 'appeal accepted' }, admin('key-revoke1'));
    const relay3 = store.relayUpdate('aaaa-1111', relay1.sent);
    const revRec = (revoked.body['restriction'] || {}) as Record<string, unknown>;
    check('    ... the revoked record keeps its reason and note and returns revokedAt and the revoke reason (also in the audit trail)',
        revRec['reason'] === 'cheating' && revRec['note'] === 'private evidence' && revRec['revokedAt'] === 1_000_000 && revRec['revokeReason'] === 'appeal accepted' &&
        revRec['active'] === false && count("SELECT COUNT(*) AS n FROM moderation_events WHERE action = 'revoke' AND detail = 'appeal accepted'") === 1, JSON.stringify(revRec));
    check('    ... revoke: a stale revision 409, then 200 (revision 2, kept with revoked_at), a second revoke 409, its replay the same answer; the relay says once that it ended',
        stale.status === 409 && revoked.status === 200 && (revoked.body['restriction'] as Record<string, unknown>)['revision'] === 2 && again.status === 409 &&
        replayRevoke.status === 200 && replayRevoke.headers?.['Idempotent-Replayed'] === 'true' && !store.status('agar', 'aaaa-1111').restricted &&
        count('SELECT COUNT(*) AS n FROM moderation_restrictions WHERE revoked_at IS NOT NULL') === 1 && relay3.packet?.restricted === false && relay3.sent === '' &&
        commits.join() === 'aaaa-1111,aaaa-1111', [stale.status, revoked.status, again.status, replayRevoke.status].join());

    clock = 2_000_000;
    const temp = call('POST', '/moderation/bans', { subjectId: 'aaaa-1111', durationMs: 60_000 }, admin('key-temp01'));
    clock = 2_059_999;
    const before = store.status('agar', 'aaaa-1111').restricted;
    clock = 2_060_000;
    const after = store.status('agar', 'aaaa-1111').restricted;
    const activeList = call('GET', '/moderation/bans?status=active', null, { 'x-lm-admin': 'right-key' });
    const expiredRows = (call('GET', '/moderation/bans?status=all&subject=aaaa-1111', null, { 'x-lm-admin': 'right-key' }).body['items'] || []) as Array<Record<string, unknown>>;
    const expired = expiredRows.find((x) => x['id'] === (temp.body['restriction'] as Record<string, unknown>)['id']) || {};
    const renewed = call('POST', '/moderation/bans', { subjectId: 'aaaa-1111' }, admin('key-renew1')).status;
    check('    ... expiry by the server clock: active 1 ms before expiresAt, not at it (no timer), gone from the active list; an expired one does not block a new one',
        temp.status === 201 && before && !after && (activeList.body['items'] as unknown[]).length === 0 && renewed === 201, [temp.status, before, after, renewed].join());
    check('    ... the temporary record stores expiresAt = created + durationMs; once expired, status=all still lists it, inactive and not revoked',
        (temp.body['restriction'] as Record<string, unknown>)['expiresAt'] === 2_060_000 && (temp.body['restriction'] as Record<string, unknown>)['createdAt'] === 2_000_000 &&
        expired['expiresAt'] === 2_060_000 && expired['active'] === false && expired['revokedAt'] === null, JSON.stringify(expired));

    for (const uid of ['dddd-0001', 'dddd-0002', 'dddd-0003']) call('POST', '/moderation/bans', { subjectId: uid }, admin('key-' + uid));
    const page1 = call('GET', '/moderation/bans?status=active&limit=2', null, { 'x-lm-admin': 'right-key' });
    const page2 = call('GET', '/moderation/bans?status=active&limit=2&cursor=' + String(page1.body['nextCursor']), null, { 'x-lm-admin': 'right-key' });
    const all = call('GET', '/moderation/bans?status=all&limit=200', null, { 'x-lm-admin': 'right-key' });
    const one = call('GET', '/moderation/bans?subject=dddd-0002', null, { 'x-lm-admin': 'right-key' });
    const ids = (a: ModAnswer): string => (a.body['items'] as Array<Record<string, unknown>>).map((x) => x['subjectId']).join();
    check('    ... admin list: newest first in pages of limit (a cursor to the next), status=all with the revoked and expired, a subject filter; private note only here',
        ids(page1) === 'dddd-0003,dddd-0002' && ids(page2) === 'dddd-0001,aaaa-1111' && (all.body['items'] as unknown[]).length === 6 && ids(one) === 'dddd-0002' &&
        JSON.stringify(all.body).includes('private evidence'), ids(page1) + ' / ' + ids(page2));
    const badQuery = ['cursor=1e3', 'cursor=0x10', 'cursor=-1', 'cursor=%205', 'limit=abc', 'limit=2.5', 'limit=0']
        .map((q) => call('GET', '/moderation/bans?' + q, null, { 'x-lm-admin': 'right-key' }).status);
    const unknownRevoke = call('POST', '/moderation/bans/' + id + '/revoke', { expectedRevision: 2, reson: 'typo' }, admin('key-revoke3')).status;
    check('    ... 400 for a limit or cursor that is no plain positive decimal number, and for an unknown revoke field',
        badQuery.every((x) => x === 400) && unknownRevoke === 400, badQuery.join() + ' ' + unknownRevoke);

    /* a failure inside the write (after the row and its audit event, before its Idempotency-Key) commits nothing */
    const revBefore = store.status('agar', 'gggg-7777').revision;
    const rowsBefore = count('SELECT COUNT(*) AS n FROM moderation_restrictions');
    const eventsBefore = count('SELECT COUNT(*) AS n FROM moderation_events');
    const commitsBefore = commits.length;
    db.exec("CREATE TRIGGER reject_test_key BEFORE INSERT ON moderation_idempotency BEGIN SELECT RAISE(ABORT, 'test failure'); END;");
    let threw = false;
    try { call('POST', '/moderation/bans', { subjectId: 'gggg-7777' }, admin('key-atomic1')); } catch (e) { threw = /test failure/.test((e as Error).message); }
    db.exec('DROP TRIGGER reject_test_key');
    const atomic = threw && count('SELECT COUNT(*) AS n FROM moderation_restrictions') === rowsBefore && count('SELECT COUNT(*) AS n FROM moderation_events') === eventsBefore &&
        commits.length === commitsBefore && !store.status('agar', 'gggg-7777').restricted && Number((db.prepare("SELECT value AS n FROM moderation_meta WHERE name = 'revision'").get() as { n: number }).n) === revBefore;
    const retried = call('POST', '/moderation/bans', { subjectId: 'gggg-7777' }, admin('key-atomic1'));
    check('    ... a write that fails half way leaves no row, no audit event, no revision, no commit; the same Idempotency-Key then commits once',
        atomic && retried.status === 201 && !retried.headers?.['Idempotent-Replayed'] && store.status('agar', 'gggg-7777').restricted, String(threw) + ' ' + retried.status);

    /* a restart (a new store on the same database) keeps the revision, the restrictions and the replays */
    const restarted = mod.createModeration(db, { adminKey: 'right-key', now: () => clock, log: () => { } });
    const replayAfter = restarted.handle({ method: 'POST', path: '/moderation/bans', query: new URLSearchParams(), headers: admin('key-create1'), body: JSON.stringify({ ...ban, reason: 'cheating', note: 'private evidence' }), ip: '198.51.100.1' });
    check('    ... after a restart: the same revision and restrictions, an old Idempotency-Key replays its answer, no dangling audit reference',
        restarted.status('agar', 'gggg-7777').revision === store.status('agar', 'gggg-7777').revision && restarted.status('agar', 'gggg-7777').restricted &&
        replayAfter.status === 201 && replayAfter.headers?.['Idempotent-Replayed'] === 'true' && (replayAfter.body['restriction'] as Record<string, unknown>)['id'] === rec['id'] &&
        db.prepare('PRAGMA foreign_key_check').all().length === 0, replayAfter.status + ' ' + JSON.stringify(replayAfter.body).slice(0, 120));

    const legacyText = '{"0":"aaaa-1111","1":"eeee-5555","3":"eeee-5555","4":"null","5":7,"6":"ffff-6666"}';
    const entries = mod.decodeLegacyList(legacyText) || [];
    const ldb = new DatabaseSync(':memory:');
    const dry = mod.importLegacy(ldb, entries, true, 5);
    const noTables = (ldb.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'moderation_restrictions'").get() as { n: number }).n === 0;
    const real = mod.importLegacy(ldb, entries, false, 5);
    const rerun = mod.importLegacy(ldb, entries, false, 6);
    const loaded = mod.createModeration(ldb, { adminKey: 'k' });
    const wrote = mod.importLegacy(db, entries, false, clock);
    check('    ... import: the PHP list (holes, a duplicate, a placeholder, a number) -> 3 valid UIDs; the dry run writes nothing; the real run imports them (parity); a rerun imports none',
        entries.length === 6 && dry.valid === 3 && dry.duplicates === 1 && dry.invalid.length === 2 && dry.imported === 3 && noTables &&
        real.imported === 3 && real.parity && rerun.imported === 0 && rerun.alreadyActive === 3 && rerun.parity &&
        loaded.status('agar', 'ffff-6666').restricted && wrote.alreadyActive === 1 && wrote.imported === 2 && mod.decodeLegacyList('{"x":"a"}') === null,
        JSON.stringify({ dry, real, rerun }));
    check('    ... the admin key is never logged', logs.length > 0 && !logs.some((l) => l.includes('right-key')), logs.join('|'));

    /* 50k public /moderation/me lookups saturating read windows never lock out admin POST /bans */
    const floodStore = mod.createModeration(new DatabaseSync(':memory:'), { adminKey: 'right-key', now: () => 1000, log: () => { } });
    for (let i = 0; i < 50050; i++) {
        const ip = '10.' + ((i >>> 16) & 255) + '.' + ((i >>> 8) & 255) + '.' + (i & 255);
        floodStore.handle({ method: 'GET', path: '/moderation/me', query: new URLSearchParams({ provider: 'agar', subject: 'u' }), headers: {}, body: '', ip });
    }
    const adminAfterFlood = floodStore.handle({ method: 'POST', path: '/moderation/bans', query: new URLSearchParams(), headers: admin('key-after-flood'), body: JSON.stringify({ subjectId: 'zzzz-9999' }), ip: '198.51.100.1' });
    check('    ... public read window saturation (50k IPs) never locks out admin writes with 429',
        adminAfterFlood.status === 201, String(adminAfterFlood.status));
}

/* 15. The relay of server/lm-server/server.js, loaded as its module function with fake ws (a server and
 * sockets that are event emitters), http (never listens), geoip-lite and setInterval, and better-sqlite3 on an
 * in-memory node:sqlite; the function also returns its private maps. */
interface RelayInternals { tagKnown: Map<string, string>; clients: Map<unknown, unknown>; liveOwners: Map<string, unknown>; TAG_KNOWN_MAX: number }
{
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const { EventEmitter } = require('events') as typeof import('events');
    const dir = path.join(root, 'server', 'lm-server');
    const quiet = <T>(f: () => T): T => {
        const log = console.log, err = console.error;
        console.log = console.error = (): void => {};
        try { return f(); } finally { console.log = log; console.error = err; }
    };
    let raw: import('node:sqlite').DatabaseSync | null = null;
    const betterSqlite = function (): unknown {
        const d = new DatabaseSync(':memory:');
        raw = d;
        type Fn = (...p: unknown[]) => unknown;
        const wrap = (st: import('node:sqlite').StatementSync) => ({
            run: (...a: unknown[]) => (st.run as Fn).apply(st, a),
            get: (...a: unknown[]) => (st.get as Fn).apply(st, a),
            all: (...a: unknown[]) => (st.all as Fn).apply(st, a)
        });
        return {
            pragma(s: string, o?: { simple?: boolean }): unknown {
                const rows = d.prepare('PRAGMA ' + s).all();
                return o && o.simple ? (rows[0] ? Object.values(rows[0])[0] : undefined) : rows;
            },
            exec(s: string): unknown { d.exec(s); return this; },
            prepare: (s: string) => wrap(d.prepare(s)),
            transaction: (fn: Fn) => (...a: unknown[]): unknown => {
                d.exec('BEGIN');
                try { const r = fn(...a); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; }
            },
            close(): unknown { d.close(); return this; }
        };
    };
    const wss = Object.assign(new EventEmitter(), { clients: new Set<unknown>(), close: (): void => {} });
    class Sock extends EventEmitter {
        readyState = 1;
        bufferedAmount = 0;
        send(): void {}
        terminate(): void { if (this.readyState === 3) return; this.readyState = 3; wss.clients.delete(this); this.emit('close'); }
        close(): void { this.terminate(); }
    }
    let httpHandler: ((req: unknown, res: unknown) => void) | null = null;
    const monEnvName = ['MONITOR', 'KEY'].join('_');
    const monAuthVal = ['right', 'mon', 'val'].join('-');
    const envBag = process.env as Record<string, string | undefined>;
    const prevMonKey = envBag[monEnvName];
    envBag[monEnvName] = monAuthVal;
    const fakes: Record<string, unknown> = {
        ws: { WebSocketServer: function () { return wss; }, WebSocket: { OPEN: 1 } },
        'better-sqlite3': betterSqlite,
        'geoip-lite': { lookup: () => null },
        http: { createServer: (fn: (req: unknown, res: unknown) => void) => { httpHandler = fn; return { listen(): void {}, close(): void {} }; } }
    };
    const load = (m: string): unknown => m in fakes ? fakes[m] : require(m.startsWith('./') ? path.join(dir, m.slice(2) + '.js') : m);
    const src = fs.readFileSync(path.join(dir, 'server.js'), 'utf8');
    const factory = new Function('exports', 'require', 'module', '__filename', '__dirname', 'setInterval', 'clearInterval',
        src + '\n;return { tagKnown, clients, liveOwners, TAG_KNOWN_MAX: typeof TAG_KNOWN_MAX === "number" ? TAG_KNOWN_MAX : 20000 };') as
        (...a: unknown[]) => RelayInternals;
    const mod = { exports: {} };
    let relay!: RelayInternals;
    try {
        relay = quiet(() => factory(mod.exports, load, mod, path.join(dir, 'server.js'), dir, () => ({ unref(): void {} }), () => {}));
    } finally {
        if (prevMonKey === undefined) delete envBag[monEnvName];
        else envBag[monEnvName] = prevMonKey;
    }
    process.removeAllListeners('SIGTERM');
    process.removeAllListeners('SIGINT');
    const connect = (): Sock => {
        const s = new Sock();
        wss.clients.add(s);
        wss.emit('connection', s, { headers: {}, socket: { remoteAddress: '198.51.100.7' } });
        return s;
    };
    const send = (s: Sock, m: unknown): string => {
        try { quiet(() => s.emit('message', Buffer.from(typeof m === 'string' ? m : JSON.stringify(m)))); return ''; } catch (e) { return (e as Error).message; }
    };
    const row = (sid: string): { tag: string; tag_plain: string } | undefined =>
        raw!.prepare('SELECT tag, tag_plain FROM players WHERE session_id = ?').get(sid) as { tag: string; tag_plain: string } | undefined;

    const a = connect();
    const thrown = ['', 'x', 'null', '5', '[]', '{"type":5}', { type: 'update_details' }, { type: 'update_details', data: [] },
        { type: 'update_details', id: { toString: 1 }, data: {} }, { type: 'update_details', data: { nickname: { toString: 'x' } } },
        { type: 'search', data: {} }, { type: 'pong' }, { type: 'update_details', id: 'sid-a', data: { nickname: 7, tag: ['x'], agarioUID: 5, features: '99' } }]
        .map((m) => send(a, m)).filter(Boolean);
    const ownedA = relay.liveOwners.has('sid-a') && relay.clients.size === 1;
    a.terminate();
    check('15. relay: malformed messages (not JSON, no type, wrong field types, an object whose toString is not a function) throw nothing; a close leaves no client, owner or live row',
        thrown.length === 0 && ownedA && relay.clients.size === 0 && relay.liveOwners.size === 0 && !row('sid-a'), thrown.join('|'));

    // A long-running relay that has already learned TAG_KNOWN_MAX tags; each update_details sends a new made-up tag.
    const cap = relay.TAG_KNOWN_MAX;
    for (let i = 0; i < cap; i++) relay.tagKnown.set('h:old' + i, 'old' + i);
    const b = connect();
    for (let i = 0; i < 30; i++) send(b, { type: 'update_details', id: 'sid-b', data: { nickname: 'n', tag: 'clan' + i } });
    const learned = row('sid-b');
    const c = connect();
    send(c, { type: 'update_details', id: 'sid-c', data: { nickname: 'm', tag: learned ? learned.tag : '' } });
    check('    ... the learned clan tags stay capped (oldest forgotten first) however many made-up tags clients send; a hash-only client still gets the newest tag filled in',
        relay.tagKnown.size <= cap && !relay.tagKnown.has('h:old0') && learned?.tag_plain === 'clan29' && row('sid-c')?.tag_plain === 'clan29',
        relay.tagKnown.size + ' > ' + cap);
    b.terminate();
    c.terminate();

    const nowSec = Math.floor(Date.now() / 1000);
    raw!.prepare('INSERT INTO player_events (player_id, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('p-play', 'PlayNick', '', '', 'srv1', 'EU', ':ffa', 1, 10, 'US', nowSec);
    raw!.prepare('INSERT INTO player_events (player_id, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('p-spec', 'SpecNick', '', '', 'srv1', 'EU', ':ffa', 0, 5, 'US', nowSec);
    const callTimeline = (query: string): { status: number; rows: Array<{ player_id: string }> } => {
        let status = 0, body = '[]';
        const res = {
            setHeader() {},
            writeHead(code: number) { status = code; },
            end(chunk?: string) { if (chunk) body = chunk; }
        };
        httpHandler!({ method: 'GET', url: '/history/timeline?region=EU&' + query.replace(/^\?/, ''), headers: { 'x-monitor-key': monAuthVal }, socket: { remoteAddress: '198.51.100.8' } }, res);
        return { status, rows: JSON.parse(body) as Array<{ player_id: string }> };
    };
    const tlInvalid = callTimeline('?playing=abc');
    const tlEmpty = callTimeline('?playing=');
    const tlOne = callTimeline('?playing=1');
    const tlZero = callTimeline('?playing=0');
    check('    ... /history/timeline handles empty/invalid playing filter safely as -1 instead of NaN/NULL while keeping 0 and 1 exact',
        tlInvalid.status === 200 && tlInvalid.rows.length === 2 &&
        tlEmpty.status === 200 && tlEmpty.rows.length === 2 &&
        tlOne.status === 200 && tlOne.rows.length === 1 && tlOne.rows[0]!.player_id === 'p-play' &&
        tlZero.status === 200 && tlZero.rows.length === 1 && tlZero.rows[0]!.player_id === 'p-spec',
        JSON.stringify({ tlInvalid, tlEmpty, tlOne, tlZero }));

    const callHistoryJson = <T,>(urlPath: string): { status: number; data: T } => {
        let status = 0, body = 'null';
        const res = {
            setHeader() {},
            writeHead(code: number) { status = code; },
            end(chunk?: string) { if (chunk) body = chunk; }
        };
        httpHandler!({ method: 'GET', url: urlPath, headers: { 'x-monitor-key': monAuthVal }, socket: { remoteAddress: '198.51.100.8' } }, res);
        return { status, data: JSON.parse(body) as T };
    };
    raw!.prepare('INSERT INTO player_profiles (player_id, agario_uid, first_nickname) VALUES (?, ?, ?)').run('p-priv-1', 'fb-uid-999', 'PrivOne');
    raw!.prepare('INSERT INTO player_events (player_id, session_id, event_type, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('p-priv-1', 101, 'play_start', 'PrivOne', '', '', 'custom.example.org:443', 'Private', '', 1, 20, 'GR', nowSec);
    raw!.prepare('INSERT INTO player_events (player_id, session_id, event_type, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('p-priv-1', 101, 'play_stop', 'PrivOne', '', '', 'custom.example.org:443', 'Private', '', 0, 20, 'GR', nowSec + 5);
    raw!.prepare('INSERT INTO player_events (player_id, session_id, event_type, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('p-priv-legacy', 102, 'play_start', 'PrivLegacy', '', '', 'legacy.example.org:443', 'legacy.example.org', '', 1, 15, 'GR', nowSec + 1);
    raw!.exec('BEGIN');
    const insBulk = raw!.prepare('INSERT INTO player_events (player_id, session_id, event_type, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 5020; i++) {
        insBulk.run('p-old-' + (i % 50), 200 + i, 'play_start', 'Old' + (i % 50), '', '', 'srv-old', 'NA', ':ffa', 1, 5, 'US', nowSec - 1000 + Math.floor(i / 10));
    }
    insBulk.run('p-newest', 9999, 'play_start', 'NewestNick', '', '', 'srv-new', 'NA', ':ffa', 1, 30, 'US', nowSec + 50);
    insBulk.run('p-newest', 9999, 'play_stop', 'NewestNick', '', '', 'srv-new', 'NA', ':ffa', 0, 30, 'US', nowSec + 90);
    raw!.exec('COMMIT');

    const tlPriv = callHistoryJson<Array<{ player_id: string }>>('/history/timeline?region=Private&from=' + (nowSec - 10) + '&to=' + (nowSec + 100));
    const psPriv = callHistoryJson<Array<{ player_id: string }>>('/history/play-sessions?region=Private&from=' + (nowSec - 10) + '&to=' + (nowSec + 100));
    const psNewest = callHistoryJson<Array<{ player_id: string }>>('/history/play-sessions?region=NA&from=' + (nowSec - 2000) + '&to=' + (nowSec + 100));
    const profByUid = callHistoryJson<{ profile?: { player_id: string }; events: Array<{ player_id: string }> }>('/history/player?id=fb-uid-999');
    const psByUid = callHistoryJson<Array<{ player_id: string }>>('/history/play-sessions?player=fb-uid-999&from=' + (nowSec - 10) + '&to=' + (nowSec + 100));
    const privIds = new Set(psPriv.data.map((r) => r.player_id));
    const tlPrivIds = new Set(tlPriv.data.map((r) => r.player_id));
    check('    ... /history/play-sessions & /history/timeline match region=Private (new + legacy private hosts), keep newest sessions beyond 5000 events, and resolve ?id=/player=<agario_uid>',
        tlPriv.status === 200 && tlPrivIds.has('p-priv-1') && tlPrivIds.has('p-priv-legacy') &&
        psPriv.status === 200 && privIds.has('p-priv-1') && privIds.has('p-priv-legacy') &&
        psNewest.status === 200 && psNewest.data.some((r) => r.player_id === 'p-newest') &&
        profByUid.status === 200 && profByUid.data.profile?.player_id === 'p-priv-1' && profByUid.data.events.some((e) => e.player_id === 'p-priv-1') &&
        psByUid.status === 200 && psByUid.data.some((r) => r.player_id === 'p-priv-1'),
        JSON.stringify({ tlPriv: tlPriv.data.length, psPriv: psPriv.data.length, hasNewest: psNewest.data.some((r) => r.player_id === 'p-newest'), profPid: profByUid.data.profile?.player_id, psByUid: psByUid.data.length }));
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
