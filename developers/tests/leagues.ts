/* Weekly Leagues (LMexpress/modules/leagues/): the My League banner shows the weekly tier of the
 * player's My League row (leagueName), not the tier of his current level, and takes that tier's
 * colour; a logout / domain reset forgets the old account's "Resets in" time.
 * leagues-core.js and leagues-modal.js run in a vm with a stub DOM and a stub "Leagues - Tiers"
 * config; _clearAccountDomainRuntime is cut from agar-auth.js and run with stubs.
 * node developers/tests/leagues.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import i18n = require('./lib/i18n-env');

const root = path.join(__dirname, '..', '..');
const modDir = path.join(root, 'LMexpress', 'modules');
const dir = path.join(modDir, 'leagues');
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' (' + info + ')')); if (!c) fail++; };

/* ---- stub "Leagues - Tiers" / "Visual - Leagues" (the shapes of config-economy.js / config-evaluators.js) ---- */
const tiers = ([['country', 1, 150], ['Fly', 1, 9], ['Wasp', 10, 19], ['Bat', 20, 29], ['Fox', 30, 39]] as const)
    .map(([leagueName, levelFrom, levelTo]) => ({ leagueName, levelFrom, levelTo }));
const colours: Record<string, [number, number, number]> = { fly: [1, 2, 3], wasp: [202, 143, 1], bat: [4, 5, 6], fox: [230, 90, 20] };
const area = { innerHTML: '' };
const el = () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, remove() {} });
const listeners = new Map<string, Array<(e: Record<string, unknown>) => void>>();

interface LeaguesCtx {
    console: { log(): void; warn(): void; error(): void };
    location: { hostname: string };
    document: {
        head: ReturnType<typeof el>;
        body: ReturnType<typeof el>;
        documentElement: ReturnType<typeof el>;
        createElement: typeof el;
        getElementById: (id: string) => unknown;
        querySelector: () => null;
        querySelectorAll: () => unknown[];
        addEventListener: (name: string, fn: (e: Record<string, unknown>) => void) => void;
    };
    getAgarConfigIndex: () => { leagueTiers: typeof tiers };
    getAgarLeagueTierFromLevel: (level: number) => { id: string; configName: string; name: string; levelFrom: number; levelTo: number } | null;
    getAgarVisualLeague: (name: string) => unknown;
    window?: LeaguesCtx;
    _leagueCurrentUserIdentity?: { leagueName: string } | null;
    application?: { user: { userId: string; level: number; country: string } };
    renderLeaguesContent?: (t: number, d: unknown) => void;
    _resolveOfficialLeaguePrizeData?: (t: number, d: unknown) => { ok: boolean; reason: string; api: unknown; user: unknown; userTier: string; league: string; total: number; prizes: unknown };
    _getLeagueEntryIdentityId?: (entry: unknown) => string;
    agarApp?: unknown;
    MC?: unknown;
    LM?: { leagues: { getLeagueTierFromName(n: string): { name: string } | null } };
    setTimeout?: (fn: () => void, delay: number) => number;
    clearTimeout?: (id: number) => void;
    clearInterval?: (id: number) => void;
    requestLeaguesInfo?: (type: number) => boolean;
    legendmod?: { socket: Record<string, unknown>; _connectSeq: number };
    agarioUID?: string;
    _lmLastLeaguesRequestAt?: number;
    _lmSendLeaguesRequest?: (type: number) => number;
    _leaguesTimeoutTimer?: number | null;
    _lastWeekTimeoutTimer?: number | null;
    _lmLeaguesResetTimer?: number | null;
    _leaguesModalToken?: number;
    _lastWeekModalToken?: number;
    _lmLeaguesPending?: Record<string, unknown>;
    _leaguesRequestState?: string;
}

const ctx: LeaguesCtx = {
    console: { log() { }, warn() { }, error() { } },
    location: { hostname: 'jimboy3100.github.io' },
    document: { head: el(), body: el(), documentElement: el(), createElement: el, getElementById: (id) => (id === 'lm-leagues-content-area' ? area : null), querySelector: () => null, querySelectorAll: () => [], addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name)!.push(fn); } },
    getAgarConfigIndex: () => ({ leagueTiers: tiers }),
    getAgarLeagueTierFromLevel(level) {
        const row = tiers.find((r) => r.leagueName !== 'country' && level >= r.levelFrom && level <= r.levelTo);
        return row ? { id: row.leagueName.toLowerCase(), configName: row.leagueName, name: row.leagueName + ' League', levelFrom: row.levelFrom, levelTo: row.levelTo } : null;
    },
    getAgarVisualLeague(name) {
        const c = colours[String(name).toLowerCase()];
        return c ? { localeTag: '', icon: null, isTiered: true, raw: null, outlineColor: { valid: true, css: 'rgb(' + c + ')', r: c[0], g: c[1], b: c[2] } } : null;
    }
};
ctx.window = ctx;
vm.createContext(ctx);
i18n(ctx);
for (const f of ['utils/_namespace.js', 'utils/html-escape.js', 'i18n/i18n-bridge.js', 'theme/modal-chrome.js']) {
    vm.runInContext(fs.readFileSync(path.join(modDir, f), 'utf8'), ctx, { filename: f });
}
for (const f of ['leagues-core.js', 'leagues-modal.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });

/** the banner of My League for a response whose own row has this leagueName (level 15: Wasp by level) */
function banner(leagueName: string) {
    ctx._leagueCurrentUserIdentity = null;
    ctx.application = { user: { userId: 'google$u-me', level: 15, country: 'gr' } };
    ctx.renderLeaguesContent!(1, { leagueRequestType: 1, league: [
        { userId: 'u-other', displayName: 'Other', leagueName, rank: 1, trophies: 90, level: 33 },
        { userId: 'u-me', displayName: 'Me', leagueName, rank: 2, trophies: 50, level: 15 }], country: [], world: [], friends: [] });
    const title = /font-size: 18px; font-weight: 800;[^>]*>([^<]*)</.exec(area.innerHTML);
    const bg = /<div style="background: ([^;]*);/.exec(area.innerHTML);
    return { title: title ? title[1].trim() : '', gradient: bg ? bg[1] : '' };
}
const tierLeague = (name: string) => i18n.t('lmx.ui.tierLeague', [name]);

check('LG-1: the official prize API is not loaded on LM pages (the resolver stops at api-unavailable)',
    ctx._resolveOfficialLeaguePrizeData!(1, { leagueRequestType: 1, league: [] }).reason === 'api-unavailable');
let b = banner('Fox');
check('LG-1: banner title is the weekly tier of his My League row (Fox), not his level tier (Wasp)', b.title === tierLeague('Fox'), b.title);
check('LG-1: banner colour follows the weekly tier', b.gradient.indexOf('rgb(230,90,20)') !== -1, b.gradient);
check('LG-1: the identity keeps the weekly leagueName', !!ctx._leagueCurrentUserIdentity && ctx._leagueCurrentUserIdentity.leagueName === 'Fox');
b = banner('fox_league');
check('LG-1: an official style name (fox_league) shows "Fox League" with the Fox colour',
    b.title === tierLeague('Fox') && b.gradient.indexOf('rgb(230,90,20)') !== -1, JSON.stringify(b));
b = banner('');
check('LG-1: without a weekly leagueName the level tier stays (Wasp, its colour)',
    b.title === 'Wasp League' && b.gradient.indexOf('rgb(202,143,1)') !== -1, JSON.stringify(b));
const byName = ctx.LM!.leagues.getLeagueTierFromName;
check('LG-1: getLeagueTierFromName reads the configured tier (any case, _league suffix), null for unknown',
    typeof byName === 'function' && byName('FOX League')!.name === 'Fox League' && byName('bat_league')!.name === 'Bat League' &&
    byName('kraken') === null && byName('') === null);

/* ---- LG-3: an account / domain reset forgets the old "Resets in" time ---- */
{
    const src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('    window._clearAccountDomainRuntime = function (previousDomain) {');
    const e = src.indexOf('\n    /* A real login session', a);
    if (a < 0 || e < 0) throw new Error('code not found: _clearAccountDomainRuntime');
    const stub = (): unknown => new Proxy(function () { }, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : stub()), apply: () => stub(), set: () => true });
    const user = { friendList: [{ userId: 'old-fixture' }], unapprovedSkins: ['old-skin'] };
    const game = { user, _lmAccountResponseEpoch: 4 };
    const requestRecords = [{ type: 1 }];
    const w = new Proxy({ _lmLeaguesResetAt: Date.now() + 3600e3, _leagueCurrentUserIdentity: { leagueName: 'Fox' },
        legendmod: game, application: { user }, _lmPendingLeagueRequests: requestRecords,
        lastLeaguesPassUpdate: {}, _lmUserGifts: {} } as Record<string, unknown>,
        { get: (t, k: string) => (k in t ? t[k] : stub()), set: (t, k: string, v) => { t[k] = v; return true; } });
    let ran = true;
    try {
        (new Function('window', 'document', 'localStorage', '$', 'console', 'setTimeout', src.slice(a, e)) as
            (w: unknown, d: unknown, ls: unknown, jq: unknown, c: unknown, st: () => number) => void)(w, stub(), stub(), stub(), ctx.console, () => 0);
        (w._clearAccountDomainRuntime as (why: string) => void)('logout');
    } catch (err) { ran = false; console.log('     ' + (err as Error).message); }
    check('LG-3: logout / domain reset clears the leagues "Resets in" time with the leagues caches',
        ran && w._lmLeaguesResetAt === 0 && w._leagueCurrentUserIdentity === null, String(w._lmLeaguesResetAt));
    check('account reset: clears in-flight records and advances account epoch',
        ran && requestRecords.length === 0 && game._lmAccountResponseEpoch === 5);
    check('account reset: clears league pass, gifts, user friends and unapproved skins',
        ran && w.lastLeaguesPassUpdate === null && w._lmUserGifts === null &&
        user.friendList.length === 0 && user.unapprovedSkins.length === 0);
}

/* Deferred provider cleanup belongs to the identity that was reset. */
{
    const src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('        var resetMaster = window.master;');
    const b = src.indexOf('        /* The previous account', a);
    if (a < 0 || b < 0) throw new Error('provider cleanup source not found');
    const run = new Function('window', 'setTimeout', src.slice(a, b)) as (w: unknown, arm: (fn: () => void) => void) => void;
    const make = () => ({
        master: { authGeneration: 3, context: 'facebook' as string | null, accessToken: 'fixture-a' as string | null, token: 'fixture-token' as string | null },
        facebookUser: { id: 'old-fixture' } as { id: string } | null, fbLoggedIn: true, loggedIn: false, _lwAuth: { attemptId: 2 }
    });
    let w = make(), callback!: () => void;
    const arm = (fn: () => void) => { callback = fn; };
    run(w, arm); callback();
    check('provider cleanup: unchanged old identity is cleared',
        w.master.context === null && w.master.accessToken === null && w.master.token === null && w.facebookUser === null && w.fbLoggedIn === false);
    w = make(); run(w, arm);
    w.master.authGeneration++; w.master.context = ''; w.master.accessToken = null; w.facebookUser = null;
    callback();
    check('provider cleanup: ordinary synchronous master logout remains compatible',
        w.master.context === null && w.master.accessToken === null && w.master.token === null && w.fbLoggedIn === false);
    w = make(); run(w, arm);
    w.master.authGeneration++; w.master.context = 'google'; w.master.accessToken = 'fixture-b';
    callback();
    check('provider cleanup: newer master login retains its identity and token',
        w.master.context === 'google' && w.master.accessToken === 'fixture-b');
    w = make(); run(w, arm); w._lwAuth.attemptId++; callback();
    check('provider cleanup: newer website auth attempt invalidates old cleanup', w.master.accessToken === 'fixture-a');
    w = make(); run(w, arm);
    w.master = { context: 'google', accessToken: 'replacement-fixture' } as typeof w.master;
    callback();
    check('provider cleanup: replacement master object is untouched', w.master.accessToken === 'replacement-fixture');
}

/* In-flight league records and deferred refreshes share the actual account guard. */
{
    const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
    /* _lmAccountResponseContext (proto-account.js), _lmRefreshPurchaseUi and _lmShopHookLater (proto-economy.js),
     * ARCH-A5; the shop refreshes on the hooks they emit (DEP-D3b), through the real _lmHooks of lib-guard.js */
    const acc = read('LMexpress/engine/core/world/proto-account.js'), eco = read('LMexpress/engine/core/world/proto-economy.js');
    const accA = acc.indexOf('        _lmAccountResponseContext() {'), accB = acc.indexOf('\n        }', accA);
    const ecoA = eco.indexOf('        _lmRefreshPurchaseUi(withSkins, withDeals) {'), ecoB = eco.indexOf('\n        }', ecoA);
    const hlA = eco.indexOf('        _lmShopHookLater(name, delay) {'), hlB = eco.indexOf('\n        }', hlA);
    const pd = accA < 0 || accB < 0 || ecoA < 0 || ecoB < 0 || hlA < 0 || hlB < 0 ? '' :
        acc.slice(accA, accB + 10) + ',\n' + eco.slice(ecoA, ecoB + 10) + ',\n' + eco.slice(hlA, hlB + 10);
    const a = pd ? 0 : -1, b = pd.length;
    const guard = read('LMexpress/engine/core/boot/lib-guard.js');
    const hooksA = guard.indexOf('/* _lmHooks:'), hooksB = guard.indexOf('/* lmStateCell:', hooksA);
    if (hooksA < 0 || hooksB < 0) throw new Error('lib-guard.js: the _lmHooks block not found');
    const actions = read('LMexpress/engine/core/world/native-proto.js');
    const c = actions.indexOf('window._lmPendingLeagueRequests = [];');
    const d = actions.indexOf('\n};', c) + 3;
    if (a < 0 || b < a || c < 0 || d < c) throw new Error('account response helpers not found');
    interface GuardCtx {
        master: { authGeneration: number };
        _lwAuth: { attemptId: number };
        Date: DateConstructor;
        console: { warn(...a: unknown[]): void };
        window?: GuardCtx;
        setTimeout?: (fn: () => void, delay: number) => number;
        skinCalls?: number;
        dealCalls?: number;
        shopOrder?: string;
        legendmod?: {
            socket: Record<string, unknown>;
            _connectSeq: number;
            _lmAccountResponseEpoch: number;
            _lmRefreshPurchaseUi(a: boolean, b?: boolean): void;
            _lmShopHookLater(name: string, delay: number): void;
        } | undefined;
        _lmTakePendingLeagueRequest?: (a?: number, b?: number) => number;
        _lmPendingLeagueRequests?: Array<{ at: number }>;
    }
    const warns: string[] = [];
    const w: GuardCtx = { master: { authGeneration: 1 }, _lwAuth: { attemptId: 1 }, Date, console: { warn: (...m: unknown[]) => { warns.push(m.map(String).join(' ')); } } };
    w.window = w;
    let next = 0;
    const timers = new Map<number, { fn: () => void; delay: number }>();
    w.setTimeout = (fn, delay) => { timers.set(++next, { fn, delay }); return next; };
    vm.createContext(w);
    vm.runInContext(guard.slice(hooksA, hooksB), w);
    w.legendmod = vm.runInContext('({' + pd.slice(a, b).trim().replace(/,$/, '') + '})', w) as GuardCtx['legendmod'];
    Object.assign(w.legendmod!, { socket: {}, _connectSeq: 1, _lmAccountResponseEpoch: 0 });
    vm.runInContext(actions.slice(c, d), w);
    const take = w._lmTakePendingLeagueRequest!, lm = w.legendmod!;
    take(0, 1); take(0, 2);
    check('in-flight league queue: explicit type consumes matching record, FIFO preserves other week', take(2) === 2 && take() === 1 && take() === 0);
    take(0, 1); lm.socket = {}; take(0, 2);
    check('in-flight league queue: obsolete socket record discarded, new record retained', take() === 2 && take() === 0);
    take(0, 1); w.master.authGeneration++; take(0, 2);
    check('in-flight league queue: master authentication generation invalidates old record', take() === 2 && take() === 0);
    take(0, 1); lm._lmAccountResponseEpoch++;
    check('in-flight league queue: account reset epoch invalidates untyped reply attribution', take() === 0);
    take(0, 1); w._lmPendingLeagueRequests![0].at -= 31000;
    check('in-flight league queue: existing 30-second expiration retained', take() === 0);
    lm._lmRefreshPurchaseUi(true); lm._lmShopHookLater('shopSkinsChanged', 750);
    check('purchase refresh: no timer while the shop does not listen to its hooks', timers.size === 0);
    /* the subscriptions of modules/shop/skin-equip.js and shop-deals-grid.js; browser globals cross the VM
     * boundary as the context's own global proxy */
    vm.runInContext('window._lmHooks.on("shopSkinsChanged", function(){ window.skinCalls = (window.skinCalls || 0) + 1; window.shopOrder = (window.shopOrder || "") + "s"; });' +
        'window._lmHooks.on("shopDealsChanged", function(){ window.dealCalls = (window.dealCalls || 0) + 1; window.shopOrder = (window.shopOrder || "") + "d"; });', w);
    lm._lmRefreshPurchaseUi(true);
    check('purchase refresh: one timer preserves existing 500ms delay', timers.size === 1 && timers.get(next)!.delay === 500);
    timers.get(next)!.fn(); timers.clear();
    check('purchase refresh: shopSkinsChanged, then shopDealsChanged', w.skinCalls === 1 && w.dealCalls === 1 && w.shopOrder === 'sd');
    lm._lmRefreshPurchaseUi(false); lm._lmAccountResponseEpoch++; timers.get(next)!.fn(); timers.clear();
    check('purchase refresh: account reset rejects obsolete callback', w.skinCalls === 1 && w.dealCalls === 1);
    lm._lmRefreshPurchaseUi(true, false); timers.get(next)!.fn(); timers.clear();
    check('purchase refresh: skin-only mode does not refresh deals', w.skinCalls === 2 && w.dealCalls === 1);
    lm._lmRefreshPurchaseUi(true); w._lwAuth.attemptId++; timers.get(next)!.fn(); timers.clear();
    check('purchase refresh: provider attempt invalidates both callbacks', w.skinCalls === 2 && w.dealCalls === 1);
    lm._lmRefreshPurchaseUi(true); lm._connectSeq++; timers.get(next)!.fn(); timers.clear();
    check('purchase refresh: connection generation invalidates both callbacks', w.skinCalls === 2 && w.dealCalls === 1);
    vm.runInContext('window._lmHooks.on("shopSkinsChanged", function(){ throw new Error("fixture"); });', w);
    lm._lmRefreshPurchaseUi(true); let threw = false;
    try { timers.get(next)!.fn(); } catch (_) { threw = true; }
    timers.clear();
    check('purchase refresh: a failing skin listener does not suppress the deals refresh (warned, not thrown)',
        !threw && w.skinCalls === 3 && w.dealCalls === 2 && warns.length === 1 && warns[0].indexOf('shopSkinsChanged') >= 0);
    lm._lmShopHookLater('shopSkinsChanged', 750);
    const later = [...timers.values()];
    check('shop hook later: one timer of the given delay (skin create 151: 750 ms)', later.length === 1 && later[0].delay === 750);
    later.forEach(t => t.fn()); timers.clear();
    check('shop hook later: emits that hook only', w.skinCalls === 4 && w.dealCalls === 2);
}

/* A queued request belongs to the account and connection which created it. */
{
    let next = 0;
    const pending = new Map<number, number>(), callbacks = new Map<number, () => void>(), sent: number[] = [];
    const elements = new Map<string, { remove(): void }>();
    const modal = (id: string) => ({ remove() { elements.delete(id); } });
    const open = (id: string) => elements.set(id, modal(id));
    ctx.document.getElementById = id => elements.get(id) || null;
    ctx.setTimeout = (fn, delay) => { const id = ++next; callbacks.set(id, fn); pending.set(id, delay); return id; };
    ctx.clearTimeout = id => pending.delete(id);
    ctx.clearInterval = ctx.clearTimeout;
    const fire = (id: number) => { pending.delete(id); callbacks.get(id)!(); };
    ctx.requestLeaguesInfo = type => { sent.push(type); return true; };
    ctx.legendmod = { socket: {}, _connectSeq: 1 };
    ctx.agarioUID = 'account-a';
    const current = 'lm-leagues-modal', last = 'lm-lastweek-modal';
    open(current); open(last);
    ctx._lmLastLeaguesRequestAt = Date.now();
    const wait = ctx._lmSendLeaguesRequest!(1), first = next;
    check('league queue: same-context reopening reuses a single scheduled send',
        wait > 0 && ctx._lmSendLeaguesRequest!(1) > 0 && next === first && pending.size === 1);
    ctx.legendmod._connectSeq++;
    ctx._lmSendLeaguesRequest!(1);
    const second = next;
    fire(first);
    check('league queue: new generation replaces obsolete request, old callback cannot clear it',
        second !== first && pending.has(second) && sent.length === 0 && !pending.has(first));
    fire(second);
    check('league queue: current request sends exactly once', sent.join(',') === '1');
    ctx._lmSendLeaguesRequest!(2);
    const closed = next;
    elements.delete(last); fire(closed);
    check('league queue: closing last-week modal cancels its eventual send', sent.join(',') === '1');
    open(last);
    ctx._lmSendLeaguesRequest!(2);
    const old = next;
    ctx.agarioUID = 'account-b'; fire(old);
    check('league queue: old UID cannot send into new account', sent.join(',') === '1');
    ctx._lmSendLeaguesRequest!(1);
    ctx._lmSendLeaguesRequest!(2);
    const ids = [...pending.keys()];
    ctx._leaguesTimeoutTimer = ctx.setTimeout(() => {}, 100);
    ctx._lastWeekTimeoutTimer = ctx.setTimeout(() => {}, 100);
    ctx._lmLeaguesResetTimer = ctx.setTimeout(() => {}, 100);
    ctx._leaguesModalToken = 7; ctx._lastWeekModalToken = 8;
    (listeners.get('accountDomainRuntimeReset') || []).forEach(fn => fn({}));
    check('league reset: closes both modals and cancels all owned timers',
        !elements.has(current) && !elements.has(last) && pending.size === 0 &&
        ctx._leaguesTimeoutTimer === null && ctx._lastWeekTimeoutTimer === null && ctx._lmLeaguesResetTimer === null);
    check('league reset: invalidates both modal tokens and queued request reservations',
        ctx._leaguesModalToken === 8 && ctx._lastWeekModalToken === 9 &&
        Object.keys(ctx._lmLeaguesPending!).length === 0 && ctx._leaguesRequestState === 'idle');
    ids.forEach(fire);
    check('league reset: already-delivered obsolete callbacks are inert', sent.join(',') === '1');
}
/* ---- LG-4: the official MiniclipAPI is an optional capability surface (#114 AF) ---- */
{
    const savedUid = ctx.agarioUID;
    const prizes = [{ price: 10, currency: 'dna' }];
    const calls: string[] = [];
    const sdk = (label: string, user: unknown, cache: unknown, reply: unknown) => {
        const api = {
            getUserInfo() { calls.push(label + ':user:' + (this === api)); return user; },
            getCachedDataLeague() { calls.push(label + ':cache:' + (this === api)); return cache; },
            getLeaguesPrizes(league: string, total: number) { calls.push(label + ':prizes:' + (this === api) + ':' + league + ':' + total); return reply; }
        };
        return api;
    };
    const resolve = (agarApp: unknown, mc: unknown, tab: number, rows: unknown[]) => {
        calls.length = 0; ctx.agarApp = agarApp; ctx.MC = mc;
        return ctx._resolveOfficialLeaguePrizeData!(tab, { leagueRequestType: tab, league: rows, country: [{ id: 'a' }, { id: 'b' }], world: [], friends: [] });
    };
    ctx.agarioUID = '42';
    const app = sdk('app', { id: '42' }, null, prizes), mc = sdk('MC', { id: '42' }, null, prizes);
    let r = resolve({ API: app }, mc, 1, [{ userId: '42', leagueName: 'Gold League' }]);
    check('LG-4: agarApp.API wins over MC, its methods keep their receiver', r.api === app && calls.every((c) => c.indexOf('app:') === 0 && c.indexOf(':true') > 0), calls.join());
    check('LG-4: the weekly tier comes from the own row and the exact prize array is kept', r.ok && r.userTier === 'Gold League' && r.prizes === prizes && r.total === 1, JSON.stringify(r));
    r = resolve(null, sdk('MC', 'legacy', { leagueName: 'Silver League' }, prizes), 1, []);
    check('LG-4: MC alone resolves; a non-object user reply and the cached row give the tier, total falls back to 100',
        r.ok && r.userTier === 'Silver League' && r.total === 100 && calls.join() === 'MC:user:true,MC:cache:true,MC:prizes:true:Silver League:100', calls.join());
    r = resolve({ API: { getUserInfo: () => ({ id: 'ignored' }) } }, mc, 2, []);
    check('LG-4: a partial agarApp.API without getLeaguesPrizes falls through to MC', r.api === mc && r.league === 'country' && r.total === 2 && r.prizes === prizes, JSON.stringify(r));
    for (const reply of [{}, null, 'x', []]) {
        r = resolve(null, sdk('MC', { userId: '42' }, null, reply), 3, []);
        check('LG-4: a malformed or empty prize reply (' + JSON.stringify(reply) + ') gives the empty result', !r.ok && r.reason === 'empty' && Array.isArray(r.prizes) && (r.prizes as unknown[]).length === 0, JSON.stringify(r));
    }
    r = resolve(null, { getUserInfo: () => null }, 1, []);
    check('LG-4: an MC without getLeaguesPrizes is not the prize API', r.reason === 'api-unavailable' && r.api === null);
    r = resolve(null, sdk('MC', null, null, prizes), 1, [{ id: 'other', isUser: true, leagueName: 'Wrong' }]);
    check('LG-4: no tier without the own row or a cached row', r.reason === 'tier-unavailable');
    check('LG-4: the entry identity reads userId / uid / id of any row, "" for none or a primitive',
        ctx._getLeagueEntryIdentityId!({ uid: 'U7' }) === ctx._getLeagueEntryIdentityId!({ userId: 'U7' }) && ctx._getLeagueEntryIdentityId!({ uid: 'U7' }) !== '' &&
        ctx._getLeagueEntryIdentityId!(null) === '' && ctx._getLeagueEntryIdentityId!('legacy') === '');
    delete ctx.agarApp; delete ctx.MC;
    if (savedUid === undefined) delete ctx.agarioUID; else ctx.agarioUID = savedUid;
}
console.log(fail ? fail + ' failed' : 'all ok');
process.exit(fail ? 1 : 0);
