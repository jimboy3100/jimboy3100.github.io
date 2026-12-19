/* Regression tests for shop entry points & validation hardening:
 *   1. LMexpress/modules/store/shop-hub.js openSpecialDeals(tab) preserves 'deals' when
 *      BeforeSpecialDeals is called before SpecialDeals loads (Coins / DNA tiles & openShop);
 *      once the shop is loaded, Coins / DNA / deals open it as it is (logged out too: no login
 *      gate), Skins always goes through BeforeSpecialDeals.
 *   2. LMexpress/engine/core/app/app-skin-upload.js .quick-custom-skin opens the loaded shop
 *      (SpecialDeals('upload')), else loads it through BeforeSpecialDeals('upload'), else the
 *      missing-uploader error toast.
 *   3. LMexpress/modules/shop/shop-payment.js fails closed when the config validator is missing
 *      and LMexpress/modules/shop/shop-buy-skin.js no longer carries the dead 0-arg bridge.
 *   ...
 *  14. LMexpress/modules/skins/skin-utils.js LM.skins.resolveSkinAssetUrl / parseCellColor are
 *      adapters onto LM.shop.resolveSkinAssetUrl and LM.utils.hexToRgb (DUP-01).
 *  16. LMexpress/engine/core/app/app-skin-jobs.js _lmSkinRedepth and app-skins.js
 *      _skinLoadQueue.dropQueued (the skin loader).
 *  17. LMexpress/modules/shop/shop-deals-grid.js builds the deal cards from an odd config (null rows,
 *      numbers for texts, a section that is not a list); an empty or negative price shows no $0.00.
 *  18. LMexpress/modules/leagues/leagues-views.js escapes a server avatar URL for its src attribute.
 * node developers/tests/shopentry.js */
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');
import differential = require('./lib/differential');
import sourceAst = require('./lib/source-ast');

const root = path.resolve(__dirname, '../..');
const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

let fail = 0;
function check(name: string, ok: boolean, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : ' -> ' + JSON.stringify(info)));
    if (!ok) fail++;
}

/* #253 A3-03: the public skinsAndDeals.js (run as built) appends one batch of shop modules at a time: a second
 * run while it loads appends nothing (it appended all 28 again) and keeps the auto-open; once every script has
 * settled (load or error) a later run appends what is still missing, and only that */
{
    type FakeScript = { src: string; async?: boolean; type?: string; onload?: (() => void) | null; onerror?: (() => void) | null };
    const appended: FakeScript[] = [];
    const sdCtx: Record<string, unknown> = {
        document: {
            head: { appendChild(s: FakeScript) { appended.push(s); return s; } },
            documentElement: {}, scripts: [], currentScript: { src: 'https://www.legendmod.ml/LMexpress/skinsAndDeals.js?v=1' },
            createElement: (): FakeScript => ({ src: '' }), getElementById: () => null, querySelector: () => null, body: null
        },
        Object
    };
    sdCtx['window'] = sdCtx;
    vm.createContext(sdCtx);
    /* #253 ROOT-A10-05: the batch goes through the one loader, the lm-loader bootstrap of the public loaders (run as built) */
    const flSrc = rd('LMexpress/engine/core/loader/feature-loaders.js');
    const bootA = flSrc.indexOf('/* lm-loader bootstrap (begin)'), bootB = flSrc.indexOf('/* lm-loader bootstrap (end) */');
    if (bootA < 0 || bootB < 0) throw new Error('feature-loaders.js: no lm-loader bootstrap region');
    vm.runInContext(flSrc.slice(bootA, bootB), sdCtx);
    const sdSrc = rd('LMexpress/skinsAndDeals.js');
    vm.runInContext(sdSrc, sdCtx);
    const first = appended.length;
    vm.runInContext(sdSrc, sdCtx);
    const second = appended.length - first;
    const pendingWhileLoading = (sdCtx['LM'] as { shop: { _lmBatchPending?: boolean } }).shop._lmBatchPending === true;
    /* all but the last two load (no module of this fixture registers itself), the last two fail */
    appended.slice(0, first - 2).forEach((s) => { if (s.onload) s.onload(); });
    appended.slice(first - 2, first).forEach((s) => { if (s.onerror) s.onerror(); });
    const pendingAfter = (sdCtx['LM'] as { shop: { _lmBatchPending?: boolean } }).shop._lmBatchPending === true;
    vm.runInContext(sdSrc, sdCtx);
    const third = appended.length - first;
    check('#253 A3-03: skinsAndDeals.js appends one batch at a time (a second run while it loads appends nothing, the auto-open kept); once every script settled a later run appends again',
        first === 28 && second === 0 && pendingWhileLoading && !pendingAfter && third === 28 && sdCtx['_lmShopAutoOpenOnLoad'] === true,
        { first, second, pendingWhileLoading, pendingAfter, third });
}

interface JqApi {
    length: number;
    off(): JqApi;
    on(ev: string, fn: ((ev: { preventDefault(): void; stopPropagation?(): void; stopImmediatePropagation?(): void }) => void) | string, fn2?: unknown): JqApi;
    show(): JqApi;
    addClass(): JqApi;
    removeClass?(): JqApi;
    attr(k?: string): string | JqApi;
    data?(): string;
    trigger(ev?: string): JqApi;
    append(): JqApi;
    after?(html: string): JqApi;
    remove(): JqApi;
    val(v?: string): string | JqApi;
    css(): JqApi;
    text(): JqApi;
    html(): JqApi;
    is?(): boolean;
    hide?(): JqApi;
}
type JqHandler = (this: unknown, ev: { preventDefault(): void; stopPropagation?(): void; stopImmediatePropagation?(): void }) => void;

function makeJq(handlers: Record<string, JqHandler>) {
    const $ = (sel: string): JqApi => {
        const api: JqApi = {
            length: 0,
            off() { return api; },
            on(ev, fn) {
                if (typeof fn === 'function') handlers[sel + '::' + ev] = fn as JqHandler;
                return api;
            },
            show() { return api; },
            addClass() { return api; },
            attr() { return api; },
            trigger() { return api; },
            append() { return api; },
            remove() { return api; },
            val() { return ''; },
            css() { return api; },
            text() { return api; },
            html() { return api; }
        };
        return api;
    };
    return $;
}

/* ═══ 1. shop-hub.js openSpecialDeals(tab) & shop-loader.js integration ═══ */
{
    const hubSrc = rd('LMexpress/modules/store/shop-hub.js');
    const loaderSrc = rd('LMexpress/modules/shop/shop-loader.js');

    interface HubCtx {
        console: Console;
        _lmUE: (k: string) => string;
        document: {
            getElementById(id: string): { id: string } | null;
            createElement(): Record<string, unknown>;
            body: { appendChild(el: { id: string }): void };
        };
        LM: {
            theme: {
                getModalTheme(): Record<string, string>;
                getWalletBalances(): { dna: number; coins: number; trophies: number };
            };
            ui: { createModalOverlay(id: string): { id: string; innerHTML: string; remove(): void } };
        };
        BeforeSpecialDeals?: (tab: string) => void;
        SpecialDeals?: (tab: string) => void;
        window?: HubCtx;
        self?: HubCtx;
        showShopModal?: () => void;
        onShopCategoryClick?: (cat: string) => void;
        openShop?: (tab: string) => void;
    }
    function makeHubCtx(opts?: { BeforeSpecialDeals?: (tab: string) => void; SpecialDeals?: (tab: string) => void }): HubCtx {
        const modals: Record<string, { id: string }> = {};
        const ctx: HubCtx = {
            console,
            _lmUE: (k) => k,
            document: {
                getElementById: (id) => modals[id] || null,
                createElement: () => ({}),
                body: { appendChild(el) { modals[el.id] = el; } }
            },
            LM: {
                theme: {
                    getModalTheme: () => ({
                        mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa',
                        b1: '#0af', b1h: '#08c', b2: '#0cf', b3: '#85e', b4: '#b0a', b4h: '#908', btc: '#fff',
                        bg: '#111', panelBg: '#111', cardBg: '#222', tc1: '#fff', border: '#333'
                    }),
                    getWalletBalances: () => ({ dna: 100, coins: 200, trophies: 0 })
                },
                ui: {
                    createModalOverlay: (id) => ({ id, innerHTML: '', remove() { delete modals[id]; } })
                }
            }
        };
        if (opts && opts.BeforeSpecialDeals) ctx.BeforeSpecialDeals = opts.BeforeSpecialDeals;
        if (opts && opts.SpecialDeals) ctx.SpecialDeals = opts.SpecialDeals;
        ctx.window = ctx;
        ctx.self = ctx;
        vm.createContext(ctx);
        vm.runInContext(hubSrc, ctx, { filename: 'shop-hub.js' });
        return ctx;
    }

    /* Before SpecialDeals is loaded: Coins, DNA, deals and Skins all pass their tab to BeforeSpecialDeals */
    const beforeCalls: string[] = [];
    const ctx1 = makeHubCtx({ BeforeSpecialDeals: (tab) => { beforeCalls.push(tab); } });
    ctx1.showShopModal!();
    ctx1.onShopCategoryClick!('coins');
    ctx1.showShopModal!();
    ctx1.onShopCategoryClick!('dna');
    ctx1.showShopModal!();
    ctx1.onShopCategoryClick!('skins');
    ctx1.openShop!('coins');
    ctx1.openShop!('dna');
    ctx1.openShop!('deals');
    ctx1.openShop!('skins');
    check(
        'shop-hub before SpecialDeals loads: Coins/DNA/deals pass "deals" (not undefined/skins) and Skins passes "skins"',
        JSON.stringify(beforeCalls) === JSON.stringify(['deals', 'deals', 'skins', 'deals', 'deals', 'deals', 'skins']),
        beforeCalls
    );

    /* Shop loaded and BeforeSpecialDeals there: Coins / DNA / deals open SpecialDeals directly
     * (no login gate), Skins goes through BeforeSpecialDeals */
    const both: string[] = [];
    const ctxB = makeHubCtx({ BeforeSpecialDeals: (tab) => { both.push('before:' + tab); }, SpecialDeals: (tab) => { both.push('deals:' + tab); } });
    ctxB.openShop!('coins');
    ctxB.openShop!('dna');
    ctxB.openShop!('deals');
    ctxB.openShop!('skins');
    ctxB.showShopModal!();
    ctxB.onShopCategoryClick!('coins');
    check(
        'shop-hub with the shop loaded: Coins/DNA/deals call SpecialDeals("deals"), Skins calls BeforeSpecialDeals("skins")',
        JSON.stringify(both) === JSON.stringify(['deals:deals', 'deals:deals', 'deals:deals', 'before:skins', 'deals:deals']),
        both
    );

    /* Fallback when BeforeSpecialDeals is absent and SpecialDeals is loaded */
    const directCalls: string[] = [];
    const ctx2 = makeHubCtx({ SpecialDeals: (tab) => { directCalls.push(tab); } });
    ctx2.openShop!('coins');
    ctx2.openShop!('skins');
    check(
        'shop-hub without BeforeSpecialDeals: falls back to SpecialDeals(tab)',
        JSON.stringify(directCalls) === JSON.stringify(['deals', 'skins']),
        directCalls
    );

    /* Integration with real shop-loader.js BeforeSpecialDeals(tab) lazy-load flow */
    const loadedCalls: string[] = [];
    const loaderErrors: string[] = [];
    const loadRequests: string[] = [];
    let loggedIn = true;
    interface LoaderCtx3 {
        console: Console;
        Promise: PromiseConstructor;
        $: ReturnType<typeof makeJq>;
        _lmxT: (k: string) => string;
        _lmUE: (k: string) => string;
        toastr: { error(m: string): void };
        document: { getElementById(): null; createElement(): Record<string, unknown>; body: { appendChild(): void } };
        LM: {
            auth: { isLoggedIn(): boolean; hasValidUID(): boolean };
            theme: { getModalTheme(): Record<string, string>; getWalletBalances(): { dna: number; coins: number; trophies: number } };
            ui: { createModalOverlay(id: string): { id: string; innerHTML: string; remove(): void } };
            shop?: { _modalReady?: boolean };
        };
        _lmLoader: { isLoaded(): boolean; load(name: string): Promise<void> };
        SpecialDeals?: (tab: string) => void;
        window?: LoaderCtx3;
        self?: LoaderCtx3;
        showShopModal?: () => void;
        onShopCategoryClick?: (cat: string) => void;
        _pendingShopTab?: string;
        openShop?: (tab: string) => void;
    }
    const ctx3: LoaderCtx3 = {
        console,
        Promise,
        $: makeJq({}),
        _lmxT: (k) => k,
        _lmUE: (k) => k,
        toastr: { error: (m) => { loaderErrors.push(m); } },
        document: {
            getElementById: () => null,
            createElement: () => ({}),
            body: { appendChild() { } }
        },
        LM: {
            auth: { isLoggedIn: () => loggedIn, hasValidUID: () => loggedIn },
            theme: {
                getModalTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa' }),
                getWalletBalances: () => ({ dna: 10, coins: 20, trophies: 0 })
            },
            ui: { createModalOverlay: (id) => ({ id, innerHTML: '', remove() { } }) }
        },
        _lmLoader: {
            isLoaded: () => false,
            load: (name) => {
                loadRequests.push(name);
                return new Promise((resolve) => {
                    ctx3.SpecialDeals = (tab) => { loadedCalls.push(tab); };
                    ctx3.LM.shop!._modalReady = true;
                    resolve();
                });
            }
        }
    };
    ctx3.window = ctx3;
    ctx3.self = ctx3;
    vm.createContext(ctx3);
    vm.runInContext(loaderSrc, ctx3, { filename: 'shop-loader.js' });
    vm.runInContext(hubSrc, ctx3, { filename: 'shop-hub.js' });

    ctx3.showShopModal!();
    ctx3.onShopCategoryClick!('coins');
    Promise.resolve().then(() => {
        check(
            'shop-hub + shop-loader lazy load: _pendingShopTab and loaded SpecialDeals receive "deals"',
            ctx3._pendingShopTab === 'deals' &&
            loadRequests.length === 1 && loadRequests[0] === 'specialDeals' &&
            JSON.stringify(loadedCalls) === JSON.stringify(['deals']) &&
            loaderErrors.length === 0,
            { pending: ctx3._pendingShopTab, loadRequests, loadedCalls, loaderErrors }
        );

        /* Re-opening DNA after shop loaded also routes to SpecialDeals("deals") */
        ctx3.openShop!('dna');
        check(
            'shop-hub + shop-loader after load: openShop("dna") passes "deals" to SpecialDeals',
            JSON.stringify(loadedCalls) === JSON.stringify(['deals', 'deals']),
            loadedCalls
        );

        /* Logged out with the shop loaded: Coins / DNA / Deals open the shop in its logged-out
         * state (SpecialDeals > startShopLoginSync), no login toast; Skins is still gated */
        loggedIn = false;
        ctx3.openShop!('deals');
        ctx3.openShop!('coins');
        ctx3.openShop!('dna');
        check(
            'shop-hub + shop-loader logged out, shop loaded: Deals/Coins/DNA call SpecialDeals("deals"), no login toast',
            loaderErrors.length === 0 && JSON.stringify(loadedCalls) === JSON.stringify(['deals', 'deals', 'deals', 'deals', 'deals']),
            { loaderErrors, loadedCalls }
        );
        ctx3.openShop!('skins');
        check(
            'shop-hub + shop-loader logged out: Skins goes through the BeforeSpecialDeals login gate (toast, no SpecialDeals)',
            loaderErrors.length === 1 && loaderErrors[0] === 'lmx.ex.shopNeedLogin' && loadedCalls.length === 5,
            { loaderErrors, loadedCalls }
        );

        runRest();
    });
}

/* SEC-10b: master-config.js reads agar.io's `EnvConfig = {...}` as a plain object literal, never runs it.
 * A real-shaped literal replaces window.EnvConfig (all keys kept) and stores the four keys; an expression,
 * a concatenation or a __proto__ key is rejected with one warning, no write and the old EnvConfig kept. */
function envConfigParseChecks(): void {
    const mcSrc = rd('LMexpress/engine/master/master-config.js');
    type EnvCtx = Record<string, unknown> & { EnvConfig?: Record<string, unknown>; __lmPwn?: unknown };
    const run = (literal: string) => {
        const writes: Array<[string, string]> = [];
        const warns: unknown[] = [];
        const calls: Array<{ url: string; opts: { success?: (t: unknown) => void } }> = [];
        const chain = { done: () => chain, fail: () => chain, then: () => chain };
        const el: Record<string, () => unknown> = {};
        el['removeAttr'] = el['attr'] = el['text'] = el['show'] = el['hide'] = () => el;
        el['val'] = () => '';
        const jq = Object.assign(() => el, {
            ajax: (a: string | { url: string }, b?: { success?: (t: unknown) => void }) => {
                calls.push({ url: typeof a === 'string' ? a : a.url, opts: b || {} });
                return chain;
            }
        });
        const ctx: EnvCtx = {
            console: { log() { }, debug() { }, error() { }, warn: (...a: unknown[]) => { warns.push(a); } },
            Promise, CustomEvent: function () { }, dispatchEvent() { }, $: jq, agarversion: 'v15/10935/',
            document: { URL: 'https://agar.io/' },
            localStorage: { getItem: () => null, setItem: (k: string, v: unknown) => { writes.push([k, String(v)]); } }
        };
        ctx['window'] = ctx; ctx['self'] = ctx;
        vm.createContext(ctx);
        testHelpers.loadNamespace(ctx); /* window.lmUtil: utils/_namespace.js comes before master-config.js */ vm.runInContext(mcSrc, ctx, { filename: 'master-config.js' });
        const before = ctx.EnvConfig;
        const idx = calls.find((c) => c.url === '//agar.io/index.html');
        if (idx && idx.opts.success) idx.opts.success('<script>window.EnvConfig = ' + literal.replace(/^EnvConfig = /, '') + ';</script>');
        return { ctx, before, writes, warns, fetched: !!idx };
    };
    const good = run('EnvConfig = { fb_app_id: 677505792353827, google_client_id: "x.apps.googleusercontent.com", ' +
        'master_url: "https://webbouncer-live-v8-0.agario.miniclippt.com", configVersion: "3", custom_skins_url: \'https://cdn/x/\', }');
    const env = good.ctx.EnvConfig || {};
    check('SEC-10b: master-config.js reads a real-shaped agar.io EnvConfig literal as data (all keys kept, four stored)',
        good.fetched && env !== good.before && env['fb_app_id'] === 677505792353827 &&
        env['google_client_id'] === 'x.apps.googleusercontent.com' &&
        env['master_url'] === 'https://webbouncer-live-v8-0.agario.miniclippt.com' && env['configVersion'] === '3' &&
        env['custom_skins_url'] === 'https://cdn/x/' && good.writes.length === 4 && good.warns.length === 0,
        { env, writes: good.writes, warns: good.warns });
    for (const bad of ['EnvConfig = { a: (globalThis.__lmPwn = 1) }', 'EnvConfig = { a: "x" + y }', 'EnvConfig = { __proto__: "x" }']) {
        const r = run(bad);
        check('SEC-10b: master-config.js rejects the EnvConfig literal ' + bad + ' (nothing runs, nothing stored, one warning)',
            r.fetched && r.ctx.__lmPwn === undefined && r.ctx.EnvConfig === r.before && r.writes.length === 0 && r.warns.length === 1,
            { pwn: r.ctx.__lmPwn, same: r.ctx.EnvConfig === r.before, writes: r.writes, warns: r.warns });
    }
}

async function runRest(): Promise<void> {
    /* ═══ 2. app-skin-upload.js .quick-custom-skin click handler ═══ */
    {
        const uploadSrc = ['app-chat-upload', 'app-audio', 'app-targeting', 'app-skin-upload'].map((n) => rd('LMexpress/engine/core/app/' + n + '.js')).join('\n'); /* the old app-chat-upload.js (#80 E2) */

        interface UploadCtx {
            console: Console;
            Object: ObjectConstructor;
            setInterval: () => number;
            $: ReturnType<typeof makeJq>;
            toastr: { error(m: string): void; warning(): void; info(): void };
            _lmG1tag: (tag: string, key: string) => string;
            _lmG1e: (s: unknown) => string;
            _lmTH: (k: string, d?: string) => string;
            _lmMergeDescriptors: (target: object, src: object) => object;
            Settings: Record<string, unknown>;
            drawRender: Record<string, unknown>;
            hotkeysSetup: Record<string, unknown>;
            core: Record<string, unknown>;
            ogario: Record<string, unknown>;
            defaultmapsettings: Record<string, unknown>;
            window?: UploadCtx | Record<string, unknown>;
            self?: UploadCtx;
            application?: { setupSkinUploadInterface(): void };
            BeforeSpecialDeals?: (tab: string) => void;
            SpecialDeals?: (tab: string) => void;
            _lmHooks?: { on(n: string, f: (d: unknown) => void): void; emit(n: string, d: unknown): void; has(n: string): boolean };
        }
        /* the click emits shopOpen (DEP-D3a) on a lib-guard.js-shaped _lmHooks; the listener is the real
         * modules/shop/shop-loader.js one (noLoader: nobody listens, the toast) */
        const loaderSrc = rd('LMexpress/modules/shop/shop-loader.js');
        function runQuickCustomSkin(setup?: (ctx: UploadCtx, calls: string[]) => void, noLoader?: boolean) {
            const handlers: Record<string, JqHandler> = {};
            const errors: string[] = [];
            const calls: string[] = [];
            const ctx: UploadCtx = {
                console,
                Object,
                setInterval: () => 0,
                $: makeJq(handlers),
                toastr: { error: (m) => { errors.push(m); }, warning() { }, info() { } },
                _lmG1tag: (tag, key) => tag + ':' + key,
                _lmG1e: (s) => String(s),
                _lmTH: (k, d) => d || k,
                _lmMergeDescriptors: (target, src) => {
                    Object.defineProperties(target, Object.getOwnPropertyDescriptors(src));
                    return target;
                },
                Settings: {},
                drawRender: {},
                hotkeysSetup: {},
                core: {},
                ogario: {},
                defaultmapsettings: {}
            };
            /* the application object lib-guard.js creates before the engine files (#80 A10: they take it, not create it) */
            ctx.application = {} as NonNullable<UploadCtx['application']>;
            ctx.window = ctx;
            ctx.self = ctx;
            const L: Record<string, ((d: unknown) => void)[]> = {};
            ctx._lmHooks = {
                on(n, f) { (L[n] || (L[n] = [])).push(f); },
                emit(n, d) { (L[n] || []).forEach((f) => f(d)); },
                has(n) { return !!(L[n] && L[n].length); }
            };
            vm.createContext(ctx);
            vm.runInContext(uploadSrc, ctx, { filename: 'app-chat-upload.js' });
            if (!noLoader) vm.runInContext(loaderSrc, ctx, { filename: 'shop-loader.js' });
            if (setup) setup(ctx, calls);
            ctx.application!.setupSkinUploadInterface();
            const clickHandler = handlers['.quick-custom-skin::click.lmCustomSkinUploader'];
            let prevented = false;
            if (clickHandler) clickHandler({ preventDefault() { prevented = true; } });
            return { hasHandler: typeof clickHandler === 'function', prevented, calls, errors };
        }

        const r1 = runQuickCustomSkin((ctx, calls) => {
            ctx.BeforeSpecialDeals = (tab) => { calls.push('BeforeSpecialDeals:' + tab); };
        });
        check(
            '.quick-custom-skin before shop load: calls BeforeSpecialDeals("upload") with no error toast',
            r1.hasHandler && r1.prevented && JSON.stringify(r1.calls) === JSON.stringify(['BeforeSpecialDeals:upload']) && r1.errors.length === 0,
            r1
        );

        const r1b = runQuickCustomSkin((ctx, calls) => {
            ctx.BeforeSpecialDeals = (tab) => { calls.push('BeforeSpecialDeals:' + tab); };
            ctx.SpecialDeals = (tab) => { calls.push('window.SpecialDeals:' + tab); };
        });
        check(
            '.quick-custom-skin with the shop loaded: calls SpecialDeals("upload"), not BeforeSpecialDeals',
            r1b.hasHandler && r1b.prevented && JSON.stringify(r1b.calls) === JSON.stringify(['window.SpecialDeals:upload']) && r1b.errors.length === 0,
            r1b
        );

        const r2 = runQuickCustomSkin((ctx, calls) => {
            ctx.SpecialDeals = (tab) => { calls.push('window.SpecialDeals:' + tab); };
        });
        check(
            '.quick-custom-skin with the loader\'s own BeforeSpecialDeals and the shop loaded: window.SpecialDeals("upload")',
            r2.hasHandler && r2.prevented && JSON.stringify(r2.calls) === JSON.stringify(['window.SpecialDeals:upload']) && r2.errors.length === 0,
            r2
        );
        /* the bare-global SpecialDeals case is gone: a classic-script declaration is window.SpecialDeals,
         * which the shop-loader.js listener reads (DEP-D3a) */

        const r4 = runQuickCustomSkin(undefined, true);
        check(
            '.quick-custom-skin with no shopOpen listener (shop-loader.js absent): shows noUploader error toast',
            r4.hasHandler && r4.prevented && r4.calls.length === 0 && JSON.stringify(r4.errors) === JSON.stringify(['game1.tag.skin:game1.skin.noUploader']),
            r4
        );
    }

    /* ═══ 3. shop-payment.js fail-closed validator & shop-buy-skin.js dead bridge removal ═══ */
    {
        const paySrc = rd('LMexpress/modules/shop/shop-payment.js');
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const buySkinSrc = rd('LMexpress/modules/shop/shop-buy-skin.js');

        interface PayCtx {
            console: { log(): void; warn(...a: unknown[]): void; error(): void };
            document: { getElementById(): null };
            $: ReturnType<typeof makeJq>;
            LM: {
                shop: {
                    _lmsdT: (k: string) => string;
                    _lmsdE: (k: string) => string;
                    lmShopMsg: (c: string, k: string) => string;
                    getShopTheme: () => Record<string, string>;
                    openOfficialAgarIAP?: (id: string, opts: { riskAccepted: boolean }) => boolean;
                };
            };
            toastr: { error(m: string): void; info(): void; warning(): void; success(): void };
            LM_CONFIG_URL?: () => string;
            MiniclipConfigDestination?: string;
            window?: PayCtx;
            self?: PayCtx;
        }
        function makePayCtx(withValidation: boolean, configLive: boolean) {
            const toasts: string[] = [];
            const warns: string[] = [];
            const ctx: PayCtx = {
                console: { log() { }, warn: (...a) => { warns.push(a.join(' ')); }, error() { } },
                document: { getElementById: () => null },
                $: makeJq({}),
                LM: {
                    shop: {
                        _lmsdT: (k) => k,
                        _lmsdE: (k) => k,
                        lmShopMsg: (c, k) => c + ':' + k,
                        getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa' })
                    }
                },
                toastr: { error: (m) => { toasts.push(m); }, info() { }, warning() { }, success() { } }
            };
            if (withValidation) {
                ctx.LM_CONFIG_URL = () => 'https://configs.test/live/GameConfiguration.json';
                ctx.MiniclipConfigDestination = configLive
                    ? 'https://configs.test/live/GameConfiguration.json'
                    : 'https://configs.test/old/GameConfiguration.json';
            }
            ctx.window = ctx;
            ctx.self = ctx;
            vm.createContext(ctx);
            if (withValidation) vm.runInContext(valSrc, ctx, { filename: 'shop-config-validation.js' });
            vm.runInContext(paySrc, ctx, { filename: 'shop-payment.js' });
            return { ctx, toasts, warns };
        }

        /* Missing validator fallback must fail closed */
        const pMissing = makePayCtx(false, false);
        const okMissing = pMissing.ctx.LM.shop.openOfficialAgarIAP!('com.miniclip.agar.io.coins_100', { riskAccepted: true });
        check(
            'shop-payment missing validator fallback fails closed (blocks IAP with oldVersionItem)',
            okMissing === false &&
            pMissing.toasts.length === 1 && pMissing.toasts[0] === 'shop:lmx.sd.oldVersionItem' &&
            pMissing.warns.some((w) => w.indexOf('Blocked purchase from a non-live config:') !== -1),
            { okMissing, toasts: pMissing.toasts, warns: pMissing.warns }
        );

        /* Non-live config with validator loaded also blocks with oldVersionItem */
        const pOld = makePayCtx(true, false);
        const okOld = pOld.ctx.LM.shop.openOfficialAgarIAP!('com.miniclip.agar.io.coins_100', { riskAccepted: true });
        check(
            'shop-payment with non-live config blocks IAP before token check',
            okOld === false && pOld.toasts[0] === 'shop:lmx.sd.oldVersionItem',
            { okOld, toasts: pOld.toasts }
        );

        /* Live config with validator passes the config check (reaches noPayToken check instead of oldVersionItem) */
        const pLive = makePayCtx(true, true);
        const okLive = pLive.ctx.LM.shop.openOfficialAgarIAP!('com.miniclip.agar.io.coins_100', { riskAccepted: true });
        check(
            'shop-payment with live config passes config check (reaches noPayToken instead of blocking)',
            okLive === false && pLive.toasts.length === 1 && pLive.toasts[0] === 'shop:lmx.sd.noPayToken',
            { okLive, toasts: pLive.toasts }
        );

        /* Dead 0-arg _lmPurchaseAllowedForShownConfig bridge removed from shop-buy-skin.js and module loads cleanly */
        check(
            'shop-buy-skin has no dead _lmPurchaseAllowedForShownConfig bridge',
            !/_lmPurchaseAllowedForShownConfig/.test(buySkinSrc)
        );
        const buyCtx: {
            console: Console;
            $: ReturnType<typeof makeJq>;
            LM: {
                shop: {
                    _lmsdT: (k: string) => string;
                    _lmsdE: (k: string) => string;
                    lmShopMsg: (c: string, k: string) => string;
                    getShopTheme: () => Record<string, string>;
                    escHtml: (s: unknown) => string;
                    buySkin?: (id: string) => boolean;
                    _executeSkinPurchase?: (...a: unknown[]) => void;
                };
            };
            toastr: { error(): void; info(): void; warning(): void; success(): void };
            window?: unknown;
            self?: unknown;
        } = {
            console,
            $: makeJq({}),
            LM: {
                shop: {
                    _lmsdT: (k) => k,
                    _lmsdE: (k) => k,
                    lmShopMsg: (c, k) => c + ':' + k,
                    getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa' }),
                    escHtml: (s) => String(s)
                }
            },
            toastr: { error() { }, info() { }, warning() { }, success() { } }
        };
        buyCtx.window = buyCtx;
        buyCtx.self = buyCtx;
        vm.createContext(buyCtx);
        vm.runInContext(buySkinSrc, buyCtx, { filename: 'shop-buy-skin.js' });
        check(
            'shop-buy-skin loads cleanly and exposes buySkin / _executeSkinPurchase',
            typeof buyCtx.LM.shop.buySkin === 'function' && typeof buyCtx.LM.shop._executeSkinPurchase === 'function'
        );
    }

    /* ═══ 4. #65 generateStrictFooter: XML escaping, #000000 preservation, varint/byte length ═══ */
    {
        const uploadSrcFooter = ['app-chat-upload', 'app-audio', 'app-targeting', 'app-skin-upload'].map((n) => rd('LMexpress/engine/core/app/' + n + '.js')).join('\n'); /* the old app-chat-upload.js (#80 E2) */
        const ctx: {
            console: Console; Object: ObjectConstructor; Number: NumberConstructor; String: StringConstructor; Array: ArrayConstructor; TextEncoder: typeof TextEncoder;
            setInterval: () => number; $: ReturnType<typeof makeJq>; toastr: { error(): void; warning(): void; info(): void };
            _lmG1tag: (t: string, k: string) => string; _lmG1e: (s: unknown) => string; _lmTH: (k: string, d?: string) => string;
            _lmMergeDescriptors: (t: object, s: object) => object;
            Settings: Record<string, unknown>; drawRender: Record<string, unknown>; hotkeysSetup: Record<string, unknown>; core: Record<string, unknown>; ogario: Record<string, unknown>; defaultmapsettings: Record<string, unknown>;
            window?: unknown; self?: unknown;
            application?: { generateStrictFooter(a: string, c: string): number[]; skinMetaColorInt?(c: string): number };
        } = {
            console, Object, Number, String, Array, TextEncoder, setInterval: () => 0,
            $: makeJq({}),
            toastr: { error() { }, warning() { }, info() { } },
            _lmG1tag: (t, k) => t + ':' + k,
            _lmG1e: (s) => String(s),
            _lmTH: (k, d) => d || k,
            _lmMergeDescriptors: (t, s) => { Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)); return t; },
            Settings: {}, drawRender: {}, hotkeysSetup: {}, core: {}, ogario: {}, defaultmapsettings: {}
        };
        ctx.window = ctx; ctx.self = ctx;
        /* the application object lib-guard.js creates before the engine files (#80 A10: they take it, not create it) */
        ctx.application = {} as { generateStrictFooter(a: string, c: string): number[] };
        vm.createContext(ctx);
        /* _lmEscapeSkinXml takes the engine's _lmG1e (stats/history-badges.js; here without its owner module, with the same output) */
        vm.runInContext((/^function _lmG1e\(s\) \{.*$/m.exec(rd('LMexpress/engine/core/stats/history-badges.js')) || [''])[0], ctx);
        const varintEncoder = differential.block(rd('LMexpress/engine/core/world/native-proto.js'), 'function encodeProtoVarint(');
        if (!varintEncoder) throw new Error('canonical encoder not found');
        vm.runInContext(varintEncoder, ctx, { filename: 'native-proto.js#encodeProtoVarint' });
        vm.runInContext(uploadSrcFooter, ctx, { filename: 'app-chat-upload.js' });
        const decodeFooter = (arr: number[]) => {
            let i = 1;
            let len = 0;
            let shift = 0;
            while (i < arr.length) { const b = arr[i++]; len |= (b & 127) << shift; shift += 7; if (!(b & 128)) break; }
            const payload = arr.slice(i);
            return { tag: arr[0], len, payloadLen: payload.length, xml: Buffer.from(payload).toString('utf8') };
        };
        const fOrd = decodeFooter(ctx.application!.generateStrictFooter('Normal', '#E05A00'));
        const fBlk = decodeFooter(ctx.application!.generateStrictFooter('Black', '#000000'));
        const fEsc = decodeFooter(ctx.application!.generateStrictFooter('A&B<c>"\'', '000000'));
        const fBad = decodeFooter(ctx.application!.generateStrictFooter('   ', 'zzzzzz'));
        check(
            '#65 generateStrictFooter: keeps #000000 black (#271: as 1), escapes XML entities, matches varint byte length',
            fOrd.tag === 18 && fOrd.len === fOrd.payloadLen && fOrd.xml.includes('<string>Normal</string>') && fOrd.xml.includes('<integer>14703104</integer>') &&
            fBlk.len === fBlk.payloadLen && fBlk.xml.includes('<integer>1</integer>') &&
            fEsc.len === fEsc.payloadLen && fEsc.xml.includes('<string>A&amp;B&lt;c&gt;&quot;&apos;</string>') && fEsc.xml.includes('<integer>1</integer>') &&
            fBad.len === fBad.payloadLen && fBad.xml.includes('<string>test</string>') && fBad.xml.includes('<integer>14703104</integer>'),
            { fOrd, fBlk, fEsc, fBad }
        );
        /* #271: every metadata colour the uploader writes is read back by agar.io's desktop client, whose reader
         * (agario/mc/agario.js addCustomSkin) runs Haxe Std.parseInt on the plist text and then on that number:
         * for the number 0 (black) the second call threw and the skin never reached the skin list on PC. The
         * reference client's own Std.parseInt and HxOverrides.cca are run here. */
        {
            const refClient = rd('agario/mc/agario.js');
            const cca = /^HxOverrides\.cca = function\(s,index\) \{[\s\S]*?\n\};/m.exec(refClient);
            const parseIntSrc = /^Std\.parseInt = function\(x\) \{[\s\S]*?\n\};/m.exec(refClient);
            const hx: { HxOverrides: Record<string, unknown>; Std: Record<string, unknown> } = { HxOverrides: {}, Std: {} };
            vm.createContext(hx);
            if (cca && parseIntSrc) vm.runInContext(cca[0] + '\n' + parseIntSrc[0], hx, { filename: 'agario.js#Std.parseInt' });
            const stdParseInt = hx.Std['parseInt'] as ((x: unknown) => number | null) | undefined;
            /* the desktop client's reading of the <integer> text: null when it throws */
            const officialRead = (text: string) => { try { return stdParseInt!(stdParseInt!(text)); } catch (e) { return null; } };
            const metaColor = ctx.application!.skinMetaColorInt;
            const samples: Array<[string, number]> = [['#000000', 1], ['#010101', 0x010101], ['#080808', 0x080808], ['#202020', 0x202020], ['#0000FF', 0x0000FF], ['#00FF00', 0x00FF00], ['#FF0000', 0xFF0000], ['#FFFF00', 0xFFFF00], ['#ffffff', 0xFFFFFF], ['E05A00', 0xE05A00], ['#FFF', 14703104], ['#12', 14703104], ['#GGGGGG', 14703104], ['#FF573300', 14703104], ['  ', 14703104]];
            const got = typeof metaColor === 'function' ? samples.map(([hex]) => metaColor(hex)) : [];
            check(
                '#271 skin metadata colour: exact 0xRRGGBB of a full #RRGGBB, black written as 1, every written value read back by agar.io\'s desktop client (its reader threw on 0)',
                !!stdParseInt && officialRead('0') === null && officialRead('16776960') === 0xFFFF00 &&
                got.length === samples.length && samples.every(([, want], i) => got[i] === want) &&
                got.every((v) => officialRead(String(v)) === v),
                { readerFound: !!stdParseInt, zeroRead: stdParseInt ? officialRead('0') : 'no reader', got }
            );
            // Compare against the reference desktop editor's actual writer and model setter.
            // RGBA is not a safe replacement: leading zeroes disappear before the six-digit truncation.
            const writer = /parseInt\(this\.getToolColorById\('border'\)\.border\.replace\('#', '0x'\), 16\)/.exec(rd('agario/bundle_end.js'));
            const setter = /set_cellColor: function\(value\) \{[\s\S]*?\n\s*\}/.exec(refClient);
            const refWrite = writer ? vm.runInNewContext('(function(){return ' + writer[0] + ';})') as (this: {getToolColorById(): {border:string}}) => number : undefined;
            const model = setter ? vm.runInNewContext('({' + setter[0] + '})') as {set_cellColor(value:string): string} : undefined;
            const readDesktop = (n: number): number | null => {
                const parsed = officialRead(String(n));
                return parsed === null || !model || !stdParseInt ? null : stdParseInt(model.set_cellColor('0x' + parsed.toString(16).toUpperCase()));
            };
            const exact = ['#FF0000', '#FF8000', '#FFFF00', '#00FF00', '#0000FF', '#00FFFF', '#AA00FF', '#FF00AA', '#FFFFFF', '#123456', '#012345', '#0F1234', '#010101'];
            check('custom skin colour: official desktop writer parity, desktop model roundtrip, RGBA is not a universal compatible replacement',
                !!refWrite && !!model && !!metaColor && exact.every(hex => {
                    const expected = refWrite.call({getToolColorById: () => ({border: hex})});
                    return metaColor(hex) === expected && readDesktop(expected) === expected;
                }) && readDesktop(0xFF0000FF) === 0xFF0000 && readDesktop(0x00FF00FF) === 0xFF00FF &&
                readDesktop(0x0000FFFF) === 0x00FFFF && readDesktop(0x012345FF) !== 0x012345 &&
                readDesktop(1) === 1,
                { writerFound: !!writer, setterFound: !!setter, rgbaGreen: readDesktop(0x00FF00FF), rgbaBlue: readDesktop(0x0000FFFF) });

        }
    }

    /* ═══ 5. #69 real shop-loader + shop-modal bootstrap cold-load gates (rapid clicks, reject/retry, room/auth change) ═══ */
    {
        const loaderSrc = rd('LMexpress/modules/shop/shop-loader.js');
        const modalSrc = rd('LMexpress/modules/shop/shop-modal.js');
        const authSrc = rd('LMexpress/modules/auth/auth.js');
        interface ColdModalEl {
            id: string;
            style: Record<string, string>;
            className: string;
            innerHTML: string;
            appendChild(): void;
            addEventListener(): void;
            remove(): void;
            querySelectorAll(): unknown[];
            querySelector(): null;
            focus(): void;
            classList: { remove(): void; add(): void };
        }
        const mkColdEnv = () => {
            let roomOff = false;
            let loggedIn = true;
            let uid = '1234567890';
            let reqs = 0;
            const defers: Array<{ resolve(): void; reject(e: Error): void }> = [];
            let modalsBuilt = 0;
            const tabsClicked: string[] = [];
            const errors: string[] = [];
            const modalEls: Record<string, ColdModalEl> = {};
            /* the jquery-ui resizable calls (the dialog) and the elements made (the style element) */
            const resizes: unknown[][] = [];
            const made: Array<ColdModalEl & { textContent?: string }> = [];
            const mkEl = (id: string): ColdModalEl => ({
                id, style: {}, className: '', innerHTML: '', appendChild() { }, addEventListener() { },
                remove() { delete modalEls[id]; }, querySelectorAll() { return []; }, querySelector() { return null; },
                focus() { }, classList: { remove() { }, add() { } }
            });
            const $ = ((sel: string): JqApi => {
                const raw = {
                    length: typeof sel === 'string' && modalEls[sel.replace(/^#/, '')] ? 1 : 0,
                    val: () => '',
                    after(html: string) {
                        if (typeof html === 'string' && html.indexOf('id="specialShopModal"') !== -1) {
                            modalsBuilt++;
                            modalEls['specialShopModal'] = mkEl('specialShopModal');
                            const m = /class="shop-tab active"\s+data-tab="([^"]+)"/.exec(html);
                            if (m) tabsClicked.push(m[1]);
                        }
                        return api;
                    },
                    remove() { if (typeof sel === 'string') delete modalEls[sel.replace(/^#/, '')]; return api; },
                    resizable(...a: unknown[]) { resizes.push(a); return api; },
                    trigger(ev: string) {
                        if (ev === 'click' && typeof sel === 'string') {
                            const m = /data-tab="([^"]+)"/.exec(sel);
                            if (m) tabsClicked.push(m[1]);
                        }
                        return api;
                    }
                };
                const api = new Proxy(raw, { get(t, k) { return k in t ? Reflect.get(t, k) : () => api; } }) as unknown as JqApi;
                return api;
            }) as ((sel: string) => JqApi) & { fn: Record<string, unknown> };
            $.fn = { resizable: true };
            const ctx: {
                innerWidth: number; innerHeight: number;
                console: { log(): void; warn(): void; error(): void };
                Promise: PromiseConstructor; setTimeout: () => number; clearTimeout(): void; setInterval: () => number; clearInterval(): void;
                $: typeof $; jQuery: typeof $; addEventListener(): void;
                Premadeletter114: string; Premadeletter116: string; Premadeletter117: string;
                localStorage: { getItem(): null; setItem(): void };
                toastr: { error(m: string): void; warning(): void; info(): void };
                _lmxT: (k: string) => string;
                _lmRoomShopOff: () => boolean;
                agarioEncodedUID: string;
                agarioUID: string;
                loggedIn: boolean;
                document: {
                    getElementById(id: string): ColdModalEl | null;
                    createElement(tag: string): ColdModalEl;
                    querySelector(): null;
                    querySelectorAll(): unknown[];
                    head: { appendChild(): void };
                    body: { appendChild(el: ColdModalEl): void };
                };
                LM: {
                    utils: { escapeHtml(s: unknown): string };
                    theme: { getModalTheme(): Record<string, string> };
                };
                _lmLoader: { isLoaded(id: string): boolean; load(id: string, url?: string): Promise<void> };
                window?: unknown; self?: unknown;
                _lmShopAutoOpenOnLoad?: boolean;
                BeforeSpecialDeals?: (tab?: string) => void;
                SpecialDeals?: (tab?: string) => void;
                _specialDealsScriptLoading?: boolean;
                _pendingShopTab?: string | null;
            } = {
                innerWidth: 320, innerHeight: 280,
                console: { log() { }, warn() { }, error() { } },
                Promise, setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { },
                $: $, jQuery: $, addEventListener() { },
                Premadeletter114: '', Premadeletter116: '', Premadeletter117: '',
                localStorage: { getItem: () => null, setItem() { } },
                toastr: { error: (m) => { errors.push(m); }, warning() { }, info() { } },
                _lmxT: (k) => k,
                _lmRoomShopOff: () => roomOff,
                agarioEncodedUID: 'enc_cold_12345',
                get agarioUID() { return uid; },
                set agarioUID(v) { uid = v; },
                get loggedIn() { return loggedIn; },
                set loggedIn(v) { loggedIn = v; },
                document: {
                    getElementById: (id) => modalEls[id] || null,
                    createElement: (tag) => { const el = mkEl(tag); made.push(el); return el; },
                    querySelector: () => null,
                    querySelectorAll: () => [],
                    head: { appendChild() { } },
                    body: { appendChild(el) { modalsBuilt++; if (el && el.id) modalEls[el.id] = el; } }
                },
                LM: {
                    utils: { escapeHtml: (s) => String(s) },
                    theme: { getModalTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa', b1: '#0af', b2: '#0cf', b3: '#85e', b4: '#b0a', btc: '#fff' }) }
                },
                _lmLoader: {
                    isLoaded: () => false,
                    load: () => {
                        reqs++;
                        return new Promise<void>((resolve, reject) => { defers.push({ resolve, reject }); });
                    }
                }
            };
            ctx.window = ctx; ctx.self = ctx;
            vm.createContext(ctx);
            vm.runInContext(authSrc, ctx, { filename: 'auth.js' });
            vm.runInContext(loaderSrc, ctx, { filename: 'shop-loader.js' });
            const finishLoad = (): void => {
                ctx._lmShopAutoOpenOnLoad = true;
                vm.runInContext(modalSrc, ctx, { filename: 'shop-modal.js' });
            };
            return {
                ctx, errors, tabsClicked, getReqs: () => reqs, defers, finishLoad, resizes, made,
                setRoomOff: (v: boolean) => { roomOff = v; }, setAuth: (l: boolean, u: string) => { loggedIn = l; uid = u; },
                hasModal: () => !!modalEls['specialShopModal'], clearModal: () => { delete modalEls['specialShopModal']; }
            };
        };

        /* Rapid clicks + rejected load -> retry succeeds -> last clicked tab wins via real bootstrap */
        const e1 = mkColdEnv();
        e1.ctx.BeforeSpecialDeals!('deals');
        e1.ctx.BeforeSpecialDeals!('skins');
        e1.ctx.BeforeSpecialDeals!('upload');
        const rapidReqs = e1.getReqs();
        e1.defers[0].reject(new Error('net err'));
        await Promise.resolve();
        await Promise.resolve();
        const afterRejectLoading = e1.ctx._specialDealsScriptLoading;
        e1.ctx.BeforeSpecialDeals!('skins');
        e1.ctx.BeforeSpecialDeals!('upload');
        e1.finishLoad();
        e1.defers[1].resolve();
        await Promise.resolve();
        await Promise.resolve();
        check(
            '#69 cold load rapid clicks + reject/retry + real shop-modal bootstrap opens last clicked tab ("upload") once',
            rapidReqs === 1 && e1.getReqs() === 2 && afterRejectLoading === false &&
            e1.errors.join() === 'lmx.ex.shopLoadFailed' && e1.hasModal() && e1.tabsClicked.includes('upload'),
            { rapidReqs, reqs: e1.getReqs(), afterRejectLoading, errors: e1.errors, hasModal: e1.hasModal(), tabsClicked: e1.tabsClicked }
        );
        /* #146 LM-C05: the Special Deals window on a 320x280 screen: its minimum size is never above its
         * maximum (the dialog's resize bounds and the content's CSS), and a resize started after a rotation
         * takes the bounds of the new screen */
        {
            type Bounds = { minWidth: number; minHeight: number; maxWidth: number; maxHeight: number; start?: (this: unknown) => void };
            const first = (e1.resizes[0] || [])[0] as Bounds | undefined;
            const fits = (b: Bounds | undefined) => !!b && b.minWidth <= b.maxWidth && b.minHeight <= b.maxHeight;
            const css = e1.made.map((el) => el.textContent || '').join('\n');
            const cssOk = /#specialShopModal \.modal-content \{ max-height: calc\(100vh - 16px\);[^}]*min-height: min\(300px, calc\(100vh - 16px\)\)/.test(css);
            e1.ctx.innerWidth = 1366; e1.ctx.innerHeight = 768;
            try { if (first && first.start) first.start.call({}); } catch (_e) { /* the fake dialog has no box to measure */ }
            const later = e1.resizes.find((a) => a[0] === 'option');
            const lb = later ? later[1] as Bounds : undefined;
            check('#146 LM-C05: Special Deals at 320x280: resize bounds 280x240 max with the minimum capped to them, the content\'s 300px minimum height capped to the screen; a resize at 1366x768 takes 340x300..900x728',
                fits(first) && first!.maxWidth === 280 && first!.minWidth === 280 && first!.maxHeight === 240 && first!.minHeight === 240 && cssOk &&
                !!lb && lb.minWidth === 340 && lb.minHeight === 300 && lb.maxWidth === 900 && lb.maxHeight === 728,
                JSON.stringify({ first, cssOk, lb }));
        }
        /* #146 LM-C16: the XP / mass and Rush boost catalogues: no fixed two columns (a 320px phone: the Use
         * button and the icon ran past their card); still at most two columns, one below a 220px card */
        {
            const bs = rd('LMexpress/modules/store/boost-store.js');
            const two = (bs.match(/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/g) || []).length;
            const grid = /var CATALOG_GRID = '([^']*)'/.exec(bs);
            const uses = (bs.match(/\.style\.cssText = CATALOG_GRID;/g) || []).length;
            check('#146 LM-C16: both boost catalogues use the responsive grid (two columns where a card has 220px, one below), no fixed repeat(2, ...)',
                two === 0 && uses === 2 && !!grid && grid[1].indexOf('repeat(auto-fill,minmax(max(min(100%,220px),calc(50% - 7px)),1fr))') !== -1, { two, uses, grid: grid && grid[1] });
        }

        /* Room changes to shop-off during async load: real bootstrap + .then must NOT open and must clear _pendingShopTab */
        const e2 = mkColdEnv();
        e2.ctx.BeforeSpecialDeals!('upload');
        e2.setRoomOff(true);
        e2.finishLoad();
        e2.defers[0].resolve();
        await Promise.resolve();
        await Promise.resolve();
        e2.setRoomOff(false);
        e2.ctx.SpecialDeals!(); /* no explicit tab: must NOT resurrect stale 'upload' */
        check(
            '#69 room off during async cold load blocks real bootstrap & clears stale _pendingShopTab',
            !e2.tabsClicked.includes('upload') && e2.ctx._pendingShopTab === null,
            { tabsClicked: e2.tabsClicked, pending: e2.ctx._pendingShopTab }
        );

        /* Auth drops during async load: real bootstrap + .then must NOT open and clears _pendingShopTab */
        const e3 = mkColdEnv();
        e3.ctx.BeforeSpecialDeals!('skins');
        e3.setAuth(false, '');
        e3.finishLoad();
        e3.defers[0].resolve();
        await Promise.resolve();
        await Promise.resolve();
        check(
            '#69 auth lost during async cold load blocks real bootstrap, clears _pendingShopTab, reports needLogin',
            !e3.hasModal() && e3.ctx._pendingShopTab === null && e3.errors.includes('lmx.ex.shopNeedLogin'),
            { hasModal: e3.hasModal(), pending: e3.ctx._pendingShopTab, errors: e3.errors }
        );

        /* #253 A6-01: skinsAndDeals.js loaded but one of its shop scripts failed (no SpecialDeals, no batch loading):
         * clicks only warned in the console. A click tells it and loads skinsAndDeals.js again through the one loader,
         * at most twice; a click while its shop scripts still load waits for them */
        {
            const e4 = mkColdEnv();
            const ids: string[] = [];
            const d4: Array<{ resolve(): void; reject(e: Error): void }> = [];
            e4.ctx._lmLoader = {
                isLoaded: (id) => id === 'specialDeals',
                load: (id) => { ids.push(id); return new Promise<void>((resolve, reject) => { d4.push({ resolve, reject }); }); }
            };
            const shop = (e4.ctx.LM as unknown as { shop: { _lmBatchPending?: boolean } }).shop;
            shop._lmBatchPending = true;
            e4.ctx.BeforeSpecialDeals!('deals');
            const whilePending = ids.length + '/' + e4.errors.length;
            shop._lmBatchPending = false;
            e4.ctx.BeforeSpecialDeals!('deals');
            e4.ctx.BeforeSpecialDeals!('deals'); /* while the reload loads: nothing more */
            if (d4[0]) d4[0].resolve();
            await Promise.resolve(); await Promise.resolve();
            e4.ctx.BeforeSpecialDeals!('deals');
            if (d4[1]) d4[1].reject(new Error('net err'));
            await Promise.resolve(); await Promise.resolve();
            e4.ctx.BeforeSpecialDeals!('deals');
            check('#253 A6-01: a click after a shop script of skinsAndDeals.js failed shows the load error and loads it again through _lmLoader.load (at most 2 reloads); none while its scripts still load',
                whilePending === '0/0' && ids.join() === 'specialDeals.retry1,specialDeals.retry2' && e4.errors.length === 4 &&
                e4.errors.every((m) => m === 'lmx.ex.shopLoadFailed') && e4.ctx._specialDealsScriptLoading === false,
                { whilePending, ids, errors: e4.errors, loading: e4.ctx._specialDealsScriptLoading });
        }
    }

    /* ═══ 6. #69 soft purchase confirmation revalidation (skin & deal): fail closed, changed price/config/UID/gen ═══ */
    {
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const resSrc = rd('LMexpress/modules/shop/skin-config-resolver.js');
        const buySrc = rd('LMexpress/modules/shop/shop-buy-skin.js');
        const paySrc = rd('LMexpress/modules/shop/shop-payment.js');

        type SoftClickHandler = (ev: { preventDefault(): void; stopPropagation(): void }) => void;
        interface SoftEl {
            id: string;
            style: Record<string, string>;
            className: string;
            innerHTML: string;
            textContent: string;
            src: string;
            disabled: boolean;
            readonly isConnected: boolean;
            readonly parentNode: unknown;
            on: Record<string, SoftClickHandler[]>;
            setAttribute(): void;
            remove(): void;
            appendChild(): void;
            querySelectorAll(): unknown[];
            querySelector(): null;
            addEventListener(ev: string, fn: SoftClickHandler): void;
        }
        const mkSoftEnv = (opts?: { oldCfg?: boolean; withValidator?: boolean }) => {
            const o = opts || {};
            const els: Record<string, SoftEl> = {};
            const toasts: string[] = [];
            const transports: unknown[] = [];
            const regs: string[] = [];
            let modal: SoftEl | null = null;
            let dealConfirmCb: (() => void) | null = null;
            const mkEl = (id: string): SoftEl => ({
                id, style: {}, className: '', innerHTML: '', textContent: '', src: '', disabled: false,
                get isConnected() { return this === modal; },
                get parentNode() { return this === modal ? ctx.document.body : null; },
                on: {}, setAttribute() { }, remove() { if (this === modal) modal = null; delete els[id]; },
                appendChild() { }, querySelectorAll() { return []; }, querySelector() { return null; },
                addEventListener(ev, fn) { (this.on[ev] = this.on[ev] || []).push(fn); }
            });
            const cfgA = {
                gameConfig: {
                    'Gameplay - Equippable Skins': [{ productId: 'skin_test', image: 'skin_test.png', cellColor: '#f00' }],
                    'Shop - Skins': [{ productId: 'skin_test', referenceValue: 'com.miniclip.agar.io.skin_test' }],
                    'Wallet - Offerable Bundles': [{ bundleId: 'offer_test' }],
                    'Wallet - Soft Purchases': [
                        { id: 'com.miniclip.agar.io.skin_test', currencyProductId: 'coins', currencyAmount: 500 },
                        { id: 'com.miniclip.agar.io.deal_test', currencyProductId: 'dna', currencyAmount: 200 }
                    ]
                }
            };
            const ctx: {
                console: { log(): void; warn(): void; error(): void };
                Array: ArrayConstructor; Object: ObjectConstructor; String: StringConstructor; Number: NumberConstructor; Math: Math; RegExp: RegExpConstructor; URL: typeof URL; Date: DateConstructor;
                setTimeout: () => number; clearTimeout(): void;
                $: ReturnType<typeof makeJq>;
                LM: {
                    auth: { isLoggedIn(): boolean; hasValidUID(): boolean };
                    shop: {
                        _lmsdT: (k: string) => string; _lmsdE: (k: string) => string; lmShopMsg: (c: string, k: string) => string;
                        getShopTheme: () => Record<string, string>;
                        escHtml: (s: unknown) => string;
                        setSkinBuyButtonPending(): void; setDealButtonsEnabled(): void; updateDealsBalance(): void;
                        _showDealBuyConfirmationModal: (t: unknown, p: unknown, cb: () => void) => void;
                        buySkin?: (id: string) => boolean;
                        buyDealSoft?: (id: string, price: number, cur: string) => void;
                        buyDealBundle?: (id: string, name: string) => boolean | void;
                    };
                };
                toastr: { error(m: string): void; warning(m: string): void; info(m: string): void; success(): void };
                document: {
                    getElementById(id: string): SoftEl | null;
                    querySelectorAll(): unknown[];
                    createElement(tag: string): SoftEl;
                    body: { appendChild(e: SoftEl): void; removeChild(e: SoftEl): void };
                };
                loggedIn: boolean;
                agarioUID: string;
                agarioEncodedUID: string;
                master: { authGeneration: number };
                legendmod: { _connectSeq: number; connectionOpened: boolean; isSocketOpen(): boolean };
                core: { proxyMobileData(buf: unknown): void };
                application: { user: { coins: number; dna: number }; softPurchase(id: string): boolean; sendProto(type: number, payload: unknown): boolean };
                _lmRegisterSoftPurchase: (id: string, c?: unknown) => boolean;
                softPurchase: (id: string, c?: unknown) => boolean;
                lmAccountReady?: () => boolean;
                GameConfiguration: typeof cfgA;
                agarversion: string;
                LM_CDN_BASE: () => string;
                LM_CONFIG_URL: () => string;
                MiniclipConfigDestination: string;
                _lmRoomShopOff: () => boolean;
                window?: unknown; self?: unknown;
            } = {
                console: { log() { }, warn() { }, error() { } },
                Array, Object, String, Number, Math, RegExp, URL, Date,
                setTimeout: () => 0, clearTimeout() { },
                $: makeJq({}),
                LM: {
                    auth: { isLoggedIn: () => !!ctx.loggedIn, hasValidUID: () => !!ctx.loggedIn && String(ctx.agarioUID || '').length >= 8 },
                    shop: {
                        _lmsdT: (k) => k, _lmsdE: (k) => k, lmShopMsg: (c, k) => c + ':' + k,
                        getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa', b1: '#0af', b3: '#85e' }),
                        escHtml: (s) => String(s),
                        setSkinBuyButtonPending() { }, setDealButtonsEnabled() { }, updateDealsBalance() { },
                        _showDealBuyConfirmationModal: (_t, _p, cb) => { dealConfirmCb = cb; }
                    }
                },
                toastr: { error: (m) => { toasts.push('err:' + m); }, warning: (m) => { toasts.push('warn:' + m); }, info: (m) => { toasts.push('info:' + m); }, success() { } },
                document: {
                    getElementById: (id) => id === 'skin-confirm-modal' ? modal : (els[id] = els[id] || mkEl(id)),
                    querySelectorAll: () => [],
                    createElement: (tag) => { const e = mkEl(tag); return e; },
                    body: {
                        appendChild(e) { for (const k of Object.keys(els)) if (k.startsWith('skin-confirm-')) delete els[k]; modal = e; },
                        removeChild(e) { if (modal === e) modal = null; }
                    }
                },
                loggedIn: true,
                agarioUID: 'uid_initial_12345',
                agarioEncodedUID: 'enc_initial_12345',
                master: { authGeneration: 1 },
                legendmod: { _connectSeq: 1, connectionOpened: true, isSocketOpen: () => true },
                core: { proxyMobileData: (buf) => { transports.push(buf); } },
                application: { user: { coins: 9999, dna: 9999 }, softPurchase: (id) => { transports.push('app:' + id); return true; }, sendProto: (t, p) => { transports.push('proto' + t + ':' + (p as { offerBundleRequestField: { bundleId: string } }).offerBundleRequestField.bundleId); return true; } },
                _lmRegisterSoftPurchase: (id) => { regs.push(id); return true; },
                softPurchase: (id, c) => {
                    if (ctx.lmAccountReady && !ctx.lmAccountReady()) return false;
                    if (!ctx._lmRegisterSoftPurchase(id, c)) return false;
                    return ctx.application.softPurchase(id) !== false;
                },
                GameConfiguration: cfgA,
                agarversion: 'v15/12000/',
                LM_CDN_BASE: () => 'https://cdn.test/' + ctx.agarversion,
                LM_CONFIG_URL: () => 'https://configs.test/' + ctx.agarversion + 'GameConfiguration.json',
                MiniclipConfigDestination: o.oldCfg ? 'https://configs.test/v15/9000/GameConfiguration.json' : 'https://configs.test/v15/12000/GameConfiguration.json',
                _lmRoomShopOff: () => false
            };
            ctx.window = ctx; ctx.self = ctx;
            vm.createContext(ctx);
            testHelpers.loadNamespace(ctx);
            if (o.withValidator !== false) vm.runInContext(valSrc, ctx, { filename: 'shop-config-validation.js' });
            vm.runInContext(rd('LMexpress/modules/shop/shop-button-helpers.js'), ctx, { filename: 'shop-button-helpers.js' });
            vm.runInContext(resSrc, ctx, { filename: 'skin-config-resolver.js' });
            vm.runInContext(buySrc, ctx, { filename: 'shop-buy-skin.js' });
            vm.runInContext(paySrc, ctx, { filename: 'shop-payment.js' });
            return {
                ctx, toasts, transports, regs, cfgA,
                skinHandler: () => els['skin-confirm-buy'].on['click'][0],
                confirmSkin: () => els['skin-confirm-buy'].on['click'][0]({ preventDefault() { }, stopPropagation() { } }),
                confirmDeal: () => { if (dealConfirmCb) dealConfirmCb(); }
            };
        };

        /* 1. Missing validator fails closed on soft skin & deal purchases */
        const m0 = mkSoftEnv({ withValidator: false });
        const b0 = m0.ctx.LM.shop.buySkin!('skin_test');
        m0.ctx.LM.shop.buyDealSoft!('com.miniclip.agar.io.deal_test', 200, 'dna');
        check(
            '#69 soft skin & deal purchases fail closed when _lmShopShowsLiveConfig validator is missing',
            b0 === false && m0.regs.length === 0 && m0.transports.length === 0 &&
            m0.toasts.filter((t) => t === 'err:shop:lmx.sd.liveConfigOnly').length === 2,
            { b0, regs: m0.regs, transports: m0.transports, toasts: m0.toasts }
        );

        /* 2. Historical config rejected upfront */
        const mHist = mkSoftEnv({ oldCfg: true });
        const bHist = mHist.ctx.LM.shop.buySkin!('skin_test');
        mHist.ctx.LM.shop.buyDealSoft!('com.miniclip.agar.io.deal_test', 200, 'dna');
        check(
            '#69 historical config rejected upfront for soft skin & deal purchases',
            bHist === false && mHist.regs.length === 0 && mHist.transports.length === 0 &&
            mHist.toasts.filter((t) => t === 'err:shop:lmx.sd.liveConfigOnly').length === 2,
            { bHist, toasts: mHist.toasts }
        );

        /* 3. Valid live offer sends correlated purchase */
        const mOk = mkSoftEnv();
        const bOk = mOk.ctx.LM.shop.buySkin!('skin_test');
        mOk.confirmSkin();
        mOk.ctx.LM.shop.buyDealSoft!('com.miniclip.agar.io.deal_test', 200, 'dna');
        mOk.confirmDeal();
        check(
            '#69 valid live skin & deal confirmation executes and sends correlated softPurchase once each',
            bOk === true && mOk.regs.join() === 'com.miniclip.agar.io.skin_test,com.miniclip.agar.io.deal_test' &&
            mOk.transports.join() === 'app:com.miniclip.agar.io.skin_test,app:com.miniclip.agar.io.deal_test',
            { bOk, regs: mOk.regs, transports: mOk.transports, toasts: mOk.toasts }
        );

        /* the purchase's owner calls none of its callbacks when the connection or login was replaced while
         * it waited (agar-actions.js ownerCurrent): the deal Buy buttons stayed disabled (also after the Shop
         * was closed and opened again) and the skin's Buy button kept "Buying". The settle poller of
         * modal-chrome.js gives them back, once */
        {
            const mRel = mkSoftEnv();
            const dealStates: boolean[] = [], skinStates: boolean[] = [];
            const polls: Array<{ id: unknown; fn: () => void }> = [];
            const relShop = mRel.ctx.LM.shop as Record<string, unknown>;
            relShop['setDealButtonsEnabled'] = (on: boolean) => { dealStates.push(on); };
            relShop['setSkinBuyButtonPending'] = (_id: unknown, pending: boolean) => { skinStates.push(pending); };
            (mRel.ctx as unknown as Record<string, unknown>)['_lmRestoreWhenPurchaseSettled'] = (id: unknown, fn: () => void) => { polls.push({ id, fn }); };
            mRel.ctx.LM.shop.buyDealSoft!('com.miniclip.agar.io.deal_test', 200, 'dna');
            mRel.confirmDeal();
            mRel.ctx.LM.shop.buySkin!('skin_test');
            mRel.confirmSkin();
            const heldBusy = dealStates.join() === 'false' && skinStates.join() === 'true';
            polls.forEach((p) => { p.fn(); p.fn(); });
            check('shop purchase whose connection or login was replaced: the settle poller gives the deal and skin Buy buttons back, once each',
                heldBusy && polls.length === 2 && dealStates.join() === 'false,true' && skinStates.join() === 'true,false',
                { polls: polls.map((p) => p.id), dealStates, skinStates });
        }

        const mStale = mkSoftEnv();
        const click = { preventDefault() { }, stopPropagation() { } };
        mStale.ctx.LM.shop.buySkin!('skin_test');
        const first = mStale.skinHandler();
        mStale.ctx.LM.shop.buySkin!('skin_test');
        const second = mStale.skinHandler();
        first(click);
        check('shop confirmation: replacement rejects detached skin button without sending', mStale.regs.length === 0 && mStale.transports.length === 0);
        second(click); second(click);
        check('shop confirmation: current skin button can be consumed only once', mStale.regs.length === 1 && mStale.transports.length === 1);
        mStale.ctx.LM.shop.buySkin!('skin_test');
        const removed = mStale.skinHandler();
        mStale.ctx.document.getElementById('skin-confirm-modal')!.remove();
        removed(click);
        check('shop confirmation: externally removed skin confirmation cannot execute', mStale.regs.length === 1 && mStale.transports.length === 1);

        /* 4. Changed price, GameConfiguration object, UID, authGeneration, or _connectSeq between confirm and send:
         * rejected before _lmRegisterSoftPurchase or transport */
        const mutCases: Array<[string, (c: ReturnType<typeof mkSoftEnv>['ctx']) => void]> = [
            ['changed price in live config', (c) => {
                c.GameConfiguration.gameConfig['Wallet - Soft Purchases'][0].currencyAmount = 9999;
                c.GameConfiguration.gameConfig['Wallet - Soft Purchases'][1].currencyAmount = 9999;
            }],
            ['replaced GameConfiguration', (c) => {
                c.GameConfiguration = JSON.parse(JSON.stringify(c.GameConfiguration)) as typeof c.GameConfiguration;
            }],
            ['switched to historical config', (c) => {
                c.MiniclipConfigDestination = 'https://configs.test/v15/9000/GameConfiguration.json';
            }],
            ['UID changed', (c) => { c.agarioUID = 'uid_other_account'; }],
            ['authGeneration changed', (c) => { c.master.authGeneration = 2; }],
            ['connectionGeneration changed', (c) => { c.legendmod._connectSeq = 2; }],
            ['room shop disabled', (c) => { c._lmRoomShopOff = () => true; }]
        ];
        for (const [label, mutate] of mutCases) {
            const mCh = mkSoftEnv();
            mCh.ctx.LM.shop.buySkin!('skin_test');
            mCh.ctx.LM.shop.buyDealSoft!('com.miniclip.agar.io.deal_test', 200, 'dna');
            mutate(mCh.ctx);
            mCh.confirmSkin();
            mCh.confirmDeal();
            check(
                '#69 ' + label + ' between confirm and send rejects both skin & deal (no pending reg, no transport)',
                mCh.regs.length === 0 && mCh.transports.length === 0,
                { regs: mCh.regs, transports: mCh.transports, toasts: mCh.toasts }
            );
        }

        /* an offer bundle (opcode 77): one request per bundle while its answer is out (the deals grid rebuilds with
         * enabled Buy buttons), and a login, reconnect or config change since the confirmation opened cancels it */
        {
            const mB = mkSoftEnv();
            mB.ctx.LM.shop.buyDealBundle!('offer_test', 'Offer');
            mB.confirmDeal();
            const again = mB.ctx.LM.shop.buyDealBundle!('offer_test', 'Offer');
            mB.confirmDeal();
            check('offer bundle: a second request for the same bundle while the first waits is not sent',
                again === false && mB.transports.join() === 'proto77:offer_test', { again, transports: mB.transports });
            const bMut: Array<[string, (c: ReturnType<typeof mkSoftEnv>['ctx']) => void]> = [
                ['UID changed', (c) => { c.agarioUID = 'uid_other_account'; }],
                ['authGeneration changed', (c) => { c.master.authGeneration = 2; }],
                ['connectionGeneration changed', (c) => { c.legendmod._connectSeq = 2; }],
                ['replaced GameConfiguration', (c) => { c.GameConfiguration = JSON.parse(JSON.stringify(c.GameConfiguration)) as typeof c.GameConfiguration; }]
            ];
            for (const [label, mutate] of bMut) {
                const mC = mkSoftEnv();
                mC.ctx.LM.shop.buyDealBundle!('offer_test', 'Offer');
                mutate(mC.ctx);
                mC.confirmDeal();
                check('offer bundle: ' + label + ' between confirm and send cancels it', mC.transports.length === 0, { transports: mC.transports });
            }
        }
    }

    /* ═══ 7. #69 Part A: real LoadGameConfiguration, _fetchConfigFallback, shop-config-validation & provenance ═══ */
    {
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const gridSrc = rd('LMexpress/modules/shop/skin-grid-helpers.js');
        const loaderSrc = rd('LMexpress/modules/shop/shop-config-loader.js');
        const resSrc = rd('LMexpress/modules/shop/skin-config-resolver.js');
        const buySrc = rd('LMexpress/modules/shop/shop-buy-skin.js');
        const paySrc = rd('LMexpress/modules/shop/shop-payment.js');
        const dealsSrc = rd('LMexpress/modules/shop/shop-deals-grid.js');

        interface PartACfg {
            _tag: string;
            _lmConfigMeta?: { url: string; verified: boolean };
            gameConfig: {
                'Gameplay - Equippable Skins': Array<{ productId: string; image: string; cellColor: string }>;
                'Shop - Skins': Array<{ productId: string; referenceValue: string }>;
                'Wallet - Soft Purchases': Array<{ id: string; currencyProductId: string; currencyAmount: number }>;
                'Wallet - In-App Purchases': Array<{ id: string; bundleId: string }>;
                'Visual - Bundles': Array<{ bundleId: string; description: string }>;
                'Wallet - Product Bundles': unknown[];
                'Wallet - Offerable Bundles': Array<{ bundleId: string }>;
            };
        }
        const mkCfg = (tag: string, bundleId: string, price: number, extraIap?: Array<{ id: string; bundleId: string }>): PartACfg => ({
            _tag: tag,
            gameConfig: {
                'Gameplay - Equippable Skins': [{ productId: 'skin_test', image: 'skin_test.png', cellColor: '#f00' }],
                'Shop - Skins': [{ productId: 'skin_test', referenceValue: 'com.miniclip.agar.io.skin_test' }],
                'Wallet - Soft Purchases': [
                    { id: 'com.miniclip.agar.io.skin_test', currencyProductId: 'coins', currencyAmount: price },
                    { id: 'com.miniclip.agar.io.deal_test', currencyProductId: 'dna', currencyAmount: price }
                ],
                'Wallet - In-App Purchases': [
                    { id: 'com.miniclip.agar.io.iap_shared', bundleId: bundleId }
                ].concat(extraIap || []),
                'Visual - Bundles': [{ bundleId: bundleId, description: tag }],
                'Wallet - Product Bundles': [],
                'Wallet - Offerable Bundles': [{ bundleId: 'offer_only_bundle' }]
            }
        });

        interface PartAAjaxReq {
            url: string;
            success: (cfg: PartACfg) => void;
            error: (err: Error) => void;
        }
        interface PartAEl {
            id: string;
            options: unknown[];
            style: Record<string, string>;
            innerHTML: string;
            value: string;
            disabled: boolean;
            on: Record<string, Array<(...a: unknown[]) => void>>;
            setAttribute(): void;
            remove(): void;
            appendChild(): void;
            contains: () => boolean;
            querySelectorAll(): unknown[];
            querySelector(): null;
            addEventListener(ev: string, fn: (...a: unknown[]) => void): void;
        }
        const mkPartAEnv = (opts?: { initialUrl?: string; chosen?: boolean; activeTab?: string; agarversion?: string; cdn?: string; master?: Record<string, unknown> }) => {
            const o = opts || {};
            const ajaxCalls: PartAAjaxReq[] = [];
            const warns: string[] = [];
            const toasts: string[] = [];
            const softRegs: string[] = [];
            const softSends: string[] = [];
            const iapSends: string[] = [];
            const renders: { sd: number; deals: number; skins: number; dealsCfg: PartACfg | null } = { sd: 0, deals: 0, skins: 0, dealsCfg: null };
            const els: Record<string, PartAEl> = {};
            let dealConfirmCb: (() => void) | null = null;
            let modalEl: PartAEl | null = null;
            const mkEl = (id: string): PartAEl => ({
                id, options: [], style: {}, innerHTML: '', value: '', disabled: false,
                on: {}, setAttribute() { }, remove() { if (this === modalEl) modalEl = null; delete els[id]; },
                appendChild() { }, contains: () => true, querySelectorAll() { return []; }, querySelector() { return null; },
                addEventListener(ev, fn) { (this.on[ev] = this.on[ev] || []).push(fn); }
            });
            let urlInputVal = o.initialUrl || 'https://configs.test/v15/12000/GameConfiguration.json';
            const $ = ((sel: string) => {
                const api: JqApi = {
                    length: 0,
                    off() { return api; }, on() { return api; }, css() { return api; }, text() { return api; },
                    html() { return api; }, show() { return api; }, addClass() { return api; }, hide() { return api; }, append() { return api; },
                    remove() { return api; }, trigger() { return api; },
                    attr(k?: string) { return (sel === '#specialShopModal .shop-tab.active' && k === 'data-tab') ? (o.activeTab || 'deals') : ''; },
                    val(v?: string) { if (v === undefined) return sel === '#GameConfigurationUrl' ? urlInputVal : ''; if (sel === '#GameConfigurationUrl') urlInputVal = String(v); return api; }
                };
                return api;
            }) as ((sel: string) => JqApi) & { ajax: (req: PartAAjaxReq) => void };
            $.ajax = (req) => { ajaxCalls.push(req); };
            const ctx: {
                console: { log(): void; warn(...a: unknown[]): void; error(): void };
                Array: ArrayConstructor; Object: ObjectConstructor; String: StringConstructor; Number: NumberConstructor; Math: Math; RegExp: RegExpConstructor;
                URL: typeof URL; Promise: PromiseConstructor; WeakMap: WeakMapConstructor; WeakSet: WeakSetConstructor; JSON: JSON;
                isFinite: typeof isFinite; setTimeout: () => number; clearTimeout(): void;
                $: typeof $; jQuery: typeof $;
                LM: {
                    auth: { isLoggedIn(): boolean; hasValidUID(): boolean };
                    shop: {
                        _lmsdT: (k: string) => string; _lmsdE: (k: string) => string; lmShopMsg: (c: string, k: string) => string;
                        getShopTheme: () => Record<string, string>;
                        escHtml: (s: unknown) => string;
                        setSkinBuyButtonPending(): void; setDealButtonsEnabled(): void;
                        updateDealsBalance(): void; updateUploadBalance(): void;
                        _showDealBuyConfirmationModal: (t: unknown, p: unknown, cb: () => void) => void;
                        populateSD(): void;
                        populateSkins(): void;
                        populateDealsGrid(): void;
                        _lmInvalidateConfigLoads?: (url: string) => void;
                        buyDealSoft?: (id: string, price: number, cur: string) => boolean;
                        buySkin?: (id: string) => boolean;
                        openOfficialAgarIAP?: (id: string, opts: { riskAccepted: boolean }) => boolean;
                        buyDealBundle?: (id: string, name: string) => boolean;
                    };
                };
                toastr: { error(m: string): void; warning(m: string): void; info(m: string): void; success(): void };
                document: {
                    getElementById(id: string): PartAEl | null;
                    querySelectorAll(): unknown[];
                    createElement(tag: string): PartAEl;
                    body: { appendChild(e: PartAEl): void };
                };
                loggedIn: boolean; agarioUID: string; agarioEncodedUID: string;
                agarversion: string; LM_CONFIG_CDN: string; LM_CDN_BASE: () => string; LM_CONFIG_URL: () => string;
                MiniclipConfigDestination: string;
                _lmShopConfigUrlChosen: boolean;
                _lmRoomShopOff: () => boolean;
                master: Record<string, unknown>;
                legendmod: { _connectSeq: number; connectionOpened: boolean; isSocketOpen(): boolean };
                agarApp: { API: { makePurchase(id: string): boolean } };
                Core: { user: { xsollaToken: string }; services: { shop: { _payModel: { getCurrencyCode(): string } } } };
                core: { proxyMobileData(): boolean };
                application: { user: { coins: number; dna: number }; softPurchase(id: string): boolean };
                _lmRegisterSoftPurchase: (id: string, c?: unknown) => boolean;
                softPurchase: (id: string, c?: unknown) => boolean;
                window?: unknown; self?: unknown;
                populateSD?: () => void;
                populateDealsGrid?: () => void;
                populateSkins?: () => void;
                _runRealDealsGrid?: string;
                GameConfiguration?: PartACfg | null;
                LMGameConfiguration?: PartACfg;
                LMGameConfigurationReady?: (Promise<unknown> & { _lmRequestedUrl?: string; _lmResolvedUrl?: string }) | undefined;
                _lmLiveIAPMap?: Record<string, string>;
                _isLoadingGameConfig?: boolean;
                _lmShopShowsLiveConfig?: () => boolean;
                LoadGameConfiguration?: () => void;
            } = {
                console: { log() { }, warn: (...a) => { warns.push(a.join(' ')); }, error() { } },
                Array, Object, String, Number, Math, RegExp, URL, Promise, WeakMap, WeakSet, JSON,
                isFinite, setTimeout: () => 0, clearTimeout() { },
                $: $, jQuery: $,
                LM: {
                    auth: { isLoggedIn: () => true, hasValidUID: () => true },
                    shop: {
                        _lmsdT: (k) => k, _lmsdE: (k) => k, lmShopMsg: (c, k) => c + ':' + k,
                        getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa', b1: '#0af', b3: '#85e' }),
                        escHtml: (s) => String(s),
                        setSkinBuyButtonPending() { }, setDealButtonsEnabled() { },
                        updateDealsBalance() { }, updateUploadBalance() { },
                        _showDealBuyConfirmationModal: (_t, _p, cb) => { dealConfirmCb = cb; },
                        populateSD() { renders.sd++; },
                        populateSkins() { renders.skins++; },
                        populateDealsGrid() { renders.deals++; renders.dealsCfg = ctx.GameConfiguration || null; }
                    }
                },
                toastr: { error: (m) => { toasts.push('err:' + m); }, warning: (m) => { toasts.push('warn:' + m); }, info: (m) => { toasts.push('info:' + m); }, success() { } },
                document: {
                    getElementById: (id) => id === 'skin-confirm-modal' ? modalEl : (els[id] = els[id] || mkEl(id)),
                    querySelectorAll: () => [],
                    createElement: (tag) => mkEl(tag),
                    body: { appendChild(e) { modalEl = e; } }
                },
                loggedIn: true,
                agarioUID: 'uid_shop_a_12345',
                agarioEncodedUID: 'enc_shop_a_12345',
                agarversion: o.agarversion || 'v15/12000/',
                LM_CONFIG_CDN: o.cdn || 'https://configs.test',
                LM_CDN_BASE: () => ctx.LM_CONFIG_CDN + '/' + ctx.agarversion,
                LM_CONFIG_URL: () => ctx.LM_CDN_BASE() + 'GameConfiguration.json',
                MiniclipConfigDestination: o.initialUrl || 'https://configs.test/v15/12000/GameConfiguration.json',
                _lmShopConfigUrlChosen: !!o.chosen,
                _lmRoomShopOff: () => false,
                master: o.master || { authGeneration: 1 },
                legendmod: { _connectSeq: 1, connectionOpened: true, isSocketOpen: () => true },
                agarApp: {
                    API: {
                        makePurchase: (id) => { iapSends.push(id); return true; }
                    }
                },
                Core: {
                    user: { xsollaToken: 'xsolla_tok_valid_12345' },
                    services: {
                        shop: {
                            _payModel: { getCurrencyCode: () => 'USD' }
                        }
                    }
                },
                core: { proxyMobileData: () => true },
                application: { user: { coins: 9999, dna: 9999 }, softPurchase: (id) => { softSends.push(id); return true; } },
                _lmRegisterSoftPurchase: (id) => { softRegs.push(id); return true; },
                softPurchase: (id, c) => {
                    if (!ctx._lmRegisterSoftPurchase(id, c)) return false;
                    return ctx.application.softPurchase(id) !== false;
                }
            };
            ctx.window = ctx; ctx.self = ctx;
            vm.createContext(ctx);
            testHelpers.loadNamespace(ctx);
            vm.runInContext(valSrc, ctx, { filename: 'shop-config-validation.js' });
            vm.runInContext(rd('LMexpress/modules/shop/shop-button-helpers.js'), ctx, { filename: 'shop-button-helpers.js' });
            vm.runInContext(resSrc, ctx, { filename: 'skin-config-resolver.js' });
            vm.runInContext(buySrc, ctx, { filename: 'shop-buy-skin.js' });
            vm.runInContext(paySrc, ctx, { filename: 'shop-payment.js' });
            vm.runInContext(gridSrc, ctx, { filename: 'skin-grid-helpers.js' });
            vm.runInContext(loaderSrc, ctx, { filename: 'shop-config-loader.js' });
            /* Re-attach test render spies on LM.shop + window (after skin-grid-helpers defined its own populateSD) */
            ctx.LM.shop.populateSD = ctx.populateSD = () => { renders.sd++; };
            ctx.LM.shop.populateDealsGrid = ctx.populateDealsGrid = () => { renders.deals++; renders.dealsCfg = ctx.GameConfiguration || null; };
            ctx.LM.shop.populateSkins = ctx.populateSkins = () => { renders.skins++; };
            ctx._runRealDealsGrid = dealsSrc;
            return {
                ctx, ajaxCalls, warns, toasts, softRegs, softSends, iapSends, renders, els, urlInputVal: () => urlInputVal,
                confirmDeal: () => { if (dealConfirmCb) dealConfirmCb(); },
                switchDest: (url: string, chosen: boolean) => {
                    ctx._lmShopConfigUrlChosen = !!chosen;
                    ctx.GameConfiguration = null;
                    ctx.LM.shop._lmInvalidateConfigLoads!(url);
                    ctx.MiniclipConfigDestination = url;
                    ctx.LoadGameConfiguration!();
                },
                trySoftDeal: (price: number) => ctx.LM.shop.buyDealSoft!('com.miniclip.agar.io.deal_test', price, 'dna'),
                trySkin: () => ctx.LM.shop.buySkin!('skin_test'),
                tryIAP: (id?: string) => ctx.LM.shop.openOfficialAgarIAP!(id || 'com.miniclip.agar.io.iap_shared', { riskAccepted: true })
            };
        };

        const urlHistA = 'https://configs.test/v15/9000/GameConfiguration.json';
        const urlLiveB = 'https://configs.test/v15/12000/GameConfiguration.json';
        const urlLiveV2 = 'https://configs.test/v15/13000/GameConfiguration.json';

        /* 1 & 2: Historical A started, switched to live B, B completes before A; late A error/success ignored; same-dest coalesces */
        {
            const env = mkPartAEnv({ initialUrl: urlHistA, chosen: true });
            const cfgA = mkCfg('A-hist', 'bundle_shared', 100, [{ id: 'com.miniclip.agar.io.old_only', bundleId: 'old_b' }]);
            const cfgB = mkCfg('B-live', 'bundle_shared', 500, [{ id: 'com.miniclip.agar.io.live_only', bundleId: 'live_b' }]);
            env.ctx.LoadGameConfiguration!();
            env.ctx.LoadGameConfiguration!();
            const ajaxAfterCoalesce = env.ajaxCalls.length;
            env.switchDest(urlLiveB, false);
            const ajaxOnB = env.ajaxCalls.length;
            const pendSkin = env.trySkin();
            const pendIAP = env.tryIAP();
            env.ajaxCalls[1].success(cfgB);
            const cfgAfterB = env.ctx.GameConfiguration;
            const liveMapAfterB = Object.assign({}, env.ctx._lmLiveIAPMap || {});
            const rendersAfterB = env.renders.deals;
            env.ajaxCalls[0].success(cfgA);
            check(
                '#69 Part A: B completes before old A -> coalesces same dest, rejects while pending, stale A ignored (cfg/liveMap/renders preserved)',
                ajaxAfterCoalesce === 1 && ajaxOnB === 2 && !pendSkin && !pendIAP && env.iapSends.length === 0 && env.softRegs.length === 0 &&
                cfgAfterB === cfgB && env.ctx.GameConfiguration === cfgB && env.renders.dealsCfg === cfgB &&
                liveMapAfterB['com.miniclip.agar.io.live_only'] === 'live_b' &&
                env.ctx._lmLiveIAPMap!['com.miniclip.agar.io.live_only'] === 'live_b' &&
                !(env.ctx._lmLiveIAPMap!['com.miniclip.agar.io.old_only']) &&
                env.renders.deals === rendersAfterB && !env.ctx._isLoadingGameConfig,
                { ajaxAfterCoalesce, ajaxOnB, pendSkin, pendIAP, tag: env.ctx.GameConfiguration && env.ctx.GameConfiguration._tag, deals: env.renders.deals, liveMap: env.ctx._lmLiveIAPMap }
            );
        }

        /* 2b: Old A error while B is pending must NOT clear B loading or log stale warning */
        {
            const env = mkPartAEnv({ initialUrl: urlLiveB, chosen: false });
            const cfgB = mkCfg('B-hist', 'bundle_hist', 250);
            env.ctx.LoadGameConfiguration!(); /* req 0: live B (pending) */
            env.switchDest(urlHistA, true); /* req 1: hist A (pending) */
            const warnsBefore = env.warns.length;
            const toastsBefore = env.toasts.length;
            env.ajaxCalls[0].error(new Error('old timeout'));
            const warnsAfterOldError = env.warns.length;
            const toastsAfterOldError = env.toasts.length;
            const stillLoading = env.ctx._isLoadingGameConfig;
            const pendWhileB = env.tryIAP();
            const pendBundle = env.ctx.LM.shop.buyDealBundle!('offer_only_bundle', 'Offer');
            env.ajaxCalls[1].success(cfgB);
            check(
                '#69 Part A: old failure while B pending leaves B loading, emits no stale warn/toast, pending rejects IAP & bundle, B completes cleanly',
                stillLoading === true && !pendWhileB && pendBundle === false &&
                warnsAfterOldError === warnsBefore && toastsAfterOldError === toastsBefore &&
                env.ctx.GameConfiguration === cfgB && !env.ctx._isLoadingGameConfig,
                { stillLoading, pendWhileB, pendBundle, warnsBefore, warnsAfterOldError, toastsBefore, toastsAfterOldError, cfg: env.ctx.GameConfiguration && env.ctx.GameConfiguration._tag }
            );
        }

        /* 3: A -> B -> A invalidates earlier A and B */
        {
            const env = mkPartAEnv({ initialUrl: urlHistA, chosen: true });
            const cfgA1 = mkCfg('A1', 'b', 100);
            const cfgB = mkCfg('B', 'b', 200);
            const cfgA2 = mkCfg('A2', 'b', 300);
            env.ctx.LoadGameConfiguration!(); /* req 0 -> A1 */
            env.switchDest(urlLiveB, false); /* req 1 -> B */
            env.switchDest(urlHistA, true); /* req 2 -> A2 */
            env.ajaxCalls[0].success(cfgA1);
            env.ajaxCalls[1].success(cfgB);
            const cfgBeforeA2 = env.ctx.GameConfiguration;
            const loadingBeforeA2 = env.ctx._isLoadingGameConfig;
            env.ajaxCalls[2].success(cfgA2);
            check(
                '#69 Part A: A->B->A invalidates superseded A1 and B; only second A2 commits',
                env.ajaxCalls.length === 3 && cfgBeforeA2 === null && loadingBeforeA2 === true &&
                env.ctx.GameConfiguration === cfgA2 && !env.ctx._isLoadingGameConfig,
                { ajaxLen: env.ajaxCalls.length, cfgBeforeA2, loadingBeforeA2, tag: env.ctx.GameConfiguration && env.ctx.GameConfiguration._tag }
            );
        }

        /* 4: Old async result after new synchronous cache hit (verified LMGameConfiguration) */
        {
            const env = mkPartAEnv({ initialUrl: urlHistA, chosen: true });
            const cfgA = mkCfg('A-async', 'b_old', 100);
            const cfgLiveCached = mkCfg('B-sync-master', 'b_live', 500, [{ id: 'com.miniclip.agar.io.master_iap', bundleId: 'b_live' }]);
            Object.defineProperty(cfgLiveCached, '_lmConfigMeta', { value: { url: urlLiveB, verified: true }, configurable: true, enumerable: false });
            env.ctx.LMGameConfiguration = cfgLiveCached;
            env.ctx.LoadGameConfiguration!(); /* req 0 -> A async */
            env.switchDest(urlLiveB, false); /* req 1 -> B sync hit! */
            const syncHitOk = env.ctx.GameConfiguration === cfgLiveCached && env.ajaxCalls.length === 1 && !env.ctx._isLoadingGameConfig;
            env.ajaxCalls[0].success(cfgA);
            const iapAccepted = env.tryIAP('com.miniclip.agar.io.master_iap');
            check(
                '#69 Part A: old async result after new synchronous verified cache hit does not overwrite or block live IAP',
                syncHitOk && env.ctx.GameConfiguration === cfgLiveCached && env.renders.dealsCfg === cfgLiveCached &&
                env.ctx._lmLiveIAPMap!['com.miniclip.agar.io.master_iap'] === 'b_live' && iapAccepted === true && env.iapSends.length === 1,
                { syncHitOk, tag: env.ctx.GameConfiguration && env.ctx.GameConfiguration._tag, iapAccepted, iapSends: env.iapSends }
            );
        }

        /* 5: Shared promise (LMGameConfigurationReady) stale resolve & stale reject */
        {
            const resolves: Array<(v: PartACfg) => void> = [];
            const rejects: Array<(e: Error) => void> = [];
            const resProm = new Promise<PartACfg>((r2, j2) => { resolves.push(r2); rejects.push(j2); });
            const env = mkPartAEnv({ initialUrl: urlLiveB, chosen: false });
            env.ctx.LMGameConfigurationReady = resProm;
            const cfgLive = mkCfg('shared-live', 'b_live', 500);
            const cfgHist = mkCfg('hist-win', 'b_hist', 100);
            env.ctx.LoadGameConfiguration!(); /* req 0 awaits shared promise */
            env.switchDest(urlHistA, true); /* req 1 -> hist fallback ajax */
            env.ajaxCalls[0].success(cfgHist);
            resolves[0](cfgLive);
            await Promise.resolve(); await Promise.resolve();
            const staleResolveIgnored = env.ctx.GameConfiguration === cfgHist && !env.ctx._lmLiveIAPMap;

            const rejProm = new Promise<PartACfg>((r2, j2) => { resolves.push(r2); rejects.push(j2); });
            const env2 = mkPartAEnv({ initialUrl: urlLiveB, chosen: false });
            env2.ctx.LMGameConfigurationReady = rejProm;
            env2.ctx.LoadGameConfiguration!(); /* req 0 awaits shared promise */
            env2.switchDest(urlHistA, true); /* req 1 -> ajaxCalls[0] for histA */
            const warnsBefore = env2.warns.length;
            rejects[0](new Error('shared err'));
            await Promise.resolve(); await Promise.resolve();
            const staleRejectIgnored = env2.ajaxCalls.length === 1 && env2.warns.length === warnsBefore && env2.ctx._isLoadingGameConfig === true;
            env2.ajaxCalls[0].success(cfgHist);
            check(
                '#69 Part A: shared LMGameConfigurationReady stale resolve and stale reject are both ignored',
                staleResolveIgnored && staleRejectIgnored && env2.ctx.GameConfiguration === cfgHist,
                { staleResolveIgnored, staleRejectIgnored, tag: env2.ctx.GameConfiguration && env2.ctx.GameConfiguration._tag }
            );
        }

        /* 6: Current failure clears loading without falsely making an old catalogue live; retry succeeds */
        {
            const env = mkPartAEnv({ initialUrl: urlHistA, chosen: true });
            const cfgHist = mkCfg('hist-stale', 'bundle_shared', 100);
            const cfgLive = mkCfg('live-fresh', 'bundle_shared', 500);
            env.ctx.LoadGameConfiguration!();
            env.ajaxCalls[0].success(cfgHist);
            env.ctx._lmShopConfigUrlChosen = false;
            env.ctx.MiniclipConfigDestination = urlLiveB;
            env.ctx.LoadGameConfiguration!(); /* req 1 -> ajaxCalls[1] */
            env.ajaxCalls[1].error(new Error('network down'));
            const afterFailLoading = env.ctx._isLoadingGameConfig;
            const failLiveCheck = env.ctx._lmShopShowsLiveConfig!();
            const failSoft = env.trySoftDeal(100);
            const failIAP = env.tryIAP();
            env.ctx.LoadGameConfiguration!(); /* req 2 -> ajaxCalls[2] */
            env.ajaxCalls[2].success(cfgLive);
            const retryLiveCheck = env.ctx._lmShopShowsLiveConfig!();
            const retryIAP = env.tryIAP();
            check(
                '#69 Part A: current failure clears loading without making old catalogue live; retry loads live & enables purchase',
                afterFailLoading === false && !failLiveCheck && !failSoft && !failIAP &&
                env.ctx.GameConfiguration === cfgLive && retryLiveCheck === true && retryIAP === true,
                { afterFailLoading, failLiveCheck, failSoft, failIAP, retryLiveCheck, retryIAP }
            );
        }

        /* 7 & 8: Historical vs live browsing (IAP matched policy vs mismatched IAP, soft refused on historical, unverified cache on follow-latest rejected) */
        {
            const env = mkPartAEnv({ initialUrl: urlLiveB, chosen: false, agarversion: 'v15/12000/' });
            const cfgLive = mkCfg('live-v12k', 'b_match', 500, [
                { id: 'com.miniclip.agar.io.changed_iap', bundleId: 'b_v12k' },
                { id: 'com.miniclip.agar.io.live_iap', bundleId: 'b_live_only' }
            ]);
            const cfgHistMatched = mkCfg('hist-v9k', 'b_match', 100, [
                { id: 'com.miniclip.agar.io.changed_iap', bundleId: 'b_v9k_diff' },
                { id: 'com.miniclip.agar.io.hist_only', bundleId: 'b_hist_only' }
            ]);
            env.ctx.LoadGameConfiguration!();
            env.ajaxCalls[0].success(cfgLive);
            const liveSkinOk = env.trySkin();
            env.switchDest(urlHistA, true);
            env.ajaxCalls[1].success(cfgHistMatched);
            const histSoftSkin = env.trySkin();
            const histSoftDeal = env.trySoftDeal(100);
            const histMatchedIAP = env.tryIAP('com.miniclip.agar.io.iap_shared');
            const histChangedIAP = env.tryIAP('com.miniclip.agar.io.changed_iap');
            const histOnlyIAP = env.tryIAP('com.miniclip.agar.io.hist_only');

            env.ctx._lmShopConfigUrlChosen = false;
            env.ctx.agarversion = 'v15/13000/';
            env.ctx.master['GameConfiguration'] = mkCfg('untagged-master', 'b_old', 99);
            env.ctx.LMGameConfiguration = cfgLive; /* tagged for v12k, NOT v13k! */
            env.ctx.LoadGameConfiguration!(); /* must fetch urlLiveV2 */
            const followDestUpdated = env.ctx.MiniclipConfigDestination === urlLiveV2 && env.urlInputVal() === urlLiveV2;
            const followFetchStarted = env.ajaxCalls.length === 3 && env.ajaxCalls[2].url === urlLiveV2 && !env.ctx._lmShopShowsLiveConfig!();
            const followPendSoft = env.trySkin();
            const cfgV13 = mkCfg('live-v13k', 'b_v13k', 700, [{ id: 'com.miniclip.agar.io.iap_13k', bundleId: 'b_v13k' }]);
            env.ajaxCalls[2].success(cfgV13);
            const v13LiveOk = env.ctx._lmShopShowsLiveConfig!() && env.tryIAP('com.miniclip.agar.io.iap_13k');
            check(
                '#69 Part A: historical matched IAP policy, soft refusal, and follow-latest provenance rejection of stale cache',
                liveSkinOk === true && !histSoftSkin && !histSoftDeal && histMatchedIAP === true &&
                !histChangedIAP && !histOnlyIAP && followDestUpdated && followFetchStarted && !followPendSoft && v13LiveOk === true,
                { liveSkinOk, histSoftSkin, histSoftDeal, histMatchedIAP, histChangedIAP, histOnlyIAP, followDestUpdated, followFetchStarted, followPendSoft, v13LiveOk }
            );
        }

        /* master-config.js provenance stamping verification (primary CDN vs legendmod mirror fallback) */
        {
            const mcSrc = rd('LMexpress/engine/master/master-config.js');
            interface MasterAjaxReq {
                url: string;
                doneCb: ((cfg: Record<string, unknown>) => void) | null;
                failCb: ((e: unknown) => void) | null;
            }
            const mAjax: MasterAjaxReq[] = [];
            type JqMResult = { removeAttr(): JqMResult; attr(): JqMResult; text(): JqMResult; val(): string; show(): JqMResult; hide(): JqMResult };
            type JqM = (() => JqMResult) & {
                ajax: (opts: { url: string }) => { done(fn: (cfg: Record<string, unknown>) => void): unknown; fail(fn: (e: unknown) => void): unknown };
            };
            const jqMFn = (): JqMResult => ({ removeAttr: () => jqM(), attr: () => jqM(), text: () => jqM(), val: () => '', show: () => jqM(), hide: () => jqM() });
            const jqM: JqM = Object.assign(jqMFn, {
                ajax: (opts: { url: string }) => {
                    const req: MasterAjaxReq = { url: opts.url, doneCb: null, failCb: null };
                    const p = { done(fn: (cfg: Record<string, unknown>) => void) { req.doneCb = fn; return p; }, fail(fn: (e: unknown) => void) { req.failCb = fn; return p; } };
                    mAjax.push(req);
                    return p;
                }
            });
            const mcCtx: {
                console: { log(): void; warn(): void; error(): void; debug(): void };
                Promise: PromiseConstructor;
                CustomEvent: (this: { type: string; detail: unknown }, n: string, o?: { detail?: unknown }) => void;
                document: { URL: string };
                localStorage: { getItem(): null };
                dispatchEvent(): void;
                $: typeof jqM;
                agarversion: string;
                window?: unknown;
                self?: unknown;
                LMGameConfigurationReady?: Promise<PartACfg> & { _lmRequestedUrl?: string; _lmResolvedUrl?: string };
            } = {
                console: { log() { }, warn() { }, error() { }, debug() { } },
                Promise, CustomEvent: function (n, o) { this.type = n; this.detail = o && o.detail; },
                document: { URL: 'https://www.legendmod.ml/' },
                localStorage: { getItem: () => null },
                dispatchEvent() { }, $: jqM, agarversion: 'v15/10935/'
            };
            mcCtx.window = mcCtx; mcCtx.self = mcCtx;
            vm.createContext(mcCtx);
            testHelpers.loadNamespace(mcCtx); /* window.lmUtil: utils/_namespace.js comes before master-config.js */ vm.runInContext(mcSrc, mcCtx, { filename: 'master-config.js' });
            const cdnUrl = 'https://configs-web.agario.miniclippt.com/live/v15/10935/GameConfiguration.json';
            const cfgFromPrimary = { gameConfig: {} };
            mAjax[0].doneCb!(cfgFromPrimary);
            const resolved = await mcCtx.LMGameConfigurationReady!;
            const envMeta = mkPartAEnv({ initialUrl: cdnUrl, chosen: false, agarversion: 'v15/10935/', cdn: 'https://configs-web.agario.miniclippt.com/live' });
            envMeta.ctx.LMGameConfigurationReady = mcCtx.LMGameConfigurationReady;
            envMeta.ctx.LMGameConfiguration = resolved;
            envMeta.ctx.LoadGameConfiguration!();
            /* Switching to newer agarversion v15/14000 must NOT reuse v10935 LMGameConfiguration/LMGameConfigurationReady */
            envMeta.ctx.agarversion = 'v15/14000/';
            envMeta.ctx.LoadGameConfiguration!();
            check(
                '#69 Part A: master-config.js stamps requested/resolved provenance so matching LMGameConfiguration hits fast path and newer version rejects it',
                mcCtx.LMGameConfigurationReady!._lmRequestedUrl === cdnUrl &&
                mcCtx.LMGameConfigurationReady!._lmResolvedUrl === cdnUrl &&
                resolved === (cfgFromPrimary as unknown) && !!resolved._lmConfigMeta && resolved._lmConfigMeta.url === cdnUrl &&
                envMeta.ajaxCalls.length === 1 &&
                envMeta.ajaxCalls[0].url === 'https://configs-web.agario.miniclippt.com/live/v15/14000/GameConfiguration.json',
                { req: mcCtx.LMGameConfigurationReady!._lmRequestedUrl, res: mcCtx.LMGameConfigurationReady!._lmResolvedUrl, ajax: envMeta.ajaxCalls.map((r) => r.url) }
            );
        }

        /* Cross-owner race: late master-config.js / config-economy.js / getAgarConfigIndex() must initialize gameplay
         * LMAgarGameConfiguration WITHOUT overwriting shop-owned GameConfiguration when pending, failed, or historical */
        {
            const mcSrc = rd('LMexpress/engine/master/master-config.js');
            const ceSrc = rd('LMexpress/engine/core/agar-config/config-economy.js');
            /* getAgarConfigIndex (the lazy accessor at the end of config-index.js, #80 D3) without the real rebuild */
            const ciSrc = rd('LMexpress/engine/core/agar-config/config-index.js');
            const evSrc = ciSrc.slice(ciSrc.indexOf('window.getAgarConfigIndex ='), ciSrc.indexOf('window._lmCore_config_index = true;'));
            if (ciSrc.indexOf('window.getAgarConfigIndex =') < 0) throw new Error('getAgarConfigIndex not found in config-index.js');
            interface RaceAjaxEntry {
                url: string;
                success?: ((cfg: PartACfg) => void) | undefined;
                error?: ((e: Error) => void) | undefined;
                doneCb: ((cfg: PartACfg) => void) | null;
                failCb: ((e: unknown) => void) | null;
            }
            const mAjax: RaceAjaxEntry[] = [];
            const listeners: Record<string, Array<(ev: unknown) => void>> = {};
            const sAjax: RaceAjaxEntry[] = [];
            let urlInput = 'https://configs-web.agario.miniclippt.com/live/v15/9000/GameConfiguration.json';
            const $r: ((sel: string) => JqApi & { removeAttr(): unknown }) & { ajax: (req: { url: string; success?: (cfg: PartACfg) => void; error?: (e: Error) => void }) => unknown } = Object.assign((sel: string) => {
                const o: JqApi & { removeAttr(): unknown } = {
                    length: 0, off() { return o; }, on() { return o; }, css() { return o; }, text() { return o; }, html() { return o; }, show() { return o; }, addClass() { return o; }, hide() { return o; },
                    append() { return o; }, remove() { return o; }, trigger() { return o; }, removeAttr() { return o; }, attr() { return 'deals'; },
                    val(v?: string) { if (v === undefined) return sel === '#GameConfigurationUrl' ? urlInput : ''; if (sel === '#GameConfigurationUrl') urlInput = String(v); return o; }
                };
                return o;
            }, {
                ajax: (req: { url: string; success?: (cfg: PartACfg) => void; error?: (e: Error) => void }) => {
                    const entry: RaceAjaxEntry = { url: req.url, success: req.success, error: req.error, doneCb: null, failCb: null };
                    const p = { done(fn: (cfg: PartACfg) => void) { entry.doneCb = fn; return p; }, fail(fn: (e: unknown) => void) { entry.failCb = fn; return p; } };
                    if (/10935/.test(req.url) || /mirror/i.test(req.url)) mAjax.push(entry); else sAjax.push(entry);
                    return p;
                }
            });
            const rCtx: {
                console: { log(): void; warn(): void; error(): void; debug(): void };
                Array: ArrayConstructor; Object: ObjectConstructor; String: StringConstructor; Number: NumberConstructor; Math: Math; RegExp: RegExpConstructor;
                URL: typeof URL; Promise: PromiseConstructor; WeakMap: WeakMapConstructor; WeakSet: WeakSetConstructor; Map: MapConstructor; Set: SetConstructor;
                JSON: JSON; isFinite: typeof isFinite; setTimeout: () => number; clearTimeout(): void;
                $: typeof $r; jQuery: typeof $r;
                document: { URL: string; getElementById(): null; querySelectorAll(): unknown[]; addEventListener(): void; removeEventListener(): void };
                localStorage: { getItem(): null };
                CustomEvent: (this: { type: string; detail: unknown }, n: string, o?: { detail?: unknown }) => void;
                addEventListener(n: string, fn: (ev: unknown) => void): void;
                dispatchEvent(ev: { type: string }): void;
                LM: { shop: { _lmsdT: (k: string) => string; _lmsdE: (k: string) => string; lmShopMsg: (c: string, k: string) => string; populateSD(): void; populateDealsGrid(): void; updateDealsBalance(): void; _lmShopShowsLiveConfig?: () => boolean; _lmSetConfigLoadState?: (st: string, url: string) => void } };
                toastr: { error(): void; warning(): void; info(): void; success(): void };
                loggedIn: boolean; agarioUID: string; agarioEncodedUID: string;
                agarversion: string;
                rebuildAgarConfigIndex: () => Record<string, unknown>;
                LM_CONFIG_CDN: string; LM_CDN_BASE: () => string; LM_CONFIG_URL: () => string;
                MiniclipConfigDestination: string;
                _lmShopConfigUrlChosen: boolean; _lmShopInit: boolean;
                window?: unknown; self?: unknown;
                GameConfiguration?: PartACfg | null;
                LMAgarGameConfiguration?: PartACfg;
                EquippableSkins?: unknown;
                LMGameConfigurationReady?: (Promise<unknown> & { _lmRequestedUrl?: string; _lmResolvedUrl?: string }) | undefined;
                LoadGameConfiguration?: () => void;
                _lmGameConfigInitSource?: string | null;
                getAgarConfigIndex?: () => void;
            } = {
                console: { log() { }, warn() { }, error() { }, debug() { } },
                Array, Object, String, Number, Math, RegExp, URL, Promise, WeakMap, WeakSet, Map, Set, JSON, isFinite,
                setTimeout: () => 0, clearTimeout() { },
                $: $r, jQuery: $r,
                document: { URL: 'https://www.legendmod.ml/', getElementById: () => null, querySelectorAll: () => [], addEventListener() { }, removeEventListener() { } },
                localStorage: { getItem: () => null },
                CustomEvent: function (n, o) { this.type = n; this.detail = o && o.detail; },
                addEventListener(n, fn) { (listeners[n] = listeners[n] || []).push(fn); },
                dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); },
                LM: { shop: { _lmsdT: (k) => k, _lmsdE: (k) => k, lmShopMsg: (c, k) => c + ':' + k, populateSD() { }, populateDealsGrid() { }, updateDealsBalance() { } } },
                toastr: { error() { }, warning() { }, info() { }, success() { } },
                loggedIn: true, agarioUID: 'u1', agarioEncodedUID: 'e1',
                agarversion: 'v15/10935/',
                rebuildAgarConfigIndex: () => ({}),
                LM_CONFIG_CDN: 'https://configs-web.agario.miniclippt.com/live',
                LM_CDN_BASE: () => rCtx.LM_CONFIG_CDN + '/' + rCtx.agarversion,
                LM_CONFIG_URL: () => rCtx.LM_CDN_BASE() + 'GameConfiguration.json',
                MiniclipConfigDestination: urlInput,
                _lmShopConfigUrlChosen: true,
                _lmShopInit: true
            };
            rCtx.window = rCtx; rCtx.self = rCtx;
            vm.createContext(rCtx);
            testHelpers.loadNamespace(rCtx); /* window.lmUtil: utils/_namespace.js comes before master-config.js */ vm.runInContext(mcSrc, rCtx, { filename: 'master-config.js' });
            vm.runInContext(valSrc, rCtx, { filename: 'shop-config-validation.js' });
            vm.runInContext(gridSrc, rCtx, { filename: 'skin-grid-helpers.js' });
            vm.runInContext(loaderSrc, rCtx, { filename: 'shop-config-loader.js' });
            vm.runInContext(ceSrc, rCtx, { filename: 'config-economy.js' });
            vm.runInContext(evSrc, rCtx, { filename: 'config-index.js#getAgarConfigIndex' });

            const cfgMirrorOld = mkCfg('mirror-old', 'b_mir', 10) as PartACfg & { gameConfig: Record<string, unknown> };
            cfgMirrorOld.gameConfig['Gameplay - Free Skins'] = [{ id: 1 }];
            const cfgHist = mkCfg('hist-9000', 'b_hist', 50) as PartACfg & { gameConfig: Record<string, unknown> };
            cfgHist.gameConfig['Gameplay - Free Skins'] = [{ id: 2 }];

            rCtx.GameConfiguration = null;
            rCtx.LoadGameConfiguration!();
            mAjax[0].doneCb!(cfgMirrorOld);
            await rCtx.LMGameConfigurationReady;
            const keptNullWhilePending = rCtx.GameConfiguration === null && rCtx.LMAgarGameConfiguration === cfgMirrorOld && !!rCtx.EquippableSkins && !rCtx.LM.shop._lmShopShowsLiveConfig!();

            rCtx._lmGameConfigInitSource = null;
            rCtx.getAgarConfigIndex!();
            const evalPreservedNull = rCtx.GameConfiguration === null && rCtx.LMAgarGameConfiguration === cfgMirrorOld;

            sAjax[0].success!(cfgHist);
            rCtx.dispatchEvent(new (rCtx.CustomEvent as unknown as new (n: string, o: { detail: unknown }) => { type: string })('lm-game-configuration-ready', { detail: cfgMirrorOld }));
            const histPreservedOverEvent = rCtx.GameConfiguration === cfgHist && !rCtx.LM.shop._lmShopShowsLiveConfig!();

            rCtx._lmShopConfigUrlChosen = false;
            rCtx.MiniclipConfigDestination = rCtx.LM_CONFIG_URL();
            rCtx.GameConfiguration = null;
            rCtx.LM.shop._lmSetConfigLoadState!('failed', rCtx.MiniclipConfigDestination);
            rCtx._lmGameConfigInitSource = null;
            rCtx.getAgarConfigIndex!();
            const failedStaysNull = rCtx.GameConfiguration === null && !rCtx.LM.shop._lmShopShowsLiveConfig!();

            check(
                '#69 Part A cross-owner: late master/config-economy/getAgarConfigIndex never overwrites pending, failed, or historical shop GameConfiguration',
                keptNullWhilePending && evalPreservedNull && histPreservedOverEvent && failedStaysNull,
                { keptNullWhilePending, evalPreservedNull, histPreservedOverEvent, failedStaysNull }
            );

            // Ordered boot race: config-index (getAgarConfigIndex) loads before config-economy in play.html.
            let raceInitCalls = 0;
            const raceCtx: {
                GameConfiguration: { gameConfig: Record<string, unknown> };
                window?: unknown; self?: unknown;
                setTimeout: () => number;
                document: { addEventListener(): void; hidden: boolean };
                addEventListener(): void;
                rebuildAgarConfigIndex: () => Record<string, unknown>;
                getAgarConfigIndex?: () => unknown;
                _initGameConfigSections?: () => void;
            } = {
                GameConfiguration: { gameConfig: {} },
                setTimeout: () => 0,
                document: { addEventListener() { }, hidden: false },
                addEventListener() { },
                rebuildAgarConfigIndex: () => ({})
            };
            raceCtx.window = raceCtx;
            raceCtx.self = raceCtx;
            vm.runInNewContext(evSrc, raceCtx, { filename: 'config-index-race.js' });
            let preEconomySafe = false;
            try {
                raceCtx.getAgarConfigIndex!();
                raceCtx._initGameConfigSections = () => { raceInitCalls++; };
                raceCtx.getAgarConfigIndex!();
                preEconomySafe = raceInitCalls === 1;
            } catch (_e) {
                preEconomySafe = false;
            }
            check('config-index getAgarConfigIndex tolerates invocation before config-economy defines _initGameConfigSections', preEconomySafe);
        }
    }

    /* ═══ 8. #78 C18: createOwnedSkinLookup parity with isSkinOwned across large wallet/catalogue ═══ */
    {
        const ownSrc = rd('LMexpress/modules/shop/skin-ownership.js');
        interface SkinCase { productId: string; image?: string }
        const c: {
            Set: SetConstructor; Object: ObjectConstructor; String: StringConstructor;
            LM: { shop: { createOwnedSkinLookup?: (w: unknown) => (s: SkinCase | Record<string, unknown> | null) => boolean; isSkinOwned?: (s: SkinCase | Record<string, unknown> | null, w: unknown) => boolean } };
            window?: unknown;
        } = { Set, Object, String, LM: { shop: {} } };
        c.window = c;
        vm.runInNewContext(ownSrc, c);
        const wallet: Record<string, { amount?: number; productId?: string }> = Object.assign(Object.create({ inherited_key: { productId: 'skin_proto' } }) as Record<string, { amount?: number; productId?: string }>, {
            skin_raw: { amount: 1 },
            '%mod': { amount: 2 },
            clean: { amount: 1 },
            arbitrary: { productId: 'skin_via_pid' },
            'cdn/path/img_match.png': { amount: 1 },
            'deep/a/b/sub_match.png': { amount: 1 },
            '/img_match_bad_leading.png': { amount: 1 },
            'bare_no_slash.png': { amount: 1 },
            zero_amt: { productId: 'skin_zero', amount: 0 },
            neg_amt: { productId: 'skin_neg', amount: -1 }
        });
        for (let i = 0; i < 500; i++) wallet['cdn/bulk/skin_' + i + '.png'] = { productId: 'skin_bulk_' + i, amount: 1 };
        const lookup = c.LM.shop.createOwnedSkinLookup!(wallet);
        const cases: Array<SkinCase | Record<string, unknown> | null> = [
            { productId: 'skin_raw' }, { productId: 'skin_mod' }, { productId: 'skin_clean' },
            { productId: 'skin_via_pid' }, { productId: 'skin_i1', image: 'img_match.png' },
            { productId: 'skin_i2', image: 'a/b/sub_match.png' }, { productId: 'skin_i3', image: 'b/sub_match.png' },
            { productId: 'skin_bad1', image: 'img_match_bad_leading.png' },
            { productId: 'skin_bad2', image: 'bare_no_slash.png' },
            { productId: 'skin_bad3', image: 'uses_spine' },
            { productId: 'skin_zero' }, { productId: 'skin_neg' }, { productId: 'skin_proto' },
            null, {}
        ];
        for (let i = 0; i < 2000; i++) cases.push({ productId: 'skin_bulk_' + i, image: 'skin_' + i + '.png' });
        const mismatch = cases.find((s) => lookup(s) !== c.LM.shop.isSkinOwned!(s, wallet));
        check('#78 C18: createOwnedSkinLookup matches isSkinOwned across 2,000+ cases & 500+ wallet entries', !mismatch, mismatch);
    }

    /* ═══ 9. #69 Part B: real application.softPurchase, window.softPurchase & core.proxyMobileData transport contract ═══ */
    {
        const coreInitSrc = rd('LMexpress/engine/core/boot/core-init.js');
        const uploadSrc = ['app-chat-upload', 'app-audio', 'app-targeting', 'app-skin-upload'].map((n) => rd('LMexpress/engine/core/app/' + n + '.js')).join('\n'); /* the old app-chat-upload.js (#80 E2) */
        const actionsSrc = rd('LMexpress/engine/core/agar-config/agar-actions.js');
        const startAnchor = '/** @param {unknown} purchaseId @returns {string} */\nfunction normalizeSoftPurchaseId(';
        const startIdx = actionsSrc.indexOf(startAnchor);
        const afterSoft = actionsSrc.indexOf('return false;\n    };', actionsSrc.indexOf('window.softPurchase ='));
        if (startIdx < 0 || afterSoft < 0) {
            check('#69 Part B: locate softPurchase slice in agar-actions.js', false, { startIdx, afterSoft });
        } else {
            const softActionsSrc = actionsSrc.slice(startIdx, afterSoft + 'return false;\n    };'.length);

            interface SoftPayload {
                uncompressedData: { softPurchaseRequestField: { purchaseId: string } };
            }
            interface SoftPartBCtx {
                console: { log(): void; warn(): void; error(): void; debug(): void };
                Object: ObjectConstructor; Array: ArrayConstructor; String: StringConstructor; Uint8Array: Uint8ArrayConstructor;
                DataView: DataViewConstructor; Date: DateConstructor; RegExp: RegExpConstructor; Math: Math; Error: ErrorConstructor;
                setTimeout: (fn: () => void) => number; clearTimeout: () => void; setInterval: () => number;
                $: ReturnType<typeof makeJq>;
                toastr: { info(m: string): void; error(m: string): void; warning(): void };
                _lmG1tag: (t: string, k: string) => string;
                _lmG1e: (s: unknown) => string;
                _lmTH: (k: string, d?: string) => string;
                _lmMergeDescriptors: (t: object, s: object) => object;
                consoleMsgLM: string;
                lmAccountReady: () => boolean;
                Settings: Record<string, unknown>; drawRender: Record<string, unknown>; hotkeysSetup: Record<string, unknown>;
                ogario: Record<string, unknown>; defaultmapsettings: Record<string, unknown>;
                legendmod: { sendMessage(view: DataView): boolean };
                mesega: { encode(payload: SoftPayload): { finish(): Uint8Array } };
                window?: SoftPartBCtx; self?: SoftPartBCtx;
                core?: { proxyMobileData(arr: Uint8Array): boolean };
                application?: { softPurchase(id: string): boolean | undefined };
                softPurchase?: (id: string) => boolean;
                _lmTakeSoftPurchase?: (id: string) => unknown;
                _lmHasPendingSoftPurchase?: (id: string) => boolean;
            }
            function makeSoftEnv(opts?: { accountReady?: boolean; sendReturn?: boolean; sendThrows?: boolean; encodeThrows?: boolean; infoThrows?: boolean; loadApp?: boolean }) {
                const encodePayloads: SoftPayload[] = [];
                const sends: number[][] = [];
                const infoToasts: string[] = [];
                const errorToasts: string[] = [];
                const timers: Array<() => void> = [];
                let accountReady = opts && 'accountReady' in opts ? !!opts.accountReady : true;
                let sendReturn = opts && 'sendReturn' in opts ? !!opts.sendReturn : true;
                let sendThrows = opts && !!opts.sendThrows;
                let encodeThrows = opts && !!opts.encodeThrows;
                let infoThrows = opts && !!opts.infoThrows;
                const silentConsole = { log() { }, warn() { }, error() { }, debug() { } };
                const ctx: SoftPartBCtx = {
                    console: silentConsole,
                    Object, Array, String, Uint8Array, DataView, Date, RegExp, Math, Error,
                    setTimeout: (fn) => { timers.push(fn); return timers.length; },
                    clearTimeout: () => { },
                    setInterval: () => 0,
                    $: makeJq({}),
                    toastr: {
                        info: (m) => { if (infoThrows) throw new Error('toastr boom'); infoToasts.push(m); },
                        error: (m) => { errorToasts.push(m); },
                        warning() { }
                    },
                    _lmG1tag: (tag, key) => tag + ':' + key,
                    _lmG1e: (s) => String(s),
                    _lmTH: (k, d) => d || k,
                    _lmMergeDescriptors: (target, src) => {
                        Object.defineProperties(target, Object.getOwnPropertyDescriptors(src));
                        return target;
                    },
                    consoleMsgLM: '[LM]',
                    lmAccountReady: () => accountReady,
                    Settings: {}, drawRender: {}, hotkeysSetup: {}, ogario: {}, defaultmapsettings: {},
                    legendmod: {
                        sendMessage(view) {
                            if (sendThrows) throw new Error('send boom');
                            sends.push(Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)));
                            return sendReturn;
                        }
                    },
                    mesega: {
                        encode(payload) {
                            if (encodeThrows) throw new Error('encode boom');
                            encodePayloads.push(payload);
                            return { finish: () => new Uint8Array([8, 1, 18, 2, 70, 0]) };
                        }
                    }
                };
                ctx.window = ctx;
                ctx.self = ctx;
                /* the objects lib-guard.js creates before the engine files (#80 A10: core-init.js and
                 * app-chat-upload.js take them, not create them) */
                ctx.core = {} as NonNullable<SoftPartBCtx['core']>;
                ctx.application = {} as NonNullable<SoftPartBCtx['application']>;
                vm.createContext(ctx);
                vm.runInContext(coreInitSrc, ctx, { filename: 'core-init.js' });
                if (!opts || opts.loadApp !== false) {
                    vm.runInContext(uploadSrc, ctx, { filename: 'app-chat-upload.js' });
                }
                vm.runInContext(softActionsSrc, ctx, { filename: 'agar-actions-soft.js' });
                return {
                    ctx, encodePayloads, sends, infoToasts, errorToasts,
                    setAccountReady: (v: boolean) => { accountReady = v; },
                    setSendReturn: (v: boolean) => { sendReturn = v; },
                    setSendThrows: (v: boolean) => { sendThrows = v; },
                    setEncodeThrows: (v: boolean) => { encodeThrows = v; },
                    setInfoThrows: (v: boolean) => { infoThrows = v; }
                };
            }

            const eCore = makeSoftEnv({});
            const pmInvalid = eCore.ctx.core!.proxyMobileData(new Uint8Array([7, 8]));
            const pmFalse = (eCore.setSendReturn(false), eCore.ctx.core!.proxyMobileData(new Uint8Array([8, 1, 18, 0])));
            const pmTrue = (eCore.setSendReturn(true), eCore.ctx.core!.proxyMobileData(new Uint8Array([8, 1, 18, 0])));
            check('#69 Part B: core.proxyMobileData propagates boolean send result',
                pmInvalid === false && pmFalse === false && pmTrue === true &&
                eCore.sends.length === 2 &&
                JSON.stringify(eCore.sends[1]) === JSON.stringify([102, 8, 1, 18, 0]),
                { pmInvalid, pmFalse, pmTrue, sends: eCore.sends });

            const eFail = makeSoftEnv({ sendReturn: false });
            let takeCallsFail = 0;
            const origTakeFail = eFail.ctx._lmTakeSoftPurchase!;
            eFail.ctx._lmTakeSoftPurchase = (id) => { takeCallsFail++; return origTakeFail(id); };
            const appFailRes = eFail.ctx.softPurchase!(' com.miniclip.agar.io.skin_x ');
            check('#69 Part B: primary proxyMobileData(false) rejects without fallback resend and cleans pending once',
                appFailRes === false &&
                eFail.encodePayloads.length === 1 &&
                eFail.sends.length === 1 &&
                takeCallsFail === 1 &&
                !eFail.ctx._lmHasPendingSoftPurchase!('skin_x') &&
                eFail.infoToasts.length === 0 &&
                eFail.errorToasts.includes('game1.tag.error:game1.buy.notConnected'),
                { appFailRes, encodes: eFail.encodePayloads.length, sends: eFail.sends.length, takeCallsFail, pending: eFail.ctx._lmHasPendingSoftPurchase!('skin_x'), errorToasts: eFail.errorToasts });

            const eToast = makeSoftEnv({ sendReturn: true, infoThrows: true });
            const appToastRes = eToast.ctx.softPurchase!('skin_toast_ok');
            check('#69 Part B: accepted send with throwing toastr.info still returns true, keeps pending, no duplicate send',
                appToastRes === true &&
                eToast.encodePayloads.length === 1 &&
                eToast.sends.length === 1 &&
                eToast.ctx._lmHasPendingSoftPurchase!('skin_toast_ok') === true &&
                eToast.errorToasts.length === 0,
                { appToastRes, encodes: eToast.encodePayloads.length, sends: eToast.sends.length, pending: eToast.ctx._lmHasPendingSoftPurchase!('skin_toast_ok'), errorToasts: eToast.errorToasts });

            const eMock = makeSoftEnv({});
            let takeMock = 0;
            const origTakeMock = eMock.ctx._lmTakeSoftPurchase!;
            eMock.ctx._lmTakeSoftPurchase = (id) => { takeMock++; return origTakeMock(id); };
            eMock.ctx.application!.softPurchase = () => undefined;
            const rUndef = eMock.ctx.softPurchase!('skin_undef');
            eMock.ctx.application!.softPurchase = () => { throw new Error('app fail'); };
            const rThrow = eMock.ctx.softPurchase!('skin_throw');
            check('#69 Part B: non-true or throwing application.softPurchase cleans pending once without mesega fallback',
                rUndef === false && rThrow === false &&
                eMock.encodePayloads.length === 0 && eMock.sends.length === 0 &&
                takeMock === 2 &&
                !eMock.ctx._lmHasPendingSoftPurchase!('skin_undef') &&
                !eMock.ctx._lmHasPendingSoftPurchase!('skin_throw'),
                { rUndef, rThrow, encodes: eMock.encodePayloads.length, takeMock });

            const eOut = makeSoftEnv({ accountReady: false });
            const rOut = eOut.ctx.softPurchase!('skin_logged_out');
            const rAppOut = eOut.ctx.application!.softPurchase('skin_logged_out');
            check('#69 Part B: !lmAccountReady refuses in both window.softPurchase and application.softPurchase',
                rOut === false && rAppOut === false && eOut.encodePayloads.length === 0 && !eOut.ctx._lmHasPendingSoftPurchase!('skin_logged_out'),
                { rOut, rAppOut, encodes: eOut.encodePayloads.length });

            const eFb = makeSoftEnv({ loadApp: false });
            eFb.setSendReturn(false);
            const fbFalse = eFb.ctx.softPurchase!('  skin_fb  ');
            const pendingAfterFalse = eFb.ctx._lmHasPendingSoftPurchase!('skin_fb');
            eFb.setSendReturn(true);
            eFb.setSendThrows(true);
            const fbThrow = eFb.ctx.softPurchase!('skin_fb');
            const pendingAfterThrow = eFb.ctx._lmHasPendingSoftPurchase!('skin_fb');
            eFb.setSendThrows(false);
            eFb.setEncodeThrows(true);
            const fbEncThrow = eFb.ctx.softPurchase!('skin_fb');
            const pendingAfterEnc = eFb.ctx._lmHasPendingSoftPurchase!('skin_fb');
            eFb.setEncodeThrows(false);
            const fbTrue = eFb.ctx.softPurchase!('  skin_fb  ');
            const fbDup = eFb.ctx.softPurchase!('skin_fb');
            check('#69 Part B: fallback path enforces boolean send, cleans on failure/throw, trims opcode 70 & blocks duplicate pending',
                fbFalse === false && !pendingAfterFalse &&
                fbThrow === false && !pendingAfterThrow &&
                fbEncThrow === false && !pendingAfterEnc &&
                fbTrue === true && fbDup === false &&
                eFb.ctx._lmHasPendingSoftPurchase!('skin_fb') === true &&
                eFb.sends.length === 2 &&
                eFb.encodePayloads.length === 3 &&
                eFb.encodePayloads[eFb.encodePayloads.length - 1].uncompressedData.softPurchaseRequestField.purchaseId === 'skin_fb',
                { fbFalse, pendingAfterFalse, fbThrow, pendingAfterThrow, fbEncThrow, pendingAfterEnc, fbTrue, fbDup, sends: eFb.sends.length, payloads: eFb.encodePayloads });
        }
    }

    /* ═══ 10. #78 C24: skin-discovery getNewestSkins pre-sort filter, 97% cutoff & tie-break ═══ */
    {
        const discSrc = rd('LMexpress/modules/shop/skin-discovery.js');
        const store: Record<string, string> = {};
        const dCtx: {
            LM: { shop: { getNewestSkins?: (list: unknown[], cap?: number) => Array<{ productId: string }> } };
            localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
            Number: NumberConstructor; Math: Math; isFinite: typeof isFinite; String: StringConstructor; Array: ArrayConstructor; Object: ObjectConstructor;
            window?: unknown;
        } = {
            LM: { shop: {} },
            localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
            Number, Math, isFinite, String, Array, Object
        };
        dCtx.window = dCtx;
        vm.createContext(dCtx);
        vm.runInContext(discSrc, dCtx);
        const getNew = dCtx.LM.shop.getNewestSkins!;
        const sample = [
            null,
            { productId: 'skin_empty', gameplayId: 9999 },
            { productId: 'skin_nan', gameplayId: 'abc' },
            { productId: 'skin_neg', gameplayId: -5 },
            { productId: 'skin_a', gameplayId: 500 },
            { productId: 'skin_b1', gameplayId: 1000 },
            { productId: 'skin_b2', gameplayId: 1000 }
        ];
        const firstVisit = getNew(sample, 10);
        const cutoffOk = store['lm_lastSeenMaxGameplayId'] === '970' && firstVisit.map((s) => s.productId).join(',') === 'skin_b2,skin_b1';
        store['lm_lastSeenMaxGameplayId'] = '970';
        const seenRun = getNew(sample.concat([{ productId: 'skin_new', gameplayId: 1001 }]), 2);
        const capAndTieOk = seenRun.map((s) => s.productId).join(',') === 'skin_new,skin_b2';
        store['lm_lastSeenMaxGameplayId'] = '0';
        const zeroMaxOk = getNew([{ productId: 'skin_zero', gameplayId: 0 }, { productId: 'skin_nan2', gameplayId: 'x' }]).length === 0;
        const refObj = { productId: 'skin_dup', gameplayId: 2000 };
        store['lm_lastSeenMaxGameplayId'] = '1500';
        const dupOk = getNew([refObj, refObj], 5).length === 2;
        check('#78 C24: getNewestSkins pre-filters, computes 97% cutoff, breaks ties desc idx & caps cleanly',
            cutoffOk && capAndTieOk && zeroMaxOk && dupOk,
            { cutoffOk, capAndTieOk, zeroMaxOk, dupOk, store, first: firstVisit.map((s) => s.productId), seenRun: seenRun.map((s) => s.productId) });
    }

    /* ═══ 11. #78 C25: skin-shop-core stale search timer clear & Load More prefix mismatch rebuild ═══ */
    {
        const coreSrc = rd('LMexpress/modules/shop/skin-shop-core.js');
        const timers: Record<number, () => void> = {};
        let nextTid = 1;
        const cleared: number[] = [];
        let cardNodes: unknown[] = [];
        const listeners: Record<string, JqHandler> = {};
        const customEntries: unknown[] = [];
        let searchVal = '';
        let visChecks = 0;
        let moreClicks = 0;
        const gridScrollListeners: Array<() => void> = [];
        const rafQueue: Array<() => void> = [];
        const paginationLabels: Record<string, string> = {};
        let paginationVisible = false, paginationDisabled = true, paginationAria = 'true', gridAvailable = true;
        const paginationState = () => ({ count: paginationLabels['#skinCount'], total: paginationLabels['#skinTotal'],
            label: paginationLabels['#skinLoadMore'], visible: paginationVisible, disabled: paginationDisabled, aria: paginationAria });
        const makeJqCore = (sel: string): JqApi => {
            const o: JqApi & { prop(k: string, value: boolean): JqApi; removeAttr(k: string): JqApi } = {
                length: sel === '#skinSearchBar' ? 1 : 0,
                off() { return o; },
                on(ev, fn) { if (typeof fn === 'function') listeners[sel + '::' + ev] = fn; return o; },
                val(v?: string) { if (v !== undefined) { searchVal = v; return o; } return searchVal; },
                attr(k?: string, value?: string) {
                    if (value === undefined) return 'all';
                    if (sel === '#skinLoadMore' && k === 'aria-disabled') paginationAria = value;
                    return o;
                },
                prop(k, value) { if (sel === '#skinLoadMore' && k === 'disabled') paginationDisabled = value; return o; },
                removeAttr(k) { if (sel === '#skinLoadMore' && k === 'disabled') paginationDisabled = false; return o; },
                data() { return 'all'; },
                css() { return o; },
                addClass() { return o; },
                removeClass() { return o; },
                text(value?: string | number) { if (value !== undefined) paginationLabels[sel] = String(value); return o; },
                html() { return o; },
                show() { if (sel === '#skinLoadMore') paginationVisible = true; return o; },
                hide() { if (sel === '#skinLoadMore') paginationVisible = false; return o; },
                is() { if ((sel as unknown) === loadBtnEl) visChecks++; return true; },
                trigger(ev?: string) { if ((sel as unknown) === loadBtnEl && ev === 'click') moreClicks++; return o; },
                append() { return o; },
                remove() { return o; }
            };
            return o;
        };
        const gridEl: Record<string, unknown> & {
            _html: string; innerHTML: string; firstChild: unknown;
            removeChild(c: unknown): void; querySelectorAll(s: string): unknown[]; appendChild(el: unknown): unknown;
            scrollTop: number; clientHeight: number; scrollHeight: number;
            addEventListener(ev: string, fn: () => void): void;
        } = {
            _html: '',
            get innerHTML() { return this._html; },
            set innerHTML(v: string) { this._html = v; if (!v) cardNodes = []; },
            get firstChild() { return cardNodes[0] || null; },
            removeChild(c: unknown) { const idx = cardNodes.indexOf(c); if (idx >= 0) cardNodes.splice(idx, 1); },
            querySelectorAll(s: string) { return s === '.skin-card' ? cardNodes : []; },
            appendChild(el: unknown) { cardNodes.push(el); return el; },
            scrollTop: 900,
            clientHeight: 400,
            scrollHeight: 1000,
            addEventListener(ev: string, fn: () => void) { if (ev === 'scroll') gridScrollListeners.push(fn); }
        };
        const loadBtnEl = { disabled: false, style: { display: '' }, attributes: {}, removeAttribute() { }, setAttribute() { } };
        const doc = {
            getElementById: (id: string) => id === 'skinGrid' ? (gridAvailable ? gridEl : null) : id === 'skinLoadMore' ? loadBtnEl : null,
            createElement: () => ({ className: '', style: {}, setAttribute() { }, addEventListener() { }, appendChild(c: unknown) { return c; }, innerHTML: '' })
        };
        const sSkins: Array<{ productId: string; gameplayId: number }> = [];
        for (let i = 1; i <= 70; i++) sSkins.push({ productId: 'skin_' + i, gameplayId: i });
        const sCtx: {
            Math: Math; String: StringConstructor; Array: ArrayConstructor; Object: ObjectConstructor; Number: NumberConstructor;
            localStorage: { getItem(): null; setItem(): void };
            document: typeof doc;
            $: typeof makeJqCore;
            setTimeout: (fn: () => void) => number;
            clearTimeout: (id: number) => void;
            requestAnimationFrame: (fn: () => void) => number;
            LM: {
                shop: {
                    getShopTheme: () => Record<string, string>;
                    _lmsdT: (k: string, args?: unknown[]) => string;
                    _lmsdE: (k: string) => string;
                    getOwnedSkinsMap: () => Record<string, unknown>;
                    getNewestSkins: () => unknown[];
                    getOwnedCustomSkinEntries: () => unknown[];
                    createOwnedSkinLookup: () => () => boolean;
                    getSkinPurchaseInfo: (id: string) => Record<string, unknown>;
                    resolveSkinAssetUrl: () => string;
                    updatePaginationUI?: () => void;
                    _skinShopFiltered?: unknown[];
                    updateEquippedSkinUI: () => void;
                    populateSkins?: () => void;
                    _skinShopPerPage?: number;
                    _skinShopLoadedPages?: number;
                };
            };
            GameConfiguration: { gameConfig: { 'Gameplay - Equippable Skins': typeof sSkins } };
            defaultSettings: Record<string, unknown>;
            _skinSearchTimer: number | null;
            window?: unknown; self?: unknown;
            _skinShopRefresh?: () => void;
            updatePaginationUI?: () => void;
        } = {
            Math, String, Array, Object, Number,
            localStorage: { getItem: () => null, setItem() { } },
            document: doc,
            $: makeJqCore,
            setTimeout: (fn) => { const id = nextTid++; timers[id] = fn; return id; },
            clearTimeout: (id) => { cleared.push(id); delete timers[id]; },
            requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
            LM: {
                shop: {
                    getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa' }),
                    _lmsdT: (k, args) => k + (args ? ':' + args.join(',') : ''),
                    _lmsdE: (k) => k,
                    getOwnedSkinsMap: () => ({}),
                    getNewestSkins: () => [],
                    getOwnedCustomSkinEntries: () => customEntries,
                    createOwnedSkinLookup: () => () => false,
                    getSkinPurchaseInfo: (id) => ({ productId: id, purchasable: false, purchaseId: null, amount: null, currency: 'unknown', type: 'UNAVAILABLE', reason: '', shopEntry: null, purchaseEntry: null }),
                    resolveSkinAssetUrl: () => '',
                    updateEquippedSkinUI: () => { }
                }
            },
            GameConfiguration: { gameConfig: { 'Gameplay - Equippable Skins': sSkins } },
            defaultSettings: {},
            _skinSearchTimer: 999
        };
        sCtx.window = sCtx;
        sCtx.self = sCtx;
        vm.createContext(sCtx);
        vm.runInContext(rd('LMexpress/modules/utils/_namespace.js'), sCtx);
        vm.runInContext(coreSrc, sCtx, { filename: 'skin-shop-core.js' });
        sCtx.LM.shop.populateSkins!();
        const timerCleared = cleared.includes(999) && sCtx._skinSearchTimer === null;
        sCtx.LM.shop._skinShopPerPage = 2;
        sCtx._skinShopRefresh!();
        const initialTwo = cardNodes.length === 2;
        const firstPage = paginationState();
        let rebuilds = 0;
        let resets = 0;
        const origInnerDesc = Object.getOwnPropertyDescriptor(gridEl, 'innerHTML')!;
        Object.defineProperty(gridEl, 'innerHTML', {
            get() { return origInnerDesc.get!.call(this); },
            set(v: string) { if (v === '') resets++; origInnerDesc.set!.call(this, v); }
        });
        sCtx.LM.shop.getOwnedCustomSkinEntries = () => { rebuilds++; return customEntries; };
        sSkins.push({ productId: 'skin_inserted', gameplayId: 999 });
        const clickHandler = listeners['#skinLoadMore::click.skinShop'];
        const ev = { preventDefault() { }, stopPropagation() { }, stopImmediatePropagation() { } };
        clickHandler.call(loadBtnEl, ev);
        const mismatchOk = resets === 1 && rebuilds === 1 && sCtx.LM.shop._skinShopLoadedPages === 2 && cardNodes.length === 4;
        rebuilds = 0; resets = 0;
        clickHandler.call(loadBtnEl, ev);
        const matchAppendOk = resets === 0 && rebuilds === 1 && sCtx.LM.shop._skinShopLoadedPages === 3 && cardNodes.length === 6;
        check('#78 C25: populateSkins clears _skinSearchTimer and #skinLoadMore rebuilds once on prefix shift without card duplication',
            timerCleared && initialTwo && mismatchOk && matchAppendOk,
            { timerCleared, initialTwo, mismatchOk, matchAppendOk, cleared, pages: sCtx.LM.shop._skinShopLoadedPages, cards: cardNodes.length, resets, rebuilds });
        const thirdPage = paginationState();
        /* #264 LoAF (ebd8980825ed): #skinGrid scroll listener coalesces to 1 rAF and skips :visible when display:none */
        visChecks = 0; moreClicks = 0;
        const onGridScroll = gridScrollListeners[0];
        if (onGridScroll) {
            onGridScroll(); onGridScroll(); onGridScroll(); onGridScroll(); onGridScroll();
        }
        const syncNoLayoutOk = rafQueue.length === 1 && visChecks === 0 && moreClicks === 0;
        loadBtnEl.style.display = 'none';
        if (rafQueue[0]) rafQueue[0]();
        const hiddenFastExitOk = visChecks === 0 && moreClicks === 0;
        loadBtnEl.style.display = '';
        if (onGridScroll) onGridScroll();
        const rescheduledOk = rafQueue.length === 2;
        if (rafQueue[1]) rafQueue[1]();
        const visibleTriggerOk = visChecks === 1 && moreClicks === 1;
        check('#264 LoAF: #skinGrid scroll listener coalesces onto requestAnimationFrame without synchronous :visible/click during scroll',
            !!onGridScroll && syncNoLayoutOk && hiddenFastExitOk && rescheduledOk && visibleTriggerOk,
            { listeners: gridScrollListeners.length, rafs: rafQueue.length, visChecks, moreClicks, syncNoLayoutOk, hiddenFastExitOk, rescheduledOk, visibleTriggerOk });
        /* bhshop: a blocked storage (reading window.localStorage throws a SecurityError): the grid's read of
         * the equipped id threw and the rebuilt skin grid stayed empty */
        Object.defineProperty(sCtx, 'localStorage', { get() { throw new Error('SecurityError: access denied'); }, configurable: true });
        let blockedGridThrow = '';
        try { sCtx._skinShopRefresh!(); } catch (e) { blockedGridThrow = String(e); }
        check('bhshop: a blocked storage still draws the skin grid (renderSkinPage reads the equipped id through lmUtil.lsGet)',
            !blockedGridThrow && cardNodes.length === 6, { blockedGridThrow, cards: cardNodes.length });
        /* #309: the real paging UI uses its owner state, including the public setters and absent-grid fallback. */
        const updatePaging = sCtx.LM.shop.updatePaginationUI!;
        const aliasesOk = sCtx.updatePaginationUI === updatePaging;
        const expectedFirst = firstPage.count === '2' && firstPage.total === '70' && firstPage.label === 'lmx.sd.moreLeft:68' &&
            firstPage.visible && !firstPage.disabled && firstPage.aria === 'false';
        const expectedThird = thirdPage.count === '6' && thirdPage.total === '71' && thirdPage.label === 'lmx.sd.moreLeft:65' && thirdPage.visible;
        gridAvailable = false;
        sCtx.LM.shop._skinShopLoadedPages = 2;
        updatePaging();
        const absentGrid = paginationState();
        sCtx.LM.shop._skinShopFiltered = [];
        updatePaging();
        const empty = paginationState();
        check('#309 pagination owner: actual rendered counts, remaining count, compatibility setters, absent grid and empty list',
            aliasesOk && expectedFirst && expectedThird && absentGrid.count === '4' && absentGrid.total === '71' &&
            absentGrid.label === 'lmx.sd.moreLeft:67' && empty.count === '0' && empty.total === '0' && !empty.visible,
            { aliasesOk, firstPage, thirdPage, absentGrid, empty });

    }

    /* Lifecycle guards for the real lazy-image module and login interval. */
    {
        interface ImgMock {
            src: string;
            source: string | null;
            getAttribute(): string | null;
            removeAttribute(): void;
        }
        interface ObserverMock {
            fn: (entries: Array<{ target: ImgMock; isIntersecting: boolean }>) => void;
            root: unknown;
            targets: Set<ImgMock>;
            stopped: boolean;
            observe: (e: ImgMock) => void;
            unobserve: (e: ImgMock) => void;
            disconnect: () => void;
        }
        const observers: ObserverMock[] = [];
        const c: {
            LM: { shop?: { observeSkinShopImages(g: unknown): void; stopSkinGridImages(): void } };
            IntersectionObserver?: ((this: ObserverMock, fn: ObserverMock['fn'], opts: { root: unknown }) => void) | undefined;
            window?: unknown;
            _skinShopImageObserver?: ObserverMock | null;
        } = {
            LM: {},
            IntersectionObserver: function (fn, opts) {
                this.fn = fn; this.root = opts.root; this.targets = new Set(); this.stopped = false;
                this.observe = (e) => { this.targets.add(e); };
                this.unobserve = (e) => { this.targets.delete(e); };
                this.disconnect = () => { this.stopped = true; this.targets.clear(); };
                observers.push(this);
            }
        };
        c.window = c;
        let ariaHidden: string | null = null, paneActive = true;
        const shop = { style: { display: 'block' }, getAttribute: () => ariaHidden };
        const pane = { classList: { contains: () => paneActive } };
        const make = () => {
            const img: ImgMock = { src: '', source: 'fixture.png', getAttribute() { return this.source; }, removeAttribute() { this.source = null; } };
            const grid = {
                isConnected: true, closest: (s: string) => s === '#specialShopModal' ? shop : pane,
                contains: (e: ImgMock) => e === img, querySelectorAll: () => img.source ? [img] : []
            };
            return { grid, img };
        };
        vm.createContext(c); vm.runInContext(rd('LMexpress/modules/shop/shop-image-loader.js'), c);
        const first = make();
        const second = make();
        c.LM.shop!.observeSkinShopImages(first.grid); const old = observers[0];
        c.LM.shop!.observeSkinShopImages(second.grid); const current = observers[1];
        old.fn([{ target: first.img, isIntersecting: true }]);
        check('shop images: replaced observer cannot load old images', old.stopped && !!first.img.source && current.targets.size === 1);
        current.fn([{ target: second.img, isIntersecting: true }, { target: second.img, isIntersecting: true }]);
        check('shop images: last target releases observer and duplicate delivery is harmless',
            current.stopped && second.img.src === 'fixture.png' && c._skinShopImageObserver === null);
        const third = make(); c.LM.shop!.observeSkinShopImages(third.grid);
        const closing = observers.at(-1)!; c.LM.shop!.stopSkinGridImages();
        closing.fn([{ target: third.img, isIntersecting: true }]);
        check('shop images: closed grid receives no stale image load', closing.stopped && !!third.img.source && c._skinShopImageObserver === null);
        shop.style.display = 'none'; c.LM.shop!.observeSkinShopImages(third.grid);
        check('shop images: hidden shop does not allocate observer', observers.length === 3);
        shop.style.display = 'block';
        for (const mode of ['aria-hidden', 'inactive-pane']) {
            const hidden = make();
            c.LM.shop!.observeSkinShopImages(hidden.grid);
            const observing = observers.at(-1)!;
            if (mode === 'aria-hidden') ariaHidden = 'true';
            else paneActive = false;
            observing.fn([{ target: hidden.img, isIntersecting: true }]);
            const count = observers.length;
            c.LM.shop!.observeSkinShopImages(hidden.grid);
            check('shop images: ' + mode + ' stops delivery and prevents observer restart',
                observing.stopped && !!hidden.img.source && c._skinShopImageObserver === null && observers.length === count);
            ariaHidden = null; paneActive = true;
        }
        c.IntersectionObserver = undefined;
        c.LM.shop!.observeSkinShopImages(third.grid);
        check('shop images: browser without observer retains eager loading', third.img.src === 'fixture.png' && c._skinShopImageObserver === null);
    }
    {
        const src = rd('LMexpress/modules/shop/shop-auth-state.js');
        const a = src.indexOf('    function startShopLoginSync() {');
        const b = src.indexOf('    /* ---- Namespace exports', a);
        const callbacks = new Map<number, () => void>();
        const cleared: number[] = [];
        let id = 0;
        let updates = 0;
        let shop = { style: { display: 'block' } };
        const c: {
            document: { getElementById(): typeof shop };
            updateShopLoginState: () => void;
            setInterval: (fn: () => void) => number;
            clearInterval: (i: number) => void;
            window?: unknown;
            startShopLoginSync?: () => void;
            _shopLoginCheckInterval?: number | null;
        } = {
            document: { getElementById: () => shop }, updateShopLoginState: () => { updates++; },
            setInterval(fn) { callbacks.set(++id, fn); return id; }, clearInterval(i) { cleared.push(i); }
        };
        c.window = c; vm.createContext(c); vm.runInContext(src.slice(a, b), c);
        c.startShopLoginSync!(); const first = id;
        c.startShopLoginSync!(); const next = id;
        callbacks.get(first)!();
        check('shop login: stale interval cannot clear or update replacement', updates === 2 && c._shopLoginCheckInterval === next && cleared.join() === String(first));
        callbacks.get(next)!();
        check('shop login: current interval updates once', updates === 3);
        shop = { style: { display: 'block' } }; callbacks.get(next)!();
        check('shop login: replaced modal stops its interval without touching new UI', updates === 3 && c._shopLoginCheckInterval === null && cleared.at(-1) === next);
    }
    /* #266 FX-SHOP-01: one answer for the public login checks before and after the shop batch loads: the engine's
     * window.checkUserLoggedIn / checkUserUID (agar-identity.js) are LM.auth's once auth.js is loaded, and
     * shop-auth-state.js no longer replaces them (before: a UID alone counted as logged in until the shop loaded,
     * then not) */
    {
        const idSrc = rd('LMexpress/engine/core/agar-config/agar-identity.js');
        const ownerAt = idSrc.indexOf('    function _lmAuthOwner()');
        const a = ownerAt >= 0 ? ownerAt : idSrc.indexOf('    window.checkUserLoggedIn = function');
        const b = idSrc.indexOf('    /* Core.user of the official client', a);
        const c: Record<string, unknown> = { console: { log() { }, warn() { }, error() { } }, agarioUID: 'ABCDEFGH1234', loggedIn: false, application: { user: {} } };
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(rd('LMexpress/modules/auth/auth.js'), c, { filename: 'auth.js' });
        vm.runInContext(idSrc.slice(a, b), c, { filename: 'agar-identity.js' });
        const fn = c['checkUserLoggedIn'] as () => boolean;
        const before = [fn(), (c['checkUserUID'] as () => boolean)()];
        vm.runInContext(rd('LMexpress/modules/shop/shop-auth-state.js'), c, { filename: 'shop-auth-state.js' });
        const after = [(c['checkUserLoggedIn'] as () => boolean)(), (c['checkUserUID'] as () => boolean)()];
        (c['application'] as { user: Record<string, unknown> }).user = { userId: 77 };
        const shopLm = (c['LM'] as { shop: { checkUserLoggedIn(): boolean; checkUserUID(): boolean } }).shop;
        const loggedIn = [(c['checkUserLoggedIn'] as () => boolean)(), (c['checkUserUID'] as () => boolean)(), shopLm.checkUserLoggedIn(), shopLm.checkUserUID()];
        check('#266 FX-SHOP-01: the public login checks give the same answer before and after the shop batch loads (LM.auth\'s), and the shop does not replace them',
            a > 0 && b > a && c['checkUserLoggedIn'] === fn && before.join() === 'false,false' && after.join() === 'false,false' && loggedIn.join() === 'true,true,true,true');
        if (before.join() !== after.join() || c['checkUserLoggedIn'] !== fn) console.log('  login before ' + before.join() + ' after ' + after.join() + ' replaced ' + (c['checkUserLoggedIn'] !== fn));
        /* #267 audit 7731456662: the shop-loader.js gate (_isLoaderAuthReady) in the same load order (auth.js, the
         * identity checks, then shop-loader.js): a UID alone is refused with the login toast and loads nothing; a
         * logged-in user loads skinsAndDeals.js once */
        const gateToasts: string[] = [], gateLoads: string[] = [];
        Object.assign(c, {
            Promise, _lmxT: (k: string) => k, toastr: { error(m: string) { gateToasts.push(m); } },
            $: () => ({ length: 0 }),
            _lmLoader: { isLoaded: () => false, load: (id: string) => { gateLoads.push(id); return new Promise<void>(() => { }); } }
        });
        (c['application'] as { user: Record<string, unknown> }).user = {};
        vm.runInContext(rd('LMexpress/modules/shop/shop-loader.js'), c, { filename: 'shop-loader.js' });
        const gate = c['BeforeSpecialDeals'] as (tab?: string) => false | void;
        const refused = gate('skins');
        const uidOnly = refused === false && gateToasts.join() === 'lmx.ex.shopNeedLogin' && gateLoads.length === 0;
        (c['application'] as { user: Record<string, unknown> }).user = { userId: 77 };
        gate('skins');
        check('#267 shop-loader gate: in the real load order a UID alone is refused (login toast, no load); a logged-in user loads the shop once',
            uidOnly && gateToasts.length === 1 && gateLoads.join() === 'specialDeals', { refused, gateToasts, gateLoads });
    }

    /* ═══ 12. #114 AA: the real getAgarConfigSection (agar-actions.js): GameConfiguration, then
     * LMAgarGameConfiguration, then LMGameConfiguration; the first non-nullish section wins as it is
     * (same reference, false / 0 / '' included), else null; no source is changed ═══ */
    {
        const actionsSrc = rd('LMexpress/engine/core/agar-config/agar-actions.js');
        const a = actionsSrc.indexOf('window.getAgarConfigSection = function');
        const b = a < 0 ? -1 : actionsSrc.indexOf('\n};', a);
        if (a < 0 || b < 0) {
            check('#114 AA: locate getAgarConfigSection in agar-actions.js', false, { a, b });
        } else {
            type CfgSource = { gameConfig?: Record<string, unknown> | null } | null | undefined;
            const c: {
                window?: unknown; getAgarConfigSection?: (name: string) => unknown;
                GameConfiguration?: CfgSource; LMAgarGameConfiguration?: CfgSource; LMGameConfiguration?: CfgSource;
            } = {};
            c.window = c; vm.createContext(c); vm.runInContext(actionsSrc.slice(a, b + 3), c, { filename: 'agar-actions.js#getAgarConfigSection' });
            const keys = ['GameConfiguration', 'LMAgarGameConfiguration', 'LMGameConfiguration'] as const;
            const arr = [1, 2], obj = { a: 1 };
            const states = (): CfgSource[] => [undefined, null, {}, { gameConfig: null }, { gameConfig: {} }, { gameConfig: { test: null } },
                { gameConfig: { test: undefined } }, { gameConfig: { test: 0 } }, { gameConfig: { test: false } }, { gameConfig: { test: '' } },
                { gameConfig: { test: arr } }, { gameConfig: { test: obj } }, { gameConfig: { test: 42 } }];
            const n = states().length;
            let runs = 0, bad: unknown = null;
            for (let i = 0; i < n * n * n && !bad; i++) {
                const configs = [states()[i % n], states()[Math.floor(i / n) % n], states()[Math.floor(i / (n * n))]];
                const before = JSON.stringify(configs);
                keys.forEach((k, j) => { c[k] = configs[j]; });
                const want = configs.map((v) => v?.gameConfig?.['test']).find((v) => v !== null && v !== undefined) ?? null;
                const got = c.getAgarConfigSection!('test'), missing = c.getAgarConfigSection!('missing');
                if (got !== want || missing !== null || JSON.stringify(configs) !== before || keys.some((k, j) => c[k] !== configs[j])) bad = { i, want, got, missing };
                runs++;
            }
            check('#114 AA: getAgarConfigSection source priority over ' + n + '^3 source states (falsy sections kept, same reference, missing -> null, sources unchanged)',
                runs === n * n * n && !bad, bad);
        }
    }

    /* ═══ 13. #114 AD: the raw GameConfiguration boundary in the real shop-config-validation.js,
     * shop-config-loader.js (including _fetchConfigFallback) and _initGameConfigSections
     * (config-economy.js). The historical acceptance stays a truthy gameConfig, a wrapped field reads
     * (f && f._value) || f (wrapped 0 / false / '' fall back to the wrapper), array-like tables and
     * numeric-string lengths are read as before, the accepted object is the same object, its provenance
     * is non-enumerable, stale owners change nothing, and the legacy projections (FreeSkins, FreskinsMap,
     * SpineSkinMap) keep their values, failures and retries ═══ */
    {
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const loaderSrc = rd('LMexpress/modules/shop/shop-config-loader.js');
        const ecoSrc = rd('LMexpress/engine/core/agar-config/config-economy.js');
        const ia = ecoSrc.indexOf('var _gameConfigInitDone = false;');
        const ib = ia < 0 ? -1 : ecoSrc.indexOf('/* Hook 1: Promise-based', ia);
        const LIVE = 'https://configs.test/live.json', OLD = 'https://configs.test/old.json';
        const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
        const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);
        interface AdOwner { seq: number; url: string }
        interface AdShop {
            _lmIAPBundleMap?: (config: unknown) => Record<string, string> | null;
            _lmTagConfigProvenance?: (config: unknown, url: string, verified?: boolean) => void;
            _lmGetConfigProvenance?: (config: unknown) => unknown;
            _lmIsConfigVerifiedForUrl?: (config: unknown, url: string) => boolean;
            _lmIsConfigLoadOwner?: (owner: unknown) => boolean;
            _lmFailConfigLoad?: (owner: AdOwner) => void;
            _fetchConfigFallback?: (callback: (owner?: AdOwner) => void, owner?: AdOwner) => void;
            LoadGameConfiguration?: () => void;
            _lmCanAdoptExternalGameConfig?: (config: unknown) => boolean;
            [key: string]: unknown;
        }
        interface AdAjax { url: string; success(reply: unknown): void; error(err: unknown): void }
        interface AdCtx {
            [key: string]: unknown;
            window?: AdCtx;
            LM: { shop: AdShop };
            GameConfiguration?: unknown;
            MiniclipConfigDestination?: string;
            LMGameConfigurationReady?: unknown;
            _lmShopConfigUrlChosen?: boolean;
            _isLoadingGameConfig?: boolean;
        }
        const mkShop = () => {
            const reqs: AdAjax[] = [], calls: string[] = [], warns: string[] = [];
            const jq = (() => ({ css() { return this; }, attr() { return 'skins'; }, val() { return this; } })) as (() => object) & { ajax?: (req: AdAjax) => void };
            jq.ajax = (req) => { reqs.push(req); };
            const c: AdCtx = {
                LM: { shop: {} }, GameConfiguration: null, _isLoadingGameConfig: false,
                LM_CONFIG_URL: () => LIVE, $: jq, lmShopMsg: (_a: string, b: string) => b,
                document: { getElementById: () => null },
                console: { log() { }, warn(m: unknown) { warns.push(String(m)); } },
                toastr: { error(m: unknown) { warns.push('toast ' + String(m)); } }
            };
            c.window = c; vm.createContext(c);
            vm.runInContext(valSrc, c, { filename: 'shop-config-validation.js' });
            vm.runInContext(loaderSrc, c, { filename: 'shop-config-loader.js' });
            const shop = c.LM.shop;
            shop['populateSD'] = () => { calls.push('populateSD'); };
            shop['populateDealsGrid'] = () => { calls.push('deals'); };
            shop['populateSkins'] = () => { calls.push('skins'); };
            return { c, shop, reqs, calls, warns };
        };
        if (ia < 0 || ib < 0) {
            check('#114 AD: locate _initGameConfigSections', false, { ia, ib });
        } else {
            /* (a) wrapped and primitive IAP ids and bundle ids */
            const vals: unknown[] = [undefined, null, false, true, 0, 1, '', 'x', { _value: 0 }, { _value: false }, { _value: '' }, { _value: 'abc' }, { _value: 2 }, [], {}];
            const wrapped = (f: unknown): unknown => (f && (f as { _value?: unknown })._value) || f;
            let iapRuns = 0, iapBad: unknown = null;
            const iapEnv = mkShop();
            for (const id of vals) for (const bundleId of vals) {
                const row = { id: clone(id), bundleId: clone(bundleId) };
                const want: Record<string, string> = {};
                const wid = wrapped(row.id), wb = wrapped(row.bundleId);
                if (wid) want[String(wid)] = String(wb || '');
                const got = iapEnv.shop._lmIAPBundleMap!({ gameConfig: { 'Wallet - In-App Purchases': [row] } });
                if (!same(got, want) && !iapBad) iapBad = { id, bundleId, got, want };
                iapRuns++;
            }
            check('#114 AD: _lmIAPBundleMap reads wrapped / primitive ids and bundle ids as (f && f._value) || f over ' + iapRuns + ' pairs', iapRuns === 225 && !iapBad, iapBad);
            /* (b) malformed, empty and array-like tables, duplicate ids (last wins), primitive gameConfig */
            const tables: Array<[unknown, unknown]> = [
                [undefined, null], [null, null], [0, null], [false, null], ['', null], ['abc', {}], [[], null],
                [[null, false, 1, { id: 'a', bundleId: 'b' }], { a: 'b' }],
                [{ length: 2, 0: { id: 'a', bundleId: 'x' }, 1: { id: 'a', bundleId: 'y' } }, { a: 'y' }],
                [{ length: '2', 0: { id: 'z' } }, { z: '' }], [{ length: -1 }, {}], [{ length: 'invalid' }, {}],
                [[{ id: { _value: 0 }, bundleId: 'b' }, { id: 'w', bundleId: { _value: '' } }, { id: { _value: 'v' }, bundleId: { _value: 'vb' } }],
                    { '[object Object]': 'b', w: '[object Object]', v: 'vb' }]
            ];
            const tableBad = tables.map(([rows, want], i) => {
                const got = iapEnv.shop._lmIAPBundleMap!({ gameConfig: { 'Wallet - In-App Purchases': clone(rows) } });
                return same(got, want) ? null : { i, got, want };
            }).filter(Boolean);
            const gcBad = [null, undefined, 0, 'x', true, [], {}].map((gameConfig) => iapEnv.shop._lmIAPBundleMap!({ gameConfig }))
                .concat([null, undefined, 0, 'x'].map((config) => iapEnv.shop._lmIAPBundleMap!(config))).filter((m) => m !== null);
            check('#114 AD: _lmIAPBundleMap keeps malformed / array-like tables, numeric-string lengths and last-wins duplicates; no table -> null',
                tableBad.length === 0 && gcBad.length === 0, { tableBad, gcBad });
            /* (c) _fetchConfigFallback replies: only a current owner's truthy-gameConfig object (or JSON text of one) replaces GameConfiguration */
            const raws: unknown[] = [undefined, null, false, 0, 'abc', '{bad', '{}', '{"gameConfig":{}}', {}, [], { gameConfig: null }, { gameConfig: 0 },
                { gameConfig: true }, { gameConfig: 'x' }, { gameConfig: [] }, { gameConfig: { a: 1 } }];
            let fbRuns = 0, fbBad: unknown = null;
            for (const raw of raws) for (const current of [true, false]) {
                const h = mkShop(), old = { gameConfig: { previous: true } }, failed: number[] = [], ready: number[] = [];
                h.c.GameConfiguration = old;
                h.shop._lmIsConfigLoadOwner = () => current;
                h.shop._lmFailConfigLoad = (owner) => { failed.push(owner.seq); };
                h.shop._fetchConfigFallback!((owner) => { ready.push(owner ? owner.seq : -1); }, { seq: 5, url: LIVE });
                const value = clone(raw);
                h.reqs[0]!.success(value);
                let parsed: unknown = value;
                if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch (e) { parsed = null; } }
                const accepted = current && !!(parsed && typeof parsed === 'object' && (parsed as { gameConfig?: unknown }).gameConfig);
                const shown = h.c.GameConfiguration;
                const ok = (shown === old) === !accepted &&
                    same(ready, accepted ? [5] : []) && same(failed, current && !accepted ? [5] : []) &&
                    (!accepted || (same(h.shop._lmGetConfigProvenance!(shown), { url: LIVE, verified: true }) &&
                        Object.keys(shown as object).indexOf('_lmConfigMeta') < 0 &&
                        (typeof value !== 'object' || shown === value)));
                if (!ok && !fbBad) fbBad = { raw, current, accepted, ready, failed };
                fbRuns++;
            }
            check('#114 AD: _fetchConfigFallback accepts only a current truthy-gameConfig reply (same object, verified non-enumerable provenance) over ' + fbRuns + ' replies',
                fbRuns === 32 && !fbBad, fbBad);
            /* #309: invalid payload and network failure share settlement, not notifications. */
            const settleFailures: unknown[] = [];
            for (const kind of ['invalid', 'transport']) for (const mode of ['current', 'stale', 'legacy', 'old-loader']) {
                const h = mkShop(), states: string[] = [], failed: number[] = [], ready: unknown[] = [];
                const old = { gameConfig: { previous: true } };
                h.c.GameConfiguration = old;
                h.c.MiniclipConfigDestination = LIVE;
                h.c._isLoadingGameConfig = true;
                h.shop['_lmSetConfigLoadState'] = (state: string, url: string) => states.push(state + ':' + url);
                h.shop._lmIsConfigLoadOwner = () => mode !== 'stale';
                h.shop._lmFailConfigLoad = (o) => { failed.push(o.seq); h.c._isLoadingGameConfig = false; };
                if (mode === 'old-loader') { delete h.shop._lmFailConfigLoad; delete h.shop._lmIsConfigLoadOwner; }
                h.shop._fetchConfigFallback!((owner) => ready.push(owner), mode === 'legacy' ? undefined : { seq: 5, url: LIVE });
                if (kind === 'invalid') h.reqs[0]!.success({ missing: true });
                else h.reqs[0]!.error(new Error('offline'));
                const stale = mode === 'stale', owned = mode === 'current';
                const wantWarns = stale ? [] : kind === 'invalid'
                    ? ['[Shop] Config URL did not return a GameConfiguration:', 'toast lmx.sd.badConfigUrl']
                    : ['[Shop] Config fetch failed:'];
                if (h.c.GameConfiguration !== old || ready.length || h.c._isLoadingGameConfig !== stale ||
                    !same(failed, owned ? [5] : []) ||
                    !same(states, stale || owned ? [] : ['failed:' + LIVE]) || !same(h.warns, wantWarns))
                    settleFailures.push({ kind, mode, failed, states, warns: h.warns, loading: h.c._isLoadingGameConfig });
            }
            check('#309 fallback failure settlement: owner, stale, legacy and old-loader paths preserve distinct notifications',
                settleFailures.length === 0, settleFailures);
            /* (d) shown-config purchase / provenance states: verified only for the exact live URL */
            let provBad: unknown = null, provRuns = 0;
            for (const origin of [LIVE, OLD]) for (const verified of [false, true]) for (const target of [LIVE, OLD]) {
                const h = mkShop(), cfg = { gameConfig: { 'Wallet - In-App Purchases': [{ id: 'sku', bundleId: 'b' }] } };
                h.shop._lmTagConfigProvenance!(cfg, origin, verified);
                const got = h.shop._lmIsConfigVerifiedForUrl!(cfg, target);
                const prim = [h.shop._lmIsConfigVerifiedForUrl!('abc', target), h.shop._lmIsConfigVerifiedForUrl!(null, target),
                    h.shop._lmIsConfigVerifiedForUrl!({ gameConfig: 0 }, target)];
                if ((got !== (verified && origin === target) || prim.some(Boolean)) && !provBad) provBad = { origin, verified, target, got, prim };
                provRuns++;
            }
            check('#114 AD: _lmIsConfigVerifiedForUrl true only for a tagged verified config of that exact URL; primitives / no gameConfig -> false',
                provRuns === 8 && !provBad, provBad);
            /* (e) the shared LMGameConfigurationReady promise: adoption, provenance and stale owners */
            let raceRuns = 0, raceBad: unknown = null;
            for (const stale of [false, true]) for (const prov of ['none', 'live', 'old', 'unverified']) for (const valid of [false, true]) {
                const h = mkShop(), handlers: Array<(v: unknown) => void> = [];
                h.c.LMGameConfigurationReady = { then(f: (v: unknown) => void) { handlers.push(f); return { catch() { } }; } };
                h.c.MiniclipConfigDestination = LIVE;
                h.shop.LoadGameConfiguration!();
                if (stale) {
                    h.c.MiniclipConfigDestination = OLD;
                    h.c._lmShopConfigUrlChosen = true;
                    h.shop.LoadGameConfiguration!();
                }
                const cfg = valid ? { gameConfig: { a: 1 } } : { missing: true };
                if (prov !== 'none') h.shop._lmTagConfigProvenance!(cfg, prov === 'old' ? OLD : LIVE, prov !== 'unverified');
                handlers.forEach((f) => { f(cfg); });
                const accepted = !stale && valid && (prov === 'none' || prov === 'live');
                const ok = (h.c.GameConfiguration === cfg) === accepted &&
                    (!accepted || same(h.shop._lmGetConfigProvenance!(cfg), { url: LIVE, verified: true })) &&
                    (!stale || (h.reqs.length === 1 && h.reqs[0]!.url === OLD)) &&
                    (stale || accepted || (h.reqs.length === 1 && h.reqs[0]!.url === LIVE));
                if (!ok && !raceBad) raceBad = { stale, prov, valid, reqs: h.reqs.map((r) => r.url) };
                raceRuns++;
            }
            check('#114 AD: shared GameConfiguration promise adopted only by the current owner with a gameConfig and live / no provenance, else the fallback request over ' + raceRuns + ' states',
                raceRuns === 16 && !raceBad, raceBad);
            /* #309: an unavailable fallback module must not strand the request owner. */
            const missingFallbackFailures: unknown[] = [];
            for (const route of ['direct', 'invalid', 'rejected']) {
                const h = mkShop(), states: string[] = [];
                const fallback = h.shop._fetchConfigFallback!;
                delete h.shop._fetchConfigFallback;
                h.shop['_lmSetConfigLoadState'] = (state: string, url: string) => states.push(state + ':' + url);
                const callbacks: { resolve?: (v: unknown) => void; reject?: (v: unknown) => void } = {};
                if (route !== 'direct') h.c.LMGameConfigurationReady = {
                    then(f: (v: unknown) => void) {
                        callbacks.resolve = f;
                        return { catch(fn: (v: unknown) => void) { callbacks.reject = fn; } };
                    }
                };
                h.c.MiniclipConfigDestination = LIVE;
                h.shop.LoadGameConfiguration!();
                if (route === 'invalid') callbacks.resolve!({ missing: true });
                if (route === 'rejected') callbacks.reject!(new Error('shared request failed'));
                const settled = !h.c._isLoadingGameConfig && h.reqs.length === 0 &&
                    h.c.GameConfiguration === null && same(states, ['loading:' + LIVE, 'failed:' + LIVE]);
                h.shop._fetchConfigFallback = fallback;
                h.shop.LoadGameConfiguration!();
                const retried = h.c._isLoadingGameConfig && h.reqs.length === 1 && h.reqs[0]!.url === LIVE;
                const cfg = { gameConfig: { retry: true } };
                h.reqs[0]?.success(cfg);
                if (!settled || !retried || h.c._isLoadingGameConfig || h.c.GameConfiguration !== cfg ||
                    !same(states, ['loading:' + LIVE, 'failed:' + LIVE, 'loading:' + LIVE, 'loaded:' + LIVE]))
                    missingFallbackFailures.push({ route, settled, retried, states });
            }
            check('#309 configuration owner settles all three missing-fallback paths and retries successfully',
                missingFallbackFailures.length === 0, missingFallbackFailures);
            const staleFallback = mkShop(), staleStates: string[] = [];
            const pending: Array<(v: unknown) => void> = [];
            delete staleFallback.shop._fetchConfigFallback;
            staleFallback.shop['_lmSetConfigLoadState'] = (state: string, url: string) => staleStates.push(state + ':' + url);
            staleFallback.c.LMGameConfigurationReady = { then(f: (v: unknown) => void) { pending.push(f); return { catch() {} }; } };
            staleFallback.c.MiniclipConfigDestination = LIVE;
            staleFallback.shop.LoadGameConfiguration!();
            staleFallback.c.MiniclipConfigDestination = OLD;
            staleFallback.c._lmShopConfigUrlChosen = true;
            staleFallback.shop.LoadGameConfiguration!();
            pending[0]!({ missing: true });
            check('#309 late shared reply cannot settle a newer request after fallback is unavailable',
                same(staleStates, ['loading:' + LIVE, 'loading:' + OLD, 'failed:' + OLD]) && !staleFallback.c._isLoadingGameConfig,
                staleStates);
            /* #309: an exception after successful acquisition must not start a fallback. */
            const callbackFaults: unknown[] = [];
            for (const route of ['valid', 'invalid', 'rejected']) for (const available of [false, true]) for (const stale of [false, true]) {
                const h = mkShop(), states: string[] = [];
                if (!available) delete h.shop._fetchConfigFallback;
                h.shop['_lmSetConfigLoadState'] = (state: string, url: string) => states.push(state + ':' + url);
                h.shop['populateSD'] = () => { throw new Error('fixture ready callback'); };
                const cfg = { gameConfig: { shared: true } };
                let resolveShared!: (v: unknown) => void, rejectShared!: (reason: unknown) => void;
                h.c.LMGameConfigurationReady = new Promise<unknown>((resolve, reject) => {
                    resolveShared = resolve; rejectShared = reject;
                });
                h.c.MiniclipConfigDestination = LIVE;
                h.shop.LoadGameConfiguration!();
                if (stale) {
                    h.c.MiniclipConfigDestination = OLD;
                    h.c._lmShopConfigUrlChosen = true;
                    h.shop.LoadGameConfiguration!();
                }
                if (route === 'valid') resolveShared(cfg);
                else if (route === 'invalid') resolveShared({ missing: true });
                else rejectShared(new Error('shared failure'));
                await new Promise<void>((resolve) => setImmediate(resolve));
                const accepted = !stale && route === 'valid', pendingFallback = available && !accepted;
                const target = stale ? OLD : LIVE, wantStates = ['loading:' + LIVE];
                if (stale) wantStates.push('loading:' + OLD);
                if (accepted) wantStates.push('loaded:' + LIVE);
                else if (!pendingFallback) wantStates.push('failed:' + target);
                const wantWarns = stale ? [] : accepted ? ['[Shop] Config ready callback failed:']
                    : route === 'rejected' ? ['[Shop] Shared config promise failed:'] : [];
                if (h.c.GameConfiguration !== (accepted ? cfg : null) || h.c._isLoadingGameConfig !== pendingFallback ||
                    !same(h.reqs.map((r) => r.url), pendingFallback ? [target] : []) ||
                    !same(states, wantStates) || !same(h.warns, wantWarns))
                    callbackFaults.push({ route, available, stale, states, warns: h.warns, reqs: h.reqs.map((r) => r.url) });
            }
            check('#309 configuration ready callback exception does not re-fetch or fail a loaded catalogue',
                callbackFaults.length === 0, callbackFaults);
            /* (f) _initGameConfigSections: canonical references, legacy projections, failure and retry */
            type InitWant = { free: unknown; freeMap: unknown; spines: unknown; ok: boolean };
            const U = 'undefined';
            const sheetsCases: Array<[unknown, InitWant | null]> = [
                [null, null],
                [{}, { free: U, freeMap: [], spines: {}, ok: false }],
                ['abc', { free: U, freeMap: [], spines: {}, ok: false }],
                [true, { free: U, freeMap: [], spines: {}, ok: false }],
                [[], { free: U, freeMap: [], spines: {}, ok: false }],
                [{ 'Gameplay - Free Skins': [] }, { free: [], freeMap: [], spines: {}, ok: true }],
                [{ 'Gameplay - Free Skins': [{ id: 'a' }, null, { id: 'b' }] }, { free: [{ id: 'a' }, null, { id: 'b' }], freeMap: ['a'], spines: {}, ok: false }],
                [{ 'Gameplay - Free Skins': [{ id: 0 }, { id: 'free' }], 'Visual - Prod. Spine Animations': [{ productId: 0, spineFileName: 'zero' }, { productId: 's', spineFileName: 'x' }, null, { productId: 't', spineFileName: 'y' }] },
                    { free: [{ id: 0 }, { id: 'free' }], freeMap: [0, 'free'], spines: { s: 'x' }, ok: true }],
                [{ 'Gameplay - Free Skins': { length: 2, 0: { id: 'a' }, 1: { id: 'b' } }, 'Visual - Prod. Spine Animations': { length: '1', 0: { productId: 'k', spineFileName: 'v' } } },
                    { free: { 0: { id: 'a' }, 1: { id: 'b' }, length: 2 }, freeMap: ['a', 'b'], spines: { k: 'v' }, ok: true }],
                [{ 'Gameplay - Free Skins': 'abc' }, { free: 'abc', freeMap: [null, null, null], spines: {}, ok: true }],
                [{ 'Gameplay - Free Skins': [1, { id: 'p' }] }, { free: [1, { id: 'p' }], freeMap: [null, 'p'], spines: {}, ok: true }]
            ];
            let initRuns = 0, initBad: unknown = null;
            for (const [sheets, want] of sheetsCases) for (const adopt of [false, true]) {
                const cfg = { gameConfig: clone(sheets) }, prior = { gameConfig: { old: true } }, warns: string[] = [], events: string[] = [];
                const c: AdCtx = {
                    LM: { shop: { _lmCanAdoptExternalGameConfig: () => adopt } }, GameConfiguration: prior,
                    console: { log() { }, warn(_m: unknown, e: unknown) { warns.push(e && typeof e === 'object' ? String((e as { name?: unknown }).name) : String(e)); } },
                    document: { dispatchEvent(e: { type: string }) { events.push(e.type); } },
                    CustomEvent: function (this: { type: string; detail: unknown }, type: string, o: { detail: unknown }) { this.type = type; this.detail = o.detail; },
                    _lmBuildVanillaSkinUrlMap() { }, getAgarBoostCatalog: () => [],
                    getAgarConfigSection: (name: string) => (cfg.gameConfig && (cfg.gameConfig as Record<string, unknown>)[name]) || null
                };
                c.window = c; vm.createContext(c);
                vm.runInContext(ecoSrc.slice(ia, ib) + '\nthis._lmTestInit = _initGameConfigSections;', c, { filename: 'config-economy.js#_initGameConfigSections' });
                const init = c['_lmTestInit'] as (gc: unknown) => void;
                init(cfg);
                const has = (k: string): unknown => (c[k] === undefined ? U : c[k]);
                let ok: boolean;
                if (!want) {
                    ok = c.GameConfiguration === prior && c['LMAgarGameConfiguration'] === undefined && warns.length === 0 && events.length === 0;
                } else {
                    const first = warns.length, firstEvents = events.length;
                    ok = c['LMAgarGameConfiguration'] === cfg && (c.GameConfiguration === cfg) === adopt &&
                        same(has('FreeSkins'), want.free) && same(has('FreskinsMap'), want.freeMap) && same(has('SpineSkinMap'), want.spines) &&
                        (c['_lmGameConfigInitSource'] === cfg) === want.ok && (c['_lmGameConfigInitFailed'] === cfg) === !want.ok &&
                        same(warns, want.ok ? [] : ['TypeError']);
                    init(cfg);
                    /* the same object is not built twice; a failed one is retried (and fails the same way) */
                    ok = ok && (want.ok ? warns.length === first && events.length === firstEvents : same(warns, ['TypeError', 'TypeError']));
                }
                if (!ok && !initBad) initBad = { sheets, adopt, warns, events };
                initRuns++;
            }
            check('#114 AD: _initGameConfigSections keeps the canonical references, FreeSkins / FreskinsMap / SpineSkinMap projections, failures and retries over ' + initRuns + ' configurations',
                initRuns === 22 && !initBad, initBad);
        }
    }

    /* ═══ 13b. #253 A1-01 / ROOT-A14-06: a library version the Shop shows is not the live configuration. The real
     * provenance (shop-config-validation.js), getAgarConfigSection / getAgarXpEntry (agar-actions.js), the whole
     * config-index.js and _initGameConfigSections (config-economy.js): while an older catalog is browsed, XP, a
     * live-only section, the index and the derived globals stay live and LMAgarGameConfiguration stays the live
     * object, the Shop still shows the old one; a late master signal or a direct init of the old one changes
     * nothing; switching back to the live URL adopts the fresh live load ═══ */
    {
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const actSrc = rd('LMexpress/engine/core/agar-config/agar-actions.js');
        const idxSrc = rd('LMexpress/engine/core/agar-config/config-index.js');
        const ecoSrc = rd('LMexpress/engine/core/agar-config/config-economy.js');
        const aa = actSrc.indexOf('window._lmIsLiveGameConfiguration = function') >= 0
            ? actSrc.indexOf('window._lmIsLiveGameConfiguration = function') : actSrc.indexOf('window.getAgarConfigSection = function');
        const xa = aa < 0 ? -1 : actSrc.indexOf('window.getAgarXpEntry = function', aa);
        const xb = xa < 0 ? -1 : actSrc.indexOf('\n};', xa);
        const ia = ecoSrc.indexOf('var _gameConfigInitDone = false;');
        const ib = ia < 0 ? -1 : ecoSrc.indexOf('/* Hook 1: Promise-based', ia);
        if (aa < 0 || xb < 0 || ia < 0 || ib < 0) {
            check('#253 A1-01: locate getAgarConfigSection / getAgarXpEntry and _initGameConfigSections', false, { aa, xb, ia, ib });
        } else {
            const LIVE = 'https://configs.test/v15/2/GameConfiguration.json', OLD = 'https://configs.test/v15/1/GameConfiguration.json';
            type Env = { gameConfig: Record<string, unknown> };
            const mk = (mark: string, extra?: Record<string, unknown>): Env => ({ gameConfig: Object.assign({
                'Gameplay - XP to Level': [{ level: 1, xpToNextLevel: mark }, { level: 2, xpToNextLevel: mark }],
                'Gameplay - Free Skins': [{ id: mark + '-free' }],
                'Gameplay - Equippable Skins': [{ productId: mark + '-skin', gameplayId: mark + '-skin' }]
            }, extra || {}) });
            interface A1Ctx {
                [key: string]: unknown;
                window?: A1Ctx;
                LM: { shop: { _lmTagConfigProvenance?: (c: unknown, url: string, verified?: boolean) => void } };
                GameConfiguration?: Env | null; LMAgarGameConfiguration?: Env; LMGameConfiguration?: Env | null;
                MiniclipConfigDestination?: string; _lmShopConfigUrlChosen?: boolean;
                getAgarConfigSection?: (name: string) => unknown;
                getAgarXpEntry?: (level: number) => { xpToNextLevel?: unknown } | null;
                getAgarConfigIndex?: () => { freeSkinRows?: Array<{ id?: unknown }> } | null;
                FreeSkins?: Array<{ id?: unknown }>;
            }
            const events: unknown[] = [];
            const c: A1Ctx = {
                LM: { shop: {} }, GameConfiguration: null, LMGameConfiguration: null, MiniclipConfigDestination: LIVE,
                LM_CONFIG_URL: () => LIVE, _isLoadingGameConfig: false,
                console: { log() { }, warn() { } },
                document: { dispatchEvent(e: { detail: unknown }) { events.push(e.detail); } },
                CustomEvent: function (this: { type: string; detail: unknown }, type: string, o: { detail: unknown }) { this.type = type; this.detail = o.detail; },
                _lmBuildVanillaSkinUrlMap() { }, getAgarBoostCatalog: () => []
            };
            c.window = c; vm.createContext(c);
            vm.runInContext(valSrc, c, { filename: 'shop-config-validation.js' });
            vm.runInContext(actSrc.slice(aa, xb + 3), c, { filename: 'agar-actions.js#getAgarConfigSection' });
            vm.runInContext(idxSrc, c, { filename: 'config-index.js' });
            vm.runInContext(ecoSrc.slice(ia, ib) + '\nthis._lmTestInit = _initGameConfigSections;', c, { filename: 'config-economy.js#_initGameConfigSections' });
            const init = c['_lmTestInit'] as (gc: unknown) => void;
            const tag = c.LM.shop._lmTagConfigProvenance!;
            const xp = (): unknown => { const e = c.getAgarXpEntry!(1); return e ? e.xpToNextLevel : null; };
            const idxFree = (): unknown => { const i = c.getAgarConfigIndex!(); return i && i.freeSkinRows && i.freeSkinRows[0] ? i.freeSkinRows[0].id : null; };
            const live = mk('live', { 'Gifting - Fake User': ['live-only'] }), old = mk('old');
            tag(live, LIVE, true);
            /* master-config resolves the live load; the Shop shows it */
            c.LMGameConfiguration = live;
            init(live);
            c.GameConfiguration = live;
            const boot = c.LMAgarGameConfiguration === live && xp() === 'live' && idxFree() === 'live-free';
            /* the player browses an older library version: the Shop loads and tags it for its own URL */
            c._lmShopConfigUrlChosen = true; c.MiniclipConfigDestination = OLD;
            tag(old, OLD, true);
            c.GameConfiguration = old;
            const browsing = { xp: xp(), xp2: (c.getAgarXpEntry!(2) || { xpToNextLevel: null }).xpToNextLevel, liveOnly: c.getAgarConfigSection!('Gifting - Fake User'),
                index: idxFree(), canonical: c.LMAgarGameConfiguration === live, free: c.FreeSkins && c.FreeSkins[0] && c.FreeSkins[0].id,
                shopView: c.GameConfiguration === old && (old.gameConfig['Gameplay - XP to Level'] as Array<{ xpToNextLevel: string }>)[0]!.xpToNextLevel === 'old' };
            const browseOk = browsing.xp === 'live' && browsing.xp2 === 'live' && JSON.stringify(browsing.liveOnly) === '["live-only"]' &&
                browsing.index === 'live-free' && browsing.canonical && browsing.free === 'live-free' && browsing.shopView;
            /* a late master signal for the live one and a direct init of the browsed one */
            init(live); init(old);
            const lateOk = c.LMAgarGameConfiguration === live && xp() === 'live' && idxFree() === 'live-free' && c.GameConfiguration === old;
            /* ROOT-A14-06 (review 7720726168): a skin published while an older catalog is browsed joins the live catalog
             * (proto-skins.js inserts into getAgarConfigSection's section and drops the index), the browsed one is
             * untouched, and the rebuilt index finds it */
            const ps = rd('LMexpress/engine/core/world/proto-skins.js');
            const writerSrc = /getAgarConfigSection\('Gameplay - Equippable Skins'\)/.test(ps) && !/GameConfiguration\.gameConfig/.test(ps) &&
                /window\._agarConfigIndex = null/.test(ps);
            const liveSkins = c.getAgarConfigSection!('Gameplay - Equippable Skins') as Array<Record<string, unknown>>;
            const pub = { liveRow: false, oldRow: false, indexed: false };
            if (Array.isArray(liveSkins)) {
                liveSkins.unshift({ productId: 'custom_x', gameplayId: 'custom_x', type: 'CUSTOM' });
                c['_agarConfigIndex'] = null;
                const ix = c.getAgarConfigIndex!() as { gameplaySkinByProductId?: Record<string, unknown> } | null;
                pub.liveRow = (live.gameConfig['Gameplay - Equippable Skins'] as unknown[]).length === 2;
                pub.oldRow = (old.gameConfig['Gameplay - Equippable Skins'] as unknown[]).length === 1;
                pub.indexed = !!(ix && ix.gameplaySkinByProductId && ix.gameplaySkinByProductId['custom_x']);
            }
            const publishOk = writerSrc && pub.liveRow && pub.oldRow && pub.indexed;
            /* back to the live URL: the Shop's fresh live load becomes the canonical configuration */
            const live2 = mk('live2');
            c._lmShopConfigUrlChosen = false; c.MiniclipConfigDestination = LIVE;
            tag(live2, LIVE, true);
            c.GameConfiguration = live2;
            const back = { xp: xp(), index: idxFree(), canonical: c.LMAgarGameConfiguration === live2, free: c.FreeSkins && c.FreeSkins[0] && c.FreeSkins[0].id };
            const backOk = back.xp === 'live2' && back.index === 'live2-free' && back.canonical && back.free === 'live2-free';
            check('#253 A1-01: a browsed library version stays the Shop view only: XP / live-only section / index / derived globals and LMAgarGameConfiguration stay live; a skin published meanwhile joins the live catalog and its rebuilt index, not the browsed one (ROOT-A14-06); switching back adopts the fresh live load',
                boot && browseOk && lateOk && publishOk && backOk, { boot, browsing, lateOk, writerSrc, pub, back });
        }
    }

    /* ═══ 14. DUP-01: LM.skins.resolveSkinAssetUrl is an adapter onto LM.shop.resolveSkinAssetUrl, and
     * LM.skins.parseCellColor converts through LM.utils.hexToRgb. The real files load in the
     * page's order (css-color, skin-utils, then skin-config-resolver), so the adapter must find
     * the shop resolver at call time. ═══ */
    {
        type SkinArg = { productId: string; image?: string };
        const uCtx: {
            LM: {
                skins: { resolveSkinAssetUrl?: (skin: SkinArg | null) => string; parseCellColor?: (c: number | string | null) => string };
                shop?: { resolveSkinAssetUrl?: (productId: unknown, image: unknown) => string };
                utils?: { hexToRgb?: (hex: number | string) => string; hexToRgba?: (hex: number | string, a?: number) => string };
            };
            LM_CUSTOM_SKINS_CDN: string; LM_CDN_BASE: () => string; agarversion: string;
            SpineSkinMap: Record<string, string>; GameConfiguration: { gameConfig: Record<string, string> };
            resolveSkinAssetUrl?: (productId: unknown, image: unknown) => string;
            window?: unknown;
        } = {
            LM: { skins: {} },
            LM_CUSTOM_SKINS_CDN: 'https://custom.test/skins',
            LM_CDN_BASE: () => 'https://cdn.test/' + uCtx.agarversion + '/',
            agarversion: '15',
            /* the old LM.skins copy read these; the one resolver does not */
            SpineSkinMap: { skin_spined: 'spined_preview' },
            GameConfiguration: { gameConfig: { 'Asset CDN': 'https://other-cdn.test/' } }
        };
        uCtx.window = uCtx;
        vm.createContext(uCtx);
        testHelpers.loadNamespace(uCtx);
        vm.runInContext(rd('LMexpress/modules/utils/css-color.js'), uCtx, { filename: 'css-color.js' });
        vm.runInContext(rd('LMexpress/modules/skins/skin-utils.js'), uCtx, { filename: 'skin-utils.js' });
        const skinsApi = uCtx.LM.skins;
        const beforeShop = skinsApi.resolveSkinAssetUrl!({ productId: 'skin_a', image: 'a.png' });
        vm.runInContext(rd('LMexpress/modules/shop/skin-config-resolver.js'), uCtx, { filename: 'skin-config-resolver.js' });
        const shopResolve = uCtx.LM.shop!.resolveSkinAssetUrl!;
        const table: Array<[string, string | undefined, string]> = [
            /* custom: by productId, by image path (query dropped), uses_spine and no image fall back to the id */
            ['skin_custom_42', 'skin_custom_42.png', 'https://custom.test/skins/skin_custom_42.png'],
            ['skin_x', 'dir/skin_custom_9.webp?v=3', 'https://custom.test/skins/skin_custom_9.webp'],
            ['skin_custom_7', 'uses_spine', 'https://custom.test/skins/skin_custom_7.png'],
            ['skin_custom_8', undefined, 'https://custom.test/skins/skin_custom_8.png'],
            /* http(s): as it is */
            ['skin_http', 'https://img.test/a.png', 'https://img.test/a.png'],
            ['skin_http2', 'HTTP://img.test/b.png', 'HTTP://img.test/b.png'],
            /* relative: on the config CDN, leading slashes dropped */
            ['skin_rel', 'skins/rel.png', 'https://cdn.test/15/skins/rel.png'],
            ['skin_rel2', '//rel2.png', 'https://cdn.test/15/rel2.png'],
            /* uses_spine and no image: '' */
            ['skin_spined', 'uses_spine', ''],
            ['skin_none', '', ''],
            ['skin_undef', undefined, '']
        ];
        const urlBad: unknown[] = [];
        for (const [productId, image, want] of table) {
            const skin: SkinArg = image === undefined ? { productId } : { productId, image };
            const viaSkins = skinsApi.resolveSkinAssetUrl!(skin);
            const viaShop = shopResolve(productId, image);
            if (viaSkins !== viaShop || viaShop !== want) urlBad.push({ productId, image, viaSkins, viaShop, want });
        }
        check('DUP-01: LM.skins.resolveSkinAssetUrl({productId,image}) === LM.shop.resolveSkinAssetUrl(productId,image) over ' + table.length + ' rows (custom, http, relative, uses_spine)',
            urlBad.length === 0, urlBad);
        const missingOk = beforeShop === '' && skinsApi.resolveSkinAssetUrl!(null) === '' &&
            skinsApi.resolveSkinAssetUrl!({ productId: 'skin_a', image: 'a.png' }) === 'https://cdn.test/15/a.png' &&
            uCtx.resolveSkinAssetUrl === shopResolve;
        check('DUP-01: the adapter finds the shop resolver at call time (\'\' before skin-config-resolver.js loads, and for no skin)',
            missingOk, { beforeShop });

        /* #309: the legacy purchase ID projection belongs to the resolver and keeps its
         * existing namespace preference, global lookup and absent-owner result. */
        type PurchaseIdProjection = (id: unknown) => string | null;
        type PurchaseInfoLookup = (id: unknown, skin?: unknown) => { purchasable: boolean; purchaseId: string | null };
        const purchaseCtx = uCtx as typeof uCtx & {
            getSkinPurchaseId?: PurchaseIdProjection;
            getSkinPurchaseInfo?: PurchaseInfoLookup;
            findSkinInConfig?: (id: unknown) => unknown;
        };
        const purchaseShop = uCtx.LM.shop! as NonNullable<typeof uCtx.LM.shop> & {
            getSkinPurchaseId?: PurchaseIdProjection;
            getSkinPurchaseInfo?: PurchaseInfoLookup;
        };
        const purchaseId = purchaseShop.getSkinPurchaseId!;
        const originalLookup = purchaseShop.getSkinPurchaseInfo!;
        const originalGlobal = purchaseCtx.getSkinPurchaseInfo!;
        const originalFind = purchaseCtx.findSkinInConfig!;
        const missingRoute = purchaseId('missing') === null;
        const fakeSkin = { productId: 'legacy-test' };
        purchaseCtx.findSkinInConfig = () => fakeSkin;
        purchaseCtx.getSkinPurchaseInfo = () => ({ purchasable: true, purchaseId: 'global' });
        purchaseShop.getSkinPurchaseInfo = (id, skin) => ({
            purchasable: id === 'legacy-test' && skin === fakeSkin, purchaseId: 'namespace'
        });
        const namespaceWins = purchaseId('legacy-test') === 'namespace' && purchaseId('other') === null;
        delete purchaseShop.getSkinPurchaseInfo;
        const globalFallback = purchaseId('legacy-test') === 'global';
        delete purchaseCtx.getSkinPurchaseInfo;
        const noOwner = purchaseId('legacy-test') === null;
        purchaseShop.getSkinPurchaseInfo = originalLookup;
        purchaseCtx.getSkinPurchaseInfo = originalGlobal;
        purchaseCtx.findSkinInConfig = originalFind;
        check('#309 purchase ID projection: resolver owns the same public alias and preserves lookup precedence and null results',
            purchaseCtx.getSkinPurchaseId === purchaseId && missingRoute && namespaceWins && globalFallback && noOwner,
            { missingRoute, namespaceWins, globalFallback, noOwner });

        /* #309: the button owner loads before the resolver; configuration is read at call time. */
        const attrs: Record<string, string> = {};
        const button = { disabled: false, textContent: '', style: { opacity: '', cursor: '', pointerEvents: '' },
            setAttribute(name: string, value: string) { attrs[name] = value; } };
        const card = { getAttribute: (name: string) => name === 'data-product-id' ? 'skin_test' : null,
            querySelector: (selector: string) => selector === '.skin-btn-buy[data-skin-action="buy"]' ? button : null };
        type ButtonApi = {
            getSkinCardByProductId?: (id: unknown) => unknown;
            getSkinBuyButton?: (id: unknown) => unknown;
            setSkinBuyButtonPending?: (id: unknown, pending: boolean) => void;
        };
        type ButtonInfo = { purchasable: boolean; type: string; amount: number | null; currency: string };
        const bc: ButtonApi & {
            LM: { shop: ButtonApi & { findSkinInConfig?: (id: unknown) => unknown; getSkinPurchaseInfo?: (id: unknown, skin?: unknown) => ButtonInfo } };
            document: { querySelectorAll(selector: string): unknown[] }; window?: unknown
        } = { LM: { shop: {} }, document: { querySelectorAll: (s) => s === '.skin-card' ? [card] : [] } };
        bc.window = bc; vm.createContext(bc); testHelpers.loadNamespace(bc);
        vm.runInContext(rd('LMexpress/modules/shop/shop-button-helpers.js'), bc, { filename: 'shop-button-helpers.js' });
        const ba = bc.LM.shop, setPending = ba.setSkinBuyButtonPending!;
        const labelNow = () => button.textContent, stateNow = () => attrs['data-purchase-state'];
        setPending('skin_test', true);
        const beforeResolver = !button.disabled && labelNow() === '' && !stateNow();
        vm.runInContext(rd('LMexpress/modules/shop/skin-config-resolver.js'), bc, { filename: 'skin-config-resolver.js' });
        const aliasesOk = bc.setSkinBuyButtonPending === setPending && ba.setSkinBuyButtonPending === setPending &&
            bc.getSkinCardByProductId === ba.getSkinCardByProductId && bc.getSkinBuyButton === ba.getSkinBuyButton &&
            ba.getSkinCardByProductId!('skin_test') === card && ba.getSkinBuyButton!('skin_test') === button &&
            ba.getSkinBuyButton!('missing') === null;
        const chosenSkin = { productId: 'skin_test' };
        let calls = 0, lookupArgsOk = true;
        ba.findSkinInConfig = () => chosenSkin;
        const info: ButtonInfo = { purchasable: true, type: 'SOFT', amount: 25, currency: 'coin' };
        ba.getSkinPurchaseInfo = (id, skin) => { calls++; lookupArgsOk &&= id === 'skin_test' && skin === chosenSkin; return info; };
        setPending('missing', true);
        const noButton = calls === 0;
        setPending('skin_test', true);
        const pending = button.disabled && stateNow() === 'pending' && labelNow() === 'lmx.sd.buying' &&
            button.style.opacity === '0.5' && button.style.pointerEvents === 'none';
        const cases: Array<[boolean, string, number | null, string, string]> = [
            [true, 'SOFT', 25, 'coin', '25 🪙'], [true, 'SOFT', 0, 'coin', 'lmx.sd.get'], [true, 'SOFT', null, 'coin', 'lmx.sd.buy'],
            [true, 'SOFT', 5, 'dna', '5 🧬'], [false, 'REWARD', null, 'unknown', 'lmx.sd.reward'],
            [false, 'INAPP', null, 'unknown', 'lmx.sd.offerOnly'], [false, 'UNAVAILABLE', null, 'unknown', 'lmx.sd.unavailable']
        ];
        const buttonFailures: unknown[] = [];
        for (const [purchasable, type, amount, currency, label] of cases) {
            Object.assign(info, { purchasable, type, amount, currency }); setPending('skin_test', false);
            if (button.disabled === purchasable || labelNow() !== label || stateNow() !== (purchasable ? 'available' : 'unavailable') ||
                button.style.opacity !== (purchasable ? '1' : '0.55') || button.style.cursor !== (purchasable ? 'pointer' : 'not-allowed') ||
                button.style.pointerEvents !== (purchasable ? 'auto' : 'none')) buttonFailures.push({ type, amount, label });
        }
        check('#309 skin button owner: ordered loading, aliases, missing card, pending and all restore variants',
            beforeResolver && aliasesOk && noButton && pending && lookupArgsOk && buttonFailures.length === 0,
            { beforeResolver, aliasesOk, noButton, pending, lookupArgsOk, buttonFailures });

        const hex = uCtx.LM.utils!.hexToRgb!;
        const colorRows: Array<[number | string | null, string]> = [
            [0xff00aa, 'rgb(255,0,170)'], ['0xFF00AA', 'rgb(255,0,170)'], ['00ff00', 'rgb(0,255,0)'], [0, 'rgb(0,0,0)'],
            [0x1000001, 'rgb(0,0,1)'], [null, ''], ['', ''], ['zz', ''], [-1, ''], [NaN, ''], [Infinity, '']
        ];
        const colorBad: unknown[] = [];
        for (const [input, want] of colorRows) {
            const got = skinsApi.parseCellColor!(input);
            if (got !== want) colorBad.push({ input, got, want });
        }
        /* a valid colour is exactly hexToRgb's result; the conversion goes through LM.utils.hexToRgb */
        const seen: unknown[] = [];
        uCtx.LM.utils!.hexToRgb = (h) => { seen.push(h); return 'spy'; };
        const delegated = skinsApi.parseCellColor!(0x123456) === 'spy' && seen.length === 1 && seen[0] === 0x123456 &&
            skinsApi.parseCellColor!(-5) === '' && seen.length === 1;
        uCtx.LM.utils!.hexToRgb = hex;
        check('DUP-01: LM.skins.parseCellColor converts through LM.utils.hexToRgb over ' + colorRows.length + ' rows, \'\' for no value or an invalid one',
            colorBad.length === 0 && delegated, { colorBad, delegated, seen });

        /* #146 B66: an explicit alpha 0 stays transparent; only an omitted or non-finite one is 1 */
        const rgba = uCtx.LM.utils!.hexToRgba!;
        const rgbaRows: Array<[number | string, number | undefined, string]> = [
            [0xff0000, 0, 'rgba(255,0,0,0)'], [0xff0000, 0.5, 'rgba(255,0,0,0.5)'], [0xff0000, 1, 'rgba(255,0,0,1)'],
            [0xff0000, undefined, 'rgba(255,0,0,1)'], [0xff0000, NaN, 'rgba(255,0,0,1)'], [0xff0000, 2, 'rgba(255,0,0,1)'],
            [0xff0000, -1, 'rgba(255,0,0,0)'], ['zz', 0, 'rgba(0,0,0,0)'], ['zz', undefined, 'rgba(0,0,0,1)']
        ];
        const rgbaBad: unknown[] = [];
        for (const [h, a, want] of rgbaRows) {
            const got = a === undefined ? rgba(h) : rgba(h, a);
            if (got !== want) rgbaBad.push({ h, a, got, want });
        }
        check('#146 B66: LM.utils.hexToRgba keeps an explicit alpha 0, defaults only an omitted/non-finite alpha, clamps to 0..1 (' + rgbaRows.length + ' rows)',
            rgbaBad.length === 0, rgbaBad);
    }

    /* #146 B67: the real clipboard.js fallback copy (select() focuses its hidden box, the removal leaves
     * the body focused) gives the focus and the caret back to the field that had them */
    {
        type FakeEl = { tagName: string; isConnected: boolean; value: string; style: { cssText: string };
            selectionStart: number; selectionEnd: number; focus(): void; select(): void; remove(): void;
            setSelectionRange(s: number, e: number): void };
        const doc: { activeElement: FakeEl | null; body: FakeEl; createElement(t: string): FakeEl; execCommand(c: string): boolean } = {
            activeElement: null,
            body: null as unknown as FakeEl,
            createElement: (t: string) => mk(t.toUpperCase()),
            execCommand: () => true
        };
        const mk = (tag: string): FakeEl => {
            const e: FakeEl = {
                tagName: tag, isConnected: true, value: '', style: { cssText: '' }, selectionStart: 0, selectionEnd: 0,
                focus() { doc.activeElement = e; },
                select() { doc.activeElement = e; e.selectionStart = 0; e.selectionEnd = e.value.length; },
                remove() { e.isConnected = false; if (doc.activeElement === e) doc.activeElement = doc.body; },
                setSelectionRange(s: number, en: number) { e.selectionStart = s; e.selectionEnd = en; }
            };
            return e;
        };
        doc.body = Object.assign(mk('BODY'), { appendChild(c: FakeEl) { c.isConnected = true; } }) as FakeEl;
        const cCtx: { window?: unknown; document: typeof doc; navigator: Record<string, unknown>; LM?: { utils?: { copySync?: (t: string) => boolean } } } =
            { document: doc, navigator: {} };
        cCtx.window = cCtx;
        vm.createContext(cCtx);
        vm.runInContext(rd('LMexpress/modules/utils/clipboard.js'), cCtx, { filename: 'clipboard.js' });
        const chat = mk('INPUT'); chat.value = 'hello world'; chat.focus(); chat.setSelectionRange(3, 5);
        const okFocused = cCtx.LM!.utils!.copySync!('copied text');
        const restored = doc.activeElement === chat && chat.selectionStart === 3 && chat.selectionEnd === 5;
        /* nothing focused before: the body stays focused, no field is focused for it */
        doc.activeElement = doc.body;
        const okIdle = cCtx.LM!.utils!.copySync!('x');
        /* a removed field is not focused again */
        const gone = mk('INPUT'); gone.focus(); gone.isConnected = false;
        cCtx.LM!.utils!.copySync!('y');
        check('#146 B67: the fallback copy gives the focus and caret back to the focused field (body stays body, a removed field is not refocused)',
            okFocused === true && restored && okIdle === true && doc.activeElement !== gone,
            { okFocused, restored, active: doc.activeElement && doc.activeElement.tagName, sel: [chat.selectionStart, chat.selectionEnd] });
    }

    /* #146 B63: the real promo-banner.js claim says 'sent' only when activateRewardLink returned true;
     * a refused, missing or throwing send gives the banner text back at once */
    {
        const timers: Array<() => void> = [];
        const title = { textContent: '🎁 redeem', isConnected: true };
        const banner = { dataset: { token: 'tok123' } as Record<string, string> };
        let answer: unknown = false;
        let calls = 0;
        const pCtx: { window?: unknown; currentPromoToken: string; location: { href: string }; setTimeout: (f: () => void) => number;
            document: { getElementById(id: string): unknown }; activateRewardLink?: (t: string) => unknown;
            LM?: { profile?: { claimPromoBannerReward?: () => void } } } = {
            currentPromoToken: 'tok123',
            location: { href: 'https://x.test/' },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            document: { getElementById: (id: string) => id === 'lm-promo-banner-title' ? title : id === 'lm-promo-reward-banner' ? banner : null },
            activateRewardLink: () => { calls++; if (answer === 'throw') throw new Error('no app'); return answer; }
        };
        pCtx.window = pCtx;
        vm.createContext(pCtx);
        vm.runInContext(rd('LMexpress/modules/profile/promo-banner.js'), pCtx, { filename: 'promo-banner.js' });
        const claim = pCtx.LM!.profile!.claimPromoBannerReward!;
        const rows: Array<[unknown, string]> = [];
        for (const a of [false, undefined, 'throw']) {
            answer = a; timers.length = 0; title.textContent = '🎁 redeem';
            try { claim(); } catch (e) { title.textContent = 'threw'; }
            timers.forEach(f => f());
            rows.push([a, title.textContent]);
        }
        delete pCtx.activateRewardLink;
        title.textContent = '🎁 redeem'; timers.length = 0;
        claim(); timers.forEach(f => f());
        rows.push(['missing', title.textContent]);
        const refusedOk = rows.every(r => r[1] === '🎁 redeem') && calls === 3;
        pCtx.activateRewardLink = () => true;
        timers.length = 0; claim();
        const pending = title.textContent;
        timers.forEach(f => f());
        const sentText = title.textContent;
        /* a newer token's banner: the old claim's delayed 'sent' does not write it */
        title.textContent = '🎁 redeem'; timers.length = 0; claim();
        banner.dataset['token'] = 'newer'; title.textContent = '🎁 newer';
        timers.forEach(f => f());
        check('#146 B63: the promo banner says sent only after a dispatched request (refused/undefined/throwing/missing sends restore the banner; a newer token is not overwritten)',
            refusedOk && pending.indexOf('claimingPromo') !== -1 && sentText.indexOf('promoSent') !== -1 && title.textContent === '🎁 newer',
            { rows, calls, pending, sentText, newer: title.textContent });
        /* parseRewardToken: the awardToken of the given URL (relative to the page), else of the stored 'url'; only
         * 3 to 256 URL-safe characters; a storage that throws gives none */
        const store: Record<string, string> = { url: 'https://x.test/?awardToken=stored.Tok-1' };
        let storageThrows = false;
        Object.assign(pCtx, { URL, localStorage: { getItem: (k: string) => { if (storageThrows) throw new Error('blocked'); return store[k] ?? null; } } });
        const parse = (pCtx.LM!.profile as unknown as { parseRewardToken(h: string): string }).parseRewardToken;
        const tokens = [parse('https://x.test/?awardToken=abc_123'), parse('/?awardToken=rel~1'), parse('https://x.test/?awardToken=%3Cb%3E'),
            parse('https://x.test/?awardToken=ab'), parse('https://x.test/')];
        delete store['url'];
        tokens.push(parse('https://x.test/'));
        storageThrows = true;
        tokens.push(parse('https://x.test/'));
        check('promo banner: parseRewardToken reads the page URL (absolute or relative), then the stored url; a token with other characters, of 2 characters or none at all gives ""',
            JSON.stringify(tokens) === JSON.stringify(['abc_123', 'rel~1', '', '', 'stored.Tok-1', '', '']), JSON.stringify(tokens));
    }

    /* #146 B58 (winstack): the real winstack.js observes a window (a shop window, a module window)
     * that was already in the page, hidden, when it loaded: shown later it comes in front of the
     * window already open */
    {
        type WEl = { id: string; nodeType: number; parentElement: unknown; isConnected: boolean; display: string; z: number;
            _lmWs?: unknown; style: { props: Record<string, [string, string]>; getPropertyValue(k: string): string; getPropertyPriority(k: string): string;
                setProperty(k: string, v: string, p?: string): void; removeProperty(k: string): void };
            classList: { contains(c: string): boolean }; querySelector(): null; getClientRects(): unknown[] };
        const body: { children: WEl[] } = { children: [] };
        const mk = (id: string, z: number, display: string): WEl => {
            const props: Record<string, [string, string]> = {};
            const e: WEl = {
                id, nodeType: 1, parentElement: body, isConnected: true, display, z,
                style: {
                    props,
                    getPropertyValue: (k) => (props[k] ? props[k][0] : ''),
                    getPropertyPriority: (k) => (props[k] ? props[k][1] : ''),
                    setProperty: (k, v, p) => { props[k] = [v, p || '']; },
                    removeProperty: (k) => { delete props[k]; }
                },
                classList: { contains: (c: string) => c === 'lm-modal-container' },
                querySelector: () => null,
                getClientRects: () => (e.display === 'none' ? [] : [1])
            };
            return e;
        };
        const zOf = (e: WEl) => (e.style.props['z-index'] ? parseInt(e.style.props['z-index'][0], 10) : e.z);
        const observed: unknown[] = [];
        let moCb: ((list: unknown[]) => void) | null = null;
        const old = mk('old', 999992, 'block'), late = mk('late', 999990, 'none');
        body.children.push(old, late);
        const wCtx: Record<string, unknown> = {
            document: { body, documentElement: {}, addEventListener() { } },
            getComputedStyle: (e: WEl) => ({ zIndex: String(zOf(e)), position: 'fixed', display: e.display, visibility: 'visible', pointerEvents: 'auto' }),
            MutationObserver: function (this: { observe(t: unknown): void }, cb: (list: unknown[]) => void) { moCb = cb; this.observe = (t: unknown) => { observed.push(t); }; },
            addEventListener() { }
        };
        wCtx['window'] = wCtx;
        vm.createContext(wCtx);
        vm.runInContext(rd('LMexpress/modules/winstack.js'), wCtx, { filename: 'winstack.js' });
        const watched = observed.indexOf(late) !== -1;
        late.display = 'block';
        if (moCb) (moCb as (list: unknown[]) => void)([{ type: 'attributes', target: late }]);
        const stackIds = (wCtx['LMWinStack'] as { _stack(): WEl[] })._stack().map((e) => e.id);
        check('#146 B58 (winstack): a window hidden in the page when winstack.js loads is observed and, shown later, comes in front of the open one',
            watched && stackIds.join(',') === 'old,late' && zOf(late) > zOf(old),
            { watched, stackIds, zOld: zOf(old), zLate: zOf(late) });
        /* #218: a window the stack does not track (Mod Info, a Bootstrap modal at 1040) gives the Esc to a tracked window
         * in front of it that closes on Esc (the Esc closed Mod Info and left the Small Tools window over it open), and
         * takes it once that window is gone */
        const mi = Object.assign(mk('mi', 1040, 'block'), { classList: { contains: () => false } });
        body.children.unshift(mi);
        (old as WEl & { _lmEsc?: boolean })._lmEsc = true;
        late.display = 'none';
        const escFor = (wCtx['LMWinStack'] as { escFor(el: unknown): boolean }).escFor;
        const miYields = escFor(mi) === false, frontTakes = escFor(old) === true;
        old.display = 'none';
        const miTakes = escFor(mi) === true;
        check('#218 (winstack): Esc for a window the stack does not track goes to a tracked window in front of it first, then to it',
            miYields && frontTakes && miTakes, { miYields, frontTakes, miTakes });
    }

    /* ═══ 15. the deals search: the real shop-deals-grid.js filters the deal cards by their text and
     *     skin names, folded by the skins search's LM.shop.foldSkinName (skin-shop-core.js) ═══ */
    {
        class FakeEl {
            className = ''; textContent = ''; style: Record<string, string> = {}; children: FakeEl[] = []; titles: string[] = [];
            on: Record<string, Array<() => void>> = {}; innerHTML = ''; value = '';
            constructor(cls?: string, text?: string, titles?: string[]) { this.className = cls || ''; this.textContent = text || ''; this.titles = titles || []; }
            get classList() { const c = this.className.split(' '); return { contains: (x: string) => c.includes(x) }; }
            querySelectorAll(sel: string) { return sel === '[title]' ? this.titles.map((t) => ({ getAttribute: () => t })) : []; }
            appendChild(el: FakeEl) { this.children.push(el); return el; }
            removeChild(el: FakeEl) { this.children.splice(this.children.indexOf(el), 1); return el; }
            addEventListener(ev: string, fn: () => void) { (this.on[ev] = this.on[ev] || []).push(fn); }
            contains() { return true; }
        }
        const grid = new FakeEl(), input = new FakeEl();
        const heading = new FakeEl('', 'Your Boosts');
        const a = new FakeEl('deal-card', '1800 dna 1 skin superstar 1 skin bad boy Superstar Bad Boy $19.99 Buy');
        const b = new FakeEl('deal-card', '10000 coins 1 skin cactus flower $4.99 Buy');
        const c = new FakeEl('deal-card', 'Starter bundle Buy', ['Pokémon Pikachu']);
        grid.children.push(a, b, heading, c);
        const timers: Array<() => void> = [];
        let loads = 0;
        const dCtx: Record<string, unknown> & { LM: { shop: Record<string, unknown> } } = {
            Math, String, Array, Object, Number, JSON,
            localStorage: { getItem: () => null, setItem() { } },
            document: { getElementById: (id: string) => id === 'dealsGrid' ? grid : id === 'dealsSearchBar' ? input : null, createElement: () => new FakeEl() },
            setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; },
            clearTimeout() { },
            LoadGameConfiguration: () => { loads++; },
            LM: { shop: { getShopTheme: () => ({ tc2: '#aaa' }), _lmsdT: (k: string, v?: string[]) => k + ':' + (v || []).join(), _lmsdE: (k: string) => k } }
        };
        dCtx['window'] = dCtx; dCtx['self'] = dCtx;
        vm.createContext(dCtx);
        vm.runInContext(rd('LMexpress/modules/shop/skin-shop-core.js'), dCtx, { filename: 'skin-shop-core.js' });
        vm.runInContext(rd('LMexpress/modules/shop/shop-deals-grid.js'), dCtx, { filename: 'shop-deals-grid.js' });
        const shop = dCtx.LM.shop as { filterDealsGrid?: () => void; populateDealsGrid?: () => void; foldSkinName?: (s: string) => string };
        const shown = () => grid.children.filter((e) => e.classList.contains('deal-card') && e.style['display'] !== 'none').map((e) => e === a ? 'a' : e === b ? 'b' : 'c').join('');
        const note = () => grid.children.find((e) => e.className === 'lm-deals-nomatch');
        /* populateDealsGrid (no config: it asks for one) binds the input once; typing filters after the debounce */
        shop.populateDealsGrid!(); shop.populateDealsGrid!();
        input.value = '  BAD boy ';
        (input.on['input'] || []).forEach((f) => f());
        timers.splice(0).forEach((f) => f());
        const typed = shown() === 'a' && heading.style['display'] === 'none' && (input.on['input'] || []).length === 1 && loads === 2;
        input.value = 'pokemon'; shop.filterDealsGrid!();
        const byTitle = shown() === 'c';
        input.value = 'zzz'; shop.filterDealsGrid!();
        const none = shown() === '' && !!note() && note()!.textContent === 'lmx.sd.nomatch:zzz';
        input.value = ''; shop.filterDealsGrid!();
        const cleared = shown() === 'abc' && heading.style['display'] === '' && !note();
        /* a grid with no card (loading, no deals) is left as it is */
        const loading = new FakeEl('', 'Loading deals');
        grid.children.splice(0, grid.children.length, loading);
        input.value = 'superstar'; shop.filterDealsGrid!();
        const noCards = loading.style['display'] !== 'none' && !note();
        check('deals search: typing (debounced, bound once) shows the cards whose text or skin names hold the query, accents and case folded (\'pokemon\' finds Pokémon); headings hidden while searching; no card says so; empty query shows all; a grid with no card is left',
            typed && byTitle && none && cleared && noCards && shop.foldSkinName!('Pokémon') === 'pokemon',
            { typed, byTitle, none, cleared, noCards, shown: shown(), loads });
    }

    /* ═══ 17. the deals grid with an odd config (a custom config URL or an older library version): the
     *     real shop-deals-grid.js, deal-skin-helpers.js and skin-discovery.js build the cards from a config
     *     with null rows, numbers where texts are expected and a section that is not a list, and a price
     *     cell that is empty or negative shows the checkout price, not $0.00 ═══ */
    {
        const grid = {
            innerHTML: '', children: [] as unknown[],
            addEventListener() { }, querySelectorAll: () => [] as unknown[], contains: () => true
        };
        const gCtx: Record<string, unknown> & { LM: { shop: Record<string, unknown> } } = {
            Math, String, Array, Object, Number, JSON, Date, isFinite, isNaN, console,
            $: () => ({ val: () => 'USD' }),
            document: { getElementById: (id: string) => id === 'dealsGrid' ? grid : null },
            setTimeout: () => 0, clearTimeout() { },
            LM_CDN_BASE: () => 'https://cdn.test/',
            LoadGameConfiguration() { },
            GameConfiguration: { gameConfig: {
                'Visual - Bundles': [null, { bundleId: 'b1', description: 42 }, { bundleId: 'b2', description: 'cool_pack name' }],
                'Wallet - In-App Purchases': [null, { id: 'com.miniclip.agar.io.p1', bundleId: 'b1', priceTier: 1 }, { id: 'p2', bundleId: 'b2', priceTier: 2 }],
                'Wallet - Soft Purchases': [null, { id: 12345, currencyAmount: 10, currencyProductId: 'coin' }],
                'Wallet - Offerable Bundles': { bundleId: 'b2' },
                'Wallet - Product Bundles': [null, { id: 'b1', productId: 'skin_a' }, { id: 'b1', productId: 7, quantity: 3 }, { id: 'b2', productId: 77 }],
                'Gameplay - Equippable Skins': [null, { productId: 'skin_a', name: 5, image: 'a.png' }, { productId: 77, image: 'b.png' }],
                'Prices - Matrix': [{ tier: 1, USD: '' }, { tier: 2, USD: 4.99 }, { tier: 3, USD: -1 }, { tier: 4, USD: '2.5' }, { tier: 5, USD: true }]
            } },
            LM: { shop: { getShopTheme: () => ({ mc: '#fff', pc2: '#111', tc2: '#aaa', b1: '#0af', b3: '#fa0', btc: '#000' }), _lmsdT: (k: string) => k, _lmsdE: (k: string) => k } }
        };
        gCtx['window'] = gCtx; gCtx['self'] = gCtx;
        vm.createContext(gCtx);
        for (const f of ['shop-deal-card.js', 'deal-skin-helpers.js', 'skin-discovery.js', 'shop-deals-grid.js']) {
            vm.runInContext(rd('LMexpress/modules/shop/' + f), gCtx, { filename: f });
        }
        const gShop = gCtx.LM.shop as { populateDealsGrid?: () => void; _sdDealPriceLabel?: (tier: unknown) => string };
        let thrown = '';
        try { gShop.populateDealsGrid!(); } catch (e) { thrown = String(e); }
        const html = grid.innerHTML;
        const cards = !thrown && html.indexOf('data-deal-id="com.miniclip.agar.io.p1"') !== -1 && html.indexOf('data-deal-id="p2"') !== -1 &&
            html.indexOf('>42<') !== -1 && html.indexOf('cool pack') !== -1 && html.indexOf('🎨 5') !== -1 && html.indexOf('3x 7') !== -1 &&
            html.indexOf("buyDealSoft('12345', 10, 'coin')") !== -1 && html.indexOf('$4.99') !== -1;
        check('deals grid: a config with null rows, numbers where texts are expected (bundle description, soft purchase id, product and skin ids, skin name) and a section that is not a list builds every card instead of throwing',
            cards, { thrown, html: html.slice(0, 300) });
        const label = gShop._sdDealPriceLabel!;
        const prices = [1, 2, 3, 4, 5, 6].map((t) => label(t));
        check('deals price: an empty, negative or non-number price cell (and no row) shows the checkout price, not $0.00; numbers and numeric texts show the price',
            JSON.stringify(prices) === JSON.stringify(['lmx.sd.priceAtCheckout', '$4.99', 'lmx.sd.priceAtCheckout', '$2.50', 'lmx.sd.priceAtCheckout', 'lmx.sd.priceAtCheckout']), prices);
    }

    /* The animated effect skins stay Premium; the clan route is the ℄ symbol in the nick (U+2104) with
     * the clan tag, not '?': the real repeatSendingSpecialSkins of core/ui/team-panels.js */
    {
        const fnSrc = testHelpers.codeBlock(rd('LMexpress/engine/core/ui/team-panels.js'), 'function repeatSendingSpecialSkins() {');
        const sends = (nick: string, tag: string, lic: string | null): boolean => {
            let sent = '';
            const vals: Record<string, string> = { '#nick': nick, '#clantag': tag };
            const tCtx: Record<string, unknown> = {
                document: { hidden: false },
                /* the stored effect (#269: a section of the one stored document, moved in from its old key) */
                localStorage: { getItem: (k: string) => (k === 'isActualUsingSpecialEffectsSkin' ? 'SomeShopEffect' : null), setItem() { } },
                $: (sel: string) => ({ val: () => vals[sel] }),
                clanTagLc: 'ZZX', proLicenceUID: lic, tempAnimatedCoolArray: [],
                application: { lastSentNick: '', setLocalSpecialEffect: (id: string) => { sent = id; return true; } },
                SpecialEffectPlayers: {}, animateCustomSkin() { }
            };
            tCtx['window'] = tCtx;
            vm.createContext(tCtx);
            testHelpers.loadNamespace(tCtx); /* the stored effect through window.lmUtil.lsGet */
            (vm.runInContext('(' + fnSrc + ')', tCtx) as () => void)();
            return sent === 'SomeShopEffect';
        };
        check('effect skins: the clan route is the ℄ symbol with the clan tag (not \'?\'); without them only a licence sends the effect',
            !!fnSrc && sends('℄Jim', 'ZZX', null) && !sends('?Jim', 'ZZX', null) && !sends('℄Jim', 'other', null) &&
            !sends('Jim', '', null) && sends('Jim', '', 'permanent'));
        /* #253 ROOT-A01-08: the first effect tick does not write the relay's sent-nick cache (application.lastSentNick):
         * with the relay open on an empty nick and the nick typed later, the next sendPlayerNick (the real sendPlayerData
         * of app-ppv7.js) sends opcode 10 once (before: the tick set lastSentNick to the typed nick and the send was
         * skipped as a repeat until the nick changed) */
        const ppv = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
        const sentRec = sourceAst.symbols(rd('LMexpress/engine/core/app/app-party-state.js'), 'app-party-state.js');
        const frames: number[] = [];
        const nApp: Record<string, unknown> = {
            setLocalSpecialEffect: () => true, socket: {},
            isSocketOpen: () => true, strToBuff: (op: number) => op, sendBuffer: (op: number) => { frames.push(op); }
        };
        /* the relay socket's sent-state record (#266 FX-CHAT-05) and the lastSent* name over it (app-core.js) */
        Object.assign(nApp, vm.runInContext('({' + sentRec.members('_lmRelaySent') + '})', vm.createContext({})));
        Object.defineProperty(nApp, 'lastSentNick', { get() { return (nApp['_lmRelaySent'] as () => { held: Record<string, unknown> }).call(nApp).held['lastSentNick']; } });
        const nCtx: Record<string, unknown> = {
            document: { hidden: false }, localStorage: { getItem: () => 'SomeShopEffect' },
            $: (sel: string) => ({ val: () => (sel === '#nick' ? 'Bob' : '') }),
            clanTagLc: 'ZZX', proLicenceUID: 'permanent', tempAnimatedCoolArray: [],
            application: nApp, SpecialEffectPlayers: {}, animateCustomSkin() { }
        };
        nCtx['window'] = nCtx;
        vm.createContext(nCtx);
        testHelpers.loadNamespace(nCtx);
        (vm.runInContext('(' + fnSrc + ')', nCtx) as () => void)();
        const cacheAfterTick = nApp['lastSentNick'];
        const send = vm.runInContext('({' + ppv.members('sendPlayerData') + '})', nCtx) as { sendPlayerData(o: number, n: string, s: string): void };
        send.sendPlayerData.call(nApp, 10, 'lastSentNick', 'Bob');
        check('#253 ROOT-A01-08: the first effect tick leaves the relay nick cache alone; the typed nick then goes out once (opcode 10)',
            cacheAfterTick === '' && frames.join(',') === '10' && nApp['lastSentNick'] === 'Bob');
        if (frames.length !== 1) console.log('  nick frames: ' + JSON.stringify(frames) + ' cache after tick ' + JSON.stringify(cacheAfterTick));
    }

    /* the discreet "Premium Legend Mod Account" line at the top of the Profiles tab (boot/premium.js):
     * there with a licence of any kind, not without one, and it follows a licence change */
    {
        interface MarkEl { id: string; tag: string; children: MarkEl[]; parentNode: MarkEl | null; textContent: string; attrs: Record<string, string>; className: string; style: { cssText: string } }
        const proto = {
            get firstChild(): MarkEl | null { return (this as unknown as MarkEl).children[0] || null; },
            appendChild(this: MarkEl, c: MarkEl) { c.parentNode = this; this.children.push(c); return c; },
            insertBefore(this: MarkEl, c: MarkEl, ref: MarkEl | null) { c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; this.children.splice(i < 0 ? this.children.length : i, 0, c); return c; },
            removeChild(this: MarkEl, c: MarkEl) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; },
            setAttribute(this: MarkEl, k: string, v: string) { this.attrs[k] = v; }
        };
        const el = (tag: string, text = ''): MarkEl => Object.assign(Object.create(proto) as MarkEl, { id: '', tag, children: [], parentNode: null, textContent: text, attrs: {}, className: '', style: { cssText: '' } });
        const profile = el('div'); profile.id = 'profile';
        const other = el('div'); other.parentNode = profile; profile.children.push(other);
        const find = (n: MarkEl, id: string): MarkEl | null => n.id === id ? n : n.children.reduce<MarkEl | null>((r, ch) => r || find(ch, id), null);
        const store: Record<string, string> = { lmLegacyCheck: '2026-12-01', proLicenceUID: 'null', timesopened: '3' };
        const pCtx: Record<string, unknown> & { LM: { boot: { premiumMark?: () => void; premiumUsersScore?: () => void } }; proLicenceUID?: string | null } = {
            console, LM: { boot: {} }, LMscore: 120,
            _lmxT: (k: string) => k,
            localStorage: { getItem: (k: string) => k in store ? store[k] : null, setItem: (k: string, v: string) => { store[k] = String(v); }, removeItem: (k: string) => { delete store[k]; } },
            toastr: { warning: () => ({ css() { } }) },
            document: {
                getElementById: (id: string) => find(profile, id),
                createElement: (t: string) => el(t),
                createTextNode: (t: string) => el('#text', t)
            }
        };
        pCtx['window'] = pCtx;
        vm.createContext(pCtx);
        testHelpers.loadNamespace(pCtx); /* window.lmUtil: utils/_namespace.js comes first in the module list */
        vm.runInContext(rd('LMexpress/modules/boot/premium.js'), pCtx, { filename: 'premium.js' });
        const markNow = (): MarkEl | null => find(profile, 'lm-premium-mark');
        const mark = pCtx.LM.boot.premiumMark;
        const textOf = (m: MarkEl | null): string => m ? m.children.map((c) => c.textContent).join('') : '';
        if (mark) mark();
        const noneWithout = !markNow();
        /* a licence by LM level (PremiumUsersLMscore): the mark comes with the change, first in the tab */
        pCtx.LM.boot.premiumUsersScore!();
        const m1 = markNow();
        const withLicence = !!m1 && profile.children[0] === m1 && textOf(m1).trim() === 'lmx.ui.premiumAccount' &&
            !!m1.children.find((c) => c.attrs['data-i18n'] === 'lmx.ui.premiumAccount');
        if (mark) mark();
        const once = profile.children.filter((c) => c.id === 'lm-premium-mark').length === 1;
        pCtx.proLicenceUID = 'Give';
        if (mark) mark();
        const giveaway = !!markNow();
        pCtx.proLicenceUID = null;
        if (mark) mark();
        const removed = !markNow() && profile.children.length === 1;
        check('Profiles tab: the Premium Legend Mod Account line shows with a licence (level, giveaway), once, first in the tab, from the pack (data-i18n), and goes without one',
            typeof mark === 'function' && noneWithout && withLicence && once && giveaway && removed,
            { mark: typeof mark, noneWithout, withLicence, once, giveaway, removed });
    }

    /* ═══ 16. the skin loader: the real app-skin-jobs.js _lmSkinRedepth (a skin canvas made again at a
     *     new graphics size: its waiting job is kept while it is drawn, a dropped one is asked again
     *     after 30 s instead of never) and app-skins.js _skinLoadQueue.dropQueued (a server change drops
     *     every waiting download, also one a draw asked for with priority) ═══ */
    {
        interface SkinSrc { width: number; height: number; naturalWidth: number; naturalHeight: number; complete: boolean }
        interface SkinRaster { width: number; height: number; _lmVariant: { purpose: string; src: SkinSrc; crop: null; depth: number; rev: number; sheet: boolean } }
        interface SkinJob { url: string }
        interface SkinApp {
            customSkinsCache: Record<string, SkinSrc | SkinRaster>;
            cacheQueue: string[]; cacheQueue2: string[]; cacheQueue3: string[]; cacheQueue4: string[];
            _lmTrimSkinCache(): void;
            _lmSkinWantOf(animated: unknown): number;
            _lmSkinFrameNeed(url: string, node: SkinSrc | SkinRaster | undefined, second: boolean): void;
            _lmSkinJobTrim(): void;
            _lmSkinJobRun(job: SkinJob): void;
            _lmSkinDecodeWait?: SkinJob[];
            _lmSkinJobs?: SkinJob[];
            _pendingSkinLoads?: Set<string>;
            loadSkin(img: Record<string, SkinSrc | SkinRaster>, url: string, animated?: unknown, isPriority?: boolean): void;
        }
        interface SkinCtx { application: SkinApp; defaultSettings: { graphics: string }; window?: SkinCtx; _skinLoadQueue?: { queue: unknown[]; dropQueued(): void } }
        let now = 1000000;
        const sCtx: SkinCtx & Record<string, unknown> = {
            console, Math, Object, Map, Set, WeakMap, WeakSet, Number, Array, Error, Promise, isFinite,
            Date: { now: () => now }, performance: { now: () => now },
            setTimeout: () => 0, clearTimeout() { }, requestAnimationFrame: () => 0,
            navigator: { hardwareConcurrency: 1 },
            document: { hidden: false, addEventListener() { }, createElement: () => ({ width: 0, height: 0, getContext: () => ({ beginPath() { }, arc() { }, clip() { }, drawImage() { } }) }) },
            defaultSettings: { graphics: 'low' },
            _lmBlankSkins: {},
            _lmSkinRes: () => ({ resolve: (u: string) => ({ key: u, cands: [u] }) }),
            /* downloads that never answer (no timer fires here): they stay started */
            fetch: () => new Promise(() => { }),
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            application: {} as SkinApp
        };
        sCtx.window = sCtx;
        vm.createContext(sCtx);
        for (const f of ['app-helpers', 'app-skins', 'app-skin-jobs']) vm.runInContext(rd('LMexpress/engine/core/app/' + f + '.js'), sCtx, { filename: f + '.js' });
        const app = sCtx.application;
        Object.assign(app, { customSkinsCache: {}, cacheQueue: [], cacheQueue2: [], cacheQueue3: [], cacheQueue4: [], _lmTrimSkinCache() { } });
        /* #266 FX-SKIN-02: an 'animatedSkins' load (older scripts, the leaderboard) made only a whole-picture canvas
         * under '_cached[object Object]', which nothing reads; it makes the canvas a cell draws */
        check('#266 FX-SKIN-02: an animatedSkins load makes the canvas a cell draws, not a canvas under a key nothing reads',
            app._lmSkinWantOf('animatedSkins') === app._lmSkinWantOf(undefined));
        /* 120 skins whose cell canvas was made at the 'low' size (64 px) */
        const urls: string[] = [];
        for (let i = 0; i < 120; i++) {
            const u = 'https://skins.example/s' + i + '.png';
            const src: SkinSrc = { width: 512, height: 512, naturalWidth: 512, naturalHeight: 512, complete: true };
            app.customSkinsCache[u] = src;
            app.customSkinsCache[u + '_cached'] = { width: 64, height: 64, _lmVariant: { purpose: 'cell-first', src, crop: null, depth: 64, rev: 64, sheet: false } };
            urls.push(u);
        }
        const drawAll = (): void => { for (const u of urls) app._lmSkinFrameNeed(u, app.customSkinsCache[u + '_cached'], false); };
        const drain = (): void => {
            const js = (app._lmSkinDecodeWait || []).splice(0).concat((app._lmSkinJobs || []).splice(0));
            for (const j of js) app._lmSkinJobRun(j);
        };
        const sizeLeft = (d: number): number => urls.filter((u) => (app.customSkinsCache[u + '_cached'] as SkinRaster)._lmVariant.rev !== d).length;
        /* graphics 'high' (512 px): all 120 drawn every frame for 3 s while no job runs (a busy queue), then it drains */
        sCtx.defaultSettings.graphics = 'high';
        for (let f = 0; f < 180; f++) { now += 16; drawAll(); app._lmSkinJobTrim(); }
        drain();
        const keptWhileDrawn = sizeLeft(512);
        /* graphics 'medium' (256 px): asked once, then 2 s not drawn: the job cap drops 24 of them; drawn
         * again every second, they are asked again once 30 s passed */
        sCtx.defaultSettings.graphics = 'medium';
        drawAll();
        now += 2000;
        app._lmSkinJobTrim();
        drain();
        const droppedLeft = sizeLeft(256);
        for (let s = 0; s < 31; s++) { now += 1000; drawAll(); }
        drain();
        const askedAgainLeft = sizeLeft(256);
        check('skin loader: a skin canvas made again at a new graphics size keeps its waiting job while drawn, and one whose job was dropped is asked again after 30 s (it stayed at the old size)',
            keptWhileDrawn === 0 && droppedLeft === 24 && askedAgainLeft === 0, { keptWhileDrawn, droppedLeft, askedAgainLeft });

        /* a loaded 2-frame sheet drawn without its cell canvas (owner 2026-12-15: both halves showed at once;
         * e.g. an Image placeholder kept the picture published after its job was dropped): the frame need asks
         * its cell canvas, the sheet's first half (a square picture asks nothing, as before) */
        const sheetUrl = 'https://skins.example/sheet.png', squareUrl = 'https://skins.example/square.png';
        app.customSkinsCache[sheetUrl] = { width: 1024, height: 512, naturalWidth: 1024, naturalHeight: 512, complete: true };
        app.customSkinsCache[squareUrl] = { width: 512, height: 512, naturalWidth: 512, naturalHeight: 512, complete: true };
        app._lmSkinFrameNeed(sheetUrl, app.customSkinsCache[sheetUrl], false);
        app._lmSkinFrameNeed(squareUrl, app.customSkinsCache[squareUrl], false);
        drain();
        const sheetCv = app.customSkinsCache[sheetUrl + '_cached'] as (SkinRaster & { _lmVariant: { crop: number[] | null } }) | undefined;
        const sheetCrop = sheetCv ? JSON.stringify(sheetCv._lmVariant.crop) : 'none';
        check('skin loader: a loaded 2-frame sheet drawn without its cell canvas gets it (its first half, a sheet), a square picture without one asks nothing',
            !!sheetCv && sheetCv._lmVariant.sheet === true && sheetCrop === '[0,0,512,512]' && !app.customSkinsCache[squareUrl + '_cached'], { sheetCrop, square: !!app.customSkinsCache[squareUrl + '_cached'] });

        /* 10 downloads asked for by draws (priority): 6 start (the queue's minimum), 4 wait; a server change drops the 4 */
        const dl: Record<string, SkinSrc | SkinRaster> = {};
        for (let i = 0; i < 10; i++) app.loadSkin(dl, 'https://skins.example/d' + i + '.png', undefined, true);
        const q = sCtx._skinLoadQueue;
        const waitingBefore = q ? q.queue.length : -1;
        if (q) q.dropQueued();
        const pend = app._pendingSkinLoads || new Set<string>();
        let pendingLeft = 0;
        for (let i = 0; i < 10; i++) if (pend.has('https://skins.example/d' + i + '.png')) pendingLeft++;
        check('skin loader: a server change drops every waiting skin download, also those a draw asked for (no longer pending: asked again by their next draw); started ones go on',
            waitingBefore === 4 && !!q && q.queue.length === 0 && pendingLeft === 6, { waitingBefore, waitingAfter: q ? q.queue.length : -1, pendingLeft });

        /* Teammates' skins from the team relay (the real app-ppv7.js readPpv7 with protocols/ppv7.js, the real
         * checkSkinURL, app-skin-lookup.js _lmTeamSkinUrl and app-hud.js _lmTeamboardSkinSrc): the agar.io skin
         * id of a Delta record (flag 16, "%doge") and a cut data: URL are no skin URL; the teamboard shows a
         * teammate's skin only once its picture is ready, never a value that failed or is malformed (the
         * browser's broken image), and asks a failed URL again only through loadSkin's cooldown */
        interface TeamMate { id: number; nick: string; skinURL: string; setPosition(): void; setColor(): void }
        interface TeamApp {
            _lmTeamSkinUrl(u: unknown): string;
            _lmTeamboardSkinSrc(u: unknown): string;
            _failedSkinURLs?: Record<string, number>;
        }
        sCtx['minimapCell'] = function (this: TeamMate, id: number, nick: string, _skinID: string, skinURL: string) {
            this.id = id; this.nick = nick; this.skinURL = skinURL;
        };
        (sCtx['minimapCell'] as { prototype: object }).prototype = { setPosition() { }, setColor() { } };
        for (const f of ['LMexpress/engine/core/protocols/ppv7', 'LMexpress/engine/core/app/app-skin-lookup', 'LMexpress/engine/core/app/app-hud']) vm.runInContext(rd(f + '.js'), sCtx, { filename: f + '.js' });
        vm.runInContext('application.checkSkinURL = ({' + testHelpers.needBlock(rd('LMexpress/engine/core/app/app-menu-visibility.js'), 'checkSkinURL: function (url) {', 'app-menu-visibility.js') + '}).checkSkinURL;', sCtx);
        /* checkSkinURL matches the scheme case-insensitively: a link typed "Https://..." or "HTTP://..." is
         * not a host to prefix (it became "https://Https://..."); the scheme comes out lower case */
        {
            const csu = vm.runInContext('application.checkSkinURL', sCtx) as (u: string) => string;
            const got = [csu('Https://skins.example/A.png'), csu('HTTP://skins.example/B.png'), csu('http://skins.example/c.png'), csu('https://skins.example/d.png'), csu('skins.example/e.png'), csu('DATA:image/png;base64,AA')];
            check('skin URL: the http/https scheme is matched case-insensitively and written lower case (no "https://Https://")',
                got[0] === 'https://skins.example/A.png' && got[1] === 'https://skins.example/B.png' && got[2] === 'https://skins.example/c.png' &&
                got[3] === 'https://skins.example/d.png' && got[4] === 'https://skins.example/e.png' && got[5] === 'DATA:image/png;base64,AA', { got });
        }
        {
            const csu = vm.runInContext('application.checkSkinURL', sCtx) as (u: string) => string;
            check('skin URL: a link over 2048 characters is refused (a hostile oversized URL is not stored or fetched); a normal one stays',
                csu('https://skins.example/' + 'a'.repeat(3000) + '.png') === '' && csu('https://skins.example/' + 'a'.repeat(100) + '.png') !== '');
        }
        const readPpv7 = vm.runInContext('({' + testHelpers.needBlock(rd('LMexpress/engine/core/app/app-ppv7.js'), 'readPpv7(view) {', 'app-ppv7.js') + '}).readPpv7', sCtx) as (this: object, v: DataView) => void;
        const tApp = app as unknown as TeamApp;
        const cachedSkins: string[] = [];
        const team = {
            teamPlayers: [] as TeamMate[], gameMode: ':ffa', targeting: false,
            checkPlayerID(id: number): number | null { for (let i = 0; i < this.teamPlayers.length; i++) if (this.teamPlayers[i].id === id) return i; return null; },
            _lmTeamRoom: (): boolean => true,
            cacheCustomSkin(nick: string, _color: string, url: string): void { cachedSkins.push(nick + '=' + url); },
            _lmTeamSkinUrl: (u: unknown): string => tApp._lmTeamSkinUrl(u)
        };
        /* one opcode-16 record: nick, custom skin (flag 4), agar.io skin (flag 16), position, alive */
        const rec16 = (id: number, nick: string, custom: string | null, pSkin: string | null): DataView => {
            const b: number[] = [16, id & 255, id >> 8, 1 | 2 | 4, 1 | 2 | (custom !== null ? 4 : 0) | (pSkin !== null ? 16 : 0), 0, 0];
            const str = (s: string): void => { b.push(s.length); for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 255, s.charCodeAt(i) >> 8); };
            str(nick);
            if (custom !== null) str(custom);
            if (pSkin !== null) str(pSkin);
            b.push(0, 0, 0, 0, 100, 0, 0, 0, 1, 0, 0);
            return new DataView(new Uint8Array(b).buffer);
        };
        const good = 'https://i.imgur.com/goodSkin.png';
        readPpv7.call(team, rec16(7, '.', null, '%doge'));
        readPpv7.call(team, rec16(8, '.', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA', null));
        readPpv7.call(team, rec16(9, 'G', good, '%doge'));
        readPpv7.call(team, rec16(9, 'G', 'https://%corrupt', null));
        const skinOf = (id: number): string => { const i = team.checkPlayerID(id); return i === null ? '?' : team.teamPlayers[i].skinURL; };
        const relayOk = skinOf(7) === '' && skinOf(8) === '' && skinOf(9) === good &&
            cachedSkins.length === 2 && cachedSkins.every((s) => s === 'G=' + good);
        check('team relay: an agar.io skin id (opcode 16 flag 16, read by Delta as skinID) and a cut data: URL are no skin URL; a malformed later value keeps the good one',
            relayOk, { s7: skinOf(7), s8: skinOf(8), s9: skinOf(9), cachedSkins });

        /* the teamboard: a failed URL (in loadSkin's cooldown), a malformed value and one still loading show the
         * Legend icon (''), a ready picture its own URL; 50 rewrites of the list ask the failed URL nothing */
        const failed = 'https://skins.example/broken.png', loading = 'https://skins.example/slow.png', ready = 'https://skins.example/ready.png';
        tApp._failedSkinURLs = tApp._failedSkinURLs || {};
        tApp._failedSkinURLs[failed] = now;
        app.customSkinsCache[loading] = { width: 0, height: 0, naturalWidth: 0, naturalHeight: 0, complete: false };
        app.customSkinsCache[ready] = { width: 512, height: 512, naturalWidth: 512, naturalHeight: 512, complete: true };
        const tb: Record<string, string> = {};
        for (let i = 0; i < 50; i++) {
            tb['failed'] = tApp._lmTeamboardSkinSrc(failed);
            tb['cut'] = tApp._lmTeamboardSkinSrc('data:image/png;base64,iVBORw0KGgo');
            tb['bad'] = tApp._lmTeamboardSkinSrc('%doge');
        }
        tb['loading'] = tApp._lmTeamboardSkinSrc(loading);
        tb['ready'] = tApp._lmTeamboardSkinSrc(ready);
        const failedAsked = !!(app._pendingSkinLoads && app._pendingSkinLoads.has(failed));
        check('teamboard: a teammate skin that failed, is malformed or still loads shows the Legend icon (no broken image), a ready one its picture; a failed URL is not asked again during its cooldown',
            tb['failed'] === '' && tb['cut'] === '' && tb['bad'] === '' && tb['loading'] === '' && tb['ready'] === ready && !failedAsked, { tb, failedAsked });

        /* bh17: a URL that failed before the wall clock was set back a minute (its failure time now in the
         * future): the negative time since it kept it in its cooldown for the whole jump; it is asked again */
        const failedBack = 'https://skins.example/brokenBefore.png';
        tApp._failedSkinURLs[failedBack] = Date.now() + 60000;
        tApp._lmTeamboardSkinSrc(failedBack);
        const backAsked = !!(app._pendingSkinLoads && app._pendingSkinLoads.has(failedBack));
        check('bh17: a skin URL that failed before a wall clock set back is asked again (its cooldown does not last the jump)', backAsked, { backAsked });

        /* tbskin: a teammate whose skin comes from the game socket (an agar.io custom drawing, cached under
         * its skin id by the world update, never under its nick) showed the Legend icon on the teamboard
         * although its cells had the skin. The row now asks the cells' own resolver (customSkinKey): the
         * agar.io skin id of its relay record (flag 16, kept as _lmGameSkin) and the skin last seen on
         * its cells (nickSkinSeen); a row without a nick still has none (as its cells) */
        {
            interface BoardApp {
                customSkinsMap: Record<string, string>;
                nickSkinSeen: Record<string, string>;
                registerSkinId(id: string, url: string, vanilla: boolean): void;
                _lmTeamboardSkinUrl(p: { nick: string; color?: string; skin?: string; gameSkin?: string }): string;
            }
            sCtx['_RE_CLAN_TAG'] = /^\[.*?\]\s*/g;
            sCtx['lmTeamSkinFor'] = (): null => null;
            const bApp = app as unknown as BoardApp;
            bApp.customSkinsMap = Object.create(null) as Record<string, string>;
            const drawnA = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_aaa_bbb.png';
            const drawnB = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_ccc_ddd.png';
            bApp.registerSkinId('%custom_aaa_bbb', drawnA, true);
            bApp.nickSkinSeen = Object.create(null) as Record<string, string>;
            bApp.nickSkinSeen['Anonym #0'] = drawnB;
            readPpv7.call(team, rec16(11, 'Botas', null, '%custom_aaa_bbb'));
            const bi = team.checkPlayerID(11);
            const kept = bi === null ? '?' : (team.teamPlayers[bi] as TeamMate & { _lmGameSkin?: string })._lmGameSkin;
            const rowA = bApp._lmTeamboardSkinUrl({ nick: 'Botas', color: '#ff0000', skin: '', gameSkin: kept || '' });
            const rowB = bApp._lmTeamboardSkinUrl({ nick: 'Anonym #0', color: '#00ff00', skin: '' });
            const rowNoNick = bApp._lmTeamboardSkinUrl({ nick: '', skin: '', gameSkin: '%custom_aaa_bbb' });
            check('tbskin: a teamboard row without a Legend Mod skin shows the skin its cells show (its relay agar.io skin id, the skin last seen on its cells); a row without a nick none',
                kept === '%custom_aaa_bbb' && rowA === drawnA && rowB === drawnB && rowNoNick === '', { kept, rowA, rowB, rowNoNick });
        }

        /* dskin: a Delta client's own opcode-16 record as its RootSocket sendPlayerUpdates writes it with every flag
         * (tab registered: down flags 1..64, top flags 1..8): u16 client id, nick, custom skin (its profile skinURL,
         * any of the forms its skin field accepts: setup.ts skinRegexp, and Texture.cacheKey takes http(s) and //
         * URLs), custom colour (always 100000), agar.io skin (the game protocol's skin, level_N worn as level_1),
         * colour, u32 account id, position, alive, quadrant. Each form keeps its skin and the agar.io skin id */
        {
            const deltaRec = (id: number, nick: string, custom: string, pSkin: string): DataView => {
                const b: number[] = [16, id & 255, id >> 8, 1 | 2 | 4 | 8, 1 | 2 | 4 | 8 | 16 | 32 | 64, 77, 0];
                const str = (s: string): void => { b.push(s.length); for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 255, s.charCodeAt(i) >> 8); };
                str(nick);
                str(custom);
                b.push(0x01, 0x86, 0xa0);
                str(pSkin);
                b.push(0x33, 0xff, 0x00, 0x15, 0xcd, 0x5b, 0x07);
                b.push(0, 0, 0, 0, 100, 0, 0, 0, 1, 2, 0, 0);
                return new DataView(new Uint8Array(b).buffer);
            };
            const forms: Array<[string, string, string]> = [
                ['https://i.imgur.com/xdmUp5N.png', '%alien_level_1', 'https://i.imgur.com/xdmUp5N.png'],
                ['https://i.imgur.com/xdmUp5N.png?1', '', 'https://i.imgur.com/xdmUp5N.png?1'],
                ['https://i.imgur.com/xdmUp5N.webp', '%custom_aaa_bbb', 'https://i.imgur.com/xdmUp5N.webp'],
                ['https://i.hizliresim.com/JjhDBo.jpg', '', 'https://i.hizliresim.com/JjhDBo.jpg'],
                ['https://i.ibb.co/34qyQqs/filename.jpg', '', 'https://i.ibb.co/34qyQqs/filename.jpg'],
                ['https://i.postimg.cc/zzK0sRPg/xdmUp5N.png', '', 'https://i.postimg.cc/zzK0sRPg/xdmUp5N.png'],
                ['https://i.giphy.com/TwT19HqzhDZeKRjM2K/giphy.mp4', '', 'https://i.giphy.com/TwT19HqzhDZeKRjM2K/giphy.mp4'],
                ['https://i.imgur.com/xdmUp5N.mp4', '', 'https://i.imgur.com/xdmUp5N.mp4'],
                ['//i.imgur.com/xdmUp5N.gif', '', 'https://i.imgur.com/xdmUp5N.gif'],
                ['http://i.imgur.com/xdmUp5N.jpeg', '', 'https://i.imgur.com/xdmUp5N.jpeg']
            ];
            const bad: string[] = [];
            forms.forEach(([custom, pSkin, want], k) => {
                const id = 300 + k, nick = 'delta' + k;
                cachedSkins.length = 0;
                readPpv7.call(team, deltaRec(id, nick, custom, pSkin));
                const i = team.checkPlayerID(id);
                const mate = i === null ? null : team.teamPlayers[i] as TeamMate & { _lmGameSkin?: string };
                if (!mate || mate.nick !== nick || mate.skinURL !== want || (mate._lmGameSkin || '') !== pSkin ||
                    cachedSkins.indexOf(nick + '=' + want) < 0) {
                    bad.push(custom + ' -> ' + JSON.stringify({ nick: mate && mate.nick, skin: mate && mate.skinURL, game: mate && mate._lmGameSkin, cachedSkins }));
                }
            });
            check('dskin: a Delta record with every flag (client id, custom colour 100000, account id) keeps each skin form Delta sends (imgur png/webp/?n, hizliresim, ibb, postimg, giphy and imgur mp4, // and http URLs) and its agar.io skin id',
                bad.length === 0, { bad });
        }

        /* tbskin: an official custom skin served without Access-Control-Allow-Origin (a cached copy of a no-CORS
         * load): its CORS fetch and the cache:'no-store' retry fail with no HTTP answer. The anonymous direct
         * Image then read the same response, failed the same way and logged "Access to image ... blocked by
         * CORS policy"; the URL failed with the 30 s cooldown and the teamboard showed the Legend icon. Now no
         * CORS Image is made, the failure is remembered as CORS only with the longest cooldown, and the
         * teamboard's plain <img> (no CORS needed) shows it */
        {
            interface CorsApp {
                _failedSkinCors?: Record<string, number>;
                _failedSkinRetries?: Record<string, number>;
                _lmTeamboardSkinSrc(u: unknown): string;
            }
            const drawn = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_eee_fff.png';
            const fetched: string[] = [];
            const corsImages: string[] = [];
            sCtx['fetch'] = (u: string): Promise<never> => { fetched.push(u); return Promise.reject(new TypeError('Failed to fetch')); };
            sCtx['Image'] = class {
                crossOrigin: string | null = null;
                set src(v: string) { if (this.crossOrigin) corsImages.push(v); }
            };
            sCtx['_lmSkinRes'] = () => ({ resolve: (u: string) => ({ key: u, cands: [u] }), isOfficialCustomUrl: (u: string) => /\/live\/custom_skins\/skin_custom_/.test(u) });
            const sq = sCtx._skinLoadQueue as unknown as { activeCount: number; maxConcurrent: number } | undefined;
            if (sq) sq.maxConcurrent = sq.activeCount + 1; /* a free slot: this download starts first (asked with priority); the waiting ones follow it */
            app.loadSkin(app.customSkinsCache, drawn, undefined, true);
            for (let i = 0; i < 10; i++) await new Promise<void>((r) => setImmediate(r));
            const cApp = app as unknown as CorsApp;
            const corsOnly = !!(cApp._failedSkinCors && cApp._failedSkinCors[drawn]);
            const retries = cApp._failedSkinRetries ? cApp._failedSkinRetries[drawn] || 0 : 0;
            const stillPending = !!(app._pendingSkinLoads && app._pendingSkinLoads.has(drawn));
            const shown = cApp._lmTeamboardSkinSrc(drawn);
            check('tbskin: an official custom skin whose CORS fetch got no Access-Control-Allow-Origin makes no CORS Image (the "Access to image ... blocked" error), is remembered as CORS only with the longest cooldown, and the teamboard shows it by a plain <img>',
                fetched.filter((u) => u === drawn).length === 2 && corsImages.indexOf(drawn) === -1 && corsOnly && retries >= 5 && !stillPending && shown === drawn,
                { fetched, corsImages, corsOnly, retries, stillPending, shown });

            /* bhskinurl: 700 different skin URLs failed within the last 10 minutes (a stream other players or a
             * server send): the negative cache kept them all and every further failure scanned them all; one
             * more failure now leaves the newest 500, itself included */
            const fails = (cApp as CorsApp & { _failedSkinURLs: Record<string, number> })._failedSkinURLs;
            const recent = now - 1000;
            for (let i = 0; i < 700; i++) { fails['https://skins.example/flood' + i + '.png'] = recent; cApp._failedSkinRetries![('https://skins.example/flood' + i + '.png')] = 1; }
            const drawn2 = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_ggg_hhh.png';
            if (sq) sq.maxConcurrent = sq.activeCount + 1;
            app.loadSkin(app.customSkinsCache, drawn2, undefined, true);
            for (let i = 0; i < 10; i++) await new Promise<void>((r) => setImmediate(r));
            const failKeys = Object.keys(fails);
            const retryKeys = Object.keys(cApp._failedSkinRetries!).filter((k) => k.indexOf('/flood') > 0);
            check('bhskinurl: past 500 skin URLs that failed within 10 minutes, a new failure forgets the oldest (the newest 500 stay, itself included; their retry counts go with them)',
                failKeys.length === 500 && !!fails[drawn2] && !fails['https://skins.example/flood0.png'] && !!fails['https://skins.example/flood699.png'] && retryKeys.length === failKeys.filter((k) => k.indexOf('/flood') > 0).length,
                { failed: failKeys.length, has: !!fails[drawn2], retries: retryKeys.length });

            /* bhsmall: a URL past its cooldown is asked again (its failure entry taken, one more retry counted) and
             * the download is dropped from the queue before it starts (a server change, the 200 cap): the retry
             * count stayed without its failure entry (the 500 bound never removed it; the next failure's cooldown
             * doubled once more). Now both are as before the retry, and the URL is no longer pending */
            const sqq = sCtx._skinLoadQueue as unknown as { activeCount: number; maxConcurrent: number; queue: unknown[]; cancelAll(l: unknown[]): void };
            const retried = 'https://skins.example/retriedThenDropped.png', failedAt = now - 700000; /* past the longest cooldown (10 min) */
            /* The restoration-only fixture must start within the existing 500-entry bound. */
            const displaced = Object.keys(fails)[0]!;
            delete fails[displaced]; delete cApp._failedSkinRetries![displaced];
            if (cApp._failedSkinCors) delete cApp._failedSkinCors[displaced];
            fails[retried] = failedAt; cApp._failedSkinRetries![retried] = 1;
            const maxWas = sqq.maxConcurrent;
            sqq.maxConcurrent = sqq.activeCount; /* no free slot: the download waits in the queue */
            const queuedBefore = sqq.queue.length;
            app.loadSkin(app.customSkinsCache, retried, undefined, false);
            const askedAgain = fails[retried] === undefined && cApp._failedSkinRetries![retried] === 2 && sqq.queue.length === queuedBefore + 1;
            sqq.cancelAll(sqq.queue.splice(sqq.queue.length - 1, 1));
            sqq.maxConcurrent = maxWas;
            const after = { fail: fails[retried], retries: cApp._failedSkinRetries![retried], pending: !!(app._pendingSkinLoads && app._pendingSkinLoads.has(retried)) };
            check('bhsmall: a skin retry dropped from the queue before it starts leaves no retry count without its failure entry (both as before the retry; no longer pending)',
                askedAgain && after.fail === failedAt && after.retries === 1 && !after.pending, { askedAgain, after });
        }

        /* RA-12-03 regression: a real terminal failure refills the cache before a queued retry is cancelled. */
        {
            function retryCapCase(refill: boolean, rollback: boolean): boolean {
                const at = 1000000, failedAt = rollback ? at + 1000 : at - 700000;
                const retry = 'https://skins.example/old.png', newer = 'https://skins.example/new.png';
                const fails: Record<string, number> = {}, retries: Record<string, number> = {}, cors: Record<string, number> = {};
                for (let i = 0; i < 499; i++) {
                    const key = 'https://skins.example/recent' + i + '.png';
                    fails[key] = at - 1000; retries[key] = 1; cors[key] = at - 1000;
                }
                fails[retry] = failedAt; retries[retry] = 2; cors[retry] = failedAt;
                const queued: { run(done: () => void): void; cancel(): void }[] = [];
                class CapImage {
                    onerror: (() => void) | null = null;
                    set src(_url: string) { if (this.onerror) this.onerror(); }
                }
                const capCtx: Record<string, unknown> = {
                    console: { warn() { } }, Date: { now: () => at }, fetch: undefined, Image: CapImage,
                    setTimeout: () => 1, clearTimeout() { }, _lmBlankSkins: {},
                    _lmSkinRes: () => ({ resolve: (u: string) => ({ key: u, cands: [u] }) }),
                    _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                    _skinLoadQueue: { push(run: (done: () => void) => void, _priority: boolean, cancel: () => void) { queued.push({ run, cancel }); } },
                    application: { _failedSkinURLs: fails, _failedSkinRetries: retries, _failedSkinCors: cors }
                };
                capCtx['window'] = capCtx;
                vm.createContext(capCtx);
                vm.runInContext(rd('LMexpress/engine/core/app/app-skins.js'), capCtx);
                const a = capCtx['application'] as {
                    loadSkin(img: object, url: string, animated: undefined, priority: boolean): void;
                    _pendingSkinLoads: Set<string>;
                };
                const cache = {};
                a.loadSkin(cache, retry, undefined, false);
                const taken = queued.length === 1 && Object.keys(fails).length === 499 && retries[retry] === 3;
                if (refill) {
                    a.loadSkin(cache, newer, undefined, false);
                    queued[1]!.run(() => { }); /* actual terminal Image failure */
                }
                const fullBeforeCancel = Object.keys(fails).length === (refill ? 500 : 499) &&
                    (!refill || fails[newer] === at);
                queued[0]!.cancel();
                queued[0]!.cancel(); /* cancellation is idempotent */
                return taken && fullBeforeCancel && Object.keys(fails).length === 500 &&
                    !a._pendingSkinLoads.has(retry) && !a._pendingSkinLoads.has(newer) &&
                    (refill ? fails[retry] === undefined && retries[retry] === undefined && cors[retry] === undefined && fails[newer] === at :
                        fails[retry] === failedAt && retries[retry] === 2 && cors[retry] === failedAt) &&
                    Object.keys(retries).every(k => fails[k] !== undefined) &&
                    Object.keys(cors).every(k => fails[k] !== undefined);
            }
            const capCases = [retryCapCase(false, false), retryCapCase(true, false),
                retryCapCase(false, true), retryCapCase(true, true)];
            check('RA-12-03: cancellation restores retry history within the bound; a refill evicts expired/rollback history with its companions', capCases.every(Boolean), { capCases });
        }
        /* end RA-12-03 */

        /* #214 skin2: the real loadSkin with a fetch answering a Blob, its object URL and Image (both load at once).
         * (1) the Blob image's object URL is revoked once, after the blank check drew the picture (revoked before,
         * mobile WebKit may draw it empty); (2) a first blank fails the request with the usual cooldown, only a blank
         * again on the retry after it is dropped for good (_lmBlankSkins); (3) a retry that ends superseded (another
         * path published the picture) keeps no retry count without its failure entry; (4) core.registerSkin loads
         * with its animated flag (cacheCustomSkin loaded first without one and the flag was dropped as pending) */
        {
            let at = 2000000, blank = false, blobBlank = false, created = 0;
            const revoked: string[] = [], revokedAtCheck: boolean[] = [], fetched: string[] = [], jobs: unknown[] = [];
            /* #214 MS-R04: URLs answered 404 (fetch and the direct Image) */
            const notFound = new Set<string>();
            /* #214 MS-R06: URLs whose CPU job submission throws */
            const jobThrow = new Set<string>();
            class BlobImage {
                onload: (() => void) | null = null; onerror: (() => void) | null = null;
                crossOrigin: string | null = null; referrerPolicy = '';
                complete = false; naturalWidth = 0; naturalHeight = 0; width = 0; height = 0; _src = '';
                removeAttribute(): void { }
                set src(v: string) {
                    this._src = v;
                    if (notFound.has(v)) { if (this.onerror) this.onerror(); return; }
                    this.complete = true; this.naturalWidth = this.naturalHeight = this.width = this.height = 64; if (this.onload) this.onload();
                }
            }
            const fails: Record<string, number> = {}, retries: Record<string, number> = {}, blankMarks: Record<string, number> = {};
            /* #268 MS-NEW-01: the page's FinalizationRegistry as a stand-in: the pictures registered with their object URL,
             * and collect() runs its callback for them as the collector would once nothing holds them */
            const registered: Array<[object, string]> = [];
            let onCollect: ((u: string) => void) | null = null, registries = 0;
            const collect = (): void => { for (const r of registered.splice(0)) if (onCollect) onCollect(r[1]); };
            const bCtx: Record<string, unknown> = {
                FinalizationRegistry: class { constructor(cb: (u: string) => void) { onCollect = cb; registries++; } register(o: object, u: string): void { registered.push([o, u]); } },
                console: { warn() { } }, Object, Math, Number, Map, Set, Promise, Error, Date: { now: () => at },
                setTimeout: () => 1, clearTimeout() { }, Image: BlobImage, Blob: class { },
                URL: { createObjectURL: () => 'blob:skin' + (++created), revokeObjectURL: (u: string) => { revoked.push(u); } },
                fetch: (u: string) => { fetched.push(u); return Promise.resolve(notFound.has(u) ? { ok: false, status: 404 } : { ok: true, status: 200, blob: () => Promise.resolve({ size: 500 }) }); },
                _lmSkinLooksEmpty: (o: BlobImage) => { revokedAtCheck.push(revoked.indexOf(o._src) >= 0); return blank || (blobBlank && o._src.indexOf('blob:') === 0); },
                _lmBlankSkins: {},
                _lmSkinRes: () => ({ resolve: (u: string) => ({ key: u, cands: [u] }) }),
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                _skinLoadQueue: { push(run: (done: () => void) => void) { run(() => { }); } },
                application: {
                    _failedSkinURLs: fails, _failedSkinRetries: retries, _failedSkinBlank: blankMarks, customSkinsCache: {},
                    _lmSkinJobAdd(_img: object, _url: string, _obj: object, animated: unknown) { if (jobThrow.has(_url)) throw new Error('job'); jobs.push(animated); }
                }
            };
            bCtx['window'] = bCtx;
            vm.createContext(bCtx);
            vm.runInContext(rd('LMexpress/engine/core/app/app-skins.js'), bCtx);
            const ba = bCtx['application'] as {
                loadSkin(img: object, url: string, animated?: unknown, priority?: boolean): void;
                customSkinsCache: Record<string, unknown>;
                cacheCustomSkin(nick: string, color: string, url: string): void;
                _pendingSkinLoads: Set<string>;
            };
            const blanks = bCtx['_lmBlankSkins'] as Record<string, number>;
            const settle = async (): Promise<void> => { for (let i = 0; i < 10; i++) await new Promise<void>((r) => setImmediate(r)); };
            /* (1) a valid picture */
            ba.loadSkin(ba.customSkinsCache, 'https://skins.example/b214ok.png', undefined, true);
            await settle();
            /* #268 MS-NEW-01: the accepted picture's canvases are drawn later (its CPU job, a thumbnail, another graphics
             * size): its object URL is still alive after the load, and revoked once when the picture is collected */
            const keptAfterLoad = revoked.indexOf('blob:skin1') < 0 && registered.length === 1 && registered[0]![1] === 'blob:skin1';
            collect();
            collect();
            const okRun = { created, keptAfterLoad, revoked: revoked.slice(), revokedAtCheck: revokedAtCheck.slice(), jobs: jobs.length };
            check('#214 skin2 / #268 MS-NEW-01: an accepted Blob image keeps its object URL after the blank check and its load (its canvases are drawn later), revoked once when the picture is collected',
                okRun.created === 1 && okRun.keptAfterLoad && okRun.revoked.length === 1 && okRun.revoked[0] === 'blob:skin1' && okRun.revokedAtCheck.length === 1 && okRun.revokedAtCheck[0] === false && okRun.jobs === 1, okRun);
            /* (2) a picture found blank: first the cooldown, blank again on its retry: for good */
            blank = true;
            const bl = 'https://skins.example/b214blank.png', t0 = at;
            ba.loadSkin(ba.customSkinsCache, bl, undefined, true);
            await settle();
            const first = { blank: blanks[bl], fail: fails[bl], pending: ba._pendingSkinLoads.has(bl), revokedOnce: revoked.length === 2 && created === 2 };
            at += 31000;
            ba.loadSkin(ba.customSkinsCache, bl, undefined, true);
            await settle();
            const second = { blank: blanks[bl], retries: retries[bl], pending: ba._pendingSkinLoads.has(bl), revokedOnce: revoked.length === 3 && created === 3 };
            at += 700000;
            const fetchesBefore = fetched.length;
            ba.loadSkin(ba.customSkinsCache, bl, undefined, true);
            const askedAfter = fetched.length - fetchesBefore;
            check('#214 skin2: a first blank picture fails with the usual cooldown (no permanent blank, maybe a decode artefact); blank again on the retry, the URL is dropped for good without retry history; object URLs revoked once each',
                first.blank === undefined && first.fail === t0 && !first.pending && first.revokedOnce &&
                second.blank === 1 && second.retries === undefined && !second.pending && second.revokedOnce && askedAfter === 0,
                { first, second, askedAfter });
            /* (3) a retry past its cooldown, superseded by another path's picture while its download runs */
            blank = false;
            const sup = 'https://skins.example/b214super.png';
            fails[sup] = at - 700000; retries[sup] = 2;
            /* its failure ended after a blank (#214 MS-R04): the mark goes with the retry history */
            blankMarks[sup] = 1;
            ba.loadSkin(ba.customSkinsCache, sup, undefined, true);
            const taken = fails[sup] === undefined && retries[sup] === 3;
            ba.customSkinsCache[sup] = new BlobImage();
            (ba.customSkinsCache[sup] as BlobImage).src = 'https://elsewhere.example/x.png';
            await settle();
            const supAfter = { taken, fail: fails[sup], retries: retries[sup], blankMark: blankMarks[sup], pending: ba._pendingSkinLoads.has(sup) };
            check('skin2: a skin retry that ends superseded (another path published its picture) keeps no retry count or blank mark without its failure entry',
                supAfter.taken && supAfter.fail === undefined && supAfter.retries === undefined && supAfter.blankMark === undefined && !supAfter.pending, supAfter);
            /* (5) #214 MS-R04: an ordinary failure (HTTP 404) is no blank. 404, then past the cooldown a Blob picture drawn
             * blank once (a decode artefact) while the direct Image is valid: the same request takes the direct Image, nothing
             * is dropped for good. Then blank, 404, blank: the 404 between them ends the blank run, so still not for good */
            const nf = 'https://skins.example/b214nf.png';
            notFound.add(nf);
            ba.loadSkin(ba.customSkinsCache, nf, undefined, true);
            await settle();
            const nf1 = { fail: fails[nf], blank: blanks[nf], pending: ba._pendingSkinLoads.has(nf) };
            notFound.delete(nf); blobBlank = true; at += 31000;
            const nfJobs = jobs.length;
            ba.loadSkin(ba.customSkinsCache, nf, undefined, true);
            await settle();
            const nf2 = { blank: blanks[nf], fail: fails[nf], jobs: jobs.length - nfJobs, published: !!ba.customSkinsCache[nf] };
            const run = 'https://skins.example/b214run.png';
            blank = true;
            ba.loadSkin(ba.customSkinsCache, run, undefined, true);
            await settle();
            blank = false; notFound.add(run); at += 31000;
            ba.loadSkin(ba.customSkinsCache, run, undefined, true);
            await settle();
            blank = true; notFound.delete(run); at += 61000;
            ba.loadSkin(ba.customSkinsCache, run, undefined, true);
            await settle();
            const runAfter = { blank: blanks[run], fail: fails[run] !== undefined };
            blank = false; blobBlank = false;
            check('#214 MS-R04: a 404 then a Blob picture drawn blank once takes the direct Image (not dropped for good); blank, 404, blank is not two blanks in a row',
                nf1.fail !== undefined && nf1.blank === undefined && !nf1.pending &&
                nf2.blank === undefined && nf2.fail === undefined && nf2.jobs === 1 &&
                runAfter.blank === undefined && runAfter.fail, { nf1, nf2, runAfter });
            /* (6) #214 MS-R06: a valid download whose CPU job cannot be submitted is not accepted: no pending left, not kept in
             * the memory cache (no later ask retries it from there), the request fails as a whole into the negative cache
             * (its earlier retry count kept and counted on), so asks during the cooldown fetch nothing; past it, with the
             * submission working, the URL is submitted and its history cleared */
            const sub = 'https://skins.example/b214sub.png', mem = bCtx['_skinMemoryCache'] as Map<string, unknown>;
            jobThrow.add(sub); fails[sub] = at - 61000; retries[sub] = 1;
            const subJobs = jobs.length;
            ba.loadSkin(ba.customSkinsCache, sub, undefined, true);
            await settle();
            const sub1 = { fail: fails[sub] === at, retries: retries[sub], pending: ba._pendingSkinLoads.has(sub), mem: mem.has(sub), published: !!ba.customSkinsCache[sub], jobs: jobs.length - subJobs };
            const subFetch = fetched.length;
            at += 1000;
            ba.loadSkin(ba.customSkinsCache, sub, undefined, true);
            const sub2 = { fetched: fetched.length - subFetch, pending: ba._pendingSkinLoads.has(sub) };
            jobThrow.delete(sub); at += 700000;
            ba.loadSkin(ba.customSkinsCache, sub, undefined, true);
            await settle();
            const sub3 = { jobs: jobs.length - subJobs, fail: fails[sub], retries: retries[sub], mem: mem.has(sub) };
            check('#214 MS-R06: a download whose skin job cannot be submitted is not accepted (no pending, not in the memory cache, the negative cache with its retry count); asks in the cooldown fetch nothing; past it the URL is submitted and its history cleared',
                sub1.fail && sub1.retries === 2 && !sub1.pending && !sub1.mem && !sub1.published && sub1.jobs === 0 &&
                sub2.fetched === 0 && !sub2.pending && sub3.jobs === 1 && sub3.fail === undefined && sub3.retries === undefined && sub3.mem, { sub1, sub2, sub3 });
            /* (4) core.registerSkin (core-init.js) with an animated flag; cacheCustomSkin loads the URL without one */
            ba.cacheCustomSkin = function (_nick: string, _color: string, u: string): void { if (!Object.prototype.hasOwnProperty.call(ba.customSkinsCache, u)) ba.loadSkin(ba.customSkinsCache, u); };
            vm.runInContext('var core = ({' + testHelpers.needBlock(rd('LMexpress/engine/core/boot/core-init.js'), 'registerSkin(a, b, c, d) {', 'core-init.js') + '});', bCtx);
            const jobsBefore = jobs.length;
            vm.runInContext('core.registerSkin("Anim", null, "https://skins.example/b214anim.png", true);', bCtx);
            await settle();
            const animJobs = jobs.slice(jobsBefore);
            check('skin2: core.registerSkin loads its skin with its animated flag (not dropped by cacheCustomSkin\'s earlier load as pending)',
                animJobs.length === 1 && animJobs[0] === true, { animJobs });
            /* (7) #268 MS-NEW-01: the IndexedDB copy (a stored Blob decoded through an object URL) wins while the download
             * still runs: its object URL too lives as long as the accepted picture and is revoked once when it is collected */
            const idbUrl = 'https://skins.example/b268idb.png';
            const BlobCtor = bCtx['Blob'] as new () => object;
            bCtx['LMSkinStorage'] = { get(_u: string, cb: (d: unknown) => void): void { cb(new BlobCtor()); }, put(): void { } };
            const fetchReal = bCtx['fetch'];
            bCtx['fetch'] = (u: string): Promise<unknown> => u === idbUrl ? new Promise(() => { }) : (fetchReal as (x: string) => Promise<unknown>)(u);
            collect();
            const idbCreated = created, idbJobs = jobs.length;
            ba.loadSkin(ba.customSkinsCache, idbUrl, undefined, true);
            await settle();
            const idbBlobUrl = 'blob:skin' + (idbCreated + 1);
            const idbRun = { made: created - idbCreated, jobs: jobs.length - idbJobs, kept: revoked.indexOf(idbBlobUrl) < 0 && registered.some((r) => r[1] === idbBlobUrl), revokedAfter: 0 };
            collect();
            idbRun.revokedAfter = revoked.filter((u) => u === idbBlobUrl).length;
            bCtx['LMSkinStorage'] = undefined;
            bCtx['fetch'] = fetchReal;
            check('#268 MS-NEW-01: an accepted IndexedDB Blob picture keeps its object URL after its load (its canvases are drawn later), revoked once when the picture is collected; one registry for the page',
                idbRun.made === 1 && idbRun.jobs === 1 && idbRun.kept && idbRun.revokedAfter === 1 && registries === 1, idbRun);
        }

        /* skinoff (LM-R01): the team relay down (its socket errors and closes, the retry connects and fails
         * again; real app-ppv7.js connect/closeConnection + real app-party-state.js _lmRelayFlush) leaves game
         * skins intact and downloads them to completion: %custom_*, %skin_custom_*, FreeSkins (%doge with non-
         * matching nick, %poland even via resolverCache.free), legendflags (%turkey via g and Greece via nick),
         * UserVanillaSkin (doge in FreeSkins) and a server-sent custom skin set for a nick */
        {
            interface RelaySock { onopen: (() => void) | null; onerror: ((e: unknown) => void) | null; onclose: ((e: unknown) => void) | null; readyState: number }
            interface RelayApp {
                socket: RelaySock | null; publicIP: string; _lmRelayReconnecting?: boolean; connect(): void;
                customSkinsMap: Record<string, string>;
            }
            interface WorldApp {
                customSkinKey(nick: string, color: string | null, skin: string | null, nameOnly: boolean, own: boolean): string | null;
                cacheCustomSkin(nick: string, color: string, url: string, vanilla?: boolean): void;
                findOwnedVanillaSkin(): void;
            }
            const socks: RelaySock[] = [];
            sCtx['WebSocket'] = class {
                static CONNECTING = 0;
                readyState = 0; onopen = null; onerror = null; onclose = null; onmessage = null; binaryType = '';
                constructor() { socks.push(this); }
                close(): void { this.readyState = 3; }
            };
            sCtx['consoleMsgLM'] = '[LM]';
            sCtx['chat'] = { clearMessages() { } };
            sCtx['ogario'] = { play: true, playerColor: '#ff0000' };
            const downloads: string[] = [];
            const fakeCanvas = (): unknown => ({
                width: 32, height: 32,
                getContext: () => ({
                    beginPath() { }, arc() { }, clip() { }, drawImage() { },
                    getImageData: () => ({ data: new Uint8ClampedArray([255, 80, 40, 255, 10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255]) })
                })
            });
            sCtx['document'] = { hidden: false, addEventListener() { }, createElement: fakeCanvas };
            sCtx['createImageBitmap'] = async () => ({ width: 32, height: 32, close() { } });
            sCtx['fetch'] = async (u: string) => {
                downloads.push(u);
                return { ok: true, status: 200, blob: async () => ({ size: 64, type: 'image/png' }) };
            };
            vm.runInContext(rd('LMexpress/engine/skinresolver.js'), sCtx, { filename: 'skinresolver.js' });
            const resolver = sCtx['LMSkinResolver'] as {
                buildVanillaMap(rows: unknown, spine: unknown, free?: unknown): Record<string, string>;
                officialCustomUrl(id: unknown): string;
            };
            sCtx['_lmSkinRes'] = () => sCtx['LMSkinResolver'];
            sCtx['EquippableSkins'] = [{ productId: 'skin_banana', image: 'Banana.png' }];
            sCtx['FreeSkins'] = [{ id: 'doge', image: 'Doge.png' }, { id: 'poland', image: 'poland.png' }];
            sCtx['VanillaSkinUrlMap'] = resolver.buildVanillaMap(sCtx['EquippableSkins'], {}, sCtx['FreeSkins']);
            sCtx['defaultmapsettings'] = { customSkins: true, vanillaSkins: true, ownVanillaSkin: true };
            sCtx['LowerCase'] = (s: string): string => s.toLowerCase();
            sCtx['legendflags'] = ['greece', 'turkey'];
            const world = { gameMode: ':ffa' } as { gameMode: string; vanillaskins(name: string, skin: string | null, color: string): void };
            sCtx['legendmod'] = world;
            sCtx['ogarcopythelb'] = { nick: 'OwnPlayer', skinURL: '' };
            sCtx.defaultSettings = Object.assign(sCtx.defaultSettings || { graphics: 'low' }, { customSkins: true, vanillaSkins: true, ownVanillaSkin: true });
            sCtx['UserVanillaSkin'] = 'doge';
            vm.runInContext(rd('LMexpress/engine/core/world/world-cell-updates.js'), sCtx, { filename: 'world-cell-updates.js' });
            vm.runInContext(rd('LMexpress/engine/core/app/app-profile-identity.js'), sCtx, { filename: 'app-profile-identity.js' });
            const partyState = rd('LMexpress/engine/core/app/app-party-state.js');
            const partyFns = vm.runInContext('({' +
                testHelpers.needBlock(partyState, '_lmRelayFlush() {', 'app-party-state.js') + ',\n' +
                testHelpers.needBlock(partyState, '_lmRelaySent(open) {', 'app-party-state.js') + ',\n' +
                testHelpers.needBlock(partyState, 'flushPartyData() {', 'app-party-state.js') + ',\n' +
                'flushChatData() {}, cancelTargeting() {}, _lmTeamDerivedSync() {} })', sCtx) as object;
            const ppv7 = rd('LMexpress/engine/core/app/app-ppv7.js');
            const relayFns = vm.runInContext('({' + testHelpers.needBlock(ppv7, 'connect() {', 'app-ppv7.js') + ',\n' +
                testHelpers.needBlock(ppv7, 'closeConnection(keepRecovery) {', 'app-ppv7.js') + '})', sCtx) as object;
            const relay: RelayApp = Object.assign(Object.create(app) as RelayApp, partyFns, relayFns, {
                socket: null as RelaySock | null, publicIP: 'wss://chat.delt.io/ws?040', serverToken: '', setParty() { },
                createView(n: number) { return new DataView(new ArrayBuffer(n)); },
                sendBuffer() { }, sendPartyData() { }, sendPlayerSpawn() { },
                flushSkinsMap() { throw new Error('relay flush must not wipe skins'); }
            });
            const slots = sCtx._skinLoadQueue as unknown as { activeCount: number; maxConcurrent: number; queue: unknown[] } | undefined;
            if (slots) slots.maxConcurrent = Math.max(slots.maxConcurrent, slots.activeCount + slots.queue.length + 14);
            const wApp = app as unknown as WorldApp;
            const settleSkinJobs = async (): Promise<void> => {
                for (let i = 0; i < 12; i++) await new Promise<void>((r) => setImmediate(r));
                const jobs = (app._lmSkinDecodeWait || []).splice(0).concat((app._lmSkinJobs || []).splice(0));
                for (const j of jobs) app._lmSkinJobRun(j);
            };
            const startupId = 'skin_custom__startup_fixture', onlineId = 'skin_custom__online_fixture';
            const startupUrl = resolver.officialCustomUrl(startupId), onlineUrl = resolver.officialCustomUrl(onlineId);
            world.vanillaskins('StartupFixture', startupId, '#ff4455');
            await settleSkinJobs();
            const startupCached = app.customSkinsCache[startupUrl];
            check('LM-R01: game-provided custom skin loads before any relay socket exists',
                socks.length === 0 && relay.socket === null && !!startupUrl && !!startupCached && downloads.indexOf(startupUrl) >= 0 &&
                wApp.customSkinKey('StartupFixture', '#ff4455', startupId, false, false) === startupUrl,
                { socks: socks.length, startupUrl, cached: !!startupCached });
            relay.customSkinsMap = Object.create(null) as Record<string, string>;
            const sharedMap = relay.customSkinsMap;
            relay.customSkinsMap['ExistingCustom'] = 'https://i.imgur.com/alreadyCached.png';
            const fail = (): void => {
                const s = relay.socket;
                if (!s) return;
                s.readyState = 3;
                if (s.onerror) s.onerror({});
                if (s.onclose) s.onclose({});
            };
            relay.connect();
            fail();
            relay._lmRelayReconnecting = true;
            relay.connect();
            fail();
            relay._lmRelayReconnecting = true;
            relay.connect();
            const opened = relay.socket;
            if (opened && opened.onopen) {
                opened.readyState = 1;
                opened.onopen();
            }
            world.vanillaskins('OnlineFixture', onlineId, '#ff5566');
            await settleSkinJobs();
            const onlineCached = app.customSkinsCache[onlineUrl];
            fail();
            const relayDown = socks.length === 3 && !!relay.socket && relay.socket.readyState === 3 &&
                relay.customSkinsMap === sharedMap && relay.customSkinsMap['ExistingCustom'] === 'https://i.imgur.com/alreadyCached.png' &&
                (sCtx['ogario'] as { play: boolean }).play === true && !!startupCached && !!onlineCached &&
                downloads.indexOf(onlineUrl) >= 0;
            world.vanillaskins('Davut', '%custom_aaa_ccc', '#ff0000');
            world.vanillaskins('SkinCustom2Player', '%skin_custom_2', '#ff1122');
            world.vanillaskins('IdentityFixture', 'skin_custom_abc', '#ff1122');
            world.vanillaskins('IdentityFixture', 'skin_custom__abc', '#ff1122');
            world.vanillaskins('SilopiLi_73', '%doge', '#00ff00');
            world.vanillaskins('ADIYAMANLI', '%turkey', '#aa0000');
            world.vanillaskins('Greece', null, '#0000ff');
            wApp.cacheCustomSkin('Me', '#123456', 'https://i.imgur.com/ownSkin.png');
            wApp.findOwnedVanillaSkin();
            /* also test explicit cell FreeSkin fallback when VanillaSkinUrlMap lacks FreeSkins */
            delete (sCtx['VanillaSkinUrlMap'] as Record<string, string>)['%poland'];
            delete (sCtx['VanillaSkinUrlMap'] as Record<string, string>)['poland'];
            world.vanillaskins('BABANIz AMED21', '%poland', '#00aa00');
            await settleSkinJobs();
            const keys = [
                wApp.customSkinKey('Davut', '#ff0000', '%custom_aaa_ccc', false, false),
                wApp.customSkinKey('SkinCustom2Player', '#ff1122', '%skin_custom_2', false, false),
                wApp.customSkinKey('IdentityFixture', '#ff1122', 'skin_custom_abc', false, false),
                wApp.customSkinKey('IdentityFixture', '#ff1122', 'skin_custom__abc', false, false),
                wApp.customSkinKey('SilopiLi_73', '#00ff00', '%doge', false, false),
                wApp.customSkinKey('ADIYAMANLI', '#aa0000', '%turkey', false, false),
                wApp.customSkinKey('Greece', '#0000ff', null, false, false),
                wApp.customSkinKey('BABANIz AMED21', '#00aa00', '%poland', false, false),
                wApp.customSkinKey('Me', '#123456', null, false, true),
                wApp.customSkinKey('OwnPlayer', '#333333', null, false, true)
            ];
            const want = [
                'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_aaa_ccc.png',
                'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_2.png',
                'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_abc.png',
                'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom__abc.png',
                'https://jimboy3000.github.io/vanillaskins/Doge.png',
                'https://www.legendmod.ml/agario/live/flags/turkey.png',
                'https://www.legendmod.ml/agario/live/flags/greece.png',
                'https://jimboy3000.github.io/vanillaskins/poland.png',
                'https://i.imgur.com/ownSkin.png',
                'https://jimboy3000.github.io/vanillaskins/Doge.png'
            ];
            const ownNotPolluted = !relay.customSkinsMap['ADIYAMANLI'] && !relay.customSkinsMap['SilopiLi_73'] && !relay.customSkinsMap['BABANIz AMED21'];
            const allCached = want.every((u) => !!app.customSkinsCache[u]);
            const official2Ok = resolver.officialCustomUrl('%skin_custom_2') === want[1];
            const suffixCases = ['skin_custom__abc', '%custom__abc', '%skin_custom__abc'];
            const suffixOk = suffixCases.every((id) => resolver.officialCustomUrl(id) === want[3]) &&
                resolver.officialCustomUrl('skin_custom___') === 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom___.png' &&
                resolver.officialCustomUrl('skin_custom_') === '' && resolver.officialCustomUrl('skin_custom_../x') === '';
            check('INT-RUNTIME-01: preserve opaque custom skin suffixes and distinct same-name cells with relay down',
                suffixOk && keys[2] === want[2] && keys[3] === want[3] && keys[2] !== keys[3],
                { suffixOk, keys: keys.slice(2, 4) });
            check('skinoff: with the team relay down (real _lmRelayFlush, error+close, failed retry), game FreeSkins (%doge, %poland), %skin_custom_*, flags (%turkey, nick Greece), UserVanillaSkin and nick skins resolve without nick pollution and finish loading into customSkinsCache (LM-R01)',
                relayDown && official2Ok && ownNotPolluted && want.every((u, i) => keys[i] === u && downloads.indexOf(u) >= 0) && allCached,
                { relayDown, official2Ok, ownNotPolluted, socks: socks.length, keys, downloads, allCached });

            /* #270: a custom video on a nick with its own agar.io skin (free name skins doge and poland), set
             * after (Doge) and before (Poland) the name's skin; the real vanillaskins and customSkinKey. Each
             * setting shows only its kind: a video not shown is passed over, never loaded, and the name's skin
             * shows; an explicit official skin id still wins; toggles act at the next lookup, both ways */
            {
                const ms = sCtx['defaultmapsettings'] as Record<string, boolean>;
                const vid = 'https://v.example/ayy.MP4?x=1', vid2 = 'https://v.example/b.webm#t';
                const dogeUrl = want[4]!, polandUrl = 'https://jimboy3000.github.io/vanillaskins/poland.png', turkeyUrl = want[5]!;
                world.vanillaskins('Doge', null, '#00ff00');
                wApp.cacheCustomSkin('Doge', '#00ff00', vid);
                wApp.cacheCustomSkin('Poland', '#00aa00', vid2);
                world.vanillaskins('Poland', null, '#00aa00');
                const at = (c: boolean, v: boolean, n: boolean, nick = 'Doge', col = '#00ff00', id: string | null = null): string | null => {
                    ms['customSkins'] = c; ms['videoSkins'] = v; ms['vanillaSkins'] = n;
                    return wApp.customSkinKey(nick, col, id, false, false);
                };
                const rows: Array<[boolean, boolean, boolean]> = [[true, true, true], [true, false, true], [false, true, true], [false, false, true], [true, false, false], [false, false, false]];
                const matrix = rows.map((r) => at(r[0], r[1], r[2]));
                const before = rows.map((r) => at(r[0], r[1], r[2], 'Poland', '#00aa00'));
                const wantM = [vid, dogeUrl, dogeUrl, dogeUrl, null, null];
                const wantB = [vid2, polandUrl, polandUrl, polandUrl, null, null];
                /* toggles both ways, then the cell's own video URL, a team list video and an explicit official id */
                const toggles = [at(true, false, true), at(true, true, true), at(true, false, true)];
                const cellUrl = at(true, false, true, 'Doge', '#00ff00', vid);
                const realTeam = sCtx['lmTeamSkinFor'];
                sCtx['lmTeamSkinFor'] = (_m: unknown, nick: string): string | null => (nick === 'Greece' ? vid : null);
                const team = [at(true, false, true, 'Greece', '#0000ff'), at(true, true, true, 'Greece', '#0000ff')];
                sCtx['lmTeamSkinFor'] = realTeam;
                const explicit = [at(true, false, true, 'Doge', '#00ff00', '%turkey'), at(false, true, true, 'Doge', '#00ff00', '%turkey')];
                /* same nick, another identity: no name skin of its own (no flag, free or official skin) */
                wApp.cacheCustomSkin('ayy lmao', '#123123', vid);
                world.vanillaskins('ayy lmao', null, '#123123');
                const noName = at(true, false, true, 'ayy lmao', '#123123');
                /* VIS-01: the teamboard / target portrait takes the same choice: a relay video (or the video set for
                 * the nick) is passed over for the name's skin, a relay picture shows only with Custom skins on, and
                 * nothing derived is written into the row */
                const tb = app as unknown as { _lmTeamboardSkinUrl(p: Record<string, string>): string };
                const rowV = { nick: 'Doge', color: '#00ff00', skinURL: vid, skin: '', gameSkin: '' };
                const rowN = { nick: 'Doge', color: '#00ff00', skinURL: '', skin: '', gameSkin: '' };
                const rowS = { nick: 'Doge', color: '#00ff00', skinURL: 'https://i.imgur.com/static270.png', skin: '', gameSkin: '' };
                at(true, false, true);
                const portraits = [tb._lmTeamboardSkinUrl(rowV), tb._lmTeamboardSkinUrl(rowN), tb._lmTeamboardSkinUrl(rowS)];
                at(false, true, true);
                portraits.push(tb._lmTeamboardSkinUrl(rowS));
                const portraitOk = portraits.join() === [dogeUrl, dogeUrl, rowS.skinURL, dogeUrl].join() && rowN.skinURL === '' && rowV.skinURL === vid;
                ms['customSkins'] = true; ms['vanillaSkins'] = true; ms['videoSkins'] = false;
                await settleSkinJobs();
                const noVideoLoad = downloads.every((u) => u !== vid && u !== vid2);
                check('#270: video/custom skins not shown fall back to the original name skin (settings matrix, video set before and after the name skin, cell URL, team list, toggles both ways); explicit official id wins; no name skin: none; a disabled video never loads',
                    JSON.stringify(matrix) === JSON.stringify(wantM) && JSON.stringify(before) === JSON.stringify(wantB) &&
                    toggles.join() === [dogeUrl, vid, dogeUrl].join() && cellUrl === dogeUrl &&
                    team[0] === want[6] && team[1] === vid && explicit[0] === turkeyUrl && explicit[1] === turkeyUrl &&
                    noName === null && noVideoLoad && !!app.customSkinsCache[dogeUrl],
                    { matrix, before, toggles, cellUrl, team, explicit, noName, noVideoLoad });
                check('#270 VIS-01: teamboard and target portraits follow the cells\' choice (a video passed over for the name\'s skin, a relay picture only with Custom skins on) and write nothing derived into the row',
                    portraitOk, { portraits, rowN: rowN.skinURL });
                /* VIS-R07: a video under an opaque skin id (a custom entry, not an agar.io skin) on a flag name: the
                 * id is passed over like a name's video and the name's flag shows; the matrix with the id registered
                 * before (vanillaskins returns early, the name gets none) and after the name's flag was mapped; an
                 * explicit official id (%doge) still wins over the flag */
                const opaque = 'video_opaque_alias_270';
                const skMap = (app as unknown as RelayApp).customSkinsMap;
                skMap[opaque] = vid;
                world.vanillaskins('turkey', opaque, '#fa0000');
                const flagUrl = (world as unknown as { _lmNameVanillaSkin(n: string): { key: string } | null })._lmNameVanillaSkin('turkey');
                const opaqueM = rows.map((r) => at(r[0], r[1], r[2], 'turkey', '#fa0000', opaque));
                const opaqueLate = 'video_opaque_late_270';
                world.vanillaskins('turkey', opaqueLate, '#fa0000');
                const lateBefore = at(true, false, true, 'turkey', '#fa0000', opaqueLate);
                skMap[opaqueLate] = vid2;
                const lateAfter = [at(true, false, true, 'turkey', '#fa0000', opaqueLate), at(true, true, true, 'turkey', '#fa0000', opaqueLate)];
                const officialWins = at(true, false, true, 'turkey', '#fa0000', '%doge');
                const fl = flagUrl ? flagUrl.key : 'none';
                check('#270 VIS-R07: a video under an opaque skin id that is not shown falls back to the name\'s own flag (settings matrix, the id registered before and after the name\'s skin); an explicit official id still wins',
                    JSON.stringify(opaqueM) === JSON.stringify([vid, fl, fl, fl, null, null]) && lateBefore === fl &&
                    lateAfter.join() === [fl, vid2].join() && officialWins === dogeUrl,
                    { fl, opaqueM, lateBefore, lateAfter, officialWins });
                /* VIS-R08: a cell's own URL is a URL whatever the case of its scheme (as checkSkinURL reads it) */
                const upper = ['HTTPS://v.example/ab.MP4?x=1', 'HTTPS://v.example/c.WebM#t', 'HTTPS://v.example/d.OGV'];
                const lower = upper.map((u) => u.replace(/^https?/i, (s) => s.toLowerCase()));
                const urlOn = upper.map((u) => at(true, true, true, 'NoVanillaNickname', '#aabbcc', u));
                const urlLow = lower.map((u) => at(true, true, true, 'NoVanillaNickname', '#aabbcc', u));
                const urlOff = upper.map((u) => at(true, false, true, 'NoVanillaNickname', '#aabbcc', u));
                const pic = at(true, false, true, 'NoVanillaNickname', '#aabbcc', 'HTTPS://i.example/pic.png');
                check('#270 VIS-R08: an upper-case HTTPS skin URL is the cell\'s own URL like the lower-case one (videos with Video skins on, none with them off and no name skin; a picture still shows)',
                    urlOn.join() === lower.join() && urlLow.join() === lower.join() && urlOff.every((u) => u === null) &&
                    pic === 'https://i.example/pic.png',
                    { urlOn, urlLow, urlOff, pic });
                /* #276 SKIN-R01/R04/R05/R08/R09 on the real world update and lookup */
                {
                    const a6 = app as unknown as {
                        customSkinKey(n: string, c: string | null, s: string | null, nameOnly: boolean, own: boolean, srv?: string | null, still?: boolean): string | null;
                        clearOwnCustomSkin(n: string, c: string, u?: string): void;
                        customSkinsMap: Record<string, string>; vanillaSkinKeys: Record<string, string>;
                    };
                    const nameAt = (c: boolean, n: boolean, nick: string): string | null => {
                        ms['customSkins'] = c; ms['vanillaSkins'] = n; ms['videoSkins'] = true;
                        return a6.customSkinKey(nick, '#000000', null, true, false);
                    };
                    /* R01: a direct custom URL seen on a cell is no agar.io skin for a name-only lookup (ghost cell,
                     * portrait): none with Custom skins off, and a flag name's own flag shows instead */
                    const cust = 'https://img.example/custom276.png';
                    world.vanillaskins('Remote276', cust, '#112233');
                    world.vanillaskins('greece', 'https://img.example/flag276.png', '#fa0000');
                    const grFlag = (world as unknown as { _lmNameVanillaSkin(n: string): { key: string } | null })._lmNameVanillaSkin('greece');
                    const r01 = [nameAt(false, true, 'Remote276'), nameAt(true, true, 'Remote276'), nameAt(false, true, 'greece'), nameAt(true, false, 'Remote276')];
                    /* R04: an official skin id seen with a name follows the configuration refresh of that id */
                    world.vanillaskins('Observer276', '%doge', '#123123');
                    const oldDoge = a6.customSkinsMap['%doge']!, newer = 'https://jimboy3000.github.io/vanillaskins/Doge276.png';
                    a6.customSkinsMap['%doge'] = a6.vanillaSkinKeys['%doge'] = newer;
                    const r04 = nameAt(false, true, 'Observer276');
                    a6.customSkinsMap['%doge'] = a6.vanillaSkinKeys['%doge'] = oldDoge;
                    /* R13: a removed skin retires only the observation its own id gave */
                    const retire = (world as unknown as { _lmSeenRetire(n: string, c: string, s: string): void })._lmSeenRetire;
                    retire('Observer276', '#123123', '%other');
                    const r13 = [nameAt(false, true, 'Observer276')];
                    retire('Observer276', '#123123', '%doge');
                    r13.push(nameAt(false, true, 'Observer276'));
                    /* R05: a profile skin that may not show leaves the server's skin id (own cell) */
                    const prof = 'https://i.imgur.com/prof276.png', profV = 'https://v.example/prof276.mp4';
                    const own = (c: boolean, v: boolean, url: string, srv: string | null): string | null => {
                        ms['customSkins'] = c; ms['vanillaSkins'] = true; ms['videoSkins'] = v;
                        return a6.customSkinKey('Me276', '#123456', url, false, true, srv);
                    };
                    const r05 = [own(false, true, prof, '%doge'), own(true, true, prof, '%doge'), own(true, false, profV, '%doge'), own(true, true, profV, '%doge'), own(false, true, prof, null)];
                    /* R09: with Video skins on, a portrait passes the nick's video over for the name's own skin */
                    ms['customSkins'] = true; ms['vanillaSkins'] = true; ms['videoSkins'] = true;
                    const r09 = [tb._lmTeamboardSkinUrl(rowN), tb._lmTeamboardSkinUrl(rowV)];
                    /* R08: P1's profile skin going takes only the entries that still hold it */
                    const ownP = 'https://i.imgur.com/own276.png', remote = 'https://i.imgur.com/remote276.png';
                    wApp.cacheCustomSkin('[A] Name276', '#abcdef', ownP);
                    wApp.cacheCustomSkin('Name276', '#123456', remote);
                    a6.clearOwnCustomSkin('[A] Name276', '#abcdef', ownP);
                    const r08 = [a6.customSkinsMap['[A] Name276'], a6.customSkinsMap['Name276'], a6.customSkinsMap['Name276#000000']];
                    check('#276 SKIN-R01/R04/R05/R08/R09/R13: name-only lookups judge a seen skin by its source (custom only with Custom skins on, the flag otherwise; a refreshed id; a removed skin\'s own observation retired),a profile skin not shown leaves the server skin, portraits pass a video over with Video skins on, a cleared own profile keeps another player\'s skin',
                        !!grFlag && r01.join() === [null, cust, grFlag.key, null].join() && r04 === newer &&
                        r13.join() === [oldDoge, null].join() &&
                        r05.join() === [dogeUrl, prof, dogeUrl, profV, null].join() &&
                        r09.join() === [dogeUrl, dogeUrl].join() &&
                        r08[0] === undefined && r08[1] === remote && r08[2] === remote,
                        { r01, grFlag, r04, r13, r05, r09, r08 });
                    /* Remote custom skins (customSkinsMap nick, cleanNick, Party nick+color) win over
                     * vanilla skins (%doge, %turkey) when customSkins is enabled, while unusable custom
                     * skins (blank, video with videoSkins:false, customSkins:false) keep vanilla fallback. */
                    {
                        const prevMode = (world as unknown as { gameMode: string }).gameMode;
                        const blanks = (sCtx['_lmBlankSkins'] || (sCtx['_lmBlankSkins'] = {})) as Record<string, number>;
                        const remUrl = 'https://i.imgur.com/remCustom.png';
                        const ptyUrl = 'https://i.imgur.com/ptyCustom.png';
                        wApp.cacheCustomSkin('[CLAN] RemUser', '#112233', remUrl);
                        ms['customSkins'] = true; ms['vanillaSkins'] = true; ms['videoSkins'] = false;
                        const remWins = a6.customSkinKey('[CLAN] RemUser', '#112233', '%doge', false, false);
                        const remCleanWins = a6.customSkinKey('[TAG] RemUser', '#445566', '%turkey', false, false);
                        blanks[remUrl] = 1;
                        const blankFallback = a6.customSkinKey('[CLAN] RemUser', '#112233', '%doge', false, false);
                        delete blanks[remUrl];
                        (world as unknown as { gameMode: string }).gameMode = ':party';
                        wApp.cacheCustomSkin('PtyUser', '#aa00bb', ptyUrl);
                        const partyWins = a6.customSkinKey('PtyUser', '#aa00bb', '%turkey', false, false);
                        ms['customSkins'] = false;
                        const customOffFallback = a6.customSkinKey('PtyUser', '#aa00bb', '%turkey', false, false);
                        ms['customSkins'] = true;
                        (world as unknown as { gameMode: string }).gameMode = prevMode;
                        check('custom-over-vanilla: remote customSkinsMap/cleanNick/Party custom skins override vanilla cell skins when enabled; unusable or disabled custom skins fall back to vanilla',
                            remWins === remUrl && remCleanWins === remUrl && blankFallback === dogeUrl && partyWins === ptyUrl && customOffFallback === turkeyUrl,
                            { remWins, remCleanWins, blankFallback, partyWins, customOffFallback });
                    }
                }
                ms['customSkins'] = true; ms['vanillaSkins'] = true; ms['videoSkins'] = false;
            }
        }
    }

    /* #266 FX-SHOP-11: a library version (deal-utils.js switchLibraryVersion) changes the Shop's config source through
     * its one owner, setConfigSource of shop-config-loader.js (before: deal-utils.js and the two shop-modal.js
     * handlers each copied the reset list) */
    {
        const loads: number[] = [], sources: string[] = [];
        const ctx = vm.createContext({ Promise, Object, Date, Math, setTimeout: () => 0, clearTimeout() { },
            document: { getElementById: () => null }, LM: { utils: { escapeHtml: (s: string) => s } },
            LM_CONFIG_CDN: 'https://cdn.test/live', LM_CONFIG_URL: () => 'https://cdn.test/live/v15/100/GameConfiguration.json',
            LoadGameConfiguration: () => { loads.push(1); }, GameConfiguration: { old: 1 }, _dealsShopBuilt: true, _skinShopBuilt: true
        }) as vm.Context & Record<string, unknown> & { LM: { shop: { setConfigSource?(u: string): void; switchLibraryVersion(v: string): void } } };
        ctx['window'] = ctx;
        vm.runInContext(rd('LMexpress/modules/shop/deal-utils.js'), ctx, { filename: 'deal-utils.js' });
        vm.runInContext(rd('LMexpress/modules/shop/shop-config-loader.js'), ctx, { filename: 'shop-config-loader.js' });
        const own = ctx.LM.shop.setConfigSource;
        if (own) ctx.LM.shop.setConfigSource = (u: string) => { sources.push(u); own(u); };
        ctx.LM.shop.switchLibraryVersion('v15/200/');
        const url = 'https://cdn.test/live/v15/200/GameConfiguration.json';
        check('#266 FX-SHOP-11: a library version changes the config source through setConfigSource once (chosen URL, catalog and built grids dropped, one load)',
            sources.join() === url && ctx['MiniclipConfigDestination'] === url && ctx['_lmShopConfigUrlChosen'] === true && ctx['GameConfiguration'] === null &&
            ctx['_dealsShopBuilt'] === false && ctx['_skinShopBuilt'] === false && loads.length === 1 && ctx['_isLoadingGameConfig'] === false,
            { sources, dest: ctx['MiniclipConfigDestination'], chosen: ctx['_lmShopConfigUrlChosen'], loads: loads.length });
    }

    /* the library search (deal-utils.js): a version's GameConfiguration.json that stalls after its headers ends at
     * its 20 s deadline and the search finishes; it held one of the 4 search workers and never finished */
    {
        type Sig = { addEventListener(type: string, f: () => void): void };
        const timers: ((() => void) | null)[] = [];
        const ctx = vm.createContext({
            AbortController: globalThis.AbortController, Promise, Date, Object, Math,
            setTimeout: (f: () => void) => timers.push(f), clearTimeout: (id: number) => { timers[id - 1] = null; },
            fetch: (_u: string, init: { signal?: Sig }) => Promise.resolve({ ok: true, json: () => new Promise((_res, rej) => {
                if (init.signal) init.signal.addEventListener('abort', () => rej(new Error('aborted')));
            }) }),
            agarversionDestinations: { 0: 'v15/100/', 1: 'v15/101/' },
            LM: { utils: { escapeHtml: (s: string) => s } }
        }) as vm.Context & Record<string, unknown> & { window: unknown; LM: { shop: { searchLibraryVersions(q: string, o: unknown): () => void } } };
        ctx.window = ctx;
        vm.runInContext(rd('LMexpress/modules/shop/deal-utils.js'), ctx, { filename: 'deal-utils.js' });
        const updates: { done: number; total: number; finished: boolean }[] = [];
        ctx.LM.shop.searchLibraryVersions('doge', { needDeals: true, needSkins: true, skipVer: '', onUpdate: (u: { done: number; total: number; finished: boolean }) => { updates.push(u); } });
        const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
        for (let i = 0; i < 5; i++) await tick();
        const armed = timers.filter(Boolean).length;
        timers.forEach((f, i) => { if (f) { timers[i] = null; f(); } });
        for (let i = 0; i < 10; i++) await tick();
        const last = updates[updates.length - 1];
        check('library search: a version download that stalls after its headers ends at its deadline and the search finishes',
            armed === 2 && !!last && last.finished && last.done === 2, { armed, updates });
    }

    {
        const ast = sourceAst.symbols(rd('LMexpress/modules/shop/shop-uploader.js'), 'shop-uploader.js');
        const calls: string[] = [];
        const ctx = {
            save() { calls.push('save'); }, beginPath() { calls.push('begin'); },
            arc(x: number, y: number, r: number) { calls.push([x, y, r].join(',')); },
            strokeStyle: '', lineWidth: 0, stroke() { calls.push(this.strokeStyle + ':' + this.lineWidth); }, restore() { calls.push('restore'); }
        };
        const c = vm.createContext({Math});
        vm.runInContext(ast.symbol('paintEmbeddedBorder'), c);
        const paint = c['paintEmbeddedBorder'] as (ctx: unknown, hex: string) => void;
        paint(ctx, ''); const unchanged = calls.length === 0;
        paint(ctx, '#123456');
        check('embedded artwork ring: ordinary image unchanged, selected RGB ring remains inside the 512px circular crop',
            unchanged && calls.join('|') === 'save|begin|256,256,234|#123456:28|restore' && 234 + 28 / 2 < 256, {calls});
    }

    /* #146 LM-MED-UPLOAD-INTENT: the real _newSkinJob, processAndFormatModal and handleEncodedPNG8 of
     * shop-uploader.js. The job is the selection's from the moment it is chosen: an older image that
     * decodes or encodes later, an older image's load error, or an image chosen before Clear never sets
     * (or erases) the buffer Save uploads. */
    {
        const upSrc = rd('LMexpress/modules/shop/shop-uploader.js').replace(/\r\n/g, '\n');
        const upAst = sourceAst.symbols(upSrc, 'shop-uploader.js');
        type Img = { src: string; crossOrigin?: string; onload: (() => void) | null; onerror: (() => void) | null };
        const imgs: Img[] = [];
        const encodes: Array<{ src: string; resolve: (v: unknown) => void }> = [];
        const jq: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : k === 'val' ? () => '#FFFF00' : () => jq), apply: () => jq });
        const previewDraws: string[] = [], revoked: string[] = [];
        let urlSeq = 0;
        const imageCanvas = { width: 0, height: 0, getContext: () => ({clearRect() {}, drawImage(i: Img) {previewDraws.push(i.src);}}) };
        const uctx = vm.createContext({
            console: { log() { }, warn() { }, error() { } }, Promise, Object, String, Uint8Array,
            $: jq, document: { getElementById: () => imageCanvas },
            Blob, setTimeout, clearTimeout,
            URL: {createObjectURL: () => 'blob:preview' + (++urlSeq), revokeObjectURL: (url: string) => revoked.push(url)},
            Image: function (this: Img) { this.src = ''; this.onload = null; this.onerror = null; imgs.push(this); },
            encodeSkinWithinLimit: (_c: unknown, img: Img) => new Promise((resolve) => { encodes.push({ src: img.src, resolve }); })
        }) as vm.Context & Record<string, unknown>;
        uctx['window'] = uctx;
        vm.runInContext('var processed = null, _skinImageSelection = null; function _setProcessed(b) { processed = b; } function _getProcessed() { return processed; }\n' +
            'var embedChoice = ""; function skinImageBorderChoice() { return embedChoice; }\n' +
            'function validateAgarPNG8() { return { valid: true, paletteEntries: 4 }; } function lmSkinMaxPngBytes() { return 1e9; }\n' +
            'function _syncState() { } function _t(k) { return k; } function _theme() { return {}; }\n' +
            upAst.symbol('_newSkinJob') + '\n' + upAst.symbol('handleEncodedPNG8') + '\n' + upAst.symbol('processAndFormatModal'), uctx, { filename: 'shop-uploader.js#select' });
        const pick = uctx['processAndFormatModal'] as (src: string) => void;
        const buf = () => { const p = uctx['processed'] as Uint8Array | null; return p ? String.fromCharCode(p[0]!) : 'null'; };
        const img = (src: string) => imgs.filter((i) => i.src === src).pop()!;
        const enc = async (src: string) => { const e = encodes.filter((x) => x.src === src).pop(); if (e) e.resolve({ png: new Uint8Array([src.charCodeAt(0)]) }); for (let i = 0; i < 3; i++) await new Promise<void>((r) => setImmediate(r)); };
        /* A then B: B decodes and encodes first, A later */
        pick('A'); pick('B');
        img('B').onload!(); await enc('B');
        img('A').onload!(); await enc('A');
        const ab = buf();
        /* D then E: E ready, then D's load error */
        pick('D'); pick('E');
        img('E').onload!(); await enc('E');
        img('D').onerror!();
        const de = buf();
        /* C chosen, Clear (a new job, the buffer emptied as the Clear button does) before C decodes */
        pick('C'); (uctx as { _lmSkinEncodeJobId: number })._lmSkinEncodeJobId++; uctx['processed'] = null;
        img('C').onload!(); await enc('C');
        const cleared = buf();
        check('#146 LM-MED-UPLOAD-INTENT: the skin buffer Save uploads is the latest choice\'s (A then B: ' + ab + ', E then D\'s error: ' + de + ', C then Clear: ' + cleared + ')',
            ab === 'B' && de === 'E' && cleared === 'null');
        // No paid buffer until the actual encoded PNG preview is decoded;
        // a superseded preview is revoked but cannot draw or replace a newer image.
        uctx['embedChoice'] = '#123456';
        pick('F'); img('F').onload!(); await enc('F');
        const beforePreview = buf();
        img('blob:preview1').onload!();
        for (let i = 0; i < 3; i++) await new Promise<void>((r) => setImmediate(r));
        const firstPreview = buf();
        pick('G'); img('G').onload!(); await enc('G');
        const stalePreview = img('blob:preview2');
        uctx['embedChoice'] = '';
        pick('H'); img('H').onload!(); await enc('H');
        stalePreview.onload!();
        for (let i = 0; i < 3; i++) await new Promise<void>((r) => setImmediate(r));
        check('embedded artwork ring: encoded PNG preview gates paid buffer; stale preview cannot draw or replace current image',
            beforePreview === 'null' && firstPreview === 'F' && buf() === 'H' &&
            previewDraws.join() === 'blob:preview1' && revoked.join() === 'blob:preview1,blob:preview2',
            {beforePreview, firstPreview, final: buf(), previewDraws, revoked});
    }

    /* #146 LM-ECON-01: the real application.openPotion (app-skin-upload.js) and the opcode 125 handler
     * (proto-economy.js). A manual open of slot 1 then an automatic open of slot 2: the not-ready answer to
     * the first backs off slot 1 (not slot 2); a refused second send changes nothing, so the answer to the
     * manual open still shows its reward. */
    {
        const appAst = sourceAst.symbols(rd('LMexpress/engine/core/app/app-skin-upload.js'), 'app-skin-upload.js');
        const ecoAst = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-economy.js'), 'proto-economy.js');
        const run = (sendOk: boolean[], answer: Record<string, unknown>, slots = [1, 2]) => {
            const updates: Array<Array<{ slot: number; status: number }>> = [], events: string[] = [];
            const pctx = vm.createContext({ console: { log() { }, warn() { } }, Date, Math, Number, Array, Object, legendmod: { socket: {}, _connectSeq: 1 }, lmT: (k: string) => k, _lmG2Tag: () => '' }) as vm.Context & Record<string, unknown>;
            pctx['window'] = pctx;
            let i = 0;
            const o = vm.runInContext('({' + appAst.symbol('openPotion') + ',' + appAst.symbol('_lmAcctCtx') + ',' + ecoAst.symbol('_lmProtoOpenPotion') + '})', pctx) as Record<string, unknown>;
            Object.assign(o, {
                sendProto: () => sendOk[i++] === true,
                user: { potionsStatus: { potion1: { slot: 1, status: 3 }, potion2: { slot: 2, status: 3 }, ...(slots.includes(3) ? { potion3: { slot: 3, status: 3 } } : {}) } },
                updateProducts() { }, updatePotions: (l: Array<{ slot: number; status: number }>) => { updates.push(l); },
                _lmUiNotice() { }, _lmUiDocEvent: (n: string) => { events.push(n); }, _lmRefreshPurchaseUi() { }
            });
            const open = o['openPotion'] as (s: number, u?: boolean) => boolean;
            const sent = slots.map((slot, index) => open.call(o, slot, index === 0));
            (o['_lmProtoOpenPotion'] as (u: unknown) => void).call(o, answer);
            return { updates, events, sent, attempts: i };
        };
        const notReady = run([true, true], { result: 2 });
        const backed = (notReady.updates[0] || []).map((p) => p.slot + ':' + p.status).join(',');
        const reward = run([true, false], { result: 1, userPotions: [], productUpdates: [{ origin: 14, deltaAmount: 5, userWalletItem: { productId: 'coin', type: 1 } }] });
        check('#146 LM-ECON-01: a potion answer goes to the request it answers (not-ready backs off slot 1: ' + backed + '; a refused auto open keeps the manual reward: ' + reward.events.join(',') + ')',
            backed === '1:2,2:3' && reward.events.filter((e) => e === 'lm-potion-reward').length === 1);
        const full = run([true, true, true, true], { result: 2 }, [1, 2, 3, 1]);
        const first = (full.updates[0] || []).map((p) => p.slot + ':' + p.status).join(',');
        check('#146 RA-17-02: fourth request is refused before send; oldest accepted slot owns the response',
            full.attempts === 3 && full.sent.join(',') === 'true,true,true,false' && first === '1:2,2:3,3:3', full);
        /* The canonical sender's transport result, not a mock of sendProto itself. */
        let authorized = true, transport = false, attempts = 0;
        const transportCtx = vm.createContext({
            console: { log() { }, warn() { }, error() { } }, toastr: { error() { } },
            _lmG1tag: () => '', _lmG1e: (v: unknown) => String(v), lmAccountReady: () => authorized,
            mesega: { encode: () => ({ finish: () => [8] }) },
            core: { proxyMobileData: () => { attempts++; return transport; } }
        }) as vm.Context & Record<string, unknown>;
        transportCtx['window'] = transportCtx;
        const sender = vm.runInContext('({' + appAst.symbol('sendProto') + '})', transportCtx) as { sendProto(type: number, payload: object): boolean };
        const refused = sender.sendProto(124, {});
        transport = true;
        const accepted = sender.sendProto(100, {});
        authorized = false;
        const unauthorized = sender.sendProto(100, {});
        check('#146 RA-17-02/03: canonical sendProto reports actual transport result and preserves the authorization gate',
            refused === false && accepted === true && unauthorized === false && attempts === 2, { refused, accepted, unauthorized, attempts });
    }

    /* #229 E2/E3: the real autobrew (economy/potions.js), the potion drinker (agar-config/agar-actions.js) and
     * the potion strip's click handler (app/app-ui-bindings.js). E2: with "Auto-brew potions" off the drinker
     * brews nothing (it used to brew slot 1 on its own); on, it brews through autobrew. E3: a strip click, a
     * second click and autobrew in the same 5 s send one opcode 122 (the strip had no in-flight mark). */
    {
        const potAst = sourceAst.symbols(rd('LMexpress/engine/core/economy/potions.js'), 'potions.js');
        const actAst = sourceAst.symbols(rd('LMexpress/engine/core/agar-config/agar-actions.js'), 'agar-actions.js');
        const ub = rd('LMexpress/engine/core/app/app-ui-bindings.js').replace(/\r\n/g, '\n');
        const stripM = /\$\(document\)\.on\(`click`, `#potions`, (?:\/\*\*[^*]*\*\/ )?(\(event\) => \{[\s\S]*?\n {12}\})\);/.exec(ub);
        const brewRun = (autobrewing: boolean) => {
            const brews: unknown[] = [];
            const user = { potionsStatus: { potion1: { slot: 1, status: 1 }, potion2: { slot: 2, status: 0 }, potion3: { slot: 3, status: 0 } } };
            const lm: Record<string, unknown> = { user };
            const pctx = vm.createContext({
                console: { log() { }, warn() { } }, Date, Number, Object, Math,
                defaultmapsettings: { autobrewing }, _lmHasLoginSession: () => true, lmAccountReady: () => true,
                LM: lm, legendmod: lm, $: (t: unknown) => ({ closest: () => ({ length: 0 }), t }),
                setTimeout: (fn: () => void) => { fn(); return 0; },
                openPotion: () => true,
                brewPotion: (s: unknown) => { brews.push(s); return true; }
            }) as vm.Context & Record<string, unknown>;
            pctx['window'] = pctx;
            Object.assign(lm, vm.runInContext('({' + potAst.symbol('autobrew') + ',\n' + potAst.symbol('lmPotionBrewPick') + '})', pctx));
            vm.runInContext(actAst.symbol('autoRandomPotionDigger') + '\n' + actAst.symbol('_autoRandomPotionStep') + '\n' + actAst.symbol('_lmPotionSlot'), pctx);
            (pctx['autoRandomPotionDigger'] as () => void)();
            const drinker = brews.length;
            pctx['_lmPotionBusy'] = {};
            brews.length = 0;
            const strip = stripM ? vm.runInContext('(' + stripM[1] + ')', pctx) as (e: unknown) => void : null;
            const ev = { preventDefault() { }, target: { id: 'b', parentNode: { id: 'potion1' } } };
            if (strip) { strip(ev); strip(ev); }
            (lm['autobrew'] as () => void)();
            return { drinker, stripAndAuto: brews.length };
        };
        const off = brewRun(false), on = brewRun(true);
        check('#229 E2: with Auto-brew potions off the potion drinker brews nothing; on, it brews once through autobrew',
            off.drinker === 0 && on.drinker === 1, { off: off.drinker, on: on.drinker });
        check('#229 E3: two potion strip clicks and autobrew within 5 s send one opcode 122',
            !!stripM && off.stripAndAuto === 1 && on.stripAndAuto === 1, { found: !!stripM, off: off.stripAndAuto, on: on.stripAndAuto });

        /* #236 item 5: P1's opt-in potion opening (all three slots taken, one ready) and free skip-brew token
         * (economy/potions.js _lmPotionAuto, lmPotionAutoPick): both off by default and nothing opened then; a
         * slot row that is not full opens nothing; a brewing slot opens only with a token the wallet lists,
         * once per brew (a second check after the request sends nothing more); never a purchase. */
        const now = Date.now();
        const autoRun = (settings: Record<string, boolean>, statuses: Record<string, unknown>, tokens: Record<number, boolean>, calls: number) => {
            const opens: Array<[unknown, unknown]> = [], buys: unknown[] = [];
            const lm: Record<string, unknown> = { user: { potionsStatus: statuses } };
            const actx = vm.createContext({
                Date, Number, Object, Math, defaultmapsettings: settings, _lmHasLoginSession: () => true, LM: lm, legendmod: lm, agarioUID: 'u1',
                openPotion: (s: unknown, u: unknown) => { opens.push([s, u]); return true; },
                softPurchase: (id: unknown) => { buys.push(id); return true; },
                _lmSkipBrewTokenForSlot: (s: number) => tokens[s] ? 'skip_brew_slot_' + s : ''
            }) as vm.Context & Record<string, unknown>;
            actx['window'] = actx;
            Object.assign(lm, vm.runInContext('({' + potAst.symbol('_lmPotionAuto') + ',\n' + potAst.symbol('lmPotionAutoPick') + '})', actx));
            for (let c = 0; c < calls; c++) (lm['_lmPotionAuto'] as () => void)();
            return { opens: JSON.stringify(opens), buys: buys.length };
        };
        const full = { potion1: { slot: 1, status: 3, readyAt: now - 1000 }, potion2: { slot: 2, status: 2, readyAt: now + 600000 }, potion3: { slot: 3, status: 1, readyAt: now } };
        const two = { potion1: { slot: 1, status: 3, readyAt: now - 1000 }, potion2: { slot: 2, status: 2, readyAt: now + 600000 } };
        const offOff = { autoOpenFullPotions: false, autoSkipBrewTokens: false };
        const openOn = autoRun({ autoOpenFullPotions: true, autoSkipBrewTokens: false }, full, {}, 1);
        const openOff = autoRun(offOff, full, { 2: true }, 1);
        const notFull = autoRun({ autoOpenFullPotions: true, autoSkipBrewTokens: false }, two, {}, 1);
        const skipTok = autoRun({ autoOpenFullPotions: false, autoSkipBrewTokens: true }, two, { 2: true }, 2);
        const skipNoTok = autoRun({ autoOpenFullPotions: false, autoSkipBrewTokens: true }, two, {}, 2);
        const mapSrc = rd('LMexpress/engine/core/settings/map-settings.js');
        check('#236 item 5: P1 opens a ready potion only with all 3 slots taken and its switch on; a brewing slot only with a listed free skip token, once per brew; both off by default; nothing bought',
            openOn.opens === '[[1,false]]' && openOff.opens === '[]' && notFull.opens === '[]' && skipTok.opens === '[[2,false]]' && skipNoTok.opens === '[]' &&
            [openOn, openOff, notFull, skipTok, skipNoTok].every((r) => r.buys === 0) && /autoOpenFullPotions: false,/.test(mapSrc) && /autoSkipBrewTokens: false,/.test(mapSrc),
            { openOn, openOff, notFull, skipTok, skipNoTok });

        /* #236 review 7701342500 ECO-R10: P1's skip tries belong to the confirmed P1 account (agarioUID): the same
         * account keeps them (a duplicate, a logout and the same login again try nothing), no token is used with no
         * confirmed account, another account's listed brew is tried once, and a new brew the server lists is tried */
        const r10 = (() => {
            const opens: unknown[] = [];
            const lm: Record<string, unknown> = { user: { potionsStatus: two } };
            const actx = vm.createContext({
                Date, Number, Object, Math, defaultmapsettings: { autoOpenFullPotions: false, autoSkipBrewTokens: true }, _lmHasLoginSession: () => true, LM: lm, legendmod: lm,
                agarioUID: 'A', openPotion: (s: unknown) => { opens.push(s); return true; }, _lmSkipBrewTokenForSlot: (s: number) => (s === 2 ? 'skip_brew_slot_2' : '')
            }) as vm.Context & Record<string, unknown>;
            actx['window'] = actx;
            Object.assign(lm, vm.runInContext('({' + potAst.symbol('_lmPotionAuto') + ',\n' + potAst.symbol('lmPotionAutoPick') + '})', actx));
            const run = () => { opens.length = 0; (lm['_lmPotionAuto'] as () => void)(); return opens.join(); };
            const first = run(), dup = run();
            actx['agarioUID'] = '';
            const loggedOut = run();
            actx['agarioUID'] = 'A';
            const sameAgain = run();
            actx['agarioUID'] = 'B';
            const other = run(), otherDup = run();
            /* #236 review 7707536142 ECO-R12: A -> B -> A, A's brew unchanged: nothing tried again */
            actx['agarioUID'] = 'A';
            const backA = run();
            actx['agarioUID'] = 'B';
            const backB = run();
            (lm['user'] as Record<string, unknown>)['potionsStatus'] = Object.assign({}, two, { potion2: { slot: 2, status: 2, readyAt: now + 1800000 } });
            const newBrew = run(), newDup = run();
            /* A's new brew (the server lists another end) is tried once; then the bound: a try whose brew ended
             * over a minute ago is dropped, and at most 8 accounts are kept */
            actx['agarioUID'] = 'A';
            const aNewBrew = run(), aNewDup = run();
            const held = actx['_lmPotionSkipTried'];
            const marks = (Array.isArray(held) ? held : []) as Array<{ who: string; tried: Record<string, number> }>;
            marks.push({ who: 'a:old', tried: { 2: now - 120000 } });
            run();
            const expired = !marks.some((m) => m.who === 'a:old');
            let cTried = 0;
            for (let k = 0; k < 10; k++) { actx['agarioUID'] = 'C' + k; if (run() === '2') cTried++; }
            const bounded = marks.length;
            /* #236 review 7711084186 ECO-R13: capacity exhausted by unfinished brews: no record holding one is
             * dropped, so every earlier account (A, B, the first Cs) tries its unchanged brew no more; the accounts
             * past the bound use no token meanwhile (and no record of theirs is added); a full row still opens;
             * empty-account churn (no try) takes no place; once a held brew is over, its place frees and the
             * next account tries its brew once */
            const heldWho = marks.map((m) => m.who).join();
            let returnsTried = '';
            for (const u of ['A', 'B', 'C0', 'C5']) { actx['agarioUID'] = u; returnsTried += run(); }
            actx['agarioUID'] = 'C9';
            const overflowAgain = run();
            const overflowHeld = marks.some((m) => m.who === 'a:C9');
            (lm['user'] as Record<string, unknown>)['potionsStatus'] = full;
            const sv = actx['defaultmapsettings'] as Record<string, boolean>;
            sv['autoOpenFullPotions'] = true;
            const fullOpens = run();
            sv['autoOpenFullPotions'] = false;
            (lm['user'] as Record<string, unknown>)['potionsStatus'] = { potion1: { slot: 1, status: 1, readyAt: now } };
            for (let k = 0; k < 5; k++) { actx['agarioUID'] = 'E' + k; run(); }
            const churnKept = marks.length === 8 && marks.map((m) => m.who).sort().join() === heldWho.split(',').sort().join();
            (lm['user'] as Record<string, unknown>)['potionsStatus'] = Object.assign({}, two, { potion2: { slot: 2, status: 2, readyAt: now + 1800000 } });
            const freed = marks.find((m) => m.who === 'a:A');
            if (freed) for (const s in freed.tried) freed.tried[s] = now - 120000;
            actx['agarioUID'] = 'C9';
            const afterExpiry = run(), afterExpiryDup = run();
            return { first, dup, loggedOut, sameAgain, other, otherDup, backA, backB, newBrew, newDup, aNewBrew, aNewDup, expired, bounded, cTried, heldWho, returnsTried, overflowAgain, overflowHeld, fullOpens, churnKept, afterExpiry, afterExpiryDup };
        })();
        check('#236 review 7701342500 ECO-R10: P1\'s skip-token tries are the confirmed P1 account\'s: the same account tries a brew once (also after a logout and the same login), none with no confirmed account, another account tries its listed brew once, a new brew the server lists is tried once',
            r10.first === '2' && r10.dup === '' && r10.loggedOut === '' && r10.sameAgain === '' && r10.other === '2' && r10.otherDup === '' && r10.newBrew === '2' && r10.newDup === '', r10);
        check('#236 review 7707536142 ECO-R12: each account keeps its own skip tries: A -> B -> A with A\'s brew unchanged tries nothing again (nor B again), A\'s new brew is tried once; a try is dropped a minute after its brew ended and at most 8 accounts are kept',
            r10.backA === '' && r10.backB === '' && r10.aNewBrew === '2' && r10.aNewDup === '' && r10.expired && r10.bounded === 8, r10);
        check('#236 review 7711084186 ECO-R13: no record of an unfinished brew is dropped for room: at capacity a returning account (A, B, C0, C5) tries its unchanged brew no more, a ninth account uses no token and gets no record, a full row still opens, empty-account churn takes no place, and an expired brew frees its place for one try',
            r10.cTried > 0 && r10.cTried < 10 && r10.returnsTried === '' && r10.overflowAgain === '' && !r10.overflowHeld && r10.fullOpens === '1' && r10.churnKept &&
            r10.afterExpiry === '2' && r10.afterExpiryDup === '', r10);
    }

    /* #264 DCE-09a: the real rewards.js reminder bell. Its click shows and announces only what was stored: a write the
     * storage refuses (enable or disable) or a refused read keeps the stored state on the bell and shows the storage
     * notice instead of remindOn / remindOff; a normal click stores and announces */
    {
        const J = (v: unknown): string => JSON.stringify(v);
        const bell = (mode: 'ok' | 'noWrite' | 'noRead', stored: string | null): { icon: string; toasts: string[]; stored: string | null } => {
            const store = new Map<string, string>();
            if (stored !== null) store.set('lmClaimRemind', stored);
            const ls = {
                getItem: (k: string): string | null => { if (mode === 'noRead') throw new Error('denied'); return store.has(k) ? store.get(k)! : null; },
                setItem: (k: string, v: string): void => { if (mode !== 'ok') throw new Error('denied'); store.set(k, String(v)); }
            };
            let handler: ((this: { textContent: string }, e: { preventDefault(): void }) => void) | null = null;
            const jq: unknown = new Proxy(function () { }, {
                get: (_t, k) => (k === 'length' ? 0 : k === 'on' ? (_ev: string, sel: unknown, fn: unknown) => { if (sel === '#lm-claim-remind') handler = fn as typeof handler; return jq; } : () => jq),
                apply: () => jq
            });
            const toasts: string[] = [];
            const bctx = vm.createContext({
                console: { log() { }, warn() { } }, Date, Math, Array, Object, String, $: jq, localStorage: ls,
                document: { getElementById: () => null, createElement: () => ({}), addEventListener() { }, hidden: false },
                setInterval: () => 0, setTimeout: () => 0, _lmUE: (k: string) => k, _lmUR: (k: string) => k, lmT: (k: string) => k,
                lmUtil: testHelpers.realLmUtil(ls),
                toastr: { success: (m: string) => toasts.push('success:' + m), info: (m: string) => toasts.push('info:' + m), warning: (m: string) => toasts.push('warning:' + m) },
                LM: { economy: {} }
            }) as vm.Context & Record<string, unknown>;
            bctx['window'] = bctx;
            vm.runInContext(rd('LMexpress/modules/economy/rewards.js'), bctx, { filename: 'rewards.js' });
            const el = { textContent: '' };
            if (handler) (handler as (this: { textContent: string }, e: { preventDefault(): void }) => void).call(el, { preventDefault() { } });
            return { icon: el.textContent === '🔔' ? 'on' : el.textContent === '🔕' ? 'off' : '?', toasts, stored: store.has('lmClaimRemind') ? store.get('lmClaimRemind')! : null };
        };
        const r = { enable: bell('ok', null), enableRefused: bell('noWrite', '0'), disableRefused: bell('noWrite', '1'), readRefused: bell('noRead', null) };
        check('#264 DCE-09a the reward reminder bell shows and announces only what was stored: a normal click stores and says remindOn; a refused write (enable or disable) or a refused read keeps the stored state on the bell and shows the storage notice, never remindOn / remindOff',
            r.enable.icon === 'on' && r.enable.stored === '1' && J(r.enable.toasts) === J(['info:remindOn']) &&
            r.enableRefused.icon === 'off' && r.enableRefused.stored === '0' && J(r.enableRefused.toasts) === J(['warning:modules.smalltools.storageFull']) &&
            r.disableRefused.icon === 'on' && r.disableRefused.stored === '1' && J(r.disableRefused.toasts) === J(['warning:modules.smalltools.storageFull']) &&
            r.readRefused.icon === 'off' && J(r.readRefused.toasts) === J(['warning:modules.smalltools.storageFull']), r);
    }

    /* #146 LM-ECON-02/03: the real rewards.js. Claim All with a claimable fake-user gift: no application
     * (claimGifts gives undefined) sends nothing, keeps the gift and shows no success; a sent claim keeps the
     * gift until the server answers and is not sent twice meanwhile; the Claim All label shows ready for
     * that gift while the hourly bonus is cooling down. */
    {
        const mk = (claim: () => unknown) => {
            const toasts: string[] = [], sent: unknown[] = [];
            const timers: Array<{ fn: () => void; ms: number }> = [];
            const st = { textContent: '', className: '' };
            const btn = { disabled: false, innerHTML: '', textContent: 'Claim', querySelector: () => (st.className ? st : null), appendChild() { } };
            const jq: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : () => jq), apply: () => jq });
            const rctx = vm.createContext({
                console: { log() { }, warn() { } }, Date, Math, Array, Object, String, $: jq,
                document: { getElementById: (id: string) => (id === 'lm-claim-all-btn' ? btn : null), createElement: () => st, addEventListener() { }, hidden: false },
                setInterval: () => 0, setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; }, _lmUE: (k: string) => k, _lmUR: (k: string) => k,
                lmUtil: testHelpers.realLmUtil({ getItem: () => null, setItem() { } }), toastr: { success: () => toasts.push('success'), info: () => toasts.push('info') },
                LM: { economy: {} }, application: { activateTimedEvent: () => false },
                getLiveTimedEventSecondsRemaining: () => 500,
                getAgarConfigSection: () => [{ key: 'fictionalPlayerFbId', value: 'fb1' }, { key: 'fictionalGiftRequestId', value: 'g1' }],
                _lmUserGifts: { claimable: [{ facebookIdFrom: 'fb1' }] },
                claimGifts: (ids: unknown) => { sent.push(ids); return claim(); }
            }) as vm.Context & Record<string, unknown>;
            rctx['window'] = rctx;
            vm.runInContext(rd('LMexpress/modules/economy/rewards.js'), rctx, { filename: 'rewards.js' });
            return { rctx, toasts, sent, st, btn, timers, gifts: () => (rctx['_lmUserGifts'] as { claimable: unknown[] }).claimable.length };
        };
        const noApp = mk(() => undefined);
        (noApp.rctx['claimAllRewardsAndGifts'] as () => void)();
        const noAppOk = noApp.gifts() === 1 && noApp.toasts.indexOf('success') < 0;

    /* RA-16-04 follow-up / LM-PERSIST-03: open succeeds, but a cache read stalls or aborts. */
    for (const mode of ['silent-read', 'aborted-read', 'successful-read'] as const) {
        type R = { result?: unknown; onsuccess?: () => void; onerror?: () => void };
        type Tx = { onabort?: () => void; onerror?: () => void; abort(): void; objectStore(): unknown };
        const timers = new Map<number, { f: () => void; ms: number }>(); let seq = 0;
        const reads: R[] = [], txs: Tx[] = [], fetched: string[] = [];
        const ver = 'v15/100/';
        const db = { close() { }, transaction(_n: string, access: string) {
            const tx: Tx = { abort() { if (tx.onabort) tx.onabort(); }, objectStore() { return {
                get() { const r: R = {}; reads.push(r); return r; }, put() { }
            }; } };
            if (access === 'readonly') txs.push(tx);
            return tx;
        } };
        const open: R = { result: db };
        const ctx = vm.createContext({ AbortController: globalThis.AbortController, Promise, Date, Object, Math,
            setTimeout: (f: () => void, ms: number) => { timers.set(++seq, { f, ms }); return seq; },
            clearTimeout: (id: number) => { timers.delete(id); }, indexedDB: { open: () => open },
            fetch: (u: string) => { fetched.push(u); return Promise.resolve({ ok: true, json: () => Promise.resolve({ gameConfig: {} }) }); },
            agarversionDestinations: { 0: ver }, LM: { utils: { escapeHtml: (s: string) => s } }
        }) as vm.Context & { window: unknown; LM: { shop: { searchLibraryVersions(q: string, o: unknown): () => void } } };
        ctx.window = ctx; vm.runInContext(rd('LMexpress/modules/shop/deal-utils.js'), ctx);
        const updates: Array<{ finished: boolean; deals: unknown[] }> = [];
        const run = () => ctx.LM.shop.searchLibraryVersions('doge', { needDeals: true, needSkins: true, skipVer: '',
            onUpdate: (u: { finished: boolean; deals: unknown[] }) => updates.push(u) });
        const tick = async () => { for (let i = 0; i < 10; i++) await new Promise<void>(r => setImmediate(r)); };
        run(); await tick(); if (open.onsuccess) open.onsuccess(); await tick();
        if (mode === 'aborted-read') txs[0]?.abort();
        else if (mode === 'silent-read') {
            for (const [id, t] of Array.from(timers)) if (t.ms === 5000) { timers.delete(id); t.f(); }
        } else if (reads[0]) { reads[0].result = { ver, deals: [], skins: [] }; reads[0].onsuccess?.(); }
        await tick();
        const done = updates[updates.length - 1]?.finished && fetched.length === (mode === 'successful-read' ? 0 : 1) && reads.length === 1;
        if (reads[0] && mode !== 'successful-read') {
            reads[0].result = { ver, deals: [{ kind: 'test', id: 'old', hay: 'doge' }], skins: [] }; reads[0].onsuccess?.();
        }
        updates.length = 0; run(); await tick();
        check('LM-PERSIST-03 cache read ' + mode + ': completes once, no duplicate read, late result cannot overwrite network cache',
            !!done && updates[updates.length - 1]?.finished === true && updates[updates.length - 1]?.deals.length === 0 && reads.length === 1,
            { reads: reads.length, fetched, updates });
    }
        const sentEnv = mk(() => true);
        (sentEnv.rctx['_lmUpdateClaimLabel'] as (f: boolean) => void)(true);
        const label = sentEnv.st.textContent;
        (sentEnv.rctx['claimAllRewardsAndGifts'] as () => void)();
        const noPrematureSuccess = sentEnv.toasts.indexOf('success') < 0;
        const restore = sentEnv.timers.find((t) => t.ms === 1200);
        if (restore) restore.fn();
        const noPrematureCheck = !!restore && !sentEnv.btn.innerHTML.includes('✓');
        (sentEnv.rctx['claimAllRewardsAndGifts'] as () => void)();
        check('#146 RA-17-03: a dispatched gift has neither a success toast nor a confirmed checkmark before opcode 101',
            noPrematureSuccess && noPrematureCheck && sentEnv.toasts.indexOf('success') < 0, { toasts: sentEnv.toasts, noPrematureCheck });
        const sentOk = sentEnv.gifts() === 1 && sentEnv.sent.length === 1;
        check('#146 LM-ECON-02/03: Claim All without an application keeps the gift and shows no success; a sent gift claim waits for the answer and is not sent twice; the label is ready (' + label + ') for the gift',
            noAppOk && sentOk && label === ' ●', { noApp: [noApp.gifts(), noApp.toasts], sent: [sentEnv.gifts(), sentEnv.sent.length], label });
        /* #229 E1: Claim All's own admission has the same 30 s bound: an unanswered claim no longer blocks it */
        const e1RewPend = sentEnv.rctx['_lmGiftClaimPending'] as { at: number } | null;
        if (e1RewPend) e1RewPend.at = Date.now() - 31000;
        (sentEnv.rctx['claimAllRewardsAndGifts'] as () => void)();
        check('#229 E1: Claim All claims the gift again once its unanswered claim is 30 s old',
            !!e1RewPend && sentEnv.sent.length === 2, { pend: !!e1RewPend, sent: sentEnv.sent.length });
        /* the reminder (lmClaimRemind on) waits while a game is played: also with the main player dead and a multibox
         * unit playing on (lmMbLiving), and comes once the game is left */
        const remEnv = mk(() => true);
        remEnv.rctx['lmUtil'] = testHelpers.realLmUtil({ getItem: (k: string) => (k === 'lmClaimRemind' ? '1' : null), setItem() { } });
        remEnv.rctx['legendmod'] = { play: false };
        const remGifts = remEnv.rctx['_lmUserGifts'] as { claimable: unknown[] }, remGift = remGifts.claimable.slice();
        const remLabel = remEnv.rctx['_lmUpdateClaimLabel'] as (f: boolean) => void;
        remGifts.claimable = [];
        remLabel(false);
        let remLiving = 1;
        remEnv.rctx['lmMbLiving'] = () => remLiving;
        remGifts.claimable = remGift;
        remLabel(false);
        const remInGame = remEnv.toasts.slice();
        remLiving = 0;
        remLabel(false);
        check('MB combo: the Claim All reminder stays quiet while the main player is dead and a multibox unit plays on (lmMbLiving), and shows once that game is left',
            remInGame.length === 0 && remEnv.toasts.join() === 'info', { remInGame, after: remEnv.toasts });

        /* Claim All while its connection or login is replaced (a reconnect, a token refresh) or the account is
         * reset (logout): the button is given back without a ✓; it kept ⏳ and stayed disabled for good */
        const mkClaim = () => {
            const listeners: Record<string, Array<() => void>> = {};
            const timers: Array<{ fn: () => void; ms: number }> = [];
            const st = { textContent: '', className: '' };
            const btn = { disabled: false, innerHTML: 'Claim', get textContent() { return this.innerHTML.replace(/<[^>]*>/g, ''); }, querySelector: () => (st.className ? st : null), appendChild() { } };
            const toasts: string[] = [];
            let ownerOk = true;
            const jqc: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : () => jqc), apply: () => jqc });
            const cctx = vm.createContext({
                console: { log() { }, warn() { } }, Date, Math, Array, Object, String, $: jqc,
                document: { getElementById: (id: string) => (id === 'lm-claim-all-btn' ? btn : null), createElement: () => st,
                    addEventListener: (n: string, f: () => void) => { (listeners[n] = listeners[n] || []).push(f); }, hidden: false },
                setInterval: () => 0, setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; }, _lmUE: (k: string) => k, _lmUR: (k: string) => k,
                lmUtil: testHelpers.realLmUtil({ getItem: () => null, setItem() { } }),
                toastr: { success: (m: string) => { toasts.push('success:' + m); }, info: (m: string) => { toasts.push('info:' + m); } },
                LM: { economy: {} }, application: { activateTimedEvent: () => true },
                getLiveTimedEventSecondsRemaining: () => 0,
                legendmod: { _lmAccountResponseContext: () => () => ownerOk }
            }) as vm.Context & Record<string, unknown>;
            cctx['window'] = cctx;
            vm.runInContext(rd('LMexpress/modules/economy/rewards.js'), cctx, { filename: 'rewards.js' });
            (cctx['claimAllRewardsAndGifts'] as () => void)();
            const busy = btn.disabled && btn.textContent.indexOf('⏳') >= 0;
            const settle = () => { const t = timers.find((x) => x.ms === 1200); if (t) t.fn(); };
            return { btn, busy, settle, listeners, toasts, replaceOwner: () => { ownerOk = false; } };
        };
        /* #229 E4: a sent hourly bonus is listed as sent (the opcode 111 answer confirms it), with no success
         * toast and no ✓ (it used to say "Claimed" and show ✓ on send) */
        const claimSent = mkClaim();
        claimSent.settle();
        check('#229 E4: Claim All lists a sent hourly bonus as sent, without a success toast or ✓ before the server answers',
            claimSent.toasts.length === 1 && claimSent.toasts[0]!.indexOf('info:') === 0 && claimSent.toasts[0]!.indexOf('lmx.ui.claimSent') >= 0 &&
            claimSent.btn.innerHTML.indexOf('✓') < 0, { toasts: claimSent.toasts, btn: claimSent.btn.innerHTML });
        const claimReset = mkClaim();
        (claimReset.listeners['accountDomainRuntimeReset'] || []).forEach((f) => f());
        claimReset.settle();
        const claimReplaced = mkClaim();
        claimReplaced.replaceOwner();
        claimReplaced.settle();
        const claimFreed = (c: ReturnType<typeof mkClaim>) => c.busy && !c.btn.disabled && c.btn.textContent.indexOf('⏳') < 0 && c.btn.innerHTML.indexOf('✓') < 0;
        check('Claim All gives its button back (no ✓) after an account reset or a replaced connection or login while it waited',
            claimFreed(claimReset) && claimFreed(claimReplaced),
            { reset: [claimReset.busy, claimReset.btn.disabled, claimReset.btn.innerHTML], replaced: [claimReplaced.busy, claimReplaced.btn.disabled, claimReplaced.btn.innerHTML] });
    }

    /* #146 LM-PERSIST-03: the library search with an IndexedDB cache whose open is blocked (another tab's
     * upgrade) or never answers: the cache is optional, so the search downloads and finishes anyway */
    for (const mode of ['blocked', 'silent'] as const) {
        const timers: ((() => void) | null)[] = [];
        const opens: Array<{ onblocked: (() => void) | null; onsuccess: unknown; onerror: unknown; onupgradeneeded: unknown }> = [];
        const fetched: string[] = [];
        const ctx = vm.createContext({
            AbortController: globalThis.AbortController, Promise, Date, Object, Math,
            setTimeout: (f: () => void) => timers.push(f), clearTimeout: (id: number) => { timers[id - 1] = null; },
            indexedDB: { open: () => { const r = { onblocked: null, onsuccess: null, onerror: null, onupgradeneeded: null }; opens.push(r); return r; } },
            fetch: (u: string) => { fetched.push(u); return Promise.resolve({ ok: true, json: () => Promise.resolve({}) }); },
            agarversionDestinations: { 0: 'v15/100/' },
            LM: { utils: { escapeHtml: (s: string) => s } }
        }) as vm.Context & Record<string, unknown> & { window: unknown; LM: { shop: { searchLibraryVersions(q: string, o: unknown): () => void } } };
        ctx.window = ctx;
        vm.runInContext(rd('LMexpress/modules/shop/deal-utils.js'), ctx, { filename: 'deal-utils.js' });
        const updates: { finished: boolean }[] = [];
        ctx.LM.shop.searchLibraryVersions('doge', { needDeals: true, needSkins: true, skipVer: '', onUpdate: (u: { finished: boolean }) => { updates.push(u); } });
        const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
        for (let i = 0; i < 3; i++) await tick();
        const o = opens[0];
        if (mode === 'blocked') { if (o && o.onblocked) o.onblocked(); }
        else timers.forEach((f, i) => { if (f) { timers[i] = null; f(); } });   /* the open's 5 s deadline */
        for (let i = 0; i < 10; i++) await tick();
        const last = updates[updates.length - 1];
        check('#146 LM-PERSIST-03: a library search whose cache open is ' + mode + ' still downloads the version and finishes',
            opens.length === 1 && fetched.length === 1 && !!last && last.finished, { opens: opens.length, fetched, updates });
    }

    /* #232 ARCH-05: the real modal-chrome.js close route (closeModalOverlay and its closing set) made in a test context;
     * the league files need it (they close their windows through it) */
    const mcRouteAst = sourceAst.symbols(rd('LMexpress/modules/theme/modal-chrome.js'), 'modal-chrome.js');
    /* #266 FX-UI-18: with the one maker of the windows (createModalOverlay: replacement by id through that route) */
    const mcMakeSrc = ['closingOverlays', 'MODAL_RETIRE_MAX', 'reopenedDuring', 'lastClosingMet', 'closeModalOverlay', 'disposeModalOverlays',
        'LmOverlayWatch', 'overlayWatch', 'createModalOverlay'].map((s) => mcRouteAst.symbol('/' + s)).join('\n');
    const realWindowRoute = (ctx: vm.Context): Record<string, unknown> => vm.runInContext('(function () { function ensureModalCSS() { }\nvar modalCloseRouted = false;\n' +
        mcMakeSrc + '\nreturn { ensureModalCSS: ensureModalCSS, closeModalOverlay: closeModalOverlay, createModalOverlay: createModalOverlay }; })()', ctx, { filename: 'modal-chrome.js#createModalOverlay' }) as Record<string, unknown>;

    /* ═══ 18. the Leagues window next to the shop (profile buttons): its rows come from the game server's
     * answer (opcode 131). The avatar normaliser keeps a quote in a host name (the URL parser's
     * new URL('http:x"a').href is http://x"a/), so the real leagues-modal.js escapes the URL for the src
     * attribute as it does the name (one row renderer for this week and last week, #227) */
    {
        const mkArea = () => {
            const attrs: Record<string, string> = {};
            return { innerHTML: '', style: {} as Record<string, string>, closest: (): null => null, querySelector: (): null => null,
                setAttribute: (k: string, v: string): void => { attrs[k] = v; }, getAttribute: (k: string): string | null => (k in attrs ? attrs[k]! : null) };
        };
        const areas: Record<string, ReturnType<typeof mkArea>> = { 'lm-leagues-content-area': mkArea(), 'lm-lastweek-content': mkArea() };
        const lCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { }, info() { } }, URL, Number, Array, Object, String, JSON, Math, Error, TypeError, Date,
            location: { hostname: 'www.legendmod.ml' }, agarioUID: 'u1', lmIdentitySet() { },
            document: { getElementById: (id: string): unknown => areas[id] || null, querySelector: (): null => null, addEventListener() { },
                createElement: (): object => ({}), head: { appendChild() { } } },
            _lmUR: (k: string): string => k, _lmUE: (k: string): string => k
        };
        lCtx['window'] = lCtx;
        lCtx['lmWinGet'] = (n: string): unknown => lCtx[n];
        lCtx['lmWinSet'] = (n: string, v: unknown): void => { lCtx[n] = v; };
        vm.createContext(lCtx);
        vm.runInContext(rd('LMexpress/modules/utils/html-escape.js'), lCtx, { filename: 'html-escape.js' });
        type LeagueRender = (tab: number, d: object) => void;
        const lm = lCtx['LM'] as { theme?: object, ui?: object, leagues?: { renderLeaguesContent?: LeagueRender, _renderLastWeekContent?: (d: object) => void } };
        lm.theme = { getModalTheme: () => ({ tc: '#fff', tc2: '#ccc', b1: '#111', b2: '#222', btc: '#fff', mc: '#0f0', pc: '#000', pc2: '#000' }) };
        lm.ui = realWindowRoute(lCtx);
        for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), lCtx, { filename: f + '.js' });
        const bad = 'http:x"onerror="alert(1)"', named = '<img src=x onerror=alert(2)>';
        const lg = lm.leagues || {};
        if (lg.renderLeaguesContent) {
            lg.renderLeaguesContent(3, {
                leagueRequestType: 1, userPosition: 1, userScore: 5,
                league: [{ displayName: 'me', userId: 'u1', avatarUrl: bad, rank: 1, trophies: 5 }],
                world: [{ displayName: named, userId: 'u2', avatarUrl: bad, rank: 1, trophies: 9 }]
            });
        }
        if (lg._renderLastWeekContent) lg._renderLastWeekContent({ leagueRequestType: 2, league: [{ displayName: named, userId: 'u2', avatarUrl: bad, rank: 4, trophies: 5 }] });
        /* #146 LM-FRIENDS-UNKNOWN-EMPTY: the real refreshFriendsList of friends.js. No list pushed yet
         * (requestFriendListUpdate false) keeps the waiting text; a failing request shows the list already
         * received; no request method shows Unavailable; none of them draws "no friends" */
        {
            const fAst = sourceAst.symbols(rd('LMexpress/modules/social/friends.js'), 'friends.js');
            const run = (app: unknown, prev: unknown) => {
                const rendered: unknown[] = [];
                const modal = {};
                type El = { textContent: string; className: string; style: Record<string, string>; kids: El[]; appendChild(c: El): void; replaceChildren(...c: El[]): void; querySelector(s: string): El | null };
                const mkEl = (): El => {
                    const e: El = { textContent: '', className: '', style: {}, kids: [], appendChild(c) { e.kids.push(c); }, replaceChildren(...c) { e.kids = c; },
                        querySelector: (s) => (s === '.spinner' ? find(e) : null) };
                    return e;
                };
                const find = (e: El): El | null => { for (const k of e.kids) { if (k.className === 'spinner') return k; const f = find(k); if (f) return f; } return null; };
                const content = mkEl();
                const text = (e: El): string => e.textContent + e.kids.map(text).join('');
                const fctx = vm.createContext({
                    console: { log() { }, warn() { } }, Array,
                    document: { getElementById: (id: string) => (id === 'lm-friends-modal' ? modal : id === 'lm-friends-content' ? content : null), createElement: mkEl, createTextNode: (s: string) => Object.assign(mkEl(), { textContent: s }) },
                    setTimeout: () => 1, application: app, _friendListData: prev,
                    activeModal: modal, refreshTimer: null, cancelRefresh() { }, resetFriends() { }, _ur: (k: string) => k,
                    LM: { auth: { isLoggedIn: () => true }, theme: { getModalTheme: () => ({ tc2: '#ccc', mc: '#0f0' }) } },
                    renderFriendsList: (d: unknown) => { rendered.push(d); }
                }) as vm.Context & Record<string, unknown>;
                fctx['window'] = fctx;
                vm.runInContext(fAst.symbol('buildFriendsLoading'), fctx, { filename: 'friends.js#loading' });
                vm.runInContext(fAst.symbol('refreshFriendsList'), fctx, { filename: 'friends.js#refresh' });
                (fctx['refreshFriendsList'] as () => void)();
                return { rendered, text: text(content), spinner: !!find(content) };
            };
            const prev = { friends: [{ userId: 'u1', status: 1 }], totalOnline: 1 };
            const waiting = run({ requestFriendListUpdate: () => false }, null);
            const thrown = run({ requestFriendListUpdate: () => { throw new Error('x'); } }, prev);
            const none = run(undefined, null);
            const emptyDrawn = [waiting, thrown, none].some((r) => r.rendered.some((d) => Array.isArray((d as { friends?: unknown[] }).friends) && !(d as { friends: unknown[] }).friends.length));
            check('#146 LM-FRIENDS-UNKNOWN-EMPTY: an unknown friend list is not drawn as empty (waiting: ' + waiting.text + ', failed: kept ' + thrown.rendered.length + ', none: ' + none.text + ')',
                !emptyDrawn && waiting.spinner && waiting.text === 'lmx.ui.requestingFriends' && thrown.rendered[0] === prev && none.text === 'lmx.ui.unavailable');
        }
        /* #146 LM-LEAGUE-QUEUE-COOLDOWN: the real _lmSendLeaguesRequest with a fake clock: the audit's
         * sequence (week 1 at 10000, week 2 at 10100, week 1 at 10200, week 2 again at 15200) and two queued
         * requests whose timers fire late together never send two opcode-130 requests within 5100 ms */
        {
            let clock = 0;
            const timers: Array<{ at: number; fn: () => void; id: number }> = [];
            let tid = 0;
            const sends: Array<[number, number]> = [];
            class FakeDate extends Date { static override now() { return clock; } }
            const qCtx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { }, info() { } }, URL, Number, Array, Object, String, JSON, Math, Error, TypeError,
                location: { hostname: 'www.legendmod.ml' }, _lmUR: (k: string): string => k, _lmUE: (k: string): string => k,
                Date: FakeDate,
                setTimeout: (fn: () => void, ms: number) => { timers.push({ at: clock + ms, fn, id: ++tid }); return tid; },
                clearTimeout: (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
                setInterval: () => 0, clearInterval() { },
                document: { getElementById: (id: string): unknown => (id === 'lm-leagues-modal' || id === 'lm-lastweek-modal' ? {} : null), querySelector: (): null => null, addEventListener() { } },
                requestLeaguesInfo: (type: number) => { sends.push([type, clock]); return true; }
            };
            qCtx['window'] = qCtx;
            qCtx['lmWinGet'] = (n: string): unknown => qCtx[n];
            qCtx['lmWinSet'] = (n: string, v: unknown): void => { qCtx[n] = v; };
            vm.createContext(qCtx);
            vm.runInContext(rd('LMexpress/modules/utils/html-escape.js'), qCtx, { filename: 'html-escape.js' });
            const qlm = qCtx['LM'] as { theme?: object, ui?: object, leagues?: { _lmSendLeaguesRequest?: (t: number) => number } };
            qlm.theme = lm.theme; qlm.ui = lm.ui;
            for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), qCtx, { filename: f + '.js' });
            const req = (qlm.leagues && qlm.leagues._lmSendLeaguesRequest) || (() => -1);
            const runDue = (to: number, late: boolean) => {
                for (;;) {
                    timers.sort((a, b) => a.at - b.at);
                    const t = timers[0];
                    if (!t || t.at > to) break;
                    timers.shift();
                    clock = late ? to : t.at;
                    t.fn();
                }
                clock = to;
            };
            const at = (t: number, type: number) => { runDue(t, false); req(type); };
            at(10000, 1); at(10100, 2); at(10200, 1); at(15200, 2);
            runDue(40000, false);
            /* two queued requests whose timers fire late, together (a background tab); #227 L3-04: a request of
             * a week within 5 s of its send reuses it (10200 and 15200 send nothing), so the second current-week
             * request comes after that */
            at(50000, 1); at(50050, 2); at(55050, 1);
            runDue(70000, true);
            runDue(90000, false);
            const gaps = sends.slice(1).map((s, i) => s[1] - sends[i]![1]);
            check('#146 LM-LEAGUE-QUEUE-COOLDOWN: queued current/last week league requests keep the 5100 ms cooldown between sends (' + sends.map((s) => s[0] + '@' + s[1]).join(' ') + ')',
                sends.length >= 5 && gaps.every((g) => g >= 5100), { sends, gaps });
        }
        const cur = areas['lm-leagues-content-area'].innerHTML, last = areas['lm-lastweek-content'].innerHTML;
        const safe = (h: string): boolean => /<img [^>]*src="http/.test(h) && !/onerror="alert|<img src=x/.test(h) && h.indexOf('&lt;img src=x onerror=alert(2)&gt;') !== -1;
        check('leagues: a server avatar URL with a quote in its host and a name with markup stay text in the Leagues and Last week rows (no onerror attribute)',
            !!lg.renderLeaguesContent && safe(cur) && cur.indexOf('&quot;onerror=&quot;alert(1)&quot;') !== -1 && safe(last),
            { cur: cur.slice(cur.indexOf('lm-leagues-list-container')).replace(/\s+/g, ' ').slice(0, 900), last: last.slice(0, 300) });
    }

    /* ═══ 18b. #227 Weekly Leagues audit: the one tier resolver (config-events.js), the one board projection and
     * prize schedule (leagues-core.js), the request lifecycle (leagues-modal.js), the reset deadline
     * (private-rooms.js), the account reset (agar-auth.js) and the pass toast (proto-account.js) */
    {
        type LgFn = (...a: never[]) => unknown;
        const theme = { getModalTheme: () => ({ tc: '#fff', tc2: '#ccc', b1: '#111', b2: '#222', btc: '#fff', mc: '#0f0', pc: '#000', pc2: '#000' }) };
        const fmt = (k: string, a?: unknown[]): string => k + (a && a.length ? '(' + a.join(',') + ')' : '');
        const commitSrc = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-account.js'), 'proto-account.js').symbol('_lmCommitLeaguesSnapshot');
        const harness = (extra: Record<string, unknown>, skipLoad?: boolean) => {
            const els: Record<string, LgEl> = {};
            const listeners: Record<string, Array<(e: { detail?: unknown }) => void>> = {};
            const timers: Array<{ at: number; fn: () => void; id: number }> = [];
            const intervals: Array<{ fn: () => void; id: number }> = [];
            const h = { clock: 1000000, sends: [] as Array<[number, number]>, refuse: false, traps: 0, released: 0 };
            let tid = 0;
            /* a small element: an id="..." in its HTML makes that child findable (by getElementById while every
             * parent is attached); the window shell's .lm-modal-container is one child box */
            class LgEl {
                id = ''; style: Record<string, string> = {}; removed = false; owner: LgEl | null = null; box: LgEl | null = null; textContent = '';
                private html = ''; private attrs: Record<string, string> = {};
                classList = { add() { }, toggle() { }, contains: () => false };
                get innerHTML(): string { return this.html; }
                set innerHTML(v: string) {
                    this.html = v;
                    for (const m of v.matchAll(/id="([^"]+)"/g)) {
                        const old = els[m[1]!];
                        if (!old || !old.isConnected) { const c = new LgEl(); c.id = m[1]!; c.owner = this; els[c.id] = c; }
                    }
                }
                get isConnected(): boolean { return !this.removed && (!this.owner || this.owner.isConnected); }
                remove() { this.removed = true; }
                closest(): null { return null; }
                querySelector(sel: string): LgEl | null {
                    if (sel !== '.lm-modal-container') return null;
                    if (!this.box) { this.box = new LgEl(); this.box.owner = this; }
                    return this.box;
                }
                querySelectorAll(): LgEl[] { return []; }
                addEventListener() { }
                focus() { }
                getClientRects(): number[] { return [1]; }
                setAttribute(k: string, v: string) { this.attrs[k] = v; }
                getAttribute(k: string): string | null { return k in this.attrs ? this.attrs[k]! : null; }
            }
            const mk = (id: string): LgEl => {
                const e = new LgEl();
                e.id = id;
                els[id] = e;
                return e;
            };
            class FakeDate extends Date { static override now() { return h.clock; } }
            const ctx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { }, info() { } }, URL, Number, Array, Object, String, JSON, Math, Error, TypeError, isFinite, Date: FakeDate,
                location: { hostname: 'www.legendmod.ml' }, _lmUR: fmt, _lmUE: fmt, lmIdentitySet() { }, HTMLElement: LgEl,
                setTimeout: (fn: () => void, ms: number) => { timers.push({ at: h.clock + Math.max(0, ms), fn, id: ++tid }); return tid; },
                clearTimeout: (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
                setInterval: (fn: () => void) => { intervals.push({ fn, id: ++tid }); return tid; },
                clearInterval: (id: number) => { const i = intervals.findIndex((t) => t.id === id); if (i >= 0) intervals.splice(i, 1); },
                document: { getElementById: (id: string): unknown => (els[id] && els[id]!.isConnected ? els[id] : null), querySelector: (): null => null,
                    createElement: (): LgEl => new LgEl(), body: { appendChild: (e: LgEl) => { els[e.id] = e; } },
                    head: { appendChild() { } }, addEventListener: (t: string, f: (e: { detail?: unknown }) => void) => { (listeners[t] = listeners[t] || []).push(f); } },
                requestLeaguesInfo: (type: number) => { h.sends.push([type, h.clock]); return !h.refuse; },
                ...extra
            };
            ctx['window'] = ctx;
            ctx['lmWinGet'] = (n: string): unknown => ctx[n];
            ctx['lmWinSet'] = (n: string, v: unknown): void => { ctx[n] = v; };
            vm.createContext(ctx);
            vm.runInContext(rd('LMexpress/modules/utils/html-escape.js'), ctx, { filename: 'html-escape.js' });
            const fire = (type: string, detail: unknown) => { (listeners[type] || []).forEach((f) => f({ detail })); };
            const LMx = ctx['LM'] as { theme?: object, ui?: object, leagues?: Record<string, LgFn> };
            /* trapFocus: counted, its release too (#227 R05) */
            LMx.theme = theme; LMx.ui = { ...realWindowRoute(ctx), trapFocus: () => { h.traps++; return () => { h.released++; }; } };
            if (!skipLoad) for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), ctx, { filename: f + '.js' });
            /* #232 ARCH-06: a reply is committed by the real proto-account.js _lmCommitLeaguesSnapshot, then announced */
            const commitHost = vm.runInContext('({' + commitSrc + '})', ctx) as { _lmCommitLeaguesSnapshot: (d: unknown, t: number) => void };
            const accept = (detail: Record<string, unknown>) => {
                commitHost._lmCommitLeaguesSnapshot(detail, Number(detail['leagueRequestType']));
                fire('leaguesInfoUpdate', detail);
            };
            const lg = (): Record<string, LgFn> => LMx.leagues || {};
            const call = (name: string, ...a: unknown[]): unknown => { const f = lg()[name] as ((...x: unknown[]) => unknown) | undefined; return f ? f(...a) : undefined; };
            const runTo = (to: number) => {
                for (;;) {
                    timers.sort((a, b) => a.at - b.at);
                    const t = timers[0];
                    if (!t || t.at > to) break;
                    timers.shift();
                    h.clock = t.at;
                    t.fn();
                }
                h.clock = to;
            };
            const tick = () => { intervals.slice().forEach((t) => t.fn()); };
            const html = (id: string): string => (els[id] && els[id]!.isConnected ? els[id]!.innerHTML : '');
            const counts = () => ({ timers: timers.length, intervals: intervals.length });
            return { h, mk, els, ctx, LMx, call, runTo, fire, accept, tick, html, counts };
        };

        /* L1-01/02/03: one validated tier reader, no level coercion, no first-match precedence, no 0 for a missing spread */
        {
            const rows = [
                { leagueName: 'Bronze', levelFrom: 1, levelTo: 10, spread: '', topSize: null },
                { leagueName: 'silver_league', levelFrom: 11, levelTo: 20, spread: 5, topSize: 3 },
                { leagueName: 'Gold', levelFrom: 18, levelTo: 30 },
                { leagueName: 'country', levelFrom: 31, levelTo: 40 },
                { leagueName: 'Kraken', levelFrom: 41, levelTo: 'x' }
            ];
            const cctx: Record<string, unknown> = { console: { log() { }, warn() { } }, Number, Array, Object, String, Math, JSON, getAgarConfigIndex: () => ({ leagueTiers: rows }) };
            cctx['window'] = cctx;
            vm.createContext(cctx);
            vm.runInContext(rd('LMexpress/engine/core/agar-config/config-events.js'), cctx, { filename: 'config-events.js' });
            type Tier = { id?: unknown, spread?: unknown, topSize?: unknown, levelFrom?: unknown } | null;
            const byLevel = (cctx['getAgarLeagueTierFromLevel'] || (() => 'missing')) as (v: unknown) => Tier;
            const byName = (cctx['getAgarLeagueTierFromName'] || (() => 'missing')) as (v: unknown) => Tier;
            const id = (t: Tier): unknown => (t && typeof t === 'object' ? t.id : t);
            const res = {
                bad: [0, -1, 39.9, true, undefined, NaN, '7a'].map((v) => id(byLevel(v))),
                edges: [1, 10, 11, 20, 30].map((v) => id(byLevel(v))),
                overlap: id(byLevel(19)), scope: id(byLevel(35)), noRange: id(byLevel(45)),
                bronze: byLevel(5), silver: byLevel(12),
                name: byName('Silver League'), world: byName('World'), country: byName('country')
            };
            check('#227 L1-01/02/03: the config tier resolver rejects 0, -1, 39.9, true, missing and NaN levels, keeps range edges, returns no tier for an overlap, a scope row or a broken range, and keeps a missing spread/topSize null',
                res.bad.every((v) => v === null) && JSON.stringify(res.edges) === JSON.stringify(['bronze', 'bronze', 'silver', null, 'gold']) &&
                res.overlap === null && res.scope === null && res.noRange === null &&
                !!res.bronze && res.bronze.spread === null && res.bronze.topSize === null && !!res.silver && res.silver.spread === 5 && res.silver.topSize === 3 &&
                !!res.name && res.name.levelFrom === 11 && res.world === null && res.country === null, res);
        }

        /* L1-05/06, L2-01..05/09, L4-01/02/04/05/10: the one board projection: server values or unknown, self by account id only */
        {
            const { call } = harness({ agarioUID: 'google$ME1', application: { user: { displayName: 'Dup' } } });
            type Board = { state: string, selfIndex: number, rows: Array<{ rank: unknown, level: unknown, trophies: unknown, country: string, name: string, self: boolean, conflict: boolean, userId: string }> };
            const board = (call('_projectLeagueBoard', [
                { userId: 'ME1', displayName: 'Me', rank: 0, level: 0, trophies: -1, countryCode: 'usa!' },
                { userId: 'u2', displayName: 'Dup', rank: 2, level: 5, trophies: 10, countryCode: 'gr' },
                { userId: 'u2', displayName: 'Dup', rank: 3, level: 5, trophies: 10 },
                { userId: 'u4', rank: 4, trophies: 1 }, null, 'x'
            ]) || { state: 'missing', selfIndex: -2, rows: [] }) as Board;
            const r0 = board.rows[0];
            const html = String(call('_leagueRowsHtml', board) || '');
            const byName = (call('_projectLeagueBoard', [{ userId: 'zz', displayName: 'Dup', rank: 1, trophies: 1 }]) || { selfIndex: -2 }) as Board;
            check('#227 board projection: a 0 rank / level and a -1 trophy count are unknown (not #index, 100 or 0), no US flag is invented, conflicting duplicate ids are not "you", a nameless row is not its id, and a same-name row of another account is not "you"',
                board.state === 'rows' && board.rows.length === 4 && !!r0 && r0.rank === null && r0.level === null && r0.trophies === null && r0.country === '' &&
                r0.self && board.selfIndex === 0 && board.rows[1]!.conflict && board.rows[2]!.conflict && !board.rows[1]!.self &&
                html.indexOf('flag-icon-us') === -1 && html.indexOf('>u4<') === -1 && html.indexOf('game2.player') !== -1 && html.indexOf('lmx.ui.nameYou(Me)') !== -1 &&
                byName.selfIndex === -1, { board, html: html.slice(0, 400), byName: byName.selfIndex });
        }

        /* L1-04/07, L4-03/06/11, L1-09: the current-week renderer: weekly tier, scoped self, trophies, no legacy rows */
        {
            const { call, mk } = harness({
                agarioUID: 'ME1', RecordPlayers: [{ displayName: 'RecordRow', rank: 1 }],
                application: { user: { level: 101, displayName: 'Me' } },
                getAgarLeagueTierFromLevel: (lv: unknown) => (lv === 101 ? { id: 'kraken', name: 'Kraken League', levelFrom: 101, levelTo: 200 } : null)
            });
            const area = mk('lm-leagues-content-area');
            call('renderLeaguesContent', 3, { leagueEntries: [{ displayName: 'LegacyRow', rank: 1 }] });
            const legacy = area.innerHTML;
            call('renderLeaguesContent', 3, { leagueRequestType: 1, userPosition: 7, userScore: 98765, league: [], world: [{ userId: 'u9', displayName: 'W', rank: 1, trophies: 3 }] });
            const typed = area.innerHTML;
            call('renderLeaguesContent', 1, { leagueRequestType: 1, league: [{ userId: 'u9', displayName: 'W', rank: 1, trophies: 3 }], world: [] });
            const mine = area.innerHTML;
            check('#227 Leagues window: legacy flat rows are not shown as a board, the account level does not title the weekly league, no unscoped position footer (says the player is not in the rows) and the column is Trophies',
                legacy.indexOf('LegacyRow') === -1 && legacy.indexOf('RecordRow') === -1 && typed.indexOf('RecordRow') === -1 &&
                mine.indexOf('Kraken') === -1 && mine.indexOf('lm-lg-banner-title">lmx.ui.myLeague<') !== -1 && typed.indexOf('98765') === -1 && typed.indexOf('#7') === -1 &&
                typed.indexOf('lmx.ui.lbSelfNotListed') !== -1 && typed.indexOf('lmx.ui.trophies') !== -1 && typed.indexOf('colWeeklyWinnings') === -1,
                { legacy: legacy.replace(/\s+/g, ' ').slice(-300), typed: typed.replace(/\s+/g, ' ').slice(-700), mine: mine.replace(/\s+/g, ' ').slice(0, 300) });
        }

        /* L5-02/03/04, L7-06: one validated prize schedule; last week is not this week's prize input; a cached row of another account is no tier */
        {
            let prizes: unknown = [{ positionFrom: 4, positionTo: 10, price: 50, currency: 'coin', place: '4-10' }];
            let cachedRow: unknown = { userId: 'other', leagueName: 'Gold' };
            const api = { getLeaguesPrizes: (): unknown => prizes, getCachedDataLeague: (): unknown => cachedRow, getUserInfo: (): null => null };
            const { call, mk } = harness({ agarioUID: 'ME1', agarApp: { API: api } });
            type Sched = { status?: string };
            const st = (raw: unknown): string => String(((call('_normalizeLeaguePrizeSchedule', raw) || {}) as Sched).status);
            const statuses = [
                st([{ positionFrom: 1, positionTo: 1, price: null, currency: 'coin' }]), st([{ positionFrom: 1, positionTo: 3, price: 5, currency: 'dna' }, { positionFrom: 3, positionTo: 4, price: 1, currency: 'dna' }]),
                st([{ positionFrom: 1, positionTo: 1, price: 0, currency: 'coin' }]), st([null]), st([]), st(undefined), st(prizes)
            ];
            const podium = String(call('_leaguePrizePodiumHtml', [{ positionFrom: 4, positionTo: 10, price: 50, currency: 'coin', place: '4-10' }]));
            type Res = { ok?: boolean, reason?: string, userTier?: string };
            const self = { userId: 'ME1', displayName: 'Me', rank: 5, trophies: 2, leagueName: 'Silver' };
            const lastWeek = (call('_resolveOfficialLeaguePrizeData', 1, { leagueRequestType: 2, league: [self] }) || {}) as Res;
            const foreign = (call('_resolveOfficialLeaguePrizeData', 1, { leagueRequestType: 1, league: [] }) || {}) as Res;
            cachedRow = { userId: 'google$ME1', leagueName: 'Gold' };
            const own = (call('_resolveOfficialLeaguePrizeData', 1, { leagueRequestType: 1, league: [] }) || {}) as Res;
            const area = mk('lm-leagues-content-area');
            prizes = [null, { positionFrom: 1, positionTo: 1, price: 9, currency: 'coin' }];
            let threw = '';
            try { call('renderLeaguesContent', 1, { leagueRequestType: 1, league: [self] }); } catch (e) { threw = String(e); }
            prizes = [{ positionFrom: 4, positionTo: 10, price: 50, currency: 'coin', place: '4-10' }];
            call('renderLeaguesContent', 1, { leagueRequestType: 1, league: [self] });
            check('#227 prizes: null, overlapping, 0 and non-object rows are not shown; a 4-10 band is not rank 1; last week\'s response and another account\'s cached row give no prize tier; a null prize row does not break the window',
                JSON.stringify(statuses) === JSON.stringify(['invalid', 'invalid', 'unsupported', 'invalid', 'empty', 'unavailable', 'ok']) && podium === '—' &&
                lastWeek.ok === false && lastWeek.reason === 'not-current' && foreign.ok === false && foreign.reason === 'tier-unavailable' &&
                own.ok === true && own.userTier === 'Gold' && !threw && area.innerHTML.indexOf('1. 50') === -1 && area.innerHTML.indexOf('Silver') !== -1,
                { statuses, podium, lastWeek, foreign, own, threw });
        }

        /* L3-01/02/04: every request settles from its real send; a reopen reuses the one in flight; a cache is the account's own */
        {
            const a = harness({});
            const T = a.h.clock;
            const seen: Array<[boolean, number]> = [];
            a.call('_lmSendLeaguesRequest', 1, (s: boolean, at: number) => { seen.push([s, at]); });
            a.h.clock = T + 1000;
            a.call('_lmSendLeaguesRequest', 1, (s: boolean, at: number) => { seen.push([s, at]); });
            a.runTo(T + 20000);
            const dedup = a.h.sends.filter((s) => s[0] === 1).length;

            const b = harness({});
            b.mk('lm-leagues-modal');
            const U = b.h.clock;
            const late: Array<[boolean, number]> = [];
            b.call('_lmSendLeaguesRequest', 2);
            b.h.clock = U + 100;
            b.h.refuse = true;
            b.call('_lmSendLeaguesRequest', 1, (s: boolean, at: number) => { late.push([s, at]); });
            b.runTo(U + 9000);

            const c = harness({ agarioUID: 'ME1' });
            c.mk('lm-leagues-modal'); c.mk('lm-leagues-content-area');
            const status = c.mk('lm-leagues-status');
            c.accept({ leagueRequestType: 1, league: [{ userId: 'ME1', displayName: 'Me', rank: 1, trophies: 5 }], world: [], country: [], friends: [] });
            const V = c.h.clock;
            c.call('_lmSendLeaguesRequest', 2);
            c.h.clock = V + 1000;
            c.ctx['_leaguesRequestState'] = 'idle';
            c.call('_startCurrentLeaguesRequest');
            c.runTo(V + 5100 + 4999);
            const before = c.ctx['_leaguesRequestState'];
            c.runTo(V + 5100 + 5000);
            const after = c.ctx['_leaguesRequestState'];
            const cachedMine = c.call('_hasUsableCurrentLeaguesCache');
            c.ctx['agarioUID'] = 'OTHER';
            const cachedOther = c.call('_hasUsableCurrentLeaguesCache');
            check('#227 L3-01/02/04/06: a reopen within the answer time reuses the request in flight (one send), a queued send that is refused settles then, a cached refresh times out 5 s after its real send with a visible notice, and the cache is not another account\'s',
                dedup === 1 && JSON.stringify(seen) === JSON.stringify([[true, T], [true, T]]) &&
                JSON.stringify(late) === JSON.stringify([[false, U + 5100]]) &&
                before === 'loading' && after === 'timeout' && status.innerHTML.indexOf('lmx.ui.lbRefreshFailed') !== -1 && cachedMine === true && cachedOther === false,
                { sends: a.h.sends, seen, late, before, after, status: status.innerHTML, cachedMine, cachedOther });
        }

        /* L7-04, L6-06, L3-10: an account reset closes all four league windows and drops the old session's reserved slot */
        {
            const d = harness({});
            const ids = ['lm-leagues-modal', 'lm-lastweek-modal', 'lm-prizes-modal', 'lm-leaguesinfo-modal'];
            const wins = ids.map((id) => d.mk(id));
            const W = d.h.clock;
            d.call('_lmSendLeaguesRequest', 1);
            d.h.clock = W + 100;
            d.call('_lmSendLeaguesRequest', 2);
            const reserved = d.ctx['_lmLastLeaguesRequestAt'];
            d.fire('accountDomainRuntimeReset', {});
            const afterReset = d.ctx['_lmLastLeaguesRequestAt'];
            d.runTo(W + 20000);
            check('#227 L7-04/L3-10: an account reset closes Leagues, Last week, More Prizes and Information, cancels the queued request and keeps only the real last send as the cooldown',
                wins.every((w) => w.removed) && reserved === W + 5100 && afterReset === W && d.h.sends.length === 1,
                { removed: wins.map((w) => w.id + ':' + w.removed), reserved, afterReset, sends: d.h.sends });
        }

        /* #253 A2-V01: the Leagues window closed and opened again 5 times while its current-week request waits out
         * the cooldown: one queued send, every waiter settled once with its send time, only the newest window
         * reacts (one answer timer, its answer shown), nothing left behind; an account reset during the wait
         * sends nothing and leaves no timer */
        {
            type Sent = (s: boolean, at: number) => void;
            const wrap = (hx: ReturnType<typeof harness>) => {
                const real = hx.ctx['_lmSendLeaguesRequest'] as (t: number, f?: Sent) => number;
                const w = { added: 0, settled: 0, at: [] as number[] };
                hx.ctx['_lmSendLeaguesRequest'] = (t: number, f?: Sent) => { w.added++; return real(t, (s, at) => { w.settled++; w.at.push(at); if (f) f(s, at); }); };
                return w;
            };
            const reopen = (hx: ReturnType<typeof harness>, n: number, from: number) => {
                for (let i = 0; i < n; i++) {
                    hx.h.clock = from + i * 200;
                    hx.ctx['_leaguesModalToken'] = (Number(hx.ctx['_leaguesModalToken']) || 0) + 1;
                    hx.ctx['_leaguesRequestState'] = 'idle';
                    hx.call('_startCurrentLeaguesRequest');
                }
            };
            const q = harness({ agarioUID: 'ME1' });
            q.mk('lm-leagues-modal'); q.mk('lm-leagues-content-area'); q.mk('lm-leagues-status');
            const Q = q.h.clock;
            q.call('_lmSendLeaguesRequest', 2);
            const qw = wrap(q);
            reopen(q, 5, Q + 100);
            const queuedTimers = q.counts().timers;
            q.runTo(Q + 5100);
            const sends1 = q.h.sends.filter((s) => s[0] === 1).length, timersAfterSend = q.counts().timers, stateAfterSend = q.ctx['_leaguesRequestState'];
            q.h.clock = Q + 5300;
            q.accept({ leagueRequestType: 1, league: [{ userId: 'ME1', displayName: 'Me', rank: 1, trophies: 5 }], world: [], country: [], friends: [] });
            q.runTo(Q + 30000);
            const qEnd = { state: q.ctx['_leaguesRequestState'], timers: q.counts().timers, sends: q.h.sends.length };

            const r = harness({ agarioUID: 'ME1' });
            r.mk('lm-leagues-modal'); r.mk('lm-leagues-content-area'); r.mk('lm-leagues-status');
            const R = r.h.clock;
            r.call('_lmSendLeaguesRequest', 2);
            const rw = wrap(r);
            reopen(r, 3, R + 100);
            r.h.clock = R + 1000;
            r.fire('accountDomainRuntimeReset', {});
            r.runTo(R + 30000);
            const rEnd = { sends: r.h.sends.length, timers: r.counts().timers, state: r.ctx['_leaguesRequestState'], settled: rw.settled };
            check('#253 A2-V01: 5 reopens while the current week waits: 1 queued send, 5 waiters each settled once at the send time, one answer timer (the newest window), the answer shown, no timer left; an account reset during the wait sends nothing and leaves no timer',
                queuedTimers === 1 && sends1 === 1 && qw.added === 5 && qw.settled === 5 && qw.at.every((t) => t === Q + 5100) &&
                timersAfterSend === 1 && stateAfterSend === 'loading' && qEnd.state === 'success' && qEnd.timers === 0 && qEnd.sends === 2 &&
                rw.added === 3 && rEnd.sends === 1 && rEnd.timers === 0 && rEnd.state === 'idle',
                { queuedTimers, sends1, qw, timersAfterSend, stateAfterSend, qEnd, rw, rEnd });
        }

        /* L7-01: a league file loaded before its owners is not marked loaded (a later load registers it) */
        {
            const e = harness({}, true);
            delete e.LMx.theme; delete e.LMx.ui;
            const errs: string[] = [];
            for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) {
                try { vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), e.ctx, { filename: f + '.js' }); } catch (err) { errs.push(f); }
            }
            e.LMx.theme = theme; e.LMx.ui = realWindowRoute(e.ctx);
            for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), e.ctx, { filename: f + '.js' });
            const lgs = e.LMx.leagues || {};
            check('#227 L7-01: leagues-core/views/modal loaded before modal-chrome.js throw and register on the next load (not marked loaded empty)',
                errs.length === 3 && typeof lgs['_projectLeagueBoard'] === 'function' && typeof lgs['showMorePrizesModal'] === 'function' && typeof lgs['showLeaguesModal'] === 'function', { errs, keys: Object.keys(lgs).length });
        }

        /* L1-08: a reply with no positive reset time keeps the known deadline */
        {
            const prJs = rd('LMexpress/engine/core/rooms/private-rooms.js');
            const start = prJs.indexOf('window._lmNoteLeaguesReset =');
            const src = start >= 0 ? prJs.slice(start, prJs.indexOf('\n};', start) + 3) : '';
            class FixedDate extends Date { static override now() { return 5000; } }
            const pctx: Record<string, unknown> = { Number, isFinite, Date: FixedDate, _lmLeaguesResetAt: 99999 };
            pctx['window'] = pctx;
            vm.createContext(pctx);
            vm.runInContext(src, pctx, { filename: 'private-rooms.js#_lmNoteLeaguesReset' });
            const note = (pctx['_lmNoteLeaguesReset'] || (() => { })) as (i: unknown) => void;
            note({ secondsUntilReset: 0 }); const z = pctx['_lmLeaguesResetAt'];
            note({}); const m = pctx['_lmLeaguesResetAt'];
            note({ secondsUntilReset: 60 }); const p = pctx['_lmLeaguesResetAt'];
            check('#227 L1-08: a leagues reply without a positive secondsUntilReset keeps the reset deadline (it was cleared)', !!src && z === 99999 && m === 99999 && p === 65000, { z, m, p });
        }

        /* L2-06: the account reset clears the picture / country aliases the Leagues window reads */
        {
            const auth = rd('LMexpress/engine/core/agar-config/agar-auth.js');
            const list = auth.slice(auth.indexOf("'countryCode',"), auth.indexOf("'leagueName'"));
            check('#227 L2-06: the account reset clears user.picture and user.country with avatarUrl / countryCode', /'picture'/.test(list) && /'country'/.test(list));
        }

        /* #227 owner decision 2026-12-13: an unrequested typed 131 reply is taken only whole and of this account and
         * week, as a refresh that settles no request; a wrong account, week or malformed reply is dropped and counted */
        {
            const paAst2 = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-account.js'), 'proto-account.js');
            const events: Array<Record<string, unknown>> = [];
            let pending = 0, notices = 0;
            class FixedDate2 extends Date { static override now() { return 1000000; } }
            const w: Record<string, unknown> = {
                console: { log() { }, warn() { }, debug() { } }, Number, isFinite, Math, Array, Object, String, Date: FixedDate2,
                agarioUID: 'google$ACCOUNT0001', _lmLeaguesResetAt: 1000000 + 3600000,
                _lmNormalizeOfficialUID: (v: unknown) => (typeof v === 'string' ? v.replace(/^(google|facebook)\$/i, '') : ''),
                _lmTakePendingLeagueRequest: (t?: number) => (t && t === pending ? t : 0),
                _lmNoteLeaguesReset() { }, lmIdentitySet() { }
            };
            w['window'] = w;
            const pctx2 = vm.createContext(w);
            let faultSrc = '';
            try { faultSrc = paAst2.symbol('_lmLeaguesReplyFault'); } catch (e) { faultSrc = ''; }
            try { faultSrc += (faultSrc ? ',' : '') + paAst2.symbol('_lmLeagueOlderAnswer'); } catch (e) { /* sources before #227 R03 */ }
            faultSrc += (faultSrc ? ',' : '') + paAst2.symbol('_lmCommitLeaguesSnapshot');
            const host = vm.runInContext('({' + (faultSrc ? faultSrc + ',' : '') + paAst2.symbol('_lmProtoLeaguesInfo') + '})', pctx2) as Record<string, unknown>;
            Object.assign(host, { accessTokenSent: true, user: { userId: 'google$ACCOUNT0001' },
                _lmUiDocEvent: (_n: string, d: Record<string, unknown>) => { events.push(d); }, _lmUiNotice: () => { notices++; } });
            const info = host['_lmProtoLeaguesInfo'] as (r: unknown) => void;
            const reply = (over: Record<string, unknown>) => ({ leagueRequestType: 1, userLeaguesInfo: { secondsUntilReset: 3600 },
                league: [{ userId: 'ACCOUNT0001', displayName: 'Me', rank: 3, trophies: 0 }], country: [], world: [], friends: [], ...over });
            const run = (r: unknown): Record<string, unknown> | null => { const n = events.length; info.call(host, r); return events.length > n ? events[events.length - 1]! : null; };
            const ok = run(reply({}));
            const wrongWeek = run(reply({ userLeaguesInfo: { secondsUntilReset: 3600 + 86400 } }));
            host['user'] = { userId: 'google$OTHERACCT99' };
            const wrongAccount = run(reply({}));
            host['user'] = { userId: 'google$ACCOUNT0001' };
            const malformed = run(reply({ world: [{ userId: 'x', rank: -1 }] }));
            const nullRow = run(reply({ friends: [null] }));
            pending = 1;
            const requested = run(reply({ userLeaguesInfo: { secondsUntilReset: 99 } }));
            pending = 0;
            /* the Leagues window: an unrequested refresh updates the snapshot, the request in flight still waits */
            const u = harness({ agarioUID: 'ME1' });
            u.mk('lm-leagues-modal'); u.mk('lm-leagues-content-area'); u.mk('lm-leagues-status');
            u.ctx['_leaguesRequestState'] = 'idle';
            u.call('_startCurrentLeaguesRequest');
            u.accept({ leagueRequestType: 1, unrequested: true, league: [{ userId: 'ME1', displayName: 'Me', rank: 1, trophies: 5 }], world: [], country: [], friends: [] });
            const stateAfterRefresh = u.ctx['_leaguesRequestState'];
            const cachedAfterRefresh = u.call('_hasUsableCurrentLeaguesCache');
            u.runTo(u.h.clock + 5000);
            const stateAtDeadline = u.ctx['_leaguesRequestState'];
            /* #227 R08: the refresh's rows were received while the request waited: shown as received, not as a failure */
            check('#227 unrequested 131 reply: taken whole for this account and week as a refresh (no request settles, no toast); a wrong account, a wrong week or a malformed row is dropped and counted',
                !!ok && ok['unrequested'] === true && !wrongWeek && !wrongAccount && !malformed && !nullRow && !!requested && requested['unrequested'] !== true &&
                w['_lmLeaguesUnrequestedDropped'] === 4 && notices === 0 &&
                stateAfterRefresh === 'loading' && cachedAfterRefresh === true && stateAtDeadline === 'received',
                { ok: !!ok, wrongWeek: !!wrongWeek, wrongAccount: !!wrongAccount, malformed: !!malformed, nullRow: !!nullRow, requested: !!requested,
                    dropped: w['_lmLeaguesUnrequestedDropped'], notices, stateAfterRefresh, cachedAfterRefresh, stateAtDeadline });
        }

        /* R03 (review 7672198843): the real native pending list (native-proto.js) and the real 131 / 22 handlers
         * (proto-account.js): a Retry after the window's 5 s deadline leaves an older and a newer request of a week
         * pending; the reply that takes the older is only an unrequested refresh (checked whole; a wrong week is
         * dropped) and a 22 that takes it is marked olderRequest; the next reply answers the newer; an entry past
         * 30 s is gone (unrequested path); an untyped reply with one request pending still answers it */
        {
            const npJs = rd('LMexpress/engine/core/world/native-proto.js');
            const npStart = npJs.indexOf('window._lmPendingLeagueRequests = [];');
            /* to the end of _lmLeaguePendingUntil (#227 R08), after _lmTakePendingLeagueRequest */
            const npEnd = npJs.indexOf('\n};', Math.max(npStart, npJs.indexOf('window._lmLeaguePendingUntil')));
            const npSrc = npStart >= 0 && npEnd > npStart ? npJs.slice(npStart, npEnd + 3) : '';
            const paAst3 = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-account.js'), 'proto-account.js');
            const clk = { now: 2000000 };
            class ClockDate extends Date { static override now() { return clk.now; } }
            const events: Array<[string, Record<string, unknown>]> = [];
            const w: Record<string, unknown> = {
                console: { log() { }, warn() { }, debug() { } }, Number, isFinite, Math, Array, Object, String, Date: ClockDate,
                agarioUID: 'google$ACCOUNT0001', _lmLeaguesResetAt: 2000000 + 3600000,
                _lmNormalizeOfficialUID: (v: unknown) => (typeof v === 'string' ? v.replace(/^(google|facebook)\$/i, '') : ''),
                _lmNoteLeaguesReset() { }, lmIdentitySet() { },
                legendmod: { _lmAccountResponseContext: () => () => true }
            };
            w['window'] = w;
            const nctx = vm.createContext(w);
            if (npSrc) vm.runInContext(npSrc, nctx, { filename: 'native-proto.js#pending' });
            let older = '';
            try { older = paAst3.symbol('_lmLeagueOlderAnswer'); } catch (e) { older = ''; }
            const host = vm.runInContext('({' + paAst3.symbol('_lmLeaguesReplyFault') + ',' + (older ? older + ',' : '') + paAst3.symbol('_lmCommitLeaguesSnapshot') + ',' + paAst3.symbol('_lmProtoLeaguesInfo') + ',' +
                paAst3.symbol('_lmProtoNoProperResponse') + '})', nctx) as Record<string, unknown>;
            Object.assign(host, { accessTokenSent: true, user: { userId: 'google$ACCOUNT0001' },
                _lmUiDocEvent: (n: string, d: Record<string, unknown>) => { events.push([n, d]); }, _lmUiNotice() { } });
            const queue = (t: number) => (w['_lmTakePendingLeagueRequest'] as (a: number, b: number) => number)(0, t);
            const pend = (): number => ((w['_lmPendingLeagueRequests'] as unknown[]) || []).length;
            const reply = (over: Record<string, unknown>) => ({ leagueRequestType: 1, userLeaguesInfo: { secondsUntilReset: 3600 },
                league: [{ userId: 'ACCOUNT0001', displayName: 'Me', rank: 3, trophies: 0 }], country: [], world: [], friends: [], ...over });
            const run = (fn: string, arg: unknown): Record<string, unknown> | null => {
                const n = events.length; (host[fn] as (a: unknown) => void).call(host, arg); return events.length > n ? events[events.length - 1]![1] : null;
            };
            const info = (r: unknown) => run('_lmProtoLeaguesInfo', r);
            /* older A at t, Retry B at t+5100; A's late answer, then B's */
            queue(1); clk.now += 5100; queue(1);
            const lateOld = info(reply({}));
            const pendingAfterOld = pend();
            const newer = info(reply({}));
            /* the same with a wrong week: the older answer is dropped, the newer still answers */
            queue(1); clk.now += 5100; queue(1);
            const dropped0 = Number(w['_lmLeaguesUnrequestedDropped'] || 0);
            const wrongWeek = info(reply({ userLeaguesInfo: { secondsUntilReset: 3600 + 86400 } }));
            const droppedWrongWeek = Number(w['_lmLeaguesUnrequestedDropped'] || 0) - dropped0;
            const newer2 = info(reply({}));
            /* a generic error (22): the older request's, then the newer's */
            queue(2); clk.now += 5100; queue(2);
            const npr1 = run('_lmProtoNoProperResponse', { __for: 1 });
            const npr2 = run('_lmProtoNoProperResponse', { __for: 1 });
            /* past the native 30 s lifetime: no request pending, the unrequested check decides */
            queue(1); clk.now += 30001;
            const expired = info(reply({}));
            /* untyped compatibility: one pending, then two pending */
            queue(2);
            const untyped = info(reply({ leagueRequestType: 0 }));
            queue(1); clk.now += 5100; queue(1);
            const untypedOld = info(reply({ leagueRequestType: 0 }));
            const untypedNew = info(reply({ leagueRequestType: 0 }));
            /* the window: an older answer's 22 and an unrequested refresh do not settle the newer request */
            const u = harness({ agarioUID: 'ME1' });
            u.mk('lm-leagues-modal'); u.mk('lm-leagues-content-area'); u.mk('lm-leagues-status');
            u.ctx['_leaguesRequestState'] = 'idle';
            u.call('_startCurrentLeaguesRequest');
            u.fire('noProperResponse', { leagueRequestType: 1, olderRequest: true });
            const stateAfterOld22 = u.ctx['_leaguesRequestState'];
            u.accept({ leagueRequestType: 1, unrequested: true, league: [{ userId: 'ME1', displayName: 'Me', rank: 1, trophies: 5 }], world: [], country: [], friends: [] });
            const stateAfterOldReply = u.ctx['_leaguesRequestState'];
            u.fire('noProperResponse', { leagueRequestType: 1, olderRequest: false });
            const stateAfterOwn22 = u.ctx['_leaguesRequestState'];
            const res = {
                lateOld: lateOld && lateOld['unrequested'], pendingAfterOld, newer: newer && newer['unrequested'], wrongWeek: !!wrongWeek, droppedWrongWeek,
                newer2: newer2 && newer2['unrequested'], npr1: npr1 && [npr1['leagueRequestType'], npr1['olderRequest']], npr2: npr2 && [npr2['leagueRequestType'], npr2['olderRequest']],
                expired: expired && expired['unrequested'], untyped: untyped && [untyped['leagueRequestType'], untyped['unrequested']],
                untypedOld: untypedOld && [untypedOld['leagueRequestType'], untypedOld['unrequested']], untypedNew: untypedNew && [untypedNew['leagueRequestType'], untypedNew['unrequested']],
                stateAfterOld22, stateAfterOldReply, stateAfterOwn22, left: pend()
            };
            check('#227 R03: a reply or 22 that answers an older request of a week while a newer one waits is only a checked refresh (wrong week dropped) and settles nothing; the next answers the newer; a 30 s old entry is gone; untyped replies keep their answer',
                !!npSrc && !!older && res.lateOld === true && res.pendingAfterOld === 1 && res.newer === undefined && !res.wrongWeek && res.droppedWrongWeek === 1 &&
                res.newer2 === undefined && JSON.stringify(res.npr1) === '[2,true]' && JSON.stringify(res.npr2) === '[2,false]' && res.expired === true &&
                JSON.stringify(res.untyped) === '[2,null]' && JSON.stringify(res.untypedOld) === '[1,true]' && JSON.stringify(res.untypedNew) === '[1,null]' &&
                res.stateAfterOld22 === 'loading' && res.stateAfterOldReply === 'loading' && res.stateAfterOwn22 === 'failure' && res.left === 0, res);
        }

        /* R01: a cached Last week window keeps its rows and says a refused, timed-out or 22-answered refresh with Retry;
         * a successful retry clears the line; with no cache a refusal replaces the waiting note (Retry). R05: every
         * window opened is released through its close owner (an account reset closes them all) */
        {
            const lw = (name: string) => ({ leagueRequestType: 2, league: [{ userId: 'u7', displayName: name, rank: 2, trophies: 9 }], world: [], country: [], friends: [] });
            const r = harness({ agarioUID: 'ME1', _lmLeaguesResetAt: 1000000 + 3600000 });
            r.accept(lw('Prev'));
            const T0 = r.h.clock;
            r.h.refuse = true;
            r.call('showLastWeekResultsModal', 1);
            const refused = { rows: r.html('lm-lastweek-content'), line: r.html('lm-lastweek-status') };
            r.h.refuse = false;
            r.runTo(T0 + 6000);
            r.call('showLastWeekResultsModal', 1);
            r.runTo(T0 + 6000 + 5000);
            const timedOut = { rows: r.html('lm-lastweek-content'), line: r.html('lm-lastweek-status') };
            r.call('showLastWeekResultsModal', 1);
            r.runTo(r.h.clock + 200);
            r.fire('noProperResponse', { leagueRequestType: 2 });
            const by22 = { rows: r.html('lm-lastweek-content'), line: r.html('lm-lastweek-status') };
            r.runTo(r.h.clock + 5100);
            r.call('showLastWeekResultsModal', 1);
            const reopened = r.html('lm-lastweek-status');
            r.runTo(r.h.clock + 1000);
            r.accept(lw('Fresh'));
            const retried = { rows: r.html('lm-lastweek-content'), line: r.html('lm-lastweek-status'), state: r.ctx['_lastWeekRequestState'] };
            const opened = r.h.traps;
            r.fire('accountDomainRuntimeReset', {});
            const released = r.h.released;
            const n = harness({ agarioUID: 'ME1' });
            n.h.refuse = true;
            n.call('showLastWeekResultsModal', 1);
            const uncached = { rows: n.html('lm-lastweek-content'), line: n.html('lm-lastweek-status') };
            /* the account reset (agar-auth.js) closes the league windows through that owner before its generic removal */
            const authJs = rd('LMexpress/engine/core/agar-config/agar-auth.js');
            const resetStart = authJs.indexOf('window._clearAccountDomainRuntime = function');
            const closeAt = authJs.indexOf('closeLeaguesModal()', resetStart), removeAt = authJs.indexOf("'lm-leagues-modal',", resetStart);
            const ownerFirst = resetStart >= 0 && closeAt > resetStart && closeAt < removeAt;
            const failedLine = (s: { rows: string, line: string }) => s.rows.indexOf('Prev') !== -1 && s.line.indexOf('lmx.ui.lbRefreshFailed') !== -1 && s.line.indexOf('>retry<') !== -1;
            check('#227 R01: a cached Last week refresh that is refused, times out or gets a 22 keeps its rows with a failed status and Retry; a retry that is answered clears it; uncached failure shows Retry; R05: every league window opened releases its focus trap on an account reset',
                failedLine(refused) && failedLine(timedOut) && failedLine(by22) && reopened.indexOf('lmx.ui.lbUpdating') !== -1 &&
                retried.rows.indexOf('Fresh') !== -1 && retried.line === '' && retried.state === 'success' &&
                uncached.rows.indexOf('lmx.ui.lastWeekRequestFailed') !== -1 && uncached.rows.indexOf('>retry<') !== -1 && uncached.line === '' &&
                opened === 4 && released === opened && !r.html('lm-lastweek-content') && ownerFirst,
                { refused, timedOut, by22, reopened, retried, uncached, opened, released, ownerFirst, sends: r.h.sends });
        }

        /* R04: both weeks cached, the Leagues and Last week windows open across the reset: the reset tick marks the Last
         * week results (stale, Retry) and sends no last-week request by itself */
        {
            const RESET = 1000000 + 60000;
            const s = harness({ agarioUID: 'ME1', _lmLeaguesResetAt: RESET });
            const rows = [{ userId: 'u7', displayName: 'Prev', rank: 2, trophies: 9 }];
            s.accept({ leagueRequestType: 1, league: rows, world: [], country: [], friends: [] });
            s.accept({ leagueRequestType: 2, league: rows, world: [], country: [], friends: [] });
            s.call('showLeaguesModal');
            s.call('showLastWeekResultsModal', 1);
            s.runTo(s.h.clock + 5100);
            s.accept({ leagueRequestType: 2, league: rows, world: [], country: [], friends: [] });
            s.tick();
            const before = s.html('lm-lastweek-status');
            const lastWeekSends = () => s.h.sends.filter((x) => x[0] === 2).length;
            const sendsBefore = lastWeekSends();
            s.runTo(RESET + 1000);
            s.tick();
            const after = s.html('lm-lastweek-status');
            s.runTo(RESET + 8000);
            s.tick(); s.tick();
            const later = s.html('lm-lastweek-status');
            check('#227 R04: an open Last week window crossing the weekly reset is marked stale with Retry by the reset tick, and no last-week request is sent by itself',
                before === '' && after.indexOf('lmx.ui.lbStaleReset') !== -1 && after.indexOf('>retry<') !== -1 && later === after && lastWeekSends() === sendsBefore &&
                s.html('lm-lastweek-content').indexOf('Prev') !== -1, { before, after, later, sends: s.h.sends });
        }

        /* #259 LL-03: the fifth tab, Legend. Its script loads only when the tab opens, in its own area; a failed load
         * stays there; an official reply meanwhile updates only the official area; going back to an official tab
         * shows the cached board and sends nothing; a load that ends after the window closed opens nothing */
        {
            type Then = { then(ok: () => void, bad: (e: unknown) => void): void };
            let loads = 0, mode = 'fail', opened = 0, closed = 0;
            const late: Array<() => void> = [];
            const loader = { load: (): Then => { loads++; return { then: (ok, bad) => { if (mode === 'fail') bad(new Error('offline')); else late.push(ok); } }; } };
            const s = harness({ agarioUID: 'ME1', _lmLoader: loader });
            const rows = [{ userId: 'u7', displayName: 'Prev', rank: 2, trophies: 9 }];
            s.accept({ leagueRequestType: 1, league: rows, world: [], country: [], friends: [] });
            s.call('showLeaguesModal');
            s.runTo(s.h.clock + 5100);
            const loadsBefore = loads, sends = s.h.sends.length, official = s.els['lm-leagues-content-area'] as unknown as { hidden?: boolean };
            const tabHtml = s.html('lm-leagues-modal');
            s.call('showLegendTab');
            const legend = s.els['lm-legend-area'] as unknown as { hidden?: boolean; innerHTML: string };
            const failedHtml = s.html('lm-legend-area'), hiddenWhileLegend = official.hidden === true && legend.hidden === false;
            s.accept({ leagueRequestType: 1, league: [{ userId: 'u8', displayName: 'Newer', rank: 1, trophies: 30 }], world: [], country: [], friends: [] });
            const both = { official: s.html('lm-leagues-content-area').indexOf('Newer') !== -1, legend: s.html('lm-legend-area') === failedHtml };
            s.call('switchLeagueTab', 3);
            const back = { legendHidden: legend.hidden === true, officialShown: official.hidden === false };
            mode = 'late';
            s.call('showLegendTab');
            s.ctx['LMLegendLegacy'] = { open: () => { opened++; }, close: () => { closed++; } };
            s.call('closeLeaguesModal');
            late.forEach((f) => f());
            check('#259 LL-03 the Legend tab (fifth button) loads its script only when opened, into its own area: a failed load is shown there with Retry, the official area and its request state stay; an official reply meanwhile updates only the official area; an official tab again shows the cached board with no request; a load finishing after the window closed opens nothing',
                loadsBefore === 0 && tabHtml.indexOf('id="lm-tab-5"') !== -1 && tabHtml.indexOf('legacy.tab') !== -1 && loads === 2 &&
                failedHtml.indexOf('legacy.loadFailed') !== -1 && failedHtml.indexOf('lm-legend-retry') !== -1 && hiddenWhileLegend &&
                both.official && both.legend && back.legendHidden && back.officialShown && s.h.sends.length === sends && opened === 0 && closed >= 1,
                { loadsBefore, loads, failedHtml, both, back, sends: s.h.sends, opened, closed });
        }

        /* #259 LL-R32: the privacy page's data link (play.html#legend-export) keeps its hash when Legend Legacy cannot
         * load and says so; once loaded, the request is handed over and the address loses the hash */
        {
            type Then = { then(ok: () => void, bad: (e: unknown) => void): void };
            const run = (loads: boolean) => {
                const out = { replaced: 0, toasts: [] as string[], links: [] as string[] };
                const extra: Record<string, unknown> = {
                    location: { hostname: 'www.legendmod.ml', hash: '#legend-export', pathname: '/play.html', search: '' },
                    history: { replaceState: () => { out.replaced++; } },
                    toastr: { error: (m: string) => { out.toasts.push(m); } }
                };
                const ctxRef: { c: Record<string, unknown> | null } = { c: null };
                extra['_lmLoader'] = { load: (): Then => ({ then: (ok, bad) => { if (!loads) { bad(new Error('offline')); return; } if (ctxRef.c) ctxRef.c['LMLegendLegacy'] = { dataLink: (k: string) => { out.links.push(k); } }; ok(); } }) };
                const s = harness(extra, true);
                ctxRef.c = s.ctx;
                for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), s.ctx, { filename: f + '.js' });
                return out;
            };
            const fail = run(false), ok = run(true);
            check('#259 LL-R32 a privacy data link whose Legend script cannot load says so and keeps the hash (a reload tries again); a loaded one is handed over once and the hash is removed',
                fail.replaced === 0 && fail.toasts.length === 1 && fail.toasts[0]!.indexOf('legacy.failed') === 0 && fail.links.length === 0 &&
                ok.replaced === 1 && ok.toasts.length === 0 && JSON.stringify(ok.links) === '["export"]', { fail, ok });
        }

        /* R02: conflicting rows of one id (the player's or another's) are drawn without a medal and as unverified, and the
         * list says it may be incomplete; an exact copy, a tie and one nickname on two ids are ordinary rows; unreadable
         * rows mixed with valid ones mark the board partial in this week and last week */
        {
            const g = harness({ agarioUID: 'ME1' });
            type PB = { state: string, partial: boolean, selfIndex: number, rows: Array<{ conflict: boolean }> };
            const proj = (rows: unknown): PB => (g.call('_projectLeagueBoard', rows) || { state: 'missing', partial: false, selfIndex: -2, rows: [] }) as PB;
            const conflictSelf = proj([{ userId: 'ME1', displayName: 'Me', rank: 1, trophies: 100 }, { userId: 'ME1', displayName: 'Me', rank: 8, trophies: 20 }]);
            const conflictOther = proj([{ userId: 'u3', displayName: 'X', rank: 1, trophies: 50 }, { userId: 'u3', displayName: 'X', rank: 3, trophies: 40 }]);
            const clean = proj([{ userId: 'u4', displayName: 'Twin', rank: 4, trophies: 7 }, { userId: 'u4', displayName: 'Twin', rank: 4, trophies: 7 },
                { userId: 'u5', displayName: 'Twin', rank: 4, trophies: 7 }, { userId: 'ME1', displayName: 'Me', rank: 1, trophies: 9 }]);
            const mixed = proj([{ userId: 'u6', displayName: 'Ok', rank: 1, trophies: 3 }, null, { rank: 2, trophies: 1 }]);
            const rowsHtml = (b: PB) => String(g.call('_leagueRowsHtml', b) || '');
            const hs = rowsHtml(conflictSelf), ho = rowsHtml(conflictOther), hc = rowsHtml(clean);
            g.mk('lm-leagues-content-area');
            g.call('renderLeaguesContent', 1, { leagueRequestType: 1, league: [{ userId: 'u6', displayName: 'Ok', rank: 1, trophies: 3 }, null], world: [] });
            const curHtml = g.html('lm-leagues-content-area');
            g.mk('lm-lastweek-content'); g.mk('lm-lastweek-status');
            g.call('_renderLastWeekContent', { leagueRequestType: 2, league: [{ userId: 'u6', displayName: 'Ok', rank: 1, trophies: 3 }, { rank: 2 }], world: [] });
            const lastHtml = g.html('lm-lastweek-content');
            const unverified = (h: string) => h.indexOf('lm-rank-badge') === -1 && (h.match(/lm-lg-conflict/g) || []).length === 2 &&
                h.indexOf('lmx.ui.lbRowConflict') !== -1 && h.indexOf('lmx.ui.lbPartialRows') !== -1 && h.indexOf('lmx.ui.nameYou') === -1;
            check('#227 R02: two contradicting rows of one id (self or another) show no medal, are marked unverified and the list says it may be incomplete; an exact copy, a tie and a shared nickname stay ordinary; mixed valid/unreadable rows are partial in both weeks',
                conflictSelf.partial && conflictSelf.selfIndex === -1 && unverified(hs) && conflictOther.partial && unverified(ho) &&
                !clean.partial && clean.rows.length === 3 && clean.selfIndex === 2 && hc.indexOf('lm-lg-conflict') === -1 && hc.indexOf('lmx.ui.lbPartialRows') === -1 &&
                (hc.match(/#4</g) || []).length === 2 && hc.indexOf('lmx.ui.nameYou(Me)') !== -1 &&
                mixed.state === 'rows' && mixed.partial && mixed.rows.length === 1 && curHtml.indexOf('lmx.ui.lbPartialRows') !== -1 && lastHtml.indexOf('lmx.ui.lbPartialRows') !== -1,
                { conflictSelf, hs: hs.slice(0, 500), clean, mixed });
        }

        /* R06: the bundled protobuf with the real schema (proto3, userLeaguesPlayerInfo.trophies uint32): an omitted
         * trophies field and an explicit 0 both decode as 0 (omitted only inherited); proto3 gives the field no
         * presence, so the projection reads both as 0 (accepted, documented in leagues-core.ts), a missing rank 0
         * stays unknown and 5 stays 5 */
        {
            const pbCtx: Record<string, unknown> = { console: { log() { }, warn() { }, error() { } }, Uint8Array, ArrayBuffer, DataView, Array, Object, String, Number, Math, JSON, Error, TypeError, RangeError, Date, Function, Symbol, parseInt };
            pbCtx['window'] = pbCtx; pbCtx['self'] = pbCtx;
            vm.createContext(pbCtx);
            vm.runInContext(rd('LMexpress/vendor/protobuf.min.js'), pbCtx, { filename: 'protobuf.min.js' });
            vm.runInContext(rd('LMexpress/proto.decoder.js'), pbCtx, { filename: 'proto.decoder.js' });
            const root = pbCtx['_lmProtoRoot'] as { lookupType(n: string): { decode(b: Uint8Array): Record<string, unknown> } } | undefined;
            const T = root && root.lookupType('userLeaguesPlayerInfo');
            const head = [0x0a, 3, 0x75, 0x31, 0x32]; /* userId 'u12' */
            const omitted = T ? T.decode(Uint8Array.from([...head, 0x28, 3])) : {};
            const zero = T ? T.decode(Uint8Array.from([...head, 0x28, 3, 0x38, 0])) : {};
            const five = T ? T.decode(Uint8Array.from([...head, 0x38, 5])) : {};
            const p = harness({});
            type PR = { rows: Array<{ rank: unknown, trophies: unknown }> };
            const first = (row: unknown) => ((p.call('_projectLeagueBoard', [row]) || { rows: [] }) as PR).rows[0] || { rank: 'none', trophies: 'none' };
            const own = (o: Record<string, unknown>) => Object.prototype.hasOwnProperty.call(o, 'trophies');
            const res = { omitted: [omitted['trophies'], own(omitted), first(omitted).trophies], zero: [zero['trophies'], own(zero), first(zero).trophies],
                five: [first(five).rank, first(five).trophies] };
            check('#227 R06: with the bundled protobuf an omitted and an explicit 0 trophies both decode as 0 (proto3: no field presence) and project to 0; a missing rank stays unknown',
                !!T && JSON.stringify(res) === JSON.stringify({ omitted: [0, false, 0], zero: [0, true, 0], five: [null, 5] }), res);
        }

        /* R07: account context with synthetic ids: distinct ids, an alias that expired, a login not resolved yet and the
         * same id after a domain change (the reset event) never reuse a snapshot or mark a row as the player's */
        {
            const a = harness({ agarioUID: 'google$A1' });
            a.mk('lm-leagues-content-area');
            const rows = [{ userId: 'A1', displayName: 'A', rank: 1, trophies: 1 }, { userId: 'E9', displayName: 'E', rank: 2, trophies: 1 }];
            const cur = { leagueRequestType: 1, league: rows, world: [], country: [], friends: [] };
            const selfOf = () => ((a.call('_projectLeagueBoard', rows) || { selfIndex: -2 }) as { selfIndex: number }).selfIndex;
            a.accept(cur);
            const mine = [a.call('_hasUsableCurrentLeaguesCache'), selfOf()];
            a.ctx['agarioUID'] = 'google$B2';
            const distinct = [a.call('_hasUsableCurrentLeaguesCache'), selfOf()];
            a.ctx['agarioUID'] = 'google$A1'; a.ctx['expandingLandUID'] = 'E9';
            a.accept(cur);
            const pooled = [a.call('_hasUsableCurrentLeaguesCache'), selfOf()];
            a.ctx['expandingLandUID'] = '';
            const aliasGone = [a.call('_hasUsableCurrentLeaguesCache'), selfOf()];
            a.ctx['agarioUID'] = '';
            const unresolved = [a.call('_hasUsableCurrentLeaguesCache'), selfOf(), a.call('_leagueAccountKey')];
            a.accept(cur);
            const unresolvedAccepted = a.call('_hasUsableCurrentLeaguesCache');
            a.ctx['agarioUID'] = 'google$A1';
            a.accept(cur);
            /* #232 ARCH-06: the snapshots are the aliases; the account reset owner clears them before its event
             * (agar-auth.js _clearAccountDomainRuntime, checked in its source here), as done below */
            const authSrc = rd('LMexpress/engine/core/agar-config/agar-auth.js');
            const rs = authSrc.indexOf('window._clearAccountDomainRuntime = function'), ev = authSrc.indexOf("'accountDomainRuntimeReset'", rs);
            const clearsAliases = rs >= 0 && ['window.currentLeaguesResponse =', 'window.lastWeekLeaguesResponse =', 'lastLeaguesResponse: null']
                .every((s) => { const i = authSrc.indexOf(s, rs); return i > rs && i < ev; });
            a.ctx['currentLeaguesResponse'] = null; a.ctx['lastWeekLeaguesResponse'] = null;
            a.fire('accountDomainRuntimeReset', { previousDomain: 'agario' });
            const domainChanged = [a.call('_hasUsableCurrentLeaguesCache'), a.call('_hasUsableLastWeekCache'), clearsAliases];
            const res = { mine, distinct, pooled, aliasGone, unresolved, unresolvedAccepted, domainChanged };
            check('#227 R07: another id, an expired alias, an unresolved login and the same id after a domain-change reset do not reuse a snapshot; the player is matched by his own ids only',
                JSON.stringify(res) === JSON.stringify({ mine: [true, 0], distinct: [false, -1], pooled: [true, -1], aliasGone: [false, 0], unresolved: [false, -1, ''],
                    unresolvedAccepted: false, domainChanged: [false, false, true] }), res);
        }

        /* #227 R08 (review 7680040556), #232 ARCH-06: the real native pending list (native-proto.js), the real 131 / 22
         * handlers and snapshot commit (proto-account.js) and the real league windows on one fake clock */
        const npJs8 = rd('LMexpress/engine/core/world/native-proto.js');
        const np8Start = npJs8.indexOf('window._lmPendingLeagueRequests = [];');
        const np8End = npJs8.indexOf('\n};', Math.max(np8Start, npJs8.indexOf('window._lmLeaguePendingUntil')));
        const np8Src = np8Start >= 0 && np8End > np8Start ? npJs8.slice(np8Start, np8End + 3) : '';
        const pa8 = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-account.js'), 'proto-account.js');
        const host8Src = '({' + ['_lmLeaguesReplyFault', '_lmLeagueOlderAnswer', '_lmCommitLeaguesSnapshot', '_lmProtoLeaguesInfo', '_lmProtoNoProperResponse']
            .map((n) => pa8.symbol(n)).join(',') + '})';
        const RESET8 = 1000000 + 3600000;
        const env8 = (skipLoad?: boolean) => {
            const idSets: Array<[unknown, unknown]> = [];
            const events: Array<[string, Record<string, unknown>]> = [];
            let self: ReturnType<typeof harness> | null = null;
            const e = harness({
                agarioUID: 'google$ACCOUNT0001', _lmLeaguesResetAt: RESET8, _lmNoteLeaguesReset() { },
                _lmNormalizeOfficialUID: (v: unknown) => (typeof v === 'string' ? v.replace(/^(google|facebook)\$/i, '') : ''),
                legendmod: { _lmAccountResponseContext: () => () => true },
                /* each publication of the identity alias, with the first row's avatar at that moment (normalized?) */
                lmIdentitySet: (v: Record<string, unknown>) => {
                    if (!('lastLeaguesResponse' in v)) return;
                    const lr = v['lastLeaguesResponse'] as { league?: Array<{ avatarUrl?: unknown }> } | null;
                    idSets.push([lr, lr && lr.league && lr.league[0] ? lr.league[0].avatarUrl : undefined]);
                },
                requestLeaguesInfo: (t: number) => {
                    if (!self) return false;
                    self.h.sends.push([t, self.h.clock]);
                    (self.ctx['_lmTakePendingLeagueRequest'] as (a: number, b: number) => number)(0, t);
                    return true;
                }
            }, skipLoad);
            self = e;
            if (np8Src) vm.runInContext(np8Src, e.ctx, { filename: 'native-proto.js#pending' });
            const host = vm.runInContext(host8Src, e.ctx) as Record<string, unknown>;
            Object.assign(host, { accessTokenSent: true, user: { userId: 'google$ACCOUNT0001' }, _lmUiNotice() { },
                _lmUiDocEvent: (n: string, d: Record<string, unknown>) => { events.push([n, d]); e.fire(n, d); } });
            const info = (r: unknown) => (host['_lmProtoLeaguesInfo'] as (a: unknown) => void).call(host, r);
            const npr = () => (host['_lmProtoNoProperResponse'] as (a: unknown) => void).call(host, { __for: 1 });
            const reply = (type: number, name: string) => ({ leagueRequestType: type, userLeaguesInfo: { secondsUntilReset: Math.round((RESET8 - e.h.clock) / 1000) },
                league: [{ userId: 'ACCOUNT0001', displayName: name, rank: 3, trophies: 0, realmInfo: { avatarUrl: 'https://example.test/a.png' } }],
                country: [], world: [], friends: [] });
            const pend = (): number => ((e.ctx['_lmPendingLeagueRequests'] as unknown[]) || []).length;
            const queue = (t: number) => (e.ctx['_lmTakePendingLeagueRequest'] as (a: number, b: number) => number)(0, t);
            return { e, idSets, events, info, npr, reply, pend, queue };
        };
        {
            /* week 1 through the Leagues window (Retry button), week 2 through the Last week window (its Retry reopens it) */
            const run8 = (week: number, answer: string, lateA: boolean) => {
                const v = env8();
                const st = (): string => String(v.e.ctx[week === 2 ? '_lastWeekRequestState' : '_leaguesRequestState']);
                const open = () => { if (week === 2) v.e.call('showLastWeekResultsModal', 1); else v.e.call('showLeaguesModal'); };
                const retry = () => { if (week === 2) v.e.call('showLastWeekResultsModal', 1); else v.e.call('retryCurrentLeaguesRequest'); };
                const sends = (): number => v.e.h.sends.filter((s) => s[0] === week).length;
                const t0 = v.e.h.clock;
                open();
                v.e.runTo(t0 + 5000);
                const first = st();
                /* repeated retries while A (never answered so far) is pending: waited on, nothing sent again */
                const during: string[] = [];
                for (let k = 1; k <= 5; k++) { v.e.runTo(t0 + 5100 * k); retry(); during.push(st() + ':' + sends() + ':' + v.pend()); }
                /* A never answers: past its 30 s a Retry sends B */
                if (!lateA) { v.e.runTo(t0 + 30100); retry(); }
                const sent = sends();
                v.e.runTo(v.e.h.clock + 500);
                const n = v.events.length;
                if (answer === '22') v.npr(); else v.info(v.reply(answer === 'untyped' ? 0 : week, 'Answer'));
                const ev: Record<string, unknown> = v.events.length > n ? v.events[v.events.length - 1]![1] : {};
                return { first, during: [...new Set(during)].join(), sent, final: st(), left: v.pend(), unrequested: ev['unrequested'] === true, older: ev['olderRequest'] === true };
            };
            const res: Record<string, unknown> = {};
            const want: Record<string, unknown> = {};
            for (const week of [1, 2]) {
                for (const answer of ['typed', 'untyped', '22']) {
                    for (const lateA of [false, true]) {
                        const key = week + ':' + answer + ':' + (lateA ? 'A late' : 'A never, B');
                        res[key] = run8(week, answer, lateA);
                        want[key] = { first: 'timeout', during: 'loading:1:1', sent: lateA ? 1 : 2, final: answer === '22' ? 'failure' : 'success', left: 0, unrequested: false, older: false };
                    }
                }
            }
            /* a checked snapshot that came while the request could not be confirmed (A dropped after 30 s, then its late
             * answer: unrequested) is shown as received, not as a failure, in both weeks */
            const recv = (week: number) => {
                const v = env8();
                if (week === 2) v.e.call('showLastWeekResultsModal', 1); else v.e.call('showLeaguesModal');
                const t0 = v.e.h.clock;
                v.e.runTo(t0 + 5000);
                const failed = String(v.e.ctx[week === 2 ? '_lastWeekRequestState' : '_leaguesRequestState']);
                v.e.runTo(t0 + 30500);
                v.info(v.reply(week, 'LateRows'));
                const line = v.e.html(week === 2 ? 'lm-lastweek-status' : 'lm-leagues-status');
                const rows = v.e.html(week === 2 ? 'lm-lastweek-content' : 'lm-leagues-content-area');
                return [failed, String(v.e.ctx[week === 2 ? '_lastWeekRequestState' : '_leaguesRequestState']), line === '' && rows.indexOf('LateRows') !== -1 && rows.indexOf('Failed') === -1];
            };
            res['received'] = [recv(1), recv(2)];
            want['received'] = [['timeout', 'received', true], ['timeout', 'received', true]];
            /* the same at the deadline in the Last week window: a refresh came while it waited */
            const lw = harness({ agarioUID: 'ME1', _lmLeaguesResetAt: RESET8 });
            lw.call('showLastWeekResultsModal', 1);
            lw.runTo(lw.h.clock + 1000);
            lw.accept({ leagueRequestType: 2, unrequested: true, league: [{ userId: 'ME1', displayName: 'Refresh', rank: 2, trophies: 1 }], world: [], country: [], friends: [] });
            const lwLoading = lw.ctx['_lastWeekRequestState'];
            lw.runTo(lw.h.clock + 5000);
            res['lastWeekDeadline'] = [lwLoading, lw.ctx['_lastWeekRequestState'], lw.html('lm-lastweek-status')];
            want['lastWeekDeadline'] = ['loading', 'received', ''];
            check('#227 R08: no second request of a week goes out while one is pending (30 s, no request id): Retries wait on it; A answering late settles it; A never answering, a Retry past 30 s sends B and B\'s typed, untyped or 22 answer settles it (both weeks); a checked snapshot that came unconfirmed shows as received, not as a failure',
                !!np8Src && JSON.stringify(res) === JSON.stringify(want), { res, want });
        }

        /* #232 ARCH-06: one normalized accepted-snapshot commit per week (proto-account.js), before and after the league
         * files load; the aliases are that object; the window publishes nothing again; weeks and accounts apart */
        {
            const v = env8(true);
            v.queue(1); v.info(v.reply(1, 'Pre'));
            const pre = v.e.ctx['currentLeaguesResponse'] as Record<string, unknown> | null;
            const preEvent = v.events.length ? v.events[v.events.length - 1]![1] : null;
            v.queue(2); v.info(v.reply(2, 'Prev'));
            const last = v.e.ctx['lastWeekLeaguesResponse'] as Record<string, unknown> | null;
            const isolated = v.e.ctx['currentLeaguesResponse'] === pre && !!last && last !== pre && last['isLastWeek'] === true;
            /* a reply dropped by the checks changes no alias */
            v.info({ ...v.reply(1, 'Bad'), world: [{ userId: 'x', rank: -1 }] });
            const keptOnDrop = v.e.ctx['currentLeaguesResponse'] === pre;
            /* the league files load after: the snapshot stays (no account key: not this window's cache) */
            for (const f of ['leagues-core', 'leagues-views', 'leagues-modal']) vm.runInContext(rd('LMexpress/modules/leagues/' + f + '.js'), v.e.ctx, { filename: f + '.js' });
            const preKept = v.e.ctx['currentLeaguesResponse'] === pre && v.e.call('_hasUsableCurrentLeaguesCache') === false;
            v.queue(1); v.info(v.reply(1, 'Post'));
            const post = v.e.ctx['currentLeaguesResponse'] as Record<string, unknown> | null;
            const res = {
                preAlias: !!pre && pre === preEvent && v.idSets.length >= 1 && v.idSets[0]![0] === pre,
                normalizedAtPublication: v.idSets.length ? v.idSets[0]![1] : 'none',
                preMeta: pre ? [pre['_lmAccountKey'], pre['isLastWeek'], pre['_lmResetAt'] === RESET8] : null,
                isolated, keptOnDrop, preKept,
                postMeta: post ? [post !== pre, post['_lmAccountKey'], v.e.call('_hasUsableCurrentLeaguesCache')] : null,
                onePublicationPerReply: v.idSets.length, lastWeekKept: v.e.ctx['lastWeekLeaguesResponse'] === last
            };
            check('#232 ARCH-06: each week\'s reply is committed once, normalized (realmInfo flattened before the alias is published), with its account and reset; current and last week apart; a dropped reply changes nothing; the pre-UI snapshot stays but is no account\'s cache; the Leagues window publishes nothing again',
                JSON.stringify(res) === JSON.stringify({ preAlias: true, normalizedAtPublication: 'https://example.test/a.png', preMeta: ['', false, true],
                    isolated: true, keptOnDrop: true, preKept: true, postMeta: [true, 'ACCOUNT0001', true], onePublicationPerReply: 2, lastWeekKept: true }), res);
        }

        /* #232 ARCH-05 in the league windows: their close goes through the one route (modal-chrome.js closeModalOverlay):
         * a nested window (Last week over Leagues) closed twice, by its parent and by a logout and the account reset's
         * generic removal, releases its focus trap and returns the focus once; one stale close callback called later does
         * nothing; no league timer or interval is left */
        {
            const g = harness({ agarioUID: 'ME1' });
            let focused = 0;
            const opener = g.mk('lm-opener');
            (opener as unknown as { focus: () => void }).focus = () => { focused++; };
            (g.ctx['document'] as Record<string, unknown>)['activeElement'] = opener;
            g.call('showLeaguesModal');
            g.call('showLastWeekResultsModal', 1);
            const route = (g.LMx.ui as { closeModalOverlay: (el: unknown, why?: string, dispose?: boolean) => boolean }).closeModalOverlay;
            const lastWin = g.els['lm-lastweek-modal'] as unknown as { _lmCloseCallback?: (w: string) => void } | undefined;
            const stale = lastWin && lastWin._lmCloseCallback;
            const opened = g.h.traps;
            g.fire('logout', {});
            const afterLogout = { released: g.h.released, focused };
            /* the account reset's generic removal list then finds them gone; asking the route again does nothing */
            const again = ['lm-leagues-modal', 'lm-lastweek-modal'].map((id) => route(g.els[id], 'reset', true));
            if (stale) stale('escape');
            const res = { opened, afterLogout, again, after: { released: g.h.released, focused }, counts: g.counts(), resetTimer: g.ctx['_lmLeaguesResetTimer'] };
            check('#232 ARCH-05: league windows closed by their parent, a logout, the reset\'s removal and a stale callback release each focus trap and return the focus once; no league timer or interval is left',
                JSON.stringify(res) === JSON.stringify({ opened: 2, afterLogout: { released: 2, focused: 2 }, again: [false, false], after: { released: 2, focused: 2 },
                    counts: { timers: 0, intervals: 0 }, resetTimer: null }), res);
        }

        /* L7-08: "passed you" only when this account is the passed player */
        {
            const paAst = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-account.js'), 'proto-account.js');
            const notices: string[] = [];
            const pctx = vm.createContext({ console: { log() { }, warn() { } }, Number, String, window: {}, lmT: (k: string) => k, _lmTH: (k: string) => k + ' {name}', _lmG2Tag: () => '',
                application: { escapeHTML: (s: string) => s } });
            const host = vm.runInContext('({' + paAst.symbol('_lmProtoLeaguesPass') + '})', pctx) as Record<string, unknown>;
            Object.assign(host, { user: { userId: 'google$ME' }, _lmUiNotice: (_t: string, m: string) => { notices.push(m); }, _lmUiDocEvent() { } });
            const pass = host['_lmProtoLeaguesPass'] as (l: unknown) => void;
            pass.call(host, { leagueType: 1, playerThatPassed: { userId: 'A', displayName: 'A' }, playerThatWasPassed: { userId: 'B', displayName: 'B' } });
            const unrelated = notices.length;
            pass.call(host, { leagueType: 1, playerThatPassed: { userId: 'A', displayName: 'A' }, playerThatWasPassed: { userId: 'facebook$ME', displayName: 'Me' } });
            check('#227 L7-08: a pass update between two other players makes no "passed you" toast; one that passed this account does', unrelated === 0 && notices.length === 1, notices);
        }
    }

    /* bh21: a full (QuotaExceededError) or blocked storage: equipping a skin in the shop threw at the saved id
     * before changeSkin (no equip request reached the server), and the banner sync threw out of equipSkin.
     * The real utils/_namespace.js (window.lmUtil) and modules/shop/skin-equip.js. */
    {
        const quota = (): never => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; };
        const changed: string[] = [];
        const jq: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : () => jq), apply: () => jq });
        let bannerName = '', unequipVisible = false;
        const $ = (sel: unknown): unknown => sel === '#activeSkinName' ? { text: (name: string) => { bannerName = name; return jq; } }
            : sel === '#unequipSkinBtn' ? { show: () => { unequipVisible = true; return jq; }, hide: () => { unequipVisible = false; return jq; } } : jq;
        const sctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, Array, String, JSON, Reflect, TypeError, Date,
            $, localStorage: { getItem: () => null, setItem: quota, removeItem() { } },
            application: { user: {} }, lmAccountReady: () => true,
            changeSkin: (id: string) => { changed.push(id); }
        };
        sctx['window'] = sctx;
        vm.createContext(sctx);
        vm.runInContext(rd('LMexpress/modules/utils/_namespace.js'), sctx);
        vm.runInContext(rd('LMexpress/modules/shop/skin-equip.js'), sctx);
        let thrown = '';
        try { (sctx['equipSkin'] as (id: string, img?: string) => void)('skin_bh21', 'bh21.png'); } catch (e) { thrown = (e as Error).name; }
        check('bh21: a full storage: equipping a skin still sends the equip request (changeSkin) and does not throw',
            !thrown && changed.join() === 'skin_bh21' && sctx['serverEquippedSkinId'] === 'skin_bh21', { thrown, changed });
        const quotaBanner = bannerName === 'Bh21' && unequipVisible;
        /* bhshop: a blocked storage (reading window.localStorage throws a SecurityError): the banner sync and
         * the server sync read it directly and threw out of equipSkin, unequipSkin and the shop's refreshes */
        Object.defineProperty(sctx, 'localStorage', { get() { throw new Error('SecurityError: access denied'); }, configurable: true });
        const blockedThrows: string[] = [];
        const tryRun = (name: string, f: () => void): void => { try { f(); } catch (e) { blockedThrows.push(name + ': ' + String(e)); } };
        changed.length = 0;
        tryRun('equip', () => (sctx['equipSkin'] as (id: string, img?: string) => void)('skin_bh22', 'bh22.png'));
        const blockedEquip = String(bannerName) === 'Bh22' && unequipVisible;
        tryRun('unequip', () => (sctx['unequipSkin'] as () => void)());
        const blockedUnequip = String(bannerName) === 'lmx.sd.noneDefaultSkin' && !unequipVisible;
        sctx['_lmSkinEquipId'] = ''; sctx['_lmSkinEquipTime'] = 0; sctx['serverEquippedSkinId'] = '';
        tryRun('banner (server: none)', () => (sctx['updateEquippedSkinUI'] as () => void)());
        sctx['serverEquippedSkinId'] = 'skin_bh23';
        tryRun('banner (server: a skin)', () => (sctx['updateEquippedSkinUI'] as () => void)());
        check('bhshop: a blocked storage: equip, unequip and the equipped-skin banner (both server syncs) do not throw; both requests are sent',
            !blockedThrows.length && changed.join() === 'skin_bh22,skin_empty', { blockedThrows, changed });
        check('#146 RA-17-05: quota and blocked storage preserve the runtime equipped skin banner, its unequip button and explicit unequip',
            quotaBanner && blockedEquip && blockedUnequip && String(bannerName) === 'Bh23' && unequipVisible,
            { quotaBanner, blockedEquip, blockedUnequip, bannerName, unequipVisible });
    }

    /* #146 LM-CONCEPT-SKIN-01..04: the real modules/shop/skin-equip.js, window.changeSkin of
     * agar-config/agar-actions.js, account/user-settings.js (setting 1) and world/proto-skins.js (delete 152).
     * 01: a refused equip/unequip send (proxyMobileData false) commits nothing and leaves no pending equip that
     * hid the server's real skin for 10 s; 02: a refused delete send is told, the card is usable at once, no
     * timer; 03: a new equipped id from the server drops the old skin's image and the image is looked up once
     * the config has it; 04: deleting the equipped skin no longer comes back with the next shop sync. */
    {
        const store = new Map<string, string>();
        let sendOk = false;
        const sent: number[][] = [], toasts: string[] = [], timers: unknown[] = [];
        const config: Record<string, { image: string }> = {};
        const jq: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : () => jq), apply: () => jq });
        const note = (k: string): void => { toasts.push(k); };
        const sctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, Array, String, JSON, Reflect, TypeError, Date, Math, Number,
            $: jq, localStorage: { getItem: (k: string) => (store.has(k) ? store.get(k)! : null), setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } },
            application: { user: {} }, lmAccountReady: () => true, loggedIn: true,
            toastr: { error: note, warning: note, info: note, success: note },
            core: { proxyMobileData: (b: number[]) => { sent.push(Array.from(b)); return sendOk; } },
            mesega: { encode: () => ({ finish: () => [8, 1, 18, 2, 8, 152] }) },
            setTimeout: (f: unknown) => { timers.push(f); return timers.length; }, clearTimeout() { },
            lmT: (k: string) => k, _lmG2Tag: () => '',
            legendmod: { _lmUiNotice() { }, _lmRefreshPurchaseUi() { } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s))
        };
        sctx['window'] = sctx;
        vm.createContext(sctx);
        vm.runInContext(rd('LMexpress/modules/utils/_namespace.js'), sctx);
        vm.runInContext(rd('LMexpress/modules/shop/skin-equip.js'), sctx);
        vm.runInContext(rd('LMexpress/engine/core/account/user-settings.js'), sctx);
        vm.runInContext(rd('LMexpress/engine/core/world/proto-skins.js'), sctx);
        const aa = rd('LMexpress/engine/core/agar-config/agar-actions.js');
        const csFrom = aa.indexOf('window.changeSkin = function'), csTo = aa.indexOf('\n}', csFrom);
        vm.runInContext(aa.slice(csFrom, csTo + 2), sctx);
        ((sctx['LM'] as { shop: Record<string, unknown> }).shop)['findSkinInConfig'] = (id: string) => config[id] || null;
        const lm = sctx['legendmod'] as { updateUserSettings(s: unknown[]): void; _lmProtoSkinDelete(r: unknown): void; user?: unknown };
        lm.user = undefined;
        const shop = (sctx['LM'] as { shop: { equipSkin(id: string, img?: string): void; unequipSkin(): void; deleteCustomSkin(id: string): void; updateEquippedSkinUI(): void } }).shop;
        const reset = (id: string, img: string | null): void => {
            store.clear(); store.set('equippedSkinId', id); if (img) store.set('equippedSkinImage', img);
            sctx['serverEquippedSkinId'] = id; sctx['_lmSkinEquipId'] = ''; sctx['_lmSkinEquipTime'] = 0; toasts.length = 0; sent.length = 0; timers.length = 0;
        };
        /* 01: refused equip, then the server's own value is accepted; refused unequip; a sent equip is pending */
        reset('skin_old', 'old.png');
        shop.equipSkin('skin_new', 'new.png');
        const refusedEquip = sent.length === 1 && store.get('equippedSkinId') === 'skin_old' && store.get('equippedSkinImage') === 'old.png'
            && sctx['serverEquippedSkinId'] === 'skin_old' && !sctx['_lmSkinEquipId'] && toasts.indexOf('lmx.sd.equipSendFailed') !== -1;
        lm.updateUserSettings([{ key: 1, valueString: 'skin_old' }]);
        const serverKept = sctx['serverEquippedSkinId'] === 'skin_old' && store.get('equippedSkinId') === 'skin_old';
        shop.unequipSkin();
        const refusedUnequip = store.get('equippedSkinId') === 'skin_old' && sctx['serverEquippedSkinId'] === 'skin_old' && !sctx['_lmSkinEquipId'];
        sendOk = true;
        shop.equipSkin('skin_new', 'new.png');
        const sentEquip = store.get('equippedSkinId') === 'skin_new' && store.get('equippedSkinImage') === 'new.png' && sctx['_lmSkinEquipId'] === 'skin_new';
        /* 02: refused delete */
        reset('skin_old', 'old.png'); sendOk = false;
        shop.deleteCustomSkin('skin_custom_x');
        const refusedDelete = sent.length === 1 && toasts.indexOf('lmx.sd.deleteSendFailed') !== -1 && toasts.indexOf('lmx.sd.deleteSent') === -1 && timers.length === 0;
        /* 03: the server equips another skin whose config row is not there yet */
        reset('skin_old', 'old.png');
        lm.updateUserSettings([{ key: 1, valueString: 'skin_other' }]);
        shop.updateEquippedSkinUI();
        const imgDropped = store.get('equippedSkinId') === 'skin_other' && !store.has('equippedSkinImage');
        config['skin_other'] = { image: 'other.png' };
        shop.updateEquippedSkinUI();
        const imgFound = store.get('equippedSkinImage') === 'other.png';
        /* 04: the equipped custom skin is deleted; the shop's next sync keeps it unequipped */
        reset('skin_custom_old', 'skin_custom_old.png');
        lm._lmProtoSkinDelete({ skinId: 'skin_custom_old' });
        shop.updateEquippedSkinUI();
        const stayGone = !store.has('equippedSkinId') && sctx['serverEquippedSkinId'] === '';
        /* deleting another skin keeps the equipped one */
        reset('skin_custom_a', 'skin_custom_a.png');
        lm._lmProtoSkinDelete({ skinId: 'skin_custom_b' });
        shop.updateEquippedSkinUI();
        const otherKept = store.get('equippedSkinId') === 'skin_custom_a' && sctx['serverEquippedSkinId'] === 'skin_custom_a';
        check('#146 LM-CONCEPT-SKIN-01..04: a refused equip/unequip/delete send commits nothing and is told; a new server skin drops the old image and finds its own; a deleted equipped skin stays unequipped',
            refusedEquip && serverKept && refusedUnequip && sentEquip && refusedDelete && imgDropped && imgFound && stayGone && otherKept,
            { refusedEquip, serverKept, refusedUnequip, sentEquip, refusedDelete, imgDropped, imgFound, stayGone, otherKept, toasts });
    }

    /* #146 LM-SHOP-OP-01 / OP-02: the real skin-equip.js and proto-skins.js. A blocked storage (removeItem
     * throws) still sends the unequip; two pending custom skin deletes keep one recovery timer each and the
     * response for A clears only A's (B's card still recovers; a response without an id settles none). */
    {
        const changed: string[] = [];
        const timers = new Map<number, () => void>();
        let nextT = 0, readThrows = false;
        let storedSkin: string | null = null;
        const jq: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : () => jq), apply: () => jq });
        const recovered: string[] = [];
        let lastFilterId = '';
        const $ = (sel: unknown) => sel === '.skin-card' ? {
            filter() {
                /* the card of the skin being deleted: its button records the recovery */
                const id = lastFilterId;
                const btn = { prop: () => btn, css: () => btn, text: (t: string) => { if (t === 'lmx.sd.delete') recovered.push(id); return btn; } };
                return { find: () => btn };
            }, removeClass: () => jq, find: () => jq, each: () => jq
        } : jq;
        const sctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, Array, String, JSON, Reflect, TypeError, Date,
            $, toastr: { info() { }, error() { }, warning() { } },
            localStorage: { getItem: () => { if (readThrows) throw new Error('storage read blocked'); return storedSkin; }, setItem() { }, removeItem() { throw new Error('storage blocked'); } },
            application: { user: {} }, lmAccountReady: () => true, loggedIn: true,
            core: { proxyMobileData: () => true }, mesega: { encode: () => ({ finish: () => new Uint8Array(1) }) },
            changeSkin: (id: string) => { changed.push(id); },
            setTimeout: (f: () => void) => { timers.set(++nextT, f); return nextT; },
            clearTimeout: (h: number) => { timers.delete(h); },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            legendmod: {}, lmT: (k: string) => k, _lmG2Tag: () => ''
        };
        sctx['window'] = sctx;
        vm.createContext(sctx);
        vm.runInContext(rd('LMexpress/modules/utils/_namespace.js'), sctx);
        vm.runInContext(rd('LMexpress/modules/shop/skin-equip.js'), sctx);
        vm.runInContext(rd('LMexpress/engine/core/world/proto-skins.js'), sctx);
        sctx['serverEquippedSkinId'] = 'skin_old';
        let thrown = '';
        try { (sctx['unequipSkin'] as () => void)(); } catch (e) { thrown = (e as Error).message; }
        const unequipOk = changed.join() === 'skin_empty' && sctx['serverEquippedSkinId'] === '';
        const del = sctx['deleteCustomSkin'] as (id: string) => void;
        lastFilterId = 'skin_custom_A'; del('skin_custom_A');
        lastFilterId = 'skin_custom_B'; del('skin_custom_B');
        const resp = (sctx['legendmod'] as { _lmProtoSkinDelete(this: unknown, s: unknown): void })._lmProtoSkinDelete;
        let notices = 0, refreshes = 0;
        const self = { user: { skins: { skin_custom_A: {} } }, getLink: () => null, _lmUiNotice() { notices++; }, createSkinsHTML() { }, _lmRefreshPurchaseUi() { refreshes++; } };
        sctx['serverEquippedSkinId'] = 'skin_custom_A'; sctx['_lmSkinEquipId'] = 'skin_custom_A'; sctx['_lmSkinEquipTime'] = 1;
        readThrows = true;
        resp.call(self, { skinId: 'skin_custom_A' });
        const ackRead = sctx['serverEquippedSkinId'] === '' && sctx['_lmSkinEquipId'] === null && sctx['_lmSkinEquipTime'] === 0 && !('skin_custom_A' in self.user.skins) && notices === 1 && refreshes === 1;
        readThrows = false; storedSkin = 'skin_custom_A';
        sctx['serverEquippedSkinId'] = 'skin_custom_A'; sctx['_lmSkinEquipId'] = 'skin_custom_A'; sctx['_lmSkinEquipTime'] = 1;
        lastFilterId = 'skin_custom_A'; del('skin_custom_A');
        resp.call(self, { skinId: 'skin_custom_A' });
        const ackRemove = sctx['serverEquippedSkinId'] === '' && sctx['_lmSkinEquipId'] === null && sctx['_lmSkinEquipTime'] === 0 && Number(notices) === 2 && Number(refreshes) === 2;
        resp.call(self, {});                                            /* no id: settles nothing */
        const pending = Object.keys((sctx['_lmSkinDeleteTimers'] as Record<string, number>) || {}).join();
        for (const f of Array.from(timers.values())) f();               /* the 10 s recovery timers fire */
        check('#146 LM-SHOP-OP-01/02: a blocked storage still sends the unequip; the delete response for A leaves B\'s recovery timer (only B recovers)',
            unequipOk && pending === 'skin_custom_B' && recovered.join() === 'skin_custom_B',
            { thrown, changed, pending, recovered, timers: timers.size });
        check('#146 RA-17-01: read and removal failures cannot prevent authoritative delete settlement or clear another skin timer',
            ackRead && ackRemove && pending === 'skin_custom_B' && recovered.join() === 'skin_custom_B', { ackRead, ackRemove, pending, recovered, notices, refreshes });
    }

    envConfigParseChecks();

    /* #146 LM-B14: memory-cache skin job submission failure cleans up _pendingSkinLoads so URL can retry */
    {
        interface MemSkinSrc { width: number; height: number; naturalWidth: number; naturalHeight: number; complete: boolean }
        interface MemSkinApp {
            customSkinsCache: Record<string, MemSkinSrc>;
            _pendingSkinLoads: Set<string>;
            _lmSkinJobMap?: Map<string, unknown>;
            _lmSkinJobAdd(img: unknown, url: string, obj: unknown, anim: unknown, prio: boolean): void;
            loadSkin(img: Record<string, MemSkinSrc>, url: string, animated?: unknown, isPriority?: boolean): void;
        }
        const memCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Map, Set, Object, Array, Math, String, Number,
            document: { createElement: () => ({ width: 512, height: 512, getContext: () => ({}) }) },
            defaultSettings: { customSkins: true, graphics: 'medium' },
            defaultmapsettings: { customSkins: true },
            legendmod: { ws: 'wss://eu.arena' },
            _lmBlankSkins: {},
            _lmSkinRes: () => ({ resolve: (u: string) => ({ key: u, cands: [u] }) }),
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            _skinMemoryCache: new Map<string, MemSkinSrc>(),
            application: {} as MemSkinApp
        };
        memCtx['window'] = memCtx;
        vm.createContext(memCtx);
        for (const f of ['app-helpers', 'app-skins', 'app-skin-jobs']) vm.runInContext(rd('LMexpress/engine/core/app/' + f + '.js'), memCtx, { filename: f + '.js' });
        const app = memCtx['application'] as MemSkinApp;
        Object.assign(app, { customSkinsCache: {}, cacheQueue: [], cacheQueue2: [], cacheQueue3: [], cacheQueue4: [], _lmTrimSkinCache() { } });
        const url = 'https://skins.example/memfail.png';
        (memCtx['_skinMemoryCache'] as Map<string, MemSkinSrc>).set(url, { width: 256, height: 256, naturalWidth: 256, naturalHeight: 256, complete: true });
        const origJobAdd = app._lmSkinJobAdd;
        app._lmSkinJobAdd = () => { throw new Error('boom'); };
        let err = '';
        try { app.loadSkin(app.customSkinsCache, url); } catch (e) { err = String(e); }
        check('skin loader LM-B14: memory-cache job submission failure cleans up _pendingSkinLoads instead of throwing or wedging URL',
            !err && !app._pendingSkinLoads.has(url), { err, pending: app._pendingSkinLoads.has(url) });
        /* a throw after the job was registered (its schedule): the half-made job goes too, and the next ask submits */
        const url2 = 'https://skins.example/memfail2.png';
        (memCtx['_skinMemoryCache'] as Map<string, MemSkinSrc>).set(url2, { width: 256, height: 256, naturalWidth: 256, naturalHeight: 256, complete: true });
        app._lmSkinJobAdd = origJobAdd; /* the real one of app-skin-jobs.js again */
        const appS = app as MemSkinApp & { _lmSkinJobsSchedule(): void; _lmSkinJobs?: unknown[] };
        const origSchedule = appS._lmSkinJobsSchedule;
        appS._lmSkinJobsSchedule = () => { throw new Error('after registration'); };
        let err2 = '';
        /* (no download here: the URL loads as usual after the refused entry, into a queue that never runs) */
        (memCtx['_skinLoadQueue'] as unknown) = { queue: [], push() { } };
        try { app.loadSkin(app.customSkinsCache, url2); } catch (e) { err2 = String(e); }
        const memC = memCtx['_skinMemoryCache'] as Map<string, MemSkinSrc>;
        /* #214 MS-R06: the refused entry is forgotten (no later ask retries it from the memory cache) and the URL loads as
         * usual: pending only for that open request */
        const reqs = (app as unknown as { _lmSkinRequests?: Map<string, { state: string }> })._lmSkinRequests;
        const openReq = reqs ? reqs.get(url2) : undefined;
        const cleanAfterReg = !err2 && !(app._lmSkinJobMap && app._lmSkinJobMap.has(url2)) && !memC.has(url2) &&
            app._pendingSkinLoads.has(url2) === (!!openReq && openReq.state === 'open');
        appS._lmSkinJobsSchedule = function () { };
        /* that download ends and puts a picture in the memory cache again: the next ask submits it */
        if (reqs) reqs.clear();
        app._pendingSkinLoads.delete(url2);
        memC.set(url2, { width: 256, height: 256, naturalWidth: 256, naturalHeight: 256, complete: true });
        app.loadSkin(app.customSkinsCache, url2);
        const retried = app._pendingSkinLoads.has(url2) && !!app._lmSkinJobMap && app._lmSkinJobMap.has(url2);
        appS._lmSkinJobsSchedule = origSchedule;
        check('skin loader LM-B14: a throw after the job was registered drops the half-made job and the next ask submits again',
            cleanAfterReg && retried, { err2, cleanAfterReg, retried });
    }

    /* LM-R01: the IndexedDB skin and audio cache (agar-identity.js LMSkinStorage) whose open never answers
     * (a blocked upgrade, a browser whose first open of a page never settles) kept every read waiting for
     * the session: the sounds of setSound got no source. Its 8 s open deadline answers them with null (the
     * network) and later reads at once; a late success still serves the reads after it. */
    {
        const idSrc = rd('LMexpress/engine/core/agar-config/agar-identity.js');
        const sa = idSrc.indexOf('/* ─── Persistent Skin & Audio Storage (IndexedDB) ─── */');
        const sb = sa < 0 ? -1 : idSrc.indexOf('/* Hostname, not URL text', sa);
        if (sa < 0 || sb < 0) throw new Error('agar-identity.js: the LMSkinStorage block was not found');
        interface IdbReq { result?: unknown; onsuccess?: (e?: unknown) => void; onerror?: () => void }
        const stTimers = new Map<number, () => void>();
        let stTid = 0;
        const opens: IdbReq[] = [];
        const stCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, navigator: {},
            setTimeout: (fn: () => void) => { stTimers.set(++stTid, fn); return stTid; },
            clearTimeout: (id: number) => { stTimers.delete(id); },
            indexedDB: { open: (): IdbReq => { const r: IdbReq = {}; opens.push(r); return r; } }
        };
        stCtx['window'] = stCtx;
        vm.createContext(stCtx);
        vm.runInContext(idSrc.slice(sa, sb), stCtx, { filename: 'agar-identity.js' });
        const store = stCtx['LMSkinStorage'] as { queue: unknown[]; get(u: string, cb: (d: unknown) => void): void; getAudio(u: string, cb: (d: string | null) => void): void };
        const answers: string[] = [];
        store.getAudio('https://www.legendmod.ml/LMexpress/assets/sounds/notification_01.mp3', (d) => { answers.push('audio:' + d); });
        store.get('https://skins.example/waiting.png', (d) => { answers.push('skin:' + d); });
        const beforeDeadline = answers.length;
        const due = [...stTimers.values()];
        stTimers.clear();
        due.forEach((f) => f());
        const atDeadline = answers.join(',');
        store.get('https://skins.example/after.png', (d) => { answers.push('after:' + d); });
        /* the open answers late: the reads after it use the database */
        const dbGets: { url: string; req: IdbReq }[] = [];
        const fakeDb = {
            objectStoreNames: { contains: () => true },
            transaction: () => ({ objectStore: () => ({ get: (u: string): IdbReq => { const r: IdbReq = {}; dbGets.push({ url: u, req: r }); return r; } }) })
        };
        if (opens[0] && opens[0].onsuccess) opens[0].onsuccess({ target: { result: fakeDb } });
        store.get('https://skins.example/stored.png', (d) => { answers.push('db:' + d); });
        const dbGet = dbGets[0];
        if (dbGet) { dbGet.req.result = { data: 'STORED' }; if (dbGet.req.onsuccess) dbGet.req.onsuccess(); }
        check('LM-R01 skin storage: an IndexedDB open that never answers settles the waiting sound and skin reads with null at its 8 s deadline (later reads at once); a late open serves the reads after it',
            beforeDeadline === 0 && atDeadline === 'audio:null,skin:null' && answers.join(',') === 'audio:null,skin:null,after:null,db:STORED' &&
            store.queue.length === 0 && dbGets.length === 1 && !!dbGet && dbGet.url === 'https://skins.example/stored.png',
            { beforeDeadline, atDeadline, answers, queued: store.queue.length, dbGets: dbGets.map((g) => g.url) });

        /* #253 A8-05: a connection the browser closes is opened again (at most 3 times), so later reads
         * use the cache again; A8-06: clear answers once, after the commit (false on abort), and count
         * answers also when its transaction fails */
        interface IdbTx { oncomplete?: () => void; onabort?: () => void; onerror?: () => void; cleared: string[] }
        const txs: IdbTx[] = [];
        const reopenOpens: IdbReq[] = [];
        const mkDb = (tag: string) => {
            const db = {
                tag, onclose: null as null | (() => void), onversionchange: null as null | (() => void), close() { },
                objectStoreNames: { contains: () => true },
                transaction: () => {
                    const tx: IdbTx & { objectStore(n: string): unknown } = {
                        cleared: [],
                        objectStore: (n: string) => ({
                            get: (): IdbReq => { const r: IdbReq = { result: { data: tag } }; Promise.resolve().then(() => { if (r.onsuccess) r.onsuccess(); }); return r; },
                            clear: () => { tx.cleared.push(n); },
                            count: (): IdbReq => ({})
                        })
                    };
                    txs.push(tx);
                    return tx;
                }
            };
            return db;
        };
        const rCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, navigator: {},
            setTimeout: () => 0, clearTimeout: () => { },
            indexedDB: { open: (): IdbReq => { const r: IdbReq = {}; reopenOpens.push(r); return r; } }
        };
        rCtx['window'] = rCtx;
        vm.createContext(rCtx);
        vm.runInContext(idSrc.slice(sa, sb), rCtx, { filename: 'agar-identity.js' });
        const rs = rCtx['LMSkinStorage'] as { ready: boolean; get(u: string, cb: (d: unknown) => void): void; clear(cb: (ok: boolean) => void): void; count(cb: (n: unknown) => void): void };
        const db1 = mkDb('db1');
        reopenOpens[0]!.onsuccess!({ target: { result: db1 } });
        if (db1.onclose) db1.onclose();
        const reopened = reopenOpens.length === 2 && !rs.ready;
        const got: unknown[] = [];
        rs.get('https://skins.example/again.png', (d) => { got.push(d); });
        const db2 = mkDb('db2');
        if (reopenOpens[1] && reopenOpens[1].onsuccess) reopenOpens[1].onsuccess({ target: { result: db2 } });
        await Promise.resolve(); await Promise.resolve();
        const acks: boolean[] = [];
        rs.clear((ok) => { acks.push(ok); });
        const ctx1 = txs[txs.length - 1]!;
        const beforeCommit = acks.length;
        if (ctx1.onabort) ctx1.onabort();
        if (ctx1.oncomplete) ctx1.oncomplete();
        rs.clear((ok) => { acks.push(ok); });
        const ctx2 = txs[txs.length - 1]!;
        if (ctx2.oncomplete) ctx2.oncomplete();
        const counts: unknown[] = [];
        rs.count((n) => { counts.push(n); });
        const ctx3 = txs[txs.length - 1]!;
        if (ctx3.onerror) ctx3.onerror();
        if (ctx3.onabort) ctx3.onabort();
        /* the bound: three more closes open at most twice more (3 in all), then the cache answers null */
        let last = db2;
        for (let k = 0; k < 3; k++) {
            if (last.onclose) last.onclose();
            const r = reopenOpens[reopenOpens.length - 1];
            const next = mkDb('db' + (k + 3));
            if (r && r.onsuccess && !rs.ready) r.onsuccess({ target: { result: next } });
            last = next;
        }
        const bounded = reopenOpens.length === 4;
        check('#253 A8-05/A8-06 skin storage: a connection the browser closes is opened again and serves the next read (at most 3 reopens); clear answers once after its commit (false on abort, true on complete); a failed count answers once',
            reopened && got.join() === 'db2' && bounded && beforeCommit === 0 && acks.join() === 'false,true' && ctx1.cleared.join() === 'skins,audio' && counts.length === 1,
            { reopened, got, opens: reopenOpens.length, beforeCommit, acks, counts: counts.length });
    }

    /* #146 LM-B16 & LM-B17: Pixi skin decode per-GL-generation isolation and negative node retry */
    {
        class FakeHtmlImg {
            complete = true;
            naturalWidth = 256;
            naturalHeight = 256;
            width = 256;
            height = 256;
            _failed?: boolean;
            _lmVariant?: unknown;
        }
        const uploadedCalls: Array<{ key: unknown; node: unknown }> = [];
        const pxCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Map, Set, WeakMap, Object, Array, Math, String, Number,
            HTMLImageElement: FakeHtmlImg,
            HTMLCanvasElement: class { },
            createImageBitmap: () => new Promise(() => { }), /* intentionally hung */
            requestAnimationFrame: () => 1,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            drawRender: {
                _lmGlGen: 1,
                glSkinTexSize: 256,
                glSkinMap: {} as Record<string, number>,
                glSkinNodeMap: new WeakMap<object, number>(),
                glSkinMapNode: new Map<number, object>(),
                _lmScheduleSkinUploads() { },
                uploadSkinTexture(this: { glSkinMap: Record<string, number>; glSkinNodeMap: WeakMap<object, number> }, k: string, node: unknown) {
                    uploadedCalls.push({ key: k, node });
                    this.glSkinMap[k] = -1;
                    this.glSkinNodeMap.set(node as object, -1);
                    return -1;
                }
            },
            legendmod: {}
        };
        pxCtx['window'] = pxCtx;
        vm.createContext(pxCtx);
        vm.runInContext(rd('LMexpress/engine/core/render/render-pixi-skin-upload.js'), pxCtx);
        const packJs = rd('LMexpress/engine/core/render/render-pixi-cell-pack.js');
        const packAst = sourceAst.symbols(packJs, 'render-pixi-cell-pack.js');
        vm.runInContext('window._lmMergeDescriptors(drawRender, {' + packAst.members('_lmSkinLayerOf') + '});', pxCtx);
        const dr = pxCtx['drawRender'] as {
            _lmGlGen: number; _lmSkinBmpN?: number;
            _lmQueueSkinUpload(n: unknown, k: string, own: boolean): boolean;
            _lmSkinPend?: { nodes: WeakMap<object, unknown>; keys: Record<string, unknown> };
            _lmSkinLayerOf(k: string, node: unknown, own: boolean): number | undefined;
            uploadSkinTexture(k: string, node: unknown, own?: boolean): number;
            glSkinMap: Record<string, number>; glSkinNodeMap: WeakMap<object, number>;
        };
        for (let i = 0; i < 8; i++) dr._lmQueueSkinUpload(new FakeHtmlImg(), 'g1_' + i, false);
        const gen1AtCap = dr._lmSkinBmpN === 8;
        dr._lmGlGen = 2;
        const gen2Img = new FakeHtmlImg();
        const gen2Queued = dr._lmQueueSkinUpload(gen2Img, 'g2_0', false);
        const gen2Active = !!dr._lmSkinPend && dr._lmSkinPend.nodes.has(gen2Img);

        /* B16-R1: canvas-only generations do not allocate empty _lmSkinGenBmp entries */
        const FakeCanvas = pxCtx['HTMLCanvasElement'] as new () => { width: number; height: number };
        const fakeCanvasCtor = pxCtx['HTMLCanvasElement'] = class { width = 128; height = 128; };
        void FakeCanvas;
        for (let cg = 10; cg < 110; cg++) {
            dr._lmGlGen = cg;
            dr._lmQueueSkinUpload(new fakeCanvasCtor(), 'cv_' + cg, false);
        }
        const genKeysAfterCanvas = Object.keys((dr as unknown as { _lmSkinGenBmp?: Record<string, unknown> })._lmSkinGenBmp || {});
        const b16R1NoLeak = genKeysAfterCanvas.join() === '1,2';

        /* B16 starvation fallback: exhaust global native limit (32 unresolved across 4 gens), verify gen 5 falls back cleanly */
        dr._lmGlGen = 2;
        for (let i = 1; i < 8; i++) dr._lmQueueSkinUpload(new FakeHtmlImg(), 'g2_' + i, false);
        dr._lmGlGen = 3;
        for (let i = 0; i < 8; i++) dr._lmQueueSkinUpload(new FakeHtmlImg(), 'g3_' + i, false);
        dr._lmGlGen = 4;
        for (let i = 0; i < 8; i++) dr._lmQueueSkinUpload(new FakeHtmlImg(), 'g4_' + i, false);
        dr._lmGlGen = 5;
        const readyList = (dr as unknown as { _lmSkinReady?: Array<{ sync?: boolean }> })._lmSkinReady || [];
        const preReady = readyList.length;
        const gen5Img1 = new FakeHtmlImg(), gen5Img2 = new FakeHtmlImg(), gen5Img3 = new FakeHtmlImg();
        dr._lmQueueSkinUpload(gen5Img1, 'g5_1', false);
        dr._lmQueueSkinUpload(gen5Img2, 'g5_2', false);
        dr._lmQueueSkinUpload(gen5Img3, 'g5_3', false);
        const fbAdded = readyList.length - preReady;
        const b16FallbackOk = dr._lmSkinBmpN === 32 && fbAdded === 2 && readyList.slice(preReady).every((j) => j.sync === true);
        dr._lmGlGen = 2;

        /* B16: a burst on a healthy context (its 8 decodes running, none stuck) waits for its next slot as before,
         * no main-thread upload; only 2 s with none of its decodes settled or started makes it stuck: then at
         * most 2 per frame go the main-thread way (e883247fd2 sent 2 per frame of every burst of more than 8) */
        let tNow = 50000;
        const bCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date: { now: () => tNow }, Map, Set, WeakMap, Object, Array, Math, String, Number,
            HTMLImageElement: FakeHtmlImg, HTMLCanvasElement: class { },
            createImageBitmap: () => new Promise(() => { }),
            requestAnimationFrame: () => 1,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            drawRender: { _lmGlGen: 1, glSkinTexSize: 256, _lmGlAge: 1, _lmScheduleSkinUploads() { } },
            legendmod: {}
        };
        bCtx['window'] = bCtx;
        vm.createContext(bCtx);
        vm.runInContext(rd('LMexpress/engine/core/render/render-pixi-skin-upload.js'), bCtx);
        const bd = bCtx['drawRender'] as { _lmGlAge: number; _lmSkinBmpN?: number; _lmSkinReady?: Array<{ sync?: boolean }>; _lmQueueSkinUpload(n: unknown, k: string, own: boolean): boolean };
        for (let i = 0; i < 12; i++) bd._lmQueueSkinUpload(new FakeHtmlImg(), 'b_' + i, false);
        const busyNoSync = bd._lmSkinBmpN === 8 && (bd._lmSkinReady || []).length === 0;
        bd._lmGlAge = 2; tNow += 1000;
        for (let i = 12; i < 15; i++) bd._lmQueueSkinUpload(new FakeHtmlImg(), 'b_' + i, false);
        const stillWaits = (bd._lmSkinReady || []).length === 0;
        bd._lmGlAge = 3; tNow += 1500;
        for (let i = 15; i < 18; i++) bd._lmQueueSkinUpload(new FakeHtmlImg(), 'b_' + i, false);
        const stuckTwo = (bd._lmSkinReady || []).length === 2;
        bd._lmGlAge = 4;
        bd._lmQueueSkinUpload(new FakeHtmlImg(), 'b_18', false);
        const nextFrameOne = (bd._lmSkinReady || []).length === 3 && (bd._lmSkinReady || []).every((j) => j.sync === true) && bd._lmSkinBmpN === 8;
        check('skin upload LM-B16: a busy healthy context waits for a decode slot; only a context stuck 2 s uploads on the main thread, 2 per frame',
            busyNoSync && stillWaits && stuckTwo && nextFrameOne, { busyNoSync, stillWaits, stuckTwo, nextFrameOne, ready: (bd._lmSkinReady || []).length, bmpN: bd._lmSkinBmpN });

        /* LM-B17: real _lmUploadSkinJob failure on tainted node 1 records -1 in glSkinMap & glSkinNodeMap;
         * repeat calls with failed node 1 skip re-upload; healthy node 2 clears -1 and uploads cleanly */
        const n1 = new FakeHtmlImg(), n2 = new FakeHtmlImg();
        const key17 = 'https://skins.example/b17.png';
        dr.glSkinNodeMap.set(n1, -1);
        const r1 = dr._lmSkinLayerOf(key17, n1, false);
        const r1Again = dr._lmSkinLayerOf(key17, n1, false);
        const callsAfterN1 = uploadedCalls.length;
        dr.uploadSkinTexture = (k: string, node: unknown) => {
            uploadedCalls.push({ key: k, node });
            dr.glSkinMap[k] = 7;
            dr.glSkinNodeMap.set(node as object, 7);
            return 7;
        };
        const r2 = dr._lmSkinLayerOf(key17, n2, false);

        const gpuSym17 = sourceAst.symbols(rd('LMexpress/engine/core/render/render-pixi-skin-gpu.js'), 'render-pixi-skin-gpu.js');
        let throwPut17 = true;
        const jobUploads17: unknown[] = [];
        const b17Ctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Map, Set, WeakMap, Object, Array, Math, String, Number,
            HTMLImageElement: FakeHtmlImg, HTMLCanvasElement: class { },
            createImageBitmap: () => new Promise(() => { }),
            requestAnimationFrame: () => 1,
            document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({ clearRect() { }, drawImage() { } }) }) },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            drawRender: {
                _lmGlGen: 1, glSkinTexSize: 256, glSkinMaxLayers: 128, _glSkinFrame: 1,
                glSkinArray: {}, glSkinMap: {} as Record<string, number>, glSkinNodeMap: new WeakMap<object, number>(),
                _lmScheduleSkinUploads() { },
                _lmSkinGl: () => ({}), _lmRawGlLost: () => false, _lmRawGlArrayUnbind() { },
                _lmSkinLayerFree: () => 3, _lmSkinArrayOf: () => ({}), _lmSkinLayerStore() { },
                _lmSkinMips() { }, _lmSkinPutSame: () => true, _lmSkinGpuPut: () => false, _lmSkinLayerKey() { },
                /* #214 read-back of the first skins of an array (render-pixi-skin-gpu.js _lmSkinVerify): the layer keeps its picture */
                _lmSkinVerify: () => true,
                _lmRawGlLayerPut(_gl: unknown, _dst: unknown, _slot: number, _sz: number, cv: unknown) {
                    if (throwPut17) throw new Error('SecurityError: tainted');
                    jobUploads17.push(cv);
                },
                uploadSkinTexture(this: {
                    _lmUploadSkinJob(j: { node: unknown; keys: string[]; gen: number; sync: boolean }, b: unknown): void;
                    _lmGlGen: number; glSkinMap: Record<string, number>;
                }, k: string, node: unknown) {
                    const job = { node, keys: [k], gen: this._lmGlGen, sync: true };
                    this._lmUploadSkinJob(job, null);
                    return this.glSkinMap[k] !== undefined ? this.glSkinMap[k] : -1;
                }
            },
            legendmod: {}
        };
        b17Ctx['window'] = b17Ctx;
        vm.createContext(b17Ctx);
        vm.runInContext(rd('LMexpress/engine/core/render/render-pixi-skin-upload.js'), b17Ctx);
        vm.runInContext('window._lmMergeDescriptors(drawRender, {' + packAst.members('_lmSkinLayerOf') + ',' + gpuSym17.members('_lmSkinSized') + ',' + gpuSym17.members('_lmSkinPublishJob') + ',' + gpuSym17.members('_lmUploadSkinJob') + '});', b17Ctx);
        const bd17 = b17Ctx['drawRender'] as {
            glSkinMap: Record<string, number>; glSkinNodeMap: WeakMap<object, number>;
            _lmSkinLayerOf(k: string, node: unknown, own: boolean): number | undefined;
            _lmUploadSkinJob(j: { node: unknown; keys: string[]; gen: number; sync: boolean }, b: unknown): void;
        };
        const realN1 = new FakeHtmlImg(), realN2 = new FakeHtmlImg();
        bd17._lmUploadSkinJob({ node: realN1, keys: [key17], gen: 1, sync: true }, null);
        const realN1Neg = bd17.glSkinMap[key17] === -1 && bd17.glSkinNodeMap.get(realN1) === -1;
        const realR1Repeat = bd17._lmSkinLayerOf(key17, realN1, false);
        throwPut17 = false;
        const realR2 = bd17._lmSkinLayerOf(key17, realN2, false);
        const realB17Ok = realN1Neg && realR1Repeat === -1 && realR2 === 3 &&
            bd17.glSkinMap[key17] === 3 && bd17.glSkinNodeMap.get(realN2) === 3 && jobUploads17.length === 1;

        check('skin upload LM-B16/B16-R1 & LM-B17: hung old-GL decodes trigger bounded CPU fallback without leaking empty generation entries; real _lmUploadSkinJob failure caches -1 and healthy node retries',
            gen1AtCap && gen2Queued && gen2Active && b16R1NoLeak && b16FallbackOk && r1 === -1 && r1Again === -1 && callsAfterN1 === 1 && r2 === 7 && uploadedCalls.length === 2 && realB17Ok,
            { gen1AtCap, gen2Queued, gen2Active, b16R1NoLeak, b16FallbackOk, fbAdded, genKeysAfterCanvas, bmpN: dr._lmSkinBmpN, r1, r1Again, callsAfterN1, r2, uploaded: uploadedCalls.length, realB17Ok, realN1Neg, realR1Repeat, realR2 });

        /* #146 LM-COMBO-GPU-PENDING-REVISION: the real uploadSkinTexture (render-pixi-skin-gpu.js) over the real upload
         * queue, decodes that never settle. A new picture (a graphics change) under the key of a pending one was folded
         * into the old job and kept it fresh, so it never queued; a decode of the drawn picture itself that never settles
         * kept it body-only for good. Now the key's alias moves to the new picture (the old decode keeps its
         * reservation) and a decode past its deadline gives its picture the main-thread upload. */
        let gNow = 70000;
        const gCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date: { now: () => gNow }, Map, Set, WeakMap, Object, Array, Math, String, Number,
            HTMLImageElement: FakeHtmlImg, HTMLCanvasElement: class { },
            createImageBitmap: () => new Promise(() => { }),
            requestAnimationFrame: () => 1,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            drawRender: {
                _lmGlGen: 1, glSkinTexSize: 256, _lmGlAge: 1, glSkinArray: {}, glSkinMap: {} as Record<string, number>,
                _lmScheduleSkinUploads() { }, _lmSkinGl: () => ({}), _lmSkinLayerFree: () => 0, _lmSkinLayerKey() { }
            },
            legendmod: {}
        };
        gCtx['window'] = gCtx;
        vm.createContext(gCtx);
        vm.runInContext(rd('LMexpress/engine/core/render/render-pixi-skin-upload.js'), gCtx);
        const gpuJs = rd('LMexpress/engine/core/render/render-pixi-skin-gpu.js');
        const gpuAst = sourceAst.symbols(gpuJs, 'render-pixi-skin-gpu.js');
        vm.runInContext('window._lmMergeDescriptors(drawRender, {' + gpuAst.members('uploadSkinTexture') + ',' + gpuAst.members('_lmSkinStale') + '});', gCtx);
        type GJob = { node: unknown; seen: number; sync?: boolean; keys: string[] };
        const gd = gCtx['drawRender'] as {
            _lmGlAge: number; _lmSkinBmpN?: number; _lmSkinReady?: GJob[];
            _lmSkinPend?: { nodes: WeakMap<object, GJob>; keys: Record<string, GJob> };
            uploadSkinTexture(k: string, node: unknown, own?: boolean): number;
        };
        const keyG = 'https://skins.example/rev.png';
        const nA = new FakeHtmlImg(), nB = new FakeHtmlImg();
        gd.uploadSkinTexture(keyG, nA, false);
        const jobA = gd._lmSkinPend!.nodes.get(nA)!;
        for (let f = 2; f <= 30; f++) { gd._lmGlAge = f; gd.uploadSkinTexture(keyG, nB, false); }
        const jobB = gd._lmSkinPend!.nodes.get(nB);
        const aliasMoved = !!jobB && jobB !== jobA && gd._lmSkinPend!.keys[keyG] === jobB && jobA.seen === 1 && jobA.keys.indexOf(keyG) === -1 && gd._lmSkinBmpN === 2;
        /* B itself is drawn on; its decode never settles: past the deadline it is uploaded from the main thread */
        gd._lmGlAge = 31; gNow += 1000; gd.uploadSkinTexture(keyG, nB, false);
        const waitsBeforeDeadline = (gd._lmSkinReady || []).length === 0;
        gd._lmGlAge = 32; gNow += 10000; gd.uploadSkinTexture(keyG, nB, false);
        const ready = gd._lmSkinReady || [];
        const fellBack = ready.length === 1 && ready[0]!.node === nB && ready[0]!.sync === true && gd._lmSkinPend!.keys[keyG] === ready[0] && gd._lmSkinBmpN === 2;
        check('skin upload #146 LM-COMBO-GPU-PENDING-REVISION: a new picture under a pending key queues its own decode (the old job is not kept fresh by it); a decode past its deadline gives the drawn picture the main-thread upload (reservations kept)',
            aliasMoved && waitsBeforeDeadline && fellBack, { aliasMoved, waitsBeforeDeadline, fellBack, ready: ready.length, bmpN: gd._lmSkinBmpN, seenA: jobA.seen });

        /* RA-12-01 regression: aliases move to an already pending or resident replacement, even if the old upload fails. */
        {
            async function aliasCase(newFirst: boolean, failOld: boolean, resident: boolean): Promise<boolean> {
                class RevisionImage {
                    complete = true; naturalWidth = 256; naturalHeight = 256; width = 256; height = 256;
                }
                type TestBitmap = { close(): void };
                type TestJob = { node: object; keys: string[]; seen: number; own: boolean; bmp: TestBitmap | null };
                const pending: ((bmp: TestBitmap) => void)[] = [];
                const context: Record<string, unknown> = {
                    Date, Map, Set, WeakMap, Object, Array, Math, String, Number,
                    HTMLImageElement: RevisionImage, HTMLCanvasElement: class { },
                    createImageBitmap: () => new Promise<TestBitmap>(resolve => { pending.push(resolve); }),
                    requestAnimationFrame: () => 1,
                    document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({
                        save() { }, restore() { }, clearRect() { }, drawImage() { }
                    }) }) },
                    _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                    drawRender: { _lmGlGen: 1, glSkinTexSize: 256, _lmGlAge: 1, glSkinArray: {}, glSkinMap: {} },
                    legendmod: {}
                };
                context['window'] = context;
                vm.createContext(context);
                vm.runInContext(rd('LMexpress/engine/core/render/render-pixi-skin-upload.js'), context);
                vm.runInContext(rd('LMexpress/engine/core/render/render-pixi-skin-gpu.js'), context);
                const d = context['drawRender'] as {
                    _lmGlAge: number; _lmSkinBmpN: number; _lmSkinQBytes: number; _lmSkinReady: TestJob[];
                    _lmSkinPend: { nodes: WeakMap<object, TestJob>; keys: Record<string, TestJob> };
                    glSkinMap: Record<string, number>; glSkinNodeMap: WeakMap<object, number>;
                    uploadSkinTexture(k: string, node: object, own: boolean): number;
                    _lmUploadSkinJob(job: TestJob, bmp: TestBitmap | null): void;
                };
                let layer = 1, closes = 0, fail = false;
                const gl = {}, dst = {};
                Object.assign(d, {
                    _lmScheduleSkinUploads() { }, _lmSkinGl: () => gl, _lmRawGlLost: () => false,
                    _lmRawGlArrayUnbind() { }, _lmSkinLayerFree: (peek: boolean) => peek ? layer : layer++,
                    _lmSkinArrayOf: () => dst, _lmSkinLayerStore() { }, _lmSkinMips() { },
                    _lmSkinLayerKey() { }, _lmSkinPutSame: () => true,
                    _lmSkinGpuPut() { if (fail) throw new Error('test upload failure'); return true; }
                });
                const a = new RevisionImage(), b = new RevisionImage();
                d.uploadSkinTexture('K', a, false); d.uploadSkinTexture('A', a, false);
                d.uploadSkinTexture('L', b, false);
                const old = d._lmSkinPend.nodes.get(a)!, next = d._lmSkinPend.nodes.get(b)!;
                const finish = async (ix: number, failed: boolean): Promise<boolean> => {
                    pending[ix]!({ close() { closes++; } });
                    await Promise.resolve();
                    const job = d._lmSkinReady?.shift();
                    if (!job) return false;
                    const bmp = job.bmp; job.bmp = null; fail = failed;
                    d._lmUploadSkinJob(job, bmp);
                    return job === (ix === 0 ? old : next);
                };
                const bothReserved = d._lmSkinBmpN === 2 && d._lmSkinQBytes === 2 * 256 * 256 * 4;
                let bDone = true;
                if (resident) bDone = await finish(1, false);
                d._lmGlAge = 2;
                d.uploadSkinTexture('K', b, true); d.uploadSkinTexture('K', b, true);
                const moved = old.keys.join() === 'A' && old.seen === 1 && d._lmSkinPend.keys['A'] === old &&
                    (resident ? d._lmSkinPend.keys['K'] === undefined && d.glSkinMap['K'] === d.glSkinMap['L'] :
                        d._lmSkinPend.keys['K'] === next && next.keys.join() === 'L,K' && next.own);
                const reserved = d._lmSkinBmpN === (resident ? 1 : 2) &&
                    d._lmSkinQBytes === (resident ? 1 : 2) * 256 * 256 * 4 && pending.length === 2;
                if (!resident && newFirst) bDone = await finish(1, false);
                const aDone = await finish(0, failOld);
                const oldCannotPublish = !newFirst && !resident ? d.glSkinMap['K'] === undefined :
                    d.glSkinMap['K'] === d.glSkinMap['L'];
                if (!resident && !newFirst) bDone = await finish(1, false);
                return bothReserved && moved && reserved && aDone && bDone && oldCannotPublish &&
                    d.glSkinMap['K'] === d.glSkinMap['L'] && d.glSkinMap['K'] === d.glSkinNodeMap.get(b) &&
                    d.glSkinMap['A'] === (failOld ? -1 : d.glSkinNodeMap.get(a)) &&
                    d._lmSkinBmpN === 0 && d._lmSkinQBytes === 0 && closes === 2;
            }
            const aliasCases = [await aliasCase(false, false, false), await aliasCase(true, false, false),
                await aliasCase(false, true, false), await aliasCase(true, true, false), await aliasCase(true, true, true)];
            check('RA-12-01: pre-existing pending/resident replacement owns K in both settlement orders, including old upload failure; other aliases and reservations survive', aliasCases.every(Boolean), { aliasCases });
        }
        /* end RA-12-01 */

        /* #146 LM-COMBO-VIDEO-FRESHNESS: a video skin's picture on a removed cell or an effect (the real
         * _lmPixiRemovedVideoFrame and _lmPixiFxSprite) is refreshed when its net playback count moves on under the same
         * decoded serial, as the live video layer is (_lmPixiVideoQuality); an unchanged or unknown count uploads nothing */
        let vUpdates = 0, vCount: number | null = 1;
        const vClock = { presented: true, serial: 1, epoch: 0 };
        const vCtx: Record<string, unknown> = {
            Number, Map, Object,
            PIXI: {
                ImageSource: class { destroyed = false; style = {}; update() { vUpdates++; } },
                Texture: class { destroyed = false; source: unknown; constructor(o: { source: unknown }) { this.source = o.source; } },
                Sprite: class { destroyed = false; visible = false; texture: unknown; constructor(t: unknown) { this.texture = t; } }
            },
            _lmVideoSkins: { frameClock: () => vClock },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            drawRender: { _lmPixi: {}, _glSkinFrame: 1, _lmMkClean: () => true }
        };
        vCtx['window'] = vCtx;
        vm.createContext(vCtx);
        const vMembers = [
            sourceAst.symbols(rd('LMexpress/engine/core/render/render-2d-pixi-removed.js'), 'render-2d-pixi-removed.js').members('_lmPixiRemovedVideoFrame'),
            sourceAst.symbols(rd('LMexpress/engine/core/render/render-2d-pixi-ctx.js'), 'render-2d-pixi-ctx.js').members('_lmPixiFxSprite'),
            gpuAst.members('_lmPixiVideoQuality')
        ];
        vm.runInContext('window._lmMergeDescriptors(drawRender, {' + vMembers.join(',') + '});', vCtx);
        const vd = vCtx['drawRender'] as { _glSkinFrame: number; _lmPixiRemovedVideoFrame(u: string, v: unknown): unknown; _lmPixiFxSprite(L: unknown, img: unknown, tile: boolean, fv?: unknown): unknown };
        const video = {
            tagName: 'VIDEO', readyState: 4, seeking: false, videoWidth: 64, videoHeight: 64, currentSrc: 'https://v.example/a.mp4', currentTime: 1,
            getVideoPlaybackQuality: () => (vCount == null ? null : { totalVideoFrames: vCount, droppedVideoFrames: 0 })
        };
        const vDraw = (): boolean => {
            vd._glSkinFrame++;
            const L = { sprites: [], tiles: [], spriteN: 0, tileN: 0 };
            return !!vd._lmPixiFxSprite(L, video, false, vd._lmPixiRemovedVideoFrame('https://v.example/a.mp4', video));
        };
        const drawn = vDraw();                       /* frame 1: texture made, nothing to update */
        vCount = 2; vDraw();                          /* the picture moved on, same serial: one update */
        const afterMove = vUpdates;
        vDraw();                                      /* unchanged: none */
        vCount = null; vDraw();                       /* unknown count: none */
        vClock.serial = 2; vCount = 3; vDraw();       /* serial and count move: one update */
        check('video skin picture of a removed cell / effect: refreshed when its net playback count moves on under the same decoded serial; an unchanged or unknown count uploads nothing (#146 LM-COMBO-VIDEO-FRESHNESS)',
            drawn && afterMove === 1 && vUpdates === 2, { drawn, afterMove, updates: vUpdates });
    }

    /* the PixiJS colour and removed-cell shadow helpers (the real _lmPixiRgba of render-2d-pixi-ctx.js, the real
     * _lmPixiRemovedShadowSpec and _lmRemovedShadowCost of render-2d-pixi-removed.js): a CSS colour as [r, g, b, a]
     * (hex of 3, 4, 6 or 8 digits; other colours through a canvas context; one the context refuses: null); the cell
     * shadow of the settings (strings too; an empty blur: 20) admitted only within its limits, and its work bound */
    {
        const sCtx: Record<string, unknown> = {
            Number, Map, Math, String,
            document: {
                createElement: () => ({
                    getContext: () => {
                        let v = '#000000';
                        return { get fillStyle() { return v; }, set fillStyle(s: string) { if (/^#[0-9a-f]{6}$/i.test(s) || /^rgba?\(/i.test(s)) v = s; } };
                    }
                })
            },
            defaultSettings: {} as Record<string, unknown>,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            drawRender: {}
        };
        sCtx['window'] = sCtx;
        vm.createContext(sCtx);
        vm.runInContext('window._lmMergeDescriptors(drawRender, {' + [
            sourceAst.symbols(rd('LMexpress/engine/core/render/render-2d-pixi-ctx.js'), 'render-2d-pixi-ctx.js').members('_lmPixiRgba'),
            sourceAst.symbols(rd('LMexpress/engine/core/render/render-2d-pixi-removed.js'), 'render-2d-pixi-removed.js').through('_lmPixiRemovedShadowSpec', '_lmRemovedShadowCost')
        ].join(',') + '});', sCtx);
        type Spec = { color: number[]; blur: number; ox: number; oy: number; px: number };
        const sd = sCtx['drawRender'] as { _lmPixiRgba(c: unknown): number[] | null; _lmPixiRemovedShadowSpec(px: number): Spec | null;
            _lmRemovedShadowCost(s: Spec, minR: number, outer: number, draws: number): number };
        const r3 = (v: number[] | null): string => JSON.stringify(v && v.map((n) => Math.round(n * 1000) / 1000));
        const colours = ['#f00', '#ff000080', ' rgba(0, 0, 0, 0.35) ', 'nope', '#12345', 42].map((c) => r3(sd._lmPixiRgba(c)));
        const coloursOk = colours.join(' ') === '[1,0,0,1] [1,0,0,0.502] [0,0,0,0.35] null null null';
        const ds = sCtx['defaultSettings'] as Record<string, unknown>;
        const spec = (px: number, over: Record<string, unknown>): Spec | null => {
            Object.assign(ds, { cellShadowBlur: '30', cellShadowOffsetX: '4', cellShadowOffsetY: 0, cellShadowColor: '#000' }, over);
            return sd._lmPixiRemovedShadowSpec(px);
        };
        const s30 = spec(2, {}), s20 = spec(2, { cellShadowBlur: '' });
        const specOk = !!s30 && r3(s30.color) === '[0,0,0,1]' && s30.blur === 30 && s30.ox === 4 && s30.oy === 0 && s30.px === 2 && !!s20 && s20.blur === 20 &&
            spec(2, { cellShadowBlur: 101 }) === null && spec(2, { cellShadowOffsetX: 40 }) === null && spec(0, {}) === null && spec(2, { cellShadowColor: 'nope' }) === null;
        const costs = s30 && s20 ? [sd._lmRemovedShadowCost(s20, 10, 100, 1), sd._lmRemovedShadowCost(s30, 20, 100, 1), sd._lmRemovedShadowCost(s30, 40, 100, 2),
            sd._lmRemovedShadowCost(s30, 40, 600, 1)] : [];
        const costOk = JSON.stringify(costs) === JSON.stringify([0, null, 294 * 294 * 2, null]);
        check('PixiJS colours and removed-cell shadows: CSS colours as [r, g, b, a] (hex, canvas-parsed, refused: null); the shadow of the settings admitted only within its limits (blur 0-100, offsets 32, a colour, px > 0) and its work bound (small blur free, a wide blur on a small disc or a quad over 512 px refused)',
            coloursOk && specOk && costOk, { colours, s30, s20, costs });
    }

    /* #146 LM-SOFT-BOOST-01: the boost selector (modules/profile/boost-dropdown.js, the real script) rebuilt its
     * options only when the product, owned count, price, currency or best deal changed: a new purchase id, boost
     * type, multiplier or duration at the same price kept the old options until a forced rebuild */
    {
        type Opt = { value: string; attrs: Record<string, string>; text: string };
        const box = { opts: [] as Opt[], attrs: {} as Record<string, string>, value: '', empties: 0 };
        const optApi = (o: Opt) => {
            const api = {
                _o: o,
                val(v: unknown) { o.value = String(v); return api; },
                attr(k: string, v: unknown) { o.attrs[k] = String(v); return api; },
                text(t: string) { o.text = t; return api; },
                appendTo() { box.opts.push(o); return api; }
            };
            return api;
        };
        const selApi = {
            length: 1,
            val(v?: string) { if (v === undefined) return box.value; box.value = v; return selApi; },
            attr(k: string, v?: string) { if (v === undefined) return box.attrs[k]; box.attrs[k] = v; return selApi; },
            empty() { box.opts = []; box.empties++; box.value = ''; return selApi; },
            append(x: { _o: Opt }) { box.opts.push(x._o); return selApi; },
            children() { return { filter(fn: (this: Opt) => boolean) { return { length: box.opts.filter((o) => fn.call(o)).length }; } }; }
        };
        let catalog: Array<Record<string, unknown>> = [{ productId: 'p', purchaseId: 'old', type: 'mass', multiplier: 2, durationMins: 10, price: 1, currency: 'USD' }];
        const bCtx: Record<string, unknown> = {
            console, JSON, String, Number,
            $: (s: string, props?: { value: string; text: string }) => (s === '#s-boost' ? selApi : optApi({ value: props ? props.value : '', attrs: {}, text: props ? props.text : '' })),
            LM: { theme: { formatPrice: (p: unknown, c: unknown) => String(p) + ' ' + String(c) } },
            _lmUR: (k: string, a?: unknown[]) => k + (a ? '(' + a.join(',') + ')' : ''),
            getAgarBoostCatalog: () => catalog, _lmGetBoostInventory: () => ({})
        };
        bCtx['window'] = bCtx;
        vm.createContext(bCtx);
        vm.runInContext(rd('LMexpress/modules/profile/boost-dropdown.js'), bCtx);
        const init = bCtx['initBoostDropdown'] as (force?: boolean) => void;
        init(false);
        const first = box.opts[1] ? box.opts[1].attrs['data-purchase-id'] : '';
        init(false);
        const keptSame = box.empties === 1;
        catalog = [{ productId: 'p', purchaseId: 'new', type: 'xp', multiplier: 3, durationMins: 20, price: 1, currency: 'USD' }];
        init(false);
        const o = box.opts[1];
        check('boost selector (#146 LM-SOFT-BOOST-01): a new purchase id, type, multiplier or duration at the same price rebuilds the options; an unchanged catalog does not',
            first === 'old' && keptSame && box.empties === 2 && !!o && o.attrs['data-purchase-id'] === 'new' && o.attrs['data-boost-type'] === 'xp' &&
            o.attrs['data-multiplier'] === '3' && o.attrs['data-duration-mins'] === '20',
            { first, keptSame, empties: box.empties, attrs: o && o.attrs });
        /* the chosen boost stays chosen across a rebuild while the catalog still has it; one that left the catalog is
         * not chosen again; an empty catalog rebuilds only when forced (the placeholder option alone) */
        box.value = 'p';
        catalog = [catalog[0]!, { productId: 'q', purchaseId: 'q1', type: 'mass', multiplier: 2, durationMins: 5, price: 2, currency: 'USD' }];
        init(false);
        const keptChoice = box.value === 'p' && box.opts.length === 3;
        catalog = [catalog[1]!];
        init(false);
        const dropped = box.value === '' && box.opts.length === 2;
        const emptiesBefore = box.empties;
        catalog = [];
        init(false);
        const emptyUnforced = box.empties === emptiesBefore;
        init(true);
        const emptyForced = box.empties === emptiesBefore + 1 && box.opts.length === 1 && box.opts[0]!.value === '';
        check('boost selector: the chosen boost survives a rebuild while offered, a removed one is not chosen again; an empty catalog rebuilds only when forced',
            keptChoice && dropped && emptyUnforced && emptyForced, { keptChoice, dropped, emptyUnforced, emptyForced, value: box.value, opts: box.opts.length });
    }

    /* #146 LM-SOFT-POPUP-01: the popup queue (modules/ui/popup-queue.js, the real script) waited for any
     * .lm-modal-overlay in the page, also one hidden by style and left there, and its observer saw only added or
     * removed nodes: a hidden overlay held every queued popup back for good.
     * #266 FX-UI-21: the windows' owner (modal-chrome.js LM.ui.watchOverlays) tells the waiting queue; the queue has
     * no observer of the page of its own, and the watch ends once nothing waits. */
    {
        type Ov = { hidden: boolean; shown: boolean; getClientRects(): unknown[] };
        const overlay: Ov = { hidden: false, shown: true, getClientRects() { return this.shown ? [{}] : []; } };
        let observed: (() => void) | null = null;
        let ownObservers = 0, watchEnded = 0;
        let opened = 0;
        const pCtx: Record<string, unknown> = {
            console, Promise, Number, String, Object, Array,
            document: {
                body: {},
                querySelector: (s: string) => (s === '.lm-modal-overlay' ? overlay : null),
                querySelectorAll: (s: string) => (s === '.lm-modal-overlay' ? [overlay] : []),
                dispatchEvent() { }
            },
            CustomEvent: function () { },
            getComputedStyle: () => ({ visibility: 'visible' }),
            MutationObserver: function () { ownObservers++; return { observe() { }, disconnect() { } }; },
            LM: { ui: { watchOverlays(fn: () => void) { observed = fn; return () => { watchEnded++; }; } } },
            setTimeout: () => 0
        };
        pCtx['window'] = pCtx;
        pCtx['lmWinGet'] = (n: string) => pCtx[n];
        pCtx['lmWinSet'] = (n: string, v: unknown) => { pCtx[n] = v; };
        vm.createContext(pCtx);
        vm.runInContext(rd('LMexpress/modules/ui/popup-queue.js'), pCtx);
        const enqueue = pCtx['enqueueAgarConfigPopup'] as (o: { open(): boolean }) => string | null;
        enqueue({ open() { opened++; return true; } });
        const heldByVisible = opened === 0;
        overlay.shown = false;
        if (observed) (observed as () => void)();
        for (let i = 0; i < 5; i++) await Promise.resolve();
        check('popup queue (#146 LM-SOFT-POPUP-01, #266 FX-UI-21): a visible LM modal holds a queued popup back; once it is hidden (not removed) the windows\' owner tells the queue and the popup opens; no page observer of its own',
            heldByVisible && opened === 1 && ownObservers === 0,
            { heldByVisible, opened, ownObservers, watchEnded });
    }

    /* ═══ 19. #146 LM-ENC-01/02: the real shop-uploader.js encoder loader (bounded, the page's module /
     * require given back) and PNG8 check, and the upload preflight of the real app-skin-upload.js ═══ */
    {
        /* a 512x512 indexed PNG of these chunks after its IHDR (zero data and CRC bytes) */
        const png = (chunks: Array<[string, number]>, depth = 4, extra = 0, first = 'IHDR', headerLength = 13, ihdrPatch?: Record<number, number>): number[] => {
            const b: number[] = [137, 80, 78, 71, 13, 10, 26, 10];
            const chunk = (type: string, len: number, data?: number[]): void => {
                b.push((len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...type.split('').map((c) => c.charCodeAt(0)));
                for (let i = 0; i < len; i++) b.push(data ? data[i]! : 0);
                b.push(0, 0, 0, 0);
            };
            const header = [0, 0, 2, 0, 0, 0, 2, 0, depth, 3, 0, 0, 0];
            if (ihdrPatch) for (const [idx, val] of Object.entries(ihdrPatch)) header[Number(idx)] = val;
            chunk(first, headerLength, Array.from({ length: headerLength }, (_v, i) => header[i] ?? 0));
            for (const [t, l] of chunks) chunk(t, l);
            for (let i = 0; i < extra; i++) b.push(0);
            return b;
        };
        const good = png([['PLTE', 9], ['IDAT', 200], ['IEND', 0]]);
        const adam7Good = png([['PLTE', 9], ['IDAT', 200], ['IEND', 0]], 4, 0, 'IHDR', 13, { 12: 1 });
        /* A real 512x512 1-bit indexed checkerboard with valid CRCs and zlib-compressed pixel data. */
        const realPng = Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAgAAAAIAAQMAAADOtka5AAAABlBMVEUAAAD///+l2Z/dAAAAvUlEQVR42u3aoQ6AQAxEwS3//89gzjcUQ9KpIZgRJ1+2cu4+33r5f+XjAQAAAAAAAAAAAAAAAPg7UNNuUB4RAAAAAAAAAAAAAACANf0gw25gfwAAAAAAAAAAAAAAAMCefmB/AAAAAAAAAAAAAAAAAKDrBxl2A/sDAAAAAAAAAAAAAAAA9vQD+wMAAAAAAAAAAAAAAAAAXT/IsBvYHwAAAAAAAAAAAAAAALCnH9gfAAAAAAAAAAAAAAAAAGjuAW4CI/UJuqMsAAAAAElFTkSuQmCC', 'base64'));
        const bad: Record<string, number[]> = {
            noImage: png([['PLTE', 3]]), noEnd: png([['PLTE', 9], ['IDAT', 200]]), partEntry: png([['PLTE', 4], ['IDAT', 200], ['IEND', 0]]),
            overDepth: png([['PLTE', 9], ['IDAT', 200], ['IEND', 0]], 1), paletteLate: png([['IDAT', 200], ['PLTE', 9], ['IEND', 0]]),
            trailing: png([['PLTE', 9], ['IDAT', 200], ['IEND', 0]], 4, 3),
            /* #146 RA-17-04: each has valid chunk extents but violates the critical chunk structure. */
            wrongFirst: png([['PLTE', 9], ['IDAT', 200], ['IEND', 0]], 4, 0, 'JUNK'),
            longHeader: png([['PLTE', 9], ['IDAT', 200], ['IEND', 0]], 4, 0, 'IHDR', 14),
            duplicateHeader: png([['IHDR', 13], ['PLTE', 9], ['IDAT', 200], ['IEND', 0]]),
            duplicatePalette: png([['PLTE', 9], ['PLTE', 9], ['IDAT', 200], ['IEND', 0]]),
            nonemptyEnd: png([['PLTE', 9], ['IDAT', 200], ['IEND', 1]]),
            splitIdat: png([['PLTE', 9], ['IDAT', 10], ['tEXt', 4], ['IDAT', 10], ['IEND', 0]]),
            unkCrit: png([['PLTE', 9], ['IDAT', 10], ['ABCD', 4], ['IEND', 0]]),
            badComp: png([['PLTE', 9], ['IDAT', 10], ['IEND', 0]], 4, 0, 'IHDR', 13, { 10: 1 }),
            badFilt: png([['PLTE', 9], ['IDAT', 10], ['IEND', 0]], 4, 0, 'IHDR', 13, { 11: 1 }),
            badInt: png([['PLTE', 9], ['IDAT', 10], ['IEND', 0]], 4, 0, 'IHDR', 13, { 12: 2 }),
            nonLetter: png([['PLTE', 9], ['iD1t', 4], ['IDAT', 10], ['IEND', 0]]),
            resBit: png([['PLTE', 9], ['tExt', 4], ['IDAT', 10], ['IEND', 0]])
        };
        const timers: Array<{ fn: () => void; ms: number }> = [];
        const head = { added: [] as Array<Record<string, unknown>>, throws: false,
            appendChild(s: Record<string, unknown>) { if (head.throws) throw new Error('append refused'); s['parentNode'] = head; head.added.push(s); return s; },
            removeChild(s: Record<string, unknown>) { s['parentNode'] = null; head.added.splice(head.added.indexOf(s), 1); return s; } };
        const sCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, Array, JSON, Math, Uint8Array, DataView, Promise, Error, String, Number,
            setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() { },
            document: { head, getElementById: () => null, createElement: () => ({}) },
            module: 'page module', require: 'page require'
        };
        sCtx['window'] = sCtx;
        vm.createContext(sCtx);
        vm.runInContext(rd('LMexpress/modules/shop/shop-uploader.js'), sCtx);
        const shop = (sCtx['LM'] as { shop: { validateAgarPNG8(b: unknown): { valid: boolean }; ensureAgarUPNG(): Promise<unknown> } }).shop;
        const inCtx = (a: number[]): unknown => new (sCtx['Uint8Array'] as Uint8ArrayConstructor)(a);
        const subGood = (new (sCtx['Uint8Array'] as Uint8ArrayConstructor)([0, 0, 0, 0, ...good])).subarray(4);
        const shopBad = Object.keys(bad).filter((k) => shop.validateAgarPNG8(inCtx(bad[k]!)).valid);
        check('#146 LM-ENC-02 / RA-17-04: the shop\'s PNG8 check keeps a whole/Adam7/nonzero-offset indexed PNG and refuses broken critical/interlace/chunk structures',
            shop.validateAgarPNG8(inCtx(good)).valid && shop.validateAgarPNG8(inCtx(adam7Good)).valid && shop.validateAgarPNG8(subGood).valid && shop.validateAgarPNG8(inCtx(realPng)).valid && shopBad.length === 0, { shopBad });

        /* LM-ENC-01: a script that never loads: rejected at its 15 s bound, the page's module / require back,
         * the script gone and a retry possible; an append that throws gives them back too */
        let stalled = '';
        const p1 = shop.ensureAgarUPNG().then(() => { stalled = 'resolved'; }, (e: Error) => { stalled = e.message; });
        const hidden = sCtx['module'] === undefined && sCtx['require'] === undefined && head.added.length === 1;
        const bound = timers.filter((t) => t.ms === 15000);
        bound.forEach((t) => t.fn());
        if (bound.length) await p1; /* the old loader set no bound: its promise never settles */
        const back = sCtx['module'] === 'page module' && sCtx['require'] === 'page require' && head.added.length === 0 && sCtx['_lmAgarUPNGLoadPromise'] === null;
        head.throws = true;
        let thrown = '';
        if (back) await shop.ensureAgarUPNG().then(() => { thrown = 'resolved'; }, (e: Error) => { thrown = e.message; });
        check('#146 LM-ENC-01: the encoder library load is bounded (15 s): a stalled one rejects, the page\'s module / require come back and the script goes; a throwing append gives them back too',
            hidden && bound.length === 1 && /Timed out/.test(stalled) && back && thrown === 'append refused' && sCtx['module'] === 'page module' && sCtx['require'] === 'page require',
            { hidden, bound: bound.length, stalled, back, thrown, module: sCtx['module'] });

        /* the upload preflight (app-skin-upload.js uploadCustomSkin): refused before the account step */
        const errors: string[] = [];
        const uCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, setInterval: () => 0, $: makeJq({}),
            toastr: { error: (m: string) => { errors.push(m); }, warning() { }, info() { } },
            _lmG1tag: (tag: string, key: string) => tag + ':' + key, _lmG1e: (s: unknown) => String(s), _lmTH: (k: string, d?: string) => d || k,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            Settings: {}, drawRender: {}, hotkeysSetup: {}, core: {}, ogario: {}, defaultmapsettings: {}, application: {},
            lmAccountReady: () => false
        };
        uCtx['window'] = uCtx;
        uCtx['self'] = uCtx;
        vm.createContext(uCtx);
        vm.runInContext(['app-chat-upload', 'app-audio', 'app-targeting', 'app-skin-upload'].map((n) => rd('LMexpress/engine/core/app/' + n + '.js')).join('\n'), uCtx);
        const upload = (bytes: number[]): string => {
            errors.length = 0;
            (uCtx['application'] as { uploadCustomSkin(b: unknown, n: string, c: string): unknown }).uploadCustomSkin(new (vm.runInContext('Uint8Array', uCtx) as Uint8ArrayConstructor)(bytes), 'n', '#ffffff');
            return errors.join();
        };
        const reachesAccount = upload(good);
        const uploadSub = (() => {
            errors.length = 0;
            const buf = new (vm.runInContext('Uint8Array', uCtx) as Uint8ArrayConstructor)([0, 0, 0, ...good]);
            (uCtx['application'] as { uploadCustomSkin(b: unknown, n: string, c: string): unknown }).uploadCustomSkin(buf.subarray(3), 'n', '#ffffff');
            return errors.join();
        })();
        const uploadBad = Object.keys(bad).filter((k) => upload(bad[k]!) === 'game1.tag.skin:game1.skin.loginUpload');
        check('#146 LM-ENC-02 / RA-17-04: the upload preflight lets a whole/Adam7/offset indexed PNG on to the account step and stops the same broken ones before it',
            reachesAccount === 'game1.tag.skin:game1.skin.loginUpload' && upload(adam7Good) === reachesAccount && uploadSub === reachesAccount && upload(realPng) === reachesAccount && uploadBad.length === 0, { reachesAccount, uploadSub, uploadBad });

        /* #271 SC-R01 (review 7747987769): a border colour that is not a full #RRGGBB stops the upload at its entry, before the
         * account step (the old one wrote orange or yellow in its place) */
        const uApp = uCtx['application'] as { uploadCustomSkin(b: unknown, n: string, c: unknown): unknown; skinMetaColorHex?(c: string): string };
        const colourRefusal = ['#12', '#GGGGGG', '', '#FF573300', undefined].map((c) => {
            errors.length = 0;
            const r = uApp.uploadCustomSkin(new (vm.runInContext('Uint8Array', uCtx) as Uint8ArrayConstructor)(good), 'n', c);
            return r === false ? errors.join() : 'went on';
        });
        check('#271 SC-R01: uploadCustomSkin refuses a border colour that is not a full #RRGGBB before any account or billing step',
            colourRefusal.every((e) => e === 'game1.tag.skin:lmx.sd.hexInvalid'), { colourRefusal });

        /* #271 SC-R01/R02/R03/R04: the real modal colour binding (shop-modal.js) and the real Upload click (shop-uploader.js)
         * with an inert jQuery/DOM stand-in and a recording uploadCustomSkin (no network) */
        const modalSrc = rd('LMexpress/modules/shop/shop-modal.js'), upSrc = rd('LMexpress/modules/shop/shop-uploader.js');
        const mA = modalSrc.indexOf('/* the colour the skin\'s metadata gets'), mB = modalSrc.indexOf('if (typeof window.LoadGameConfiguration', mA);
        const sA = upSrc.indexOf('$(\'#legendSaveBtnModal\').off(\'click\')'), sB = upSrc.indexOf('\n        });', sA);
        interface FakeEl { sel: string; value: string; attrs: Record<string, string>; style: Record<string, string>; html: string; on: Record<string, Array<(this: FakeEl, e?: unknown) => void>>; getAttribute(n: string): string | null; blur(): void; opts?: Record<string, unknown>; internal?: string }
        const els: Record<string, FakeEl> = {};
        const el = (sel: string): FakeEl => els[sel] || (els[sel] = {
            sel, value: '', attrs: {}, style: {}, html: '', on: {},
            getAttribute(n: string) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n]! : null; },
            blur() { (this.on['blur'] || []).forEach((f) => f.call(this)); }
        });
        el('#legendSkinColorModal').value = '#FFFF00';
        el('#legendSkinColorHex').value = '#FFFF00';
        el('#legendSkinNameModal').value = 'Mine';
        const uploads: string[] = [], warns: string[] = [];
        const fq = (x: string | FakeEl): Record<string, unknown> => {
            const e = typeof x === 'string' ? el(x) : x;
            const api: Record<string, unknown> = {
                length: 1,
                val(v?: string) { if (v === undefined) return e.value; e.value = String(v); return api; },
                css(k: string | Record<string, string>, v?: string) { if (typeof k === 'string') { if (v === undefined) return e.style[k]; e.style[k] = v; } else Object.assign(e.style, k); return api; },
                attr(k: string, v?: string) { if (v === undefined) return e.getAttribute(k) ?? undefined; e.attrs[k] = String(v); return api; },
                removeAttr(k: string) { delete e.attrs[k]; return api; },
                html(v?: string) { if (v === undefined) return e.html; e.html = v; return api; },
                prop() { return api; }, focus() { return api; },
                trigger(ev: string) { (e.on[ev] || []).forEach((f) => f.call(e)); return api; },
                off() { return api; },
                on(ev: string, f: (this: FakeEl, e?: unknown) => void) { const k = ev.split('.')[0]!; (e.on[k] = e.on[k] || []).push(f); return api; },
                data() { return e.opts ? {} : undefined; },
                colorpicker(o: unknown, v?: string) {
                    if (typeof o === 'object') { e.opts = o as Record<string, unknown>; return api; }
                    /* the plugin's setValue: it writes its own input (the input option) and sends changeColor */
                    if (o === 'setValue') { e.internal = String(v).toLowerCase(); el(String((e.opts || {})['input'] || '')).value = e.internal; (e.on['changeColor'] || []).forEach((f) => f.call(e, { color: { toHex: () => String(v).toLowerCase() } })); }
                    /* the plugin's hide(): update() writes its own colour (toHex: lowercase) to its input and swatch, then hidePicker, no changeColor */
                    if (o === 'hide') {
                        const h = e.internal || '#ffff00';
                        el(String((e.opts || {})['input'] || '')).value = h; el('.legendSkinColor-picker .input-group-addon i').style['background-color'] = h;
                        (e.on['hidePicker'] || []).forEach((f) => f.call(e, { color: { toHex: () => h } }));
                    }
                    return api;
                }
            };
            return api;
        };
        (fq as unknown as { trim(s: string): string }).trim = (s: string) => String(s).trim();
        const borderCanvas = {};
        const embedOption = {checked: false};
        const mCtx: Record<string, unknown> = {
            $: fq, String, Object, console: { log() { }, warn() { }, error() { } },
            t: { tc2: '#cccccc' }, esc: (s: unknown) => String(s), _sdEscHtml: (k: string) => k,
            _msg: (_t: string, k: string) => k, _getProcessed: () => new Uint8Array([1]), _syncState() { },
            toastr: { warning: (m: string) => { warns.push(m); }, error() { } },
            document: { activeElement: null, getElementById: (id: string) => id === 'legendSkinEmbedBorder' ? embedOption : id === 'legendCanvasModal' ? borderCanvas : null },
            _skinImageSelection: null, _lmSkinEncodeJobId: 7
        };
        mCtx['window'] = Object.assign(mCtx, {
            core: { proxyMobileData: true }, toastr: mCtx['toastr'],
            application: { skinMetaColorHex: uApp.skinMetaColorHex, uploadCustomSkin: (_b: unknown, _n: string, c: string) => { uploads.push(c); return true; } }
        });
        vm.createContext(mCtx);
        let ran = mA > 0 && mB > mA && sA > 0 && sB > sA;
        try { if (ran) vm.runInContext(sourceAst.symbols(upSrc, 'shop-uploader.js').symbol('skinImageBorderChoice') + '\n' + modalSrc.slice(mA, mB) + '\n' + upSrc.slice(sA, sB + 12), mCtx); } catch (e) { ran = false; }
        const hex = el('#legendSkinColorHex'), canon = el('#legendSkinColorModal'), picker = el('.legendSkinColor-picker');
        const type = (v: string) => { hex.value = v; (hex.on['input'] || []).forEach((f) => f.call(hex)); };
        const click = () => (el('#legendSaveBtnModal').on['click'] || []).forEach((f) => f.call(el('#legendSaveBtnModal')));
        const drag = (v: string) => { picker.internal = v; (picker.on['changeColor'] || []).forEach((f) => f.call(picker, { color: { toHex: () => v } })); };
        /* the plugin owns only the value uploaded (its input option) */
        const ownsCanon = !!picker.opts && picker.opts['input'] === '#legendSkinColorModal';
        /* #ABC then #12, blur, click: refused, the draft stays marked */
        type('#ABC'); const abc = canon.value + '/' + el('#legendCanvasModal').style['border-color'];
        type('#12'); hex.blur(); click();
        const r1 = { abc, kept: hex.value, invalid: hex.getAttribute('aria-invalid'), uploads: uploads.length, msg: el('#legendSkinColorMsg').html };
        /* #GGGGGG and a click without blur: refused */
        type('#GGGGGG'); click();
        const r2 = { uploads: uploads.length, invalid: hex.getAttribute('aria-invalid') };
        /* a drag of the picker (the field focused or not) clears the draft; a typed colour then uploads exactly */
        drag('#ff5733');
        const r3 = { field: hex.value, canon: canon.value, invalid: hex.getAttribute('aria-invalid') };
        type('#FF5733'); click();
        /* an invalid value in the uploaded field itself: refused, never yellow */
        canon.value = '#12'; click(); canon.value = '#FF5733';
        /* black: shown and uploaded as #000001, with its line */
        type('#000000'); const blackMsg = el('#legendSkinColorMsg').html; hex.blur(); click();
        const r4 = { uploads: uploads.join(), blackMsg, blackField: hex.value, blackPreview: el('#legendCanvasModal').style['border-color'] };
        check('#271 SC-R01/R02/R03: the real colour binding and Upload click: an invalid HEX draft stays marked (blur, direct click) and no upload starts; a hidden value that is not valid is refused (no yellow); a picker drag writes the field; #ABC is #AABBCC; black is shown, previewed and uploaded as #000001 with its line; the picker owns only the value uploaded',
            ran && ownsCanon && r1.abc === '#AABBCC/#AABBCC' && r1.kept === '#12' && r1.invalid === 'true' && r1.uploads === 0 && r1.msg === 'lmx.sd.hexInvalid' &&
            r2.uploads === 0 && r2.invalid === 'true' && r3.field === '#FF5733' && r3.canon === '#FF5733' && r3.invalid === null &&
            r4.uploads === '#FF5733,#000001' && r4.blackMsg === 'lmx.sd.hexBlack' && r4.blackField === '#000001' && r4.blackPreview === '#000001' && warns.length === 3,
            { ran, ownsCanon, r1, r2, r3, r4, warns });
        /* #271 SC-R05 (review 7751696376): the plugin's hide() (popup closed, window closed, tab change) rewrites its own
         * colour without changeColor: the value uploaded and the swatch stay the colour in use (#FF5733, not #ff5733;
         * black #000001, not #000000); an invalid draft stays as typed and marked */
        const hide = () => { (fq(picker)['colorpicker'] as (o: string) => unknown)('hide'); };
        const swatch = () => el('.legendSkinColor-picker .input-group-addon i').style['background-color'];
        const before = uploads.length;
        type('#FF5733'); hide(); const h1 = canon.value + '/' + swatch(); click();
        drag('#ffff00'); hide(); const h2 = canon.value + '/' + swatch() + '/' + hex.value;
        type('#000000'); hide(); const h3 = canon.value + '/' + swatch(); click();
        type('#12'); hide(); const h4 = hex.value + '/' + hex.getAttribute('aria-invalid') + '/' + el('#legendSkinColorMsg').html + '/' + canon.value; click();
        check('#271 SC-R05: the picker\'s hide() keeps the value uploaded and the swatch canonical (typed #FF5733, a dragged default, black #000001) and an invalid draft marked; uploads go on exactly',
            h1 === '#FF5733/#FF5733' && h2 === '#FFFF00/#FFFF00/#FFFF00' && h3 === '#000001/#000001' && h4 === '#12/true/lmx.sd.hexInvalid/#000001' &&
            uploads.slice(before).join() === '#FF5733,#000001',
            { h1, h2, h3, h4, uploads: uploads.slice(before) });
        // An embedded ring is explicit, never a global metadata conversion, and
        // a stale/mismatched preparation cannot proceed to a paid upload.
        type('#123456'); embedOption.checked = true;
        const beforeEmbed = uploads.length;
        click();
        const missing = uploads.length === beforeEmbed && warns[warns.length - 1] === 'lmx.sd.applyImageBorderFirst';
        mCtx['_skinImageSelection'] = {job: 7, canvas: borderCanvas, border: '#123456'};
        click();
        const prepared = uploads.length === beforeEmbed + 1 && uploads[uploads.length - 1] === '#000001';
        type('#ABCDEF'); click();
        const recolour = uploads.length === beforeEmbed + 1;
        embedOption.checked = false; click();
        const restore = uploads.length === beforeEmbed + 1;
        mCtx['_skinImageSelection'] = {job: 7, canvas: borderCanvas, border: ''};
        click();
        const ordinary = uploads.length === beforeEmbed + 2 && uploads[uploads.length - 1] === '#ABCDEF';
        check('embedded artwork border: explicit preparation required, near-black metadata only for the matching ring, ordinary upload unchanged',
            ran && missing && prepared && recolour && restore && ordinary, {missing, prepared, recolour, restore, ordinary});

    }

    /* ═══ 20. #146 RA-17-01/R1 + RA-17-02 + RA-17-03 + RA-17-05-R1: runtime equipment normalization,
     * delete timerId 0 & recovery guard, >=15s potion queue expiry without shift, and gift claim ownership ═══ */
    {
        const timers = new Map<number, () => void>();
        let nextT = -1; /* ensure first registered handle is 0 (timerId 0 test for RA-17-01/R1) */
        const jq: unknown = new Proxy(function () { }, { get: (_t, k) => (k === 'length' ? 0 : () => jq), apply: () => jq });
        let bannerText = '';
        const $ = (sel: unknown): unknown => sel === '#activeSkinName'
            ? { text: (s: string) => { bannerText = s; return jq; } }
            : sel === '.skin-card'
                ? { filter: () => ({ find: () => ({ prop: () => jq, css: () => jq, text: () => jq }) }), removeClass: () => jq, find: () => jq, each: () => jq }
                : jq;
        let clock = 1000;
        const sctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Object, Array, String, JSON, Reflect, TypeError, Number, Math,
            Date: Object.assign(function () { return new Date(clock); }, { now: () => clock }),
            $, localStorage: { getItem: () => 'skin_legacy', setItem() { }, removeItem() { } },
            toastr: { info() { throw new Error('toast blocked'); }, error() { }, warning() { } },
            application: { user: { skins: { skin_custom_zero: {} } } },
            legendmod: {}, lmAccountReady: () => true, loggedIn: true,
            core: { proxyMobileData: () => true }, mesega: { encode: () => ({ finish: () => new Uint8Array(1) }) },
            setTimeout: (fn: () => void) => { const id = ++nextT; timers.set(id, fn); return id; },
            clearTimeout: (id: number) => { timers.delete(id); },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmT: (k: string) => k, _lmG2Tag: () => '', changeSkin() { }
        };
        sctx['window'] = sctx;
        vm.createContext(sctx);
        vm.runInContext(rd('LMexpress/modules/utils/_namespace.js'), sctx);
        vm.runInContext(rd('LMexpress/modules/shop/skin-equip.js'), sctx);
        vm.runInContext(rd('LMexpress/engine/core/world/proto-skins.js'), sctx);
        vm.runInContext(rd('LMexpress/engine/core/world/proto-economy.js'), sctx);

        /* #311: use the shipped protobuf runtime, not a plain-object substitute:
         * absent uint32 fields read as zero through the prototype. Only observed values can announce a delta. */
        const acProto: Record<string, unknown> = { console };
        acProto['window'] = acProto;
        vm.createContext(acProto);
        vm.runInContext(rd('LMexpress/vendor/protobuf.min.js'), acProto);
        vm.runInContext(rd('LMexpress/proto.decoder.js'), acProto);
        const acType = (acProto['_lmProtoRoot'] as { lookupType(name: string): {
            create(v: Record<string, number>): unknown;
            encode(v: unknown): { finish(): Uint8Array };
            decode(v: Uint8Array): Record<string, unknown>;
        } }).lookupType('actionCountersUpdateField');
        const acDecode = (v: Record<string, number>) => acType.decode(acType.encode(acType.create(v)).finish());
        const acNotices: string[] = [];
        const acCues: unknown[] = [];
        const acApp = sctx["application"] as Record<string, unknown>;
        acApp["_lmPlayQuestCompletionCue"] = (owner: unknown) => acCues.push(owner);
        const acCtx = {
            user: { actionCounters: undefined as unknown, info: null },
            _lmUiNotice(_kind: string, notice: string) { acNotices.push(notice); },
            renderUserInfoPanel() { }
        };
        sctx['Premadeletter123'] = 'LM';
        const acHandler = (sctx['legendmod'] as { _lmProtoActionCounters(this: unknown, u: unknown): void })._lmProtoActionCounters;
        const acPush = (v: Record<string, number>) => {
            acNotices.length = 0;
            acHandler.call(acCtx, acDecode(v));
            return acNotices.map(n => n.slice(n.indexOf('game2.'))).join(',');
        };
        const acFirst = acPush({ questsCompleted: 17, potionsObtained: 2, skinsCreated: 1 });
        const acRepeat = acPush({ questsCompleted: 17, potionsObtained: 2, skinsCreated: 1 });
        const acIncrease = acPush({ questsCompleted: 18, potionsObtained: 2, skinsCreated: 1 });
        const acPartial = acPush({ potionsObtained: 2 });
        const acAfterPartial = acPush({ questsCompleted: 18, potionsObtained: 2, skinsCreated: 1 });
        const acReset = acPush({ questsCompleted: 0, potionsObtained: 0, skinsCreated: 0 });
        const acFromZero = acPush({ questsCompleted: 1, potionsObtained: 1, skinsCreated: 1 });
        acCtx.user.actionCounters = undefined;
        const acNewAccount = acPush({ questsCompleted: 100, potionsObtained: 10, skinsCreated: 2 });
        check('#311 actual proto3 counters: absent fields and first snapshots silent, explicit zero and known increases valid',
            acFirst === '' && acRepeat === '' && acIncrease === 'game2.questCompleted' && acPartial === '' &&
            acAfterPartial === '' && acReset === '' &&
            acFromZero === 'game2.newPotion,game2.questCompleted,game2.skinCreatedShort' && acNewAccount === '' && acCues.length === 2 && acCues.every(owner => owner === acCtx),
            { acFirst, acRepeat, acIncrease, acPartial, acAfterPartial, acReset, acFromZero, acNewAccount, cues: acCues.length });
        delete acApp["_lmPlayQuestCompletionCue"];

        const shop = (sctx['LM'] as { shop: { _getEquippedSkinState(): { status: string; id: string }; updateEquippedSkinUI(): void } }).shop;
        sctx['serverEquippedSkinId'] = undefined;
        const stUnknown = shop._getEquippedSkinState();
        shop.updateEquippedSkinUI();
        const bannerUnknown = bannerText;
        sctx['serverEquippedSkinId'] = 'skin_empty';
        const stNone = shop._getEquippedSkinState();
        sctx['serverEquippedSkinId'] = 'skin_ok';
        const stEq = shop._getEquippedSkinState();
        const eqStateOk = stUnknown.status === 'unknown' && bannerUnknown === 'lmx.sd.unknown' &&
            stNone.status === 'none' && stEq.status === 'equipped' && stEq.id === 'skin_ok';

        /* timerId 0 cleared cleanly by _lmProtoSkinDelete even when toast threw on delete */
        (sctx['deleteCustomSkin'] as (id: string) => void)('skin_custom_zero');
        const hadZero = (sctx['_lmSkinDeleteTimers'] as Record<string, number>)['skin_custom_zero'] === 0 && timers.has(0);
        sctx['serverEquippedSkinId'] = 'skin_custom_zero';
        (sctx['legendmod'] as { _lmProtoSkinDelete(this: { user: { skins: Record<string, unknown> }; _lmVanillaPreviewSync?(): void; createSkinsHTML?(): void; _lmRefreshPurchaseUi?(): void }, s: unknown): void })._lmProtoSkinDelete.call(
            { user: { skins: { skin_custom_zero: {} } }, createSkinsHTML() { throw new Error('ui err'); }, _lmRefreshPurchaseUi() { throw new Error('ui err'); }, _lmVanillaPreviewSync() { } },
            { skinId: 'skin_custom_zero' }
        );
        const delZeroOk = hadZero && !timers.has(0) && sctx['serverEquippedSkinId'] === '';

        /* >=15s potion queue expiry without shifting younger slot 2; legacy fallback ignored */
        const potUpdates: Array<Array<{ slot: number; status: number }>> = [];
        let potProdUpdates = 0;
        const potCtx = {
            user: { potionsStatus: { potion1: { slot: 1, status: 3 }, potion2: { slot: 2, status: 3 }, potion3: { slot: 3, status: 3 } } },
            updatePotions: (l: Array<{ slot: number; status: number }>) => { potUpdates.push(l); },
            updateProducts() { potProdUpdates++; }, _lmUiNotice() { }, _lmUiDocEvent() { }, _lmRefreshPurchaseUi() { }
        };
        sctx['_lmPotionOpens'] = [{ slot: 1, at: clock - 16000, user: true }, { slot: 2, at: clock - 1000, user: false }];
        sctx['_lmLastPotionOpen'] = { slot: 3, at: clock };
        sctx['_userInitiatedPotionOpen'] = true;
        (sctx['legendmod'] as { _lmProtoOpenPotion(this: unknown, u: unknown): void })._lmProtoOpenPotion.call(potCtx, { result: 2 });
        const expiredNoShift = potUpdates.length === 0 && (sctx['_lmPotionOpens'] as Array<{ slot: number }>).map((o) => o.slot).join(',') === '2';
        (sctx['legendmod'] as { _lmProtoOpenPotion(this: unknown, u: unknown): void })._lmProtoOpenPotion.call(potCtx, { result: 2 });
        const potOk = expiredNoShift && potUpdates.length === 1 && potUpdates[0]!.map((p) => p.slot + ':' + p.status).join(',') === '1:3,2:2,3:3';
        /* Obsolete-epoch head drains BEFORE updateProducts and does not contaminate active account */
        Object.assign(sctx['legendmod'] as object, { socket: sctx['legendmod'], _connectSeq: 2, _lmAccountResponseEpoch: 2 });
        sctx['_lmPotionOpens'] = [{ slot: 1, at: clock - 500, user: true, sock: sctx['legendmod'], seq: 2, epoch: 1 }];
        const prodBeforePotEpoch = potProdUpdates;
        (sctx['legendmod'] as { _lmProtoOpenPotion(this: unknown, u: unknown): void })._lmProtoOpenPotion.call(potCtx, { result: 1, productUpdates: [{ origin: 14 }], userPotions: [] });
        const potEpochDrained = potProdUpdates === prodBeforePotEpoch && (sctx['_lmPotionOpens'] as unknown[]).length === 0;
        Object.assign(sctx['legendmod'] as object, { socket: undefined, _connectSeq: 0, _lmAccountResponseEpoch: 0 });

        /* _lmProtoClaimGifts requires nonempty productUpdates, drains stale tombstones before updateProducts, and settles after >=30s same-socket */
        const g1 = { facebookIdFrom: 'fb1' };
        sctx['_lmUserGifts'] = { claimable: [g1] };
        sctx['_lmGiftClaimPending'] = { from: 'fb1', at: clock, list: sctx['_lmUserGifts'], items: [g1], ownerCurrent: () => false };
        let prodUpdated = 0;
        (sctx['legendmod'] as { _lmProtoClaimGifts(this: unknown, u: unknown): void })._lmProtoClaimGifts.call({
            updateProducts() { prodUpdated++; }, _lmUiNotice() { }, _lmRefreshPurchaseUi() { }
        }, { productUpdates: [{ origin: 1 }] });
        const staleKept = prodUpdated === 0 && sctx['_lmGiftClaimPending'] === null && (sctx['_lmUserGifts'] as { claimable: unknown[] }).claimable.length === 1;
        sctx['_lmGiftClaimPending'] = { from: 'fb1', at: clock - 40000, list: sctx['_lmUserGifts'], items: [g1], ownerCurrent: () => true };
        (sctx['legendmod'] as { _lmProtoClaimGifts(this: unknown, u: unknown): void })._lmProtoClaimGifts.call({
            updateProducts() { prodUpdated++; }, _lmUiNotice() { }, _lmRefreshPurchaseUi() { }
        }, { productUpdates: [] });
        const emptyNoSettle = (sctx['_lmUserGifts'] as { claimable: unknown[] }).claimable.length === 1;
        (sctx['legendmod'] as { _lmProtoClaimGifts(this: unknown, u: unknown): void })._lmProtoClaimGifts.call({
            updateProducts() { prodUpdated++; }, _lmUiNotice() { }, _lmRefreshPurchaseUi() { }
        }, { productUpdates: [{ origin: 1 }] });
        const validSettled = prodUpdated >= 1 && (sctx['_lmUserGifts'] as { claimable: unknown[] }).claimable.length === 0;

        check('#146 RA-17-01/R1 + RA-17-02 + RA-17-03 + RA-17-05-R1: normalized equipment state, timerId 0 delete settlement, >=15s potion expiry without shift, and gift ownership settlement',
            eqStateOk && delZeroOk && potOk && potEpochDrained && staleKept && emptyNoSettle && validSettled,
            { eqStateOk, delZeroOk, potOk, potEpochDrained, staleKept, emptyNoSettle, validSettled });

        /* A07-03: direct application.claimGifts enforces single-flight admission, rolls back on transport failure,
         * and same-socket tombstone blocks overlap until _lmProtoClaimGifts drains it before updateProducts */
        const appAstClaim = sourceAst.symbols(rd('LMexpress/engine/core/app/app-skin-upload.js'), 'app-skin-upload.js');
        const ecoAstClaim = sourceAst.symbols(rd('LMexpress/engine/core/world/proto-economy.js'), 'proto-economy.js');
        const sockA = { id: 'sockA' }, sockB = { id: 'sockB' };
        let gTransport = false, gSendCount = 0, gEpoch = 1, gProdUpdates = 0, gClaimedNotices = 0;
        const gCtx = vm.createContext({
            console: { log() { }, warn() { } }, Date, Object, Array, Set, lmT: (k: string) => k, _lmG2Tag: () => '',
            legendmod: { socket: sockA, _connectSeq: 1, _lmAccountResponseEpoch: 1, _lmAccountResponseContext: () => { const ep = gEpoch; return () => gEpoch === ep; } }
        }) as vm.Context & Record<string, unknown>;
        gCtx['window'] = gCtx;
        const gObj = vm.runInContext('({' + appAstClaim.symbol('claimGifts') + ',' + appAstClaim.symbol('_lmAcctCtx') + ',' + ecoAstClaim.symbol('_lmProtoClaimGifts') + '})', gCtx) as {
            claimGifts(ids: string[], m?: unknown): boolean; _lmProtoClaimGifts(u: unknown): void; sendProto(): boolean; updateProducts(): void; _lmUiNotice(): void;
        };
        Object.assign(gObj, {
            sendProto: () => { gSendCount++; return gTransport; },
            updateProducts: () => { gProdUpdates++; },
            _lmUiNotice: () => { gClaimedNotices++; }
        });
        const failRolledBack = gObj.claimGifts(['g1']) === false && gCtx['_lmGiftClaimPending'] === null;
        gTransport = true;
        const firstSent = gObj.claimGifts(['g1']) === true && !!gCtx['_lmGiftClaimPending'];
        const secondBlocked = gObj.claimGifts(['g1']) === false && gSendCount === 2;
        gEpoch = 2; /* Account switched on same socket A before opcode 101 arrives: stale request blocks & drains cleanly */
        const tombBlocked = gObj.claimGifts(['g2']) === false;
        gObj._lmProtoClaimGifts({ productUpdates: [{ origin: 1 }] });
        const tombDrainedCleanly = gCtx['_lmGiftClaimPending'] === null && gProdUpdates === 0 && gClaimedNotices === 0;
        /* New socket replaces any stuck same-socket tombstone */
        (gCtx['_lmGiftClaimPending'] as unknown) = { at: Date.now(), sock: sockA, seq: 1, epoch: 2, ownerCurrent: () => false };
        (gCtx['legendmod'] as { socket: unknown; _connectSeq: number }).socket = sockB;
        (gCtx['legendmod'] as { socket: unknown; _connectSeq: number })._connectSeq = 2;
        const newSockSent = gObj.claimGifts(['g3']) === true;
        check('A07-03: direct claimGifts rollback, single-flight blocking, same-socket epoch tombstone drain, and reconnect recovery',
            failRolledBack && firstSent && secondBlocked && tombBlocked && tombDrainedCleanly && newSockSent,
            { failRolledBack, firstSent, secondBlocked, tombBlocked, tombDrainedCleanly, newSockSent });
        /* #229 E1: an unanswered claim on the same socket blocks for 30 s only (it used to block until a reconnect) */
        const e1Pend = gCtx['_lmGiftClaimPending'] as { at: number };
        e1Pend.at = Date.now() - 29000;
        const e1Young = gObj.claimGifts(['g4']) === false && gCtx['_lmGiftClaimPending'] === e1Pend;
        e1Pend.at = Date.now() - 31000;
        const e1Sends = gSendCount;
        const e1Old = gObj.claimGifts(['g4']) === true && gSendCount === e1Sends + 1 && gCtx['_lmGiftClaimPending'] !== e1Pend;
        (gCtx['_lmGiftClaimPending'] as { at: number }).at = Date.now() + 60000;
        const e1Clock = gObj.claimGifts(['g5']) === true;
        check('#229 E1: an unanswered gift claim blocks a new one for 30 s on the same socket, then counts as failed (also a clock that went back)',
            e1Young && e1Old && e1Clock, { e1Young, e1Old, e1Clock });
    }

    /* ═══ 21. #182 / #209 the special-effects Shop window (shop.js + shopscript.js + team-panels.js + app-ppv7.js):
     * Use / Stop through application.setLocalSpecialEffect (storage-resilient, immediate local visual without
     * ogarioWS, entitlement checks, animated->static safety, no chat/Socket3 leaks), and the window itself on a
     * small DOM: catalogue tiles never move (SHOP-R02/R03), selected and in-use marks from the state (R08/R09),
     * a refused effect is no success, scoped close and Esc (R05), stale opens ignored (R04), and shop.js's
     * free animated list neither grows nor takes the players' animations (R10) ═══ */
    {
        const J = (v: unknown): string => JSON.stringify(v);
        /* a small DOM: elements with attributes, classes, children, events, cloneNode and the selectors the
         * Shop uses (descendant combinator; tag, #id, .class, [attr], [attr="v"]) */
        type MiniEl = {
            tagName: string; attrs: Record<string, string>; children: MiniEl[]; parentNode: MiniEl | null; text: string;
            style: Record<string, string>; ls: Record<string, Array<{ fn: (e: unknown) => void; cap: boolean }>>;
            classList: { add(...c: string[]): void; remove(...c: string[]): void; toggle(c: string, on?: boolean): boolean; contains(c: string): boolean };
            isConnected: boolean; value: string; disabled: boolean;
            querySelector(s: string): MiniEl | null; querySelectorAll(s: string): MiniEl[];
            appendChild(c: MiniEl): MiniEl; removeChild(c: MiniEl): MiniEl; cloneNode(deep?: boolean): MiniEl;
            [k: string]: unknown;
        };
        type Doc = { body: MiniEl; activeElement: MiniEl | null };
        let docRef: Doc | null = null;
        type Compound = { tag: string; id: string; cls: string[]; attrs: Array<[string, string | null]> };
        const compound = (s: string): Compound => {
            const m: Compound = { tag: '', id: '', cls: [], attrs: [] };
            const re = /([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g;
            let x: RegExpExecArray | null;
            while ((x = re.exec(s))) {
                if (x[1]) m.tag = x[1].toUpperCase(); else if (x[2]) m.id = x[2]; else if (x[3]) m.cls.push(x[3]); else m.attrs.push([x[4]!, x[5] === undefined ? null : x[5]]);
            }
            return m;
        };
        const matchOne = (el: MiniEl, c: Compound): boolean => (!c.tag || el.tagName === c.tag) && (!c.id || el.attrs['id'] === c.id) &&
            c.cls.every((k) => el.classList.contains(k)) && c.attrs.every(([k, v]) => k in el.attrs && (v === null || el.attrs[k] === v));
        const matches = (el: MiniEl, sel: string): boolean => {
            const parts = sel.trim().split(/\s+/).map(compound);
            if (!matchOne(el, parts[parts.length - 1]!)) return false;
            let i = parts.length - 2, p = el.parentNode;
            while (i >= 0 && p) { if (matchOne(p, parts[i]!)) i--; p = p.parentNode; }
            return i < 0;
        };
        const all = (root: MiniEl, sel: string): MiniEl[] => {
            const out: MiniEl[] = [];
            const walk = (e: MiniEl): void => { for (const c of e.children) { if (matches(c, sel)) out.push(c); walk(c); } };
            walk(root);
            return out;
        };
        const mk = (tag: string, attrs: Record<string, string> = {}, ...kids: MiniEl[]): MiniEl => {
            const el = {
                tagName: tag.toUpperCase(), attrs: Object.assign({}, attrs), children: [] as MiniEl[], parentNode: null as MiniEl | null, text: '',
                style: {} as Record<string, string>, ls: {} as Record<string, Array<{ fn: (e: unknown) => void; cap: boolean }>>,
                value: '', disabled: false
            } as unknown as MiniEl;
            const cls = (): string[] => (el.attrs['class'] || '').split(/\s+/).filter(Boolean);
            el.classList = {
                add: (...c: string[]) => { el.attrs['class'] = Array.from(new Set(cls().concat(c))).join(' '); },
                remove: (...c: string[]) => { el.attrs['class'] = cls().filter((k) => !c.includes(k)).join(' '); },
                toggle: (c: string, on?: boolean) => { const want = on === undefined ? !cls().includes(c) : on; if (want) el.classList.add(c); else el.classList.remove(c); return want; },
                contains: (c: string) => cls().includes(c)
            };
            Object.defineProperties(el, {
                id: { get: () => el.attrs['id'] || '' },
                className: { get: () => el.attrs['class'] || '', set: (v: string) => { el.attrs['class'] = v; } },
                title: { get: () => el.attrs['title'] || '', set: (v: string) => { el.attrs['title'] = String(v); } },
                alt: { get: () => el.attrs['alt'] || '', set: (v: string) => { el.attrs['alt'] = String(v); } },
                firstChild: { get: () => el.children[0] || null },
                textContent: { get: () => el.text + el.children.map((c) => c['textContent']).join(''), set: (v: string) => { el.children = []; el.text = String(v); } },
                isConnected: { get: () => { let p: MiniEl | null = el; while (p) { if (docRef && p === docRef.body) return true; p = p.parentNode; } return false; } }
            });
            el['getAttribute'] = (k: string) => (k in el.attrs ? el.attrs[k] : null);
            el['setAttribute'] = (k: string, v: string) => { el.attrs[k] = String(v); };
            el['removeAttribute'] = (k: string) => { delete el.attrs[k]; };
            el.appendChild = (c: MiniEl) => { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = el; el.children.push(c); return c; };
            el.removeChild = (c: MiniEl) => { el.children = el.children.filter((k) => k !== c); c.parentNode = null; return c; };
            el.querySelectorAll = (s: string) => all(el, s);
            el.querySelector = (s: string) => all(el, s)[0] || null;
            el['closest'] = (s: string) => { let p: MiniEl | null = el; while (p) { if (matches(p, s)) return p; p = p.parentNode; } return null; };
            el['contains'] = (o: MiniEl | null) => { let p = o; while (p) { if (p === el) return true; p = p.parentNode; } return false; };
            el['addEventListener'] = (t: string, fn: (e: unknown) => void, cap?: boolean) => { (el.ls[t] = el.ls[t] || []).push({ fn, cap: !!cap }); };
            el['removeEventListener'] = (t: string, fn: (e: unknown) => void) => { el.ls[t] = (el.ls[t] || []).filter((l) => l.fn !== fn); };
            el['dispatchEvent'] = (ev: { type: string }) => { for (const l of (el.ls[ev.type] || []).slice()) l.fn(ev); return true; };
            el['focus'] = () => { if (docRef) docRef.activeElement = el; };
            el.cloneNode = () => {
                const c = mk(tag, el.attrs);
                c.text = el.text;
                for (const k of el.children) c.appendChild(k.cloneNode(true));
                return c;
            };
            for (const k of kids) el.appendChild(k);
            return el;
        };
        /* an event from a target up to the root, capture listeners first (as the browser runs them) */
        const fire = (target: MiniEl, type: string): void => {
            const chain: MiniEl[] = [];
            for (let p: MiniEl | null = target; p; p = p.parentNode) chain.push(p);
            let stopped = false;
            const ev = { type, target, key: '', preventDefault() { }, stopPropagation() { stopped = true; } };
            for (const p of chain.slice().reverse()) for (const l of (p.ls[type] || []).slice()) if (l.cap) l.fn(ev);
            for (const p of chain) { if (stopped) break; for (const l of (p.ls[type] || []).slice()) if (!l.cap) l.fn(ev); }
        };
        const tile = (name: string): MiniEl => mk('div', { class: 'skin-box' }, mk('img', { class: 'lazy', name, 'data-original': 'https://www.legendmod.ml/x/' + name + '.png' }));
        const CAT: Record<string, string[]> = { imgur: ['Hat', 'King', 'NotAnEffect'], lowres: ['Close'], animatedLikeGif: ['bomb'], free: ['Byzantium', 'SantaHat'] };
        const buildShop = (openId: number): MiniEl => mk('div', { id: 'LMShop', 'data-lm-open': String(openId) },
            mk('button', { id: 'CloseLMShop' }),
            mk('div', { id: 'LMShop3' },
                mk('div', { id: 'nav' },
                    mk('a', { href: '#imgur', class: 'active' }), mk('a', { href: '#lowres' }), mk('a', { href: '#animatedLikeGif' }), mk('a', { href: '#free' }), mk('a', { href: '#vanillaskins' }),
                    mk('input', { id: 'skin-url' }), mk('button', { id: 'UseEffect' }), mk('button', { id: 'UseEffect2' })),
                ...Object.keys(CAT).map((id) => mk('div', { id, class: 'skins-wrapper', 'data-lm-cat': id }, ...CAT[id]!.map(tile))),
                mk('div', { id: 'vanillaskins', class: 'skins-wrapper', 'data-lm-inuse': '1' })));
        const body = mk('body');
        const otherBackdrop = mk('div', { class: 'modal-backdrop' });
        body.appendChild(otherBackdrop);
        body.attrs['class'] = 'modal-open';
        const doc = {
            body, activeElement: null as MiniEl | null, hidden: false,
            getElementById: (id: string) => all(body, '#' + id)[0] || null,
            createElement: (t: string) => mk(t),
            getElementsByClassName: () => [], querySelectorAll: () => []
        };
        docRef = doc;

        const ppv7Src = rd('LMexpress/engine/core/app/app-ppv7.js').replace(/\r\n/g, '\n');
        const ppv7Ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        const store = Object.create(null) as Record<string, string>;
        let throwSet = false;
        let throwRem = false;
        let chatLeaks = 0;
        const spfxOutSent: ArrayBuffer[] = [];
        const specialEffectPlayers: Record<string, string> = {};
        const animatedSkins: Record<string, unknown> = {
            legend_clan: { id: 'legend_clan', frames: ['f1', 'f2'] },
            bomb: { id: 'bomb', frames: ['b1', 'b2'] }
        };
        let nickVal = 'ShopTester';
        let clanVal = '';
        const toasts: string[] = [];
        const winLs: Record<string, Array<(e: unknown) => void>> = {};
        const hookLs: Record<string, Array<(d: unknown) => void>> = {};
        const makeJq = (sel: unknown): Record<string, unknown> => {
            const o: Record<string, unknown> = {
                val: (v?: unknown) => {
                    if (v !== undefined) { if (sel === '#nick') nickVal = String(v); return o; }
                    if (sel === '#nick') return nickVal;
                    if (sel === '#clantag') return clanVal;
                    return '';
                },
                css: () => o, on: () => o, remove: () => o, length: 0
            };
            return o;
        };
        const shopCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Math, String, Array, Object, Number, JSON, Date, Set, RegExp, DataView, ArrayBuffer, Uint8Array, Promise,
            btoa: (s: string) => Buffer.from(s, 'latin1').toString('base64'),
            atob: (s: string) => Buffer.from(s, 'base64').toString('latin1'),
            setTimeout: () => 0, clearTimeout() { },
            localStorage: {
                getItem: (k: string) => k in store ? store[k] : null,
                setItem: (k: string, v: string) => { if (throwSet) throw new Error('quota'); store[k] = v; },
                removeItem: (k: string) => { if (throwRem) throw new Error('blocked'); delete store[k]; }
            },
            $: makeJq,
            jQuery: makeJq,
            document: doc,
            addEventListener: (t: string, fn: (e: unknown) => void) => { (winLs[t] = winLs[t] || []).push(fn); },
            removeEventListener: (t: string, fn: (e: unknown) => void) => { winLs[t] = (winLs[t] || []).filter((f) => f !== fn); },
            toastr: {
                warning: (m: string) => { toasts.push('w:' + m); },
                info: (m: string) => { toasts.push('i:' + m); },
                success: (m: string) => { toasts.push('s:' + m); },
                error: (m: string) => { toasts.push('e:' + m); }
            },
            lmT: (k: string) => k,
            lmUtil: testHelpers.realLmUtil(() => shopCtx['localStorage']), /* the real window.lmUtil over this localStorage */
            ogarioWS: { readyState: 1, sendSpfxNow: (b: ArrayBuffer) => { spfxOutSent.push(b); return true; } },
            LMPractice: { on: false },
            lmSessionType: () => 'live',
            ogario: { gameMode: ':ffa', serverIP: 'ws://1.2.3.4:443', serverToken: 'r1' },
            ogarcopythelb: { nick: 'ShopTester', clanTag: '', customColor: '#ff0000' },
            defaultSettings: { splitRangeColor: '#00cc88' },
            legendmod: { sendChatInvisibleData() { chatLeaks++; }, sendMessage() { chatLeaks++; } },
            SpecialEffectPlayers: specialEffectPlayers,
            animatedskins: animatedSkins,
            animateCustomSkin: (nick: string, id: string) => { animatedSkins[nick] = { id, frames: (animatedSkins[id] as { frames: string[] }).frames }; },
            proLicenceUID: null as string | null,
            clanTagLc: Buffer.from('ZZX', 'latin1').toString('base64'),
            tempAnimatedCoolArray: ['bomb'],
            _lmShopOpenId: 1,
            Event: function (this: { type: string }, t: string) { this.type = t; },
            skins: [],
            /* lib-guard.js-shaped hooks: the Shop follows localSpfxChange of setLocalSpecialEffect */
            _lmHooks: {
                on: (n: string, f: (d: unknown) => void) => { (hookLs[n] = hookLs[n] || []).push(f); },
                off: (n: string, f: (d: unknown) => void) => { hookLs[n] = (hookLs[n] || []).filter((k) => k !== f); },
                has: (n: string) => !!(hookLs[n] || []).length,
                emit: (n: string, d: unknown) => { (hookLs[n] || []).slice().forEach((f) => f(d)); }
            }
        };
        shopCtx['window'] = shopCtx;
        shopCtx['LM'] = shopCtx['legendmod'];
        vm.createContext(shopCtx);
        const appCode = ['_lmIsSpfxFormatValid', '_lmSpfxCatalogReady', '_lmIsSpfxIdValid', '_lmCanUseSpecialEffect',
            '_lmSetSpfxSlot', '_lmApplySpfxBindings', 'setLocalSpecialEffect', 'syncSpecialEffect', 'sendPlayerNick']
            .map((n) => ppv7Ast.symbol('application/' + n)).join(',\n');
        vm.runInContext('var application = ({' + appCode + ', lastSentNick: "ShopTester", serverIP: "ws://1.2.3.4:443", serverToken: "r1", teamPlayers: [], sendPlayerData: function(o, k, v) { this[k] = v; }});\n' +
            'function showSuccess(m) { toastr.success(m); }\n' +
            'function showFail(m) { toastr.warning(m); }\n' +
            'function clearTextBox() { }\n', shopCtx);
        vm.runInContext(rd('LMexpress/engine/core/ui/team-panels.js'), shopCtx, { filename: 'team-panels.js' });
        vm.runInContext(rd('LMexpress/shop/shopscript.js'), shopCtx, { filename: 'shopscript.js' });
        const W = shopCtx as { _lmShopInit(id: number): void; _lmShopClose(): void; _lmShopOpenId: number };
        const opener = mk('button', { id: 'lm-shop-open' });
        body.appendChild(opener);
        doc.activeElement = opener;
        let shop = buildShop(1);
        body.appendChild(shop);
        /* a stale open (a newer one started) binds nothing; then the real one, once */
        W._lmShopOpenId = 2;
        W._lmShopInit(1);
        const staleIgnored = !(shop.ls['click'] || []).length;
        W._lmShopOpenId = 1;
        W._lmShopInit(1);
        W._lmShopInit(1);
        /* review 7644274748 R1: nothing on window here (the keys and Esc are shop.js's, per open), one hook listener */
        const initOnce = (shop.ls['click'] || []).length === 1 && !(winLs['keydown'] || []).length && (hookLs['localSpfxChange'] || []).length === 1;
        const one = (s: string): MiniEl => shop.querySelector(s)!;
        const catalogue = (): string => Object.keys(CAT).map((id) => id + ':' + one('#' + id).querySelectorAll('.skin-box img').map((i) => i.attrs['name']).join(',')).join('|');
        const before = catalogue();
        const pick = (name: string): void => fire(shop.querySelectorAll('[data-lm-cat] img').filter((i) => i.attrs['name'] === name)[0]!, 'click');
        const use = (): void => fire(one('#UseEffect'), 'click');
        const stop = (): void => fire(one('#UseEffect2'), 'click');
        const inUseNames = (): string[] => one('[data-lm-inuse]').querySelectorAll('.skin-box').map((b) => b.attrs['data-name'] || '');
        const marked = (cls: string): string[] => shop.querySelectorAll('[data-lm-cat] .skin-box').filter((b) => b.classList.contains(cls)).map((b) => b.attrs['data-name'] || '');
        const appFull = shopCtx['application'] as {
            lastSentNick: string; _lmLocalSpfx?: string;
            _lmCanUseSpecialEffect(id: string): boolean; _lmIsSpfxIdValid(id: string): boolean;
            setLocalSpecialEffect(id: string | null): boolean; sendPlayerNick(): void;
        };

        /* the #182 checks through the window's own controls */
        throwSet = true;
        shopCtx['ogarioWS'] = null;
        pick('Byzantium'); use();
        const freeWithStorageErr = specialEffectPlayers['ShopTester'] === 'Byzantium';
        throwRem = true;
        stop();
        const stopWithStorageErr = !('ShopTester' in specialEffectPlayers);
        throwSet = false; throwRem = false;
        shopCtx['ogarioWS'] = { readyState: 1, sendSpfxNow: (b: ArrayBuffer) => { spfxOutSent.push(b); return true; } };
        (shopCtx['application'] as { socket?: unknown }).socket = shopCtx['ogarioWS'];
        toasts.length = 0;
        pick('Hat');
        /* review 7650841371 SHOP-F05: Use is off for a Premium only selection, the reason in its tooltip (the
         * application still refuses a Use that comes anyway) */
        const f05Locked = one('#UseEffect').disabled === true && one('#UseEffect').attrs['title'] === 'shop.locked';
        use();
        const premiumBlocked = f05Locked && !('ShopTester' in specialEffectPlayers) && toasts.join() === 'w:shop.notPremium' && marked('lm-shop-locked').includes('Hat');
        shopCtx['proLicenceUID'] = 'LIC1';
        use();
        const premiumWithLic = specialEffectPlayers['ShopTester'] === 'Hat' && spfxOutSent.length > 0;
        pick('bomb'); use();
        const animUsed = specialEffectPlayers['ShopTester'] === 'bomb' && (animatedSkins['ShopTester'] as { id?: string })?.id === 'bomb';
        shopCtx['proLicenceUID'] = null;
        pick('SantaHat'); use();
        const repeatFreeSwitch = specialEffectPlayers['ShopTester'] === 'SantaHat' && animatedSkins['ShopTester'] === null &&
            !!(animatedSkins['bomb'] as { id?: string })?.id && !!(animatedSkins['legend_clan'] as { id?: string })?.id;
        /* SPFX-R01 */
        store['isActualUsingSpecialEffectsSkin'] = 'Hat';
        throwRem = true;
        spfxOutSent.length = 0;
        stop();
        (shopCtx['repeatSendingSpecialSkins'] as () => void)();
        (shopCtx['repeatSendingSpecialSkins'] as () => void)();
        const stopPermanent = !('ShopTester' in specialEffectPlayers) && !spfxOutSent.some((b) => new DataView(b).byteLength > 2);
        throwRem = false;
        throwSet = true;
        shopCtx['proLicenceUID'] = 'LIC1';
        pick('King'); use();
        (shopCtx['repeatSendingSpecialSkins'] as () => void)();
        (shopCtx['repeatSendingSpecialSkins'] as () => void)();
        const switchResilient = specialEffectPlayers['ShopTester'] === 'King';
        const spfxR01Ok = stopPermanent && switchResilient;
        /* SPFX-R02 */
        throwSet = false;
        spfxOutSent.length = 0;
        appFull.setLocalSpecialEffect('Hat');
        appFull.setLocalSpecialEffect('Hat');
        appFull.setLocalSpecialEffect('Hat');
        (shopCtx['repeatSendingSpecialSkins'] as () => void)();
        appFull.sendPlayerNick();
        appFull.sendPlayerNick();
        const spfxR02Ok = spfxOutSent.length === 1;
        /* SPFX-R04 */
        appFull.lastSentNick = 'ShopTester';
        (shopCtx['ogarcopythelb'] as { nick: string }).nick = 'FreshNick';
        nickVal = 'FreshNick';
        shopCtx['proLicenceUID'] = null;
        appFull.setLocalSpecialEffect('SantaHat');
        const spfxR04Ok = specialEffectPlayers['FreshNick'] === 'SantaHat' && !('ShopTester' in specialEffectPlayers);
        appFull.setLocalSpecialEffect(null);
        (shopCtx['ogarcopythelb'] as { nick: string }).nick = 'ShopTester';
        nickVal = 'ShopTester';
        appFull.lastSentNick = 'ShopTester';
        nickVal = 'Shop℄'; clanVal = 'ZZX';
        const clanAllowed = appFull._lmCanUseSpecialEffect('Hat') && appFull._lmCanUseSpecialEffect('ChristmasHat');
        clanVal = 'WRONG';
        const wrongClanBlocked = !appFull._lmCanUseSpecialEffect('Hat') && !appFull._lmCanUseSpecialEffect('ChristmasHat') &&
            appFull._lmIsSpfxIdValid('ChristmasHat') &&
            rd('LMexpress/shop/shop.js').indexOf('name="ChristmasHat"') !== -1 &&
            rd('LMexpress/engine/core/world/cell-model.js').indexOf('iconSpecialSkinEffectsChristmasHat') !== -1 &&
            appFull._lmCanUseSpecialEffect('bomb') && appFull._lmCanUseSpecialEffect('Byzantium');
        nickVal = 'ShopTester'; clanVal = '';
        check('#182 shopscript + team-panels + app-ppv7 spfc: SPFX-R01/R02/R04, storage-resilient Use/Stop, immediate local visual without ogarioWS, entitlement checks, animated->static safety, zero chat/Socket3 leaks',
            freeWithStorageErr && stopWithStorageErr && premiumBlocked && premiumWithLic && animUsed && repeatFreeSwitch &&
            spfxR01Ok && spfxR02Ok && spfxR04Ok && clanAllowed && wrongClanBlocked && chatLeaks === 0,
            { freeWithStorageErr, stopWithStorageErr, premiumBlocked, premiumWithLic, animUsed, repeatFreeSwitch, spfxR01Ok, spfxR02Ok, spfxR04Ok, clanAllowed, wrongClanBlocked, chatLeaks, toasts: toasts.slice(-3) });

        /* #209 SHOP-R02/R03/R08/R09: 36 Use / switch / Stop steps over every category; the catalogue keeps
         * its tiles, order and categories, "In use" holds one copy of the effect in use, the marks follow */
        shopCtx['proLicenceUID'] = 'LIC1';
        const seq = ['Hat', 'King', 'Close', 'bomb', 'Byzantium', 'SantaHat'];
        let marksOk = true;
        for (let i = 0; i < 36; i++) {
            const n = seq[i % seq.length]!;
            if (i % 5 === 4) {
                stop();
                marksOk = marksOk && inUseNames().length === 0 && marked('lm-shop-equipped').length === 0 && one('#UseEffect2').disabled === true;
                continue;
            }
            pick(n); use();
            marksOk = marksOk && appFull._lmLocalSpfx === n && J(inUseNames()) === J([n]) && J(marked('lm-shop-equipped')) === J([n]) &&
                J(marked('lm-shop-selected')) === J([n]) && one('#skin-url').value === n && one('#UseEffect').disabled === true;
        }
        const catalogueKept = catalogue() === before;
        /* a selection is not the effect in use: pick another, the old one stays marked as used */
        const usedNow = appFull._lmLocalSpfx || '';
        pick(usedNow === 'Close' ? 'King' : 'Close');
        const selApart = marked('lm-shop-selected').length === 1 && J(marked('lm-shop-equipped')) === J([usedNow]) && one('#UseEffect').disabled === false &&
            !('title' in one('#UseEffect').attrs);
        /* a refused effect (not a valid one) is no success and keeps the effect in use; Use is off for it (SHOP-F05) */
        toasts.length = 0;
        pick('NotAnEffect');
        const f05Invalid = one('#UseEffect').disabled === true && one('#UseEffect').attrs['title'] === 'shop.useFailed';
        use();
        const refused = f05Invalid && appFull._lmLocalSpfx === usedNow && J(toasts) === J(['w:shop.useFailed']) && !toasts.some((t) => t.indexOf('shop.activated') >= 0);
        /* the effect in use is not offered in this Shop: its name in "In use", no catalogue tile marked */
        appFull.setLocalSpecialEffect('Vip');
        (shopCtx['startSpecialEffectSkin'] as () => void)();
        const foreign = J(inUseNames()) === J(['Vip']) && marked('lm-shop-equipped').length === 0;
        /* the shop is still open after all of it, tiles keep their pictures (lazy loading by the browser) */
        const stillOpen = shop.isConnected && shop.querySelectorAll('[data-lm-cat] img').every((i) => i.attrs['loading'] === 'lazy' && !!i.attrs['src']);
        check('#209 SHOP-R02/R03/R08/R09 36 Use / switch / Stop steps: catalogue tiles stay (order, categories), "In use" is a copy from the state, selected and used marked apart, a refused or foreign effect handled, the window stays open',
            marksOk && catalogueKept && selApart && refused && foreign && stillOpen && staleIgnored && initOnce,
            { marksOk, catalogueKept, selApart, refused, foreign, stillOpen, staleIgnored, initOnce, toasts: toasts.slice(-2) });

        /* #209 SHOP-R05: Esc and the close path remove only the Shop and its own key listener; another
         * window's backdrop and the body's modal-open stay; the focus goes back; a second close is harmless */
        const navLinks = one('#nav').querySelectorAll('a');
        fire(navLinks[2]!, 'click');
        const catSwitch = one('#animatedLikeGif').style['display'] === '' && one('#imgur').style['display'] === 'none' && navLinks[2]!.attrs['aria-current'] === 'true' &&
            !('aria-current' in navLinks[0]!.attrs) && !('aria-selected' in navLinks[2]!.attrs);
        /* the close tells shop.js's listeners of this open (its Esc on window) that the window goes */
        let closeTold = 0;
        (shop['addEventListener'] as (t: string, f: () => void) => void)('lm-shop-close', () => { closeTold++; });
        W._lmShopClose();
        const escClosed = !shop.isConnected && closeTold === 1 && !(hookLs['localSpfxChange'] || []).length && otherBackdrop.isConnected &&
            body.classList.contains('modal-open') && doc.activeElement === opener;
        W._lmShopClose();
        shopCtx['proLicenceUID'] = null;
        shop = buildShop(2);
        /* review R5: a picture that failed before the init (a cached failure) is marked too */
        const hatImg = shop.querySelectorAll('[data-lm-cat] img').filter((i) => i.attrs['name'] === 'Hat')[0]!;
        hatImg.attrs['src'] = hatImg.attrs['data-original']!;
        Object.assign(hatImg, { complete: true, naturalWidth: 0 });
        body.appendChild(shop);
        W._lmShopOpenId = 2;
        W._lmShopInit(2);
        /* the effect in use (Vip) is not offered here: In use shows it, nothing is selected, Use stays off */
        const reopenMarks = J(inUseNames()) === J(['Vip']) && one('#skin-url').value === '' && one('#UseEffect').disabled === true;
        const tileOf = (n: string): MiniEl => one('[data-lm-cat]').parentNode!.querySelectorAll('[data-lm-cat] .skin-box').filter((b) => b.attrs['data-name'] === n)[0]!;
        const hatTile = tileOf('Hat'), badTile = tileOf('NotAnEffect');
        const r5 = {
            cachedFail: hatTile.classList.contains('lm-shop-img-failed') && hatTile.querySelectorAll('.lm-shop-name').map((x) => x['textContent']).join() === 'Hat',
            lockedLabel: hatTile.classList.contains('lm-shop-locked') && hatTile.attrs['aria-label'] === 'Hat - shop.locked - shop.imageFailed',
            invalidLabel: badTile.classList.contains('lm-shop-invalid') && !badTile.classList.contains('lm-shop-locked') && badTile.attrs['aria-label'] === 'NotAnEffect - shop.useFailed'
        };
        /* review R3: the effect in use changed elsewhere (no Shop call): the marks follow while it is open */
        shopCtx['proLicenceUID'] = 'LIC1';
        appFull.setLocalSpecialEffect('Close');
        const follows = J(inUseNames()) === J(['Close']) && J(marked('lm-shop-equipped')) === J(['Close']);
        /* review 7650841371 SHOP-F04: the effect in use sits in a hidden category and the picture of its "In use"
         * copy fails: its catalogue tile is marked too, "In use" is made once more without the picture, and a
         * redraw keeps that copy (no new copy, no new request) */
        const inUseBox = one('[data-lm-inuse]');
        const copy1 = inUseBox.children[0]!;
        (shopCtx['startSpecialEffectSkin'] as () => void)();
        const keptOnRedraw = inUseBox.children[0] === copy1;
        fire(copy1.querySelector('img')!, 'error');
        const copy2 = inUseBox.children[0]!;
        (shopCtx['startSpecialEffectSkin'] as () => void)();
        appFull.setLocalSpecialEffect('Close');
        const f04 = {
            keptOnRedraw,
            srcMarked: tileOf('Close').classList.contains('lm-shop-img-failed') && tileOf('Close').attrs['aria-label'] === 'Close - shop.imageFailed',
            rebuiltOnce: copy2 !== copy1 && !copy2.querySelector('img') && copy2.querySelectorAll('.lm-shop-name').length === 1,
            stable: inUseBox.children[0] === copy2 && inUseBox.children.length === 1
        };
        /* review R3: a Stop the application refuses changes nothing (the stored choice stays) and is told */
        const realSet = appFull.setLocalSpecialEffect;
        appFull.setLocalSpecialEffect = () => false;
        store['isActualUsingSpecialEffectsSkin'] = 'Close';
        toasts.length = 0;
        stop();
        const stopRefused = store['isActualUsingSpecialEffectsSkin'] === 'Close' && J(toasts) === J(['w:shop.useFailed']) && J(inUseNames()) === J(['Close']);
        appFull.setLocalSpecialEffect = realSet;
        W._lmShopClose();
        const closed = !shop.isConnected && !(winLs['keydown'] || []).length && !(hookLs['localSpfxChange'] || []).length;
        check('#209 SHOP-R05 scoped close: the close removes only the Shop and its listeners (tells shop.js\'s), other backdrops and body classes stay, focus returns; categories switch; a reopen restores the marks from the state',
            catSwitch && escClosed && closed && reopenMarks, { catSwitch, escClosed, closed, reopenMarks });
        check('#209 review R3/R5: the marks follow a change made elsewhere, a refused Stop keeps the choice, an effect not offered is not selected; a cached failed picture shows the name, locked and unknown effects told apart in the label',
            follows && stopRefused && Object.values(r5).every(Boolean), Object.assign({ follows, stopRefused }, r5));
        check('#209 review 7650841371 SHOP-F04: a failed picture of the "In use" copy marks its catalogue tile, "In use" is made once more without it, redraws keep the copy',
            Object.values(f04).every(Boolean), f04);
        /* review R4: a free animated effect is free from its definition, without the Shop's list of the open */
        const listNow = shopCtx['tempAnimatedCoolArray'];
        shopCtx['tempAnimatedCoolArray'] = [];
        shopCtx['proLicenceUID'] = null;
        animatedSkins['Only_For_Shiro'] = { id: 'Only_For_Shiro', frames: [{ id: 'x' }] };
        animatedSkins['star'] = { id: 'star', frames: [{ id: 's1' }] };
        const r4 = {
            def: appFull._lmCanUseSpecialEffect('star'),
            shiro: !appFull._lmCanUseSpecialEffect('Only_For_Shiro'),
            nickKey: !appFull._lmCanUseSpecialEffect('ShopTester'),
            premium: !appFull._lmCanUseSpecialEffect('Hat')
        };
        delete animatedSkins['Only_For_Shiro'];
        delete animatedSkins['star'];
        shopCtx['tempAnimatedCoolArray'] = listNow;
        check('#209 review R4: a free animated effect (a definition) is usable without the Shop opened; restricted ones, a player\'s running animation under a nick and Premium ones are not',
            Object.values(r4).every(Boolean), r4);

        /* #209 SHOP-R10 + R05/R06/R07 in shop.js: its free animated list is made again on each open from the
         * definitions only (a player's running animation under a nick is no catalogue entry), it does not
         * grow; the window goes on <body> with its own backdrop and one close path; the stylesheet is scoped */
        const shopJs = rd('LMexpress/shop/shop.js');
        const appended: string[] = [];
        let closes = 0;
        /* the window each open puts in the page (its listeners), the window's own listeners (capture flag) */
        type ShopJsEl = {
            isConnected: boolean; ls: Record<string, Array<(e: unknown) => void>>; addEventListener(t: string, f: (e: unknown) => void): void;
            querySelector(s: string): { focus(o?: unknown): void } | null; contains(o: unknown): boolean; dispatchEvent(ev: { type: string }): boolean;
        };
        /* the page's document (shop.js reads its focus and the script tag that runs it) */
        const sdoc: { getElementById(id: string): ShopJsEl | null; activeElement: unknown; body: unknown; currentScript: unknown } = {
            getElementById: (id: string) => (id === 'LMShop' ? curShop : null), activeElement: null, body: { body: true }, currentScript: null
        };
        const mkShopEl = (): ShopJsEl => {
            const e: ShopJsEl = {
                isConnected: true, ls: {}, addEventListener: (t, f) => { (e.ls[t] = e.ls[t] || []).push(f); },
                /* its close button, which takes the focus */
                querySelector: (q) => (q === '#CloseLMShop' ? { focus: () => { sdoc.activeElement = e; } } : null),
                contains: (o) => o === e,
                dispatchEvent: (ev) => { (e.ls[ev.type] || []).slice().forEach((f) => f(ev)); return true; }
            };
            return e;
        };
        let curShop: ShopJsEl | null = null;
        const sWin: Array<{ t: string; fn: (e: unknown) => void; cap: boolean }> = [];
        const shielded: unknown[] = [];
        const pend: Array<{ res: () => void; rej: (e: unknown) => void }> = [];
        const inits: number[] = [];
        const sToasts: string[] = [];
        const closeBtn: Array<(e: unknown) => void> = [];
        /* the shared modal Tab trap (modal-chrome.js LM.ui.trapFocus): each open's trap and whether it is still on */
        const sTraps: Array<{ box: unknown; win: unknown; on: boolean }> = [];
        const liveTraps = (): Array<{ box: unknown; win: unknown; on: boolean }> => sTraps.filter((t) => t.on);
        const closeShop = (el: ShopJsEl | null): void => {
            if (!el || !el.isConnected) return;
            (el.ls['lm-shop-close'] || []).slice().forEach((f) => f({ type: 'lm-shop-close' }));
            el.isConnected = false;
        };
        const sjq = (sel: unknown): Record<string, unknown> => {
            const o: Record<string, unknown> = {
                val: () => (sel === '#nick' ? 'Tester' : ''),
                append: (h: string) => { if (sel === 'body') { appended.push(h); curShop = mkShopEl(); } return o; },
                after: (h: string) => { appended.push('AFTER:' + h); return o; },
                remove: () => { if (sel && typeof sel === 'object') (sel as ShopJsEl).isConnected = false; return o; },
                on: (_t: string, fn: (e: unknown) => void) => { if (sel === '#CloseLMShop' && typeof fn === 'function') closeBtn.push(fn); return o; },
                css: () => o, children: () => o, length: 0
            };
            return o;
        };
        const sctx: Record<string, unknown> = {
            console, Object, Array, String, JSON, Promise, encodeURIComponent,
            $: sjq, jQuery: sjq,
            animatedskins: {
                bomb: { id: 'bomb', frames: [{ id: 'b1' }] }, star: { id: 'star', frames: [{ id: 's1' }] },
                SomeNick: { id: 'bomb', frames: [{ id: 'b1' }] }, gone: null
            },
            tempAnimatedCoolArray: ['stale', 'bomb'],
            /* shopscript.js's close: tells the open's listeners, takes the window out */
            _lmShopClose: () => { closes++; closeShop(curShop); },
            _lmShopInit: (id: number) => { inits.push(id); },
            _lmLoader: { load: () => new Promise<void>((res, rej) => { pend.push({ res, rej }); }) },
            document: sdoc,
            Event: function (this: { type: string }, t: string) { this.type = t; },
            addEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => { sWin.push({ t, fn, cap: !!cap }); },
            removeEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => {
                const i = sWin.findIndex((l) => l.t === t && l.fn === fn && l.cap === !!cap);
                if (i >= 0) sWin.splice(i, 1);
            },
            LM: {
                ui: {
                    shield: (el: unknown) => { shielded.push(el); },
                    trapFocus: (box: unknown, win?: unknown) => { const t = { box, win, on: true }; sTraps.push(t); return () => { t.on = false; }; }
                }
            },
            toastr: { error: (m: string) => { sToasts.push('e:' + m); } },
            lmT: (k: string) => k,
            OgVer: '9.9'
        };
        sctx['window'] = sctx;
        vm.createContext(sctx);
        /* the real window controller and its close route (modal-chrome.js, #266 FX-UI-19): the Shop's close key and focus
         * return; routed(): the windows on the route */
        const mcA = sourceAst.symbols(rd('LMexpress/modules/theme/modal-chrome.js'), 'modal-chrome.js');
        vm.runInContext(['focusBack', 'overlayEsc', 'LmCloseRoute', 'closeRoute', 'LmWindowControl'].map((n) => mcA.symbol(n)).join('\n') +
            '\nLM.ui.windowControl = function (o) { return new LmWindowControl(o); };\nLM.ui.focusBack = focusBack;', sctx);
        const routed = (): number => vm.runInContext('closeRoute.list.length', sctx) as number;
        const arrRef = sctx['tempAnimatedCoolArray'];
        for (let i = 0; i < 3; i++) vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        const html = appended[appended.length - 1] || '';
        const css = rd('LMexpress/css/specialeffects.css');
        const cssRules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0]!.trim()).filter(Boolean);
        const r10 = { arr: sctx['tempAnimatedCoolArray'], same: sctx['tempAnimatedCoolArray'] === arrRef, tiles: (html.match(/name="bomb"/g) || []).length };
        const shopJsOk = {
            r10: J(r10.arr) === J(['bomb', 'star']) && r10.same && r10.tiles === 1,
            body: appended.length === 3 && !appended.some((h) => h.indexOf('AFTER:') === 0) && closes === 3,
            ownBackdrop: !/\.modal-backdrop'\)\.remove|modal-open/.test(shopJs) && !/onclick=/.test(shopJs) && /role="dialog" aria-modal="true"/.test(html),
            theme: /lm-modal-container lm-w/.test(html) && /background: var\(--lm-w-bg, var\(--lm-pc,#00243e\)\) !important/.test(html) && /var\(--lm-w-head/.test(html),
            noWait: !/setTimeout/.test(rd('LMexpress/shop/shopscript.js')) && /L\.load\('lmShopScript'/.test(shopJs) && !/lazyload/.test(shopJs),
            cats: ['data-lm-cat="premium"', 'data-lm-cat="watermarks"', 'data-lm-cat="animated"', 'data-lm-cat="free"', 'data-lm-inuse="1"'].every((a) => html.indexOf(a) >= 0),
            scopedCss: cssRules.length > 10 && cssRules.every((r) => r.split(',').every((p) => /^#LMShop\b/.test(p.trim())))
        };
        check('#209 SHOP-R10/R05/R06/R07 shop.js: free animated list rebuilt from definitions (no growth, no nick entries), window on <body> with its own backdrop, one close path, theme of the windows, no fixed wait, scoped stylesheet',
            Object.values(shopJsOk).every(Boolean), Object.assign({}, shopJsOk, { r10 }));

        /* #209 review R1/R2/R4/R6: per open, from the window's insertion (shopscript.js may still be loading) */
        const escLs = (): Array<{ t: string; fn: (e: unknown) => void; cap: boolean }> => sWin.filter((l) => l.t === 'keydown');
        const lastShop = curShop as ShopJsEl | null;
        const r1: Record<string, boolean> = {
            /* the closed opens took their Esc off; the open one has one, on window in capture (before the game's handler) */
            oneEsc: routed() === 1 && escLs().length === 1 && !!escLs()[0]?.cap,
            shield: shielded.length === 3 && shielded[2] === lastShop,
            /* a key pressed in the window does not reach the game's document handler */
            keysStay: (() => { let st = false; (lastShop ? lastShop.ls['keydown'] || [] : []).forEach((f) => f({ key: 'w', stopPropagation() { st = true; } })); return st; })(),
            /* an empty definitions table keeps the free animated list (R4) */
            backdrop: /class="lm-shop-backdrop"/.test(html) && !/class="modal-backdrop/.test(html)
        };
        /* a stale open's script load: nothing is initialised for it */
        pend[0]?.res();
        pend[2]?.res();
        await Promise.resolve(); await Promise.resolve();
        r1['staleInit'] = J(inits) === J([sctx['_lmShopOpenId']]);
        /* Esc (also before the script answered): closes this open, prevented and kept from the game; its listener goes */
        let escPrev = false, escStop = false;
        escLs()[0]?.fn({ key: 'Escape', keyCode: 27, preventDefault() { escPrev = true; }, stopPropagation() { escStop = true; } });
        r1['escCloses'] = escPrev && escStop && closes === 4 && !!lastShop && !lastShop.isConnected && routed() === 0;
        /* a failed script load: told, the inert window goes with its Esc */
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        const failShop = curShop as ShopJsEl | null;
        const hadEsc = routed() === 1;
        pend[pend.length - 1]?.rej(new Error('offline'));
        await Promise.resolve(); await Promise.resolve();
        r1['failClosed'] = hadEsc && !!failShop && !failShop.isConnected && routed() === 0 && J(sToasts) === J(['e:lmx.ex.shopLoadFailed']);
        /* R4: no definitions at all: the free animated list is not emptied */
        const keepArr = (sctx['tempAnimatedCoolArray'] as string[]).slice();
        sctx['animatedskins'] = {};
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        r1['emptyDefsKeep'] = J(sctx['tempAnimatedCoolArray']) === J(keepArr) && keepArr.length > 0;
        check('#209 review R1/R2/R4/R6 shop.js per open: Esc on window in capture and the keys kept in the window from its insertion, the shield, a stale load initialises nothing, a failed load closes the window and tells it, no definitions keep the free list, its own backdrop class',
            Object.values(r1).every(Boolean), r1);

        /* #209 review 7650841371 SHOP-F01: a shop.js run whose Shop button request already ended (its tag marked
         * data-lm-req, the loading mark gone or the tag out of the page) builds nothing; the current request, a
         * tag of an older loader (no mark) and a run without a tag build the window */
        sctx['animatedskins'] = { bomb: { id: 'bomb', frames: [{ id: 'b1' }] } };
        const runWith = (tag: unknown): number => {
            const n = appended.length;
            sdoc.currentScript = tag;
            try { vm.runInContext(shopJs, sctx, { filename: 'shop.js' }); } finally { sdoc.currentScript = null; }
            return appended.length - n;
        };
        const reqTag = (attrs: Record<string, string>, connected: boolean): unknown => ({
            id: 'lm-shop-script', isConnected: connected,
            hasAttribute: (k: string) => k in attrs, getAttribute: (k: string) => (k in attrs ? attrs[k] : null)
        });
        const f01 = {
            timedOut: runWith(reqTag({ 'data-lm-req': '1' }, false)) === 0,
            superseded: runWith(reqTag({ 'data-lm-req': '2', 'data-lm-loading': '1' }, false)) === 0,
            current: runWith(reqTag({ 'data-lm-req': '3', 'data-lm-loading': '1' }, true)) === 1,
            olderLoader: runWith(reqTag({}, false)) === 1,
            noTag: runWith(null) === 1
        };
        check('#209 review 7650841371 SHOP-F01: a late shop.js of an ended Shop button request (timed out, failed or replaced) builds no window; the current request, an older loader\'s tag and no tag do',
            Object.values(f01).every(Boolean), f01);

        /* SHOP-F02/F03: before shopscript.js ever loaded (no _lmShopClose), every way a window goes (its close
         * button, a newer open) takes its Esc listener off at once, without a key, and gives the focus back to the
         * opener; the focus goes into the window when it is inserted */
        const keepClose = sctx['_lmShopClose'];
        delete sctx['_lmShopClose'];
        const shopOpener = { isConnected: true, getClientRects: (): unknown[] => [1], focus: (): void => { sdoc.activeElement = shopOpener; } };
        const f02 = { closeButton: true, focusIn: true, focusBack: true, replaced: false, noLeft: false };
        for (let i = 0; i < 5; i++) {
            sdoc.activeElement = shopOpener;
            vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
            const s5 = curShop as ShopJsEl | null;
            f02.focusIn = f02.focusIn && !!s5 && sdoc.activeElement === s5;
            closeBtn[closeBtn.length - 1]?.({ preventDefault() { } });
            f02.closeButton = f02.closeButton && !!s5 && !s5.isConnected && routed() === 0;
            f02.focusBack = f02.focusBack && sdoc.activeElement === shopOpener;
        }
        sdoc.activeElement = shopOpener;
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        const firstOpen = curShop as ShopJsEl | null;
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        const secondOpen = curShop as ShopJsEl | null;
        f02.replaced = !!firstOpen && !firstOpen.isConnected && !!secondOpen && secondOpen.isConnected && routed() === 1;
        closeBtn[closeBtn.length - 1]?.({ preventDefault() { } });
        f02.noLeft = routed() === 0 && !!secondOpen && !secondOpen.isConnected;
        /* SHOP-F03 (Tab containment, review 7651190722): each open sets the one shared modal trap on its window when
         * it is inserted (also before shopscript.js loaded) and every way the window goes takes it off: the close
         * button and a newer open before shopscript.js, a failed load, shopscript.js's close */
        const f03 = { trapOnOpen: false, onePerOpen: false, closeButton: false, replaced: false, failedLoad: false, shopscriptClose: false };
        const opensBefore = sTraps.length;
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        const t1 = curShop as ShopJsEl | null;
        f03.trapOnOpen = liveTraps().length === 1 && liveTraps()[0]?.win === t1 && liveTraps()[0]?.box === t1;
        f03.onePerOpen = sTraps.length === opensBefore + 1;
        closeBtn[closeBtn.length - 1]?.({ preventDefault() { } });
        f03.closeButton = liveTraps().length === 0;
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        f03.replaced = liveTraps().length === 1 && liveTraps()[0]?.win === curShop;
        closeBtn[closeBtn.length - 1]?.({ preventDefault() { } });
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        pend[pend.length - 1]?.rej(new Error('offline'));
        await Promise.resolve(); await Promise.resolve();
        f03.failedLoad = liveTraps().length === 0;
        sctx['_lmShopClose'] = keepClose;
        vm.runInContext(shopJs, sctx, { filename: 'shop.js' });
        const hadTrap = liveTraps().length === 1;
        (sctx['_lmShopClose'] as () => void)();
        f03.shopscriptClose = hadTrap && liveTraps().length === 0;
        check('#209 review 7650841371 SHOP-F03: Tab / Shift+Tab stay in the Shop window (the shared LM.ui.trapFocus, one per open, from its insertion), released on its close, a newer open, a failed load and shopscript.js\'s close',
            Object.values(f03).every(Boolean), f03);
        check('#209 review 7650841371 SHOP-F02/F03: before shopscript.js loaded, a close or a newer open removes the window\'s Esc listener at once (5 opens and closes, no key) and gives the focus back; the focus is in the window from its insertion',
            Object.values(f02).every(Boolean), f02);

        /* #209 review 7657326433 SHOP-F07/F08 in one page with the real window stack (winstack.js escFor, the Esc and
         * Tab arbiter) and the real shared Tab trap (modal-chrome.js trapFocus): an older Esc window, opened first,
         * with its own Esc listener and Tab trap; then the Shop while shopscript.js is still loading. Esc closes the
         * Shop only (not the older window under it), Tab / Shift+Tab cycle in the Shop and the older trap does not
         * act, the focus goes back to the opener. The same with a rejected and a replaced load. A load that fails
         * while another dialog is in front leaves that dialog's focus alone; a removed or hidden opener gets none */
        {
            type FN = {
                id: string; nodeType: number; parentElement: unknown; isConnected: boolean; display: string; z: number; tabIndex: number;
                _lmEsc?: boolean; kids: FN[]; ls: Record<string, Array<(e: unknown) => void>>; classes: string[]; rects: boolean;
                style: { props: Record<string, [string, string]>; getPropertyValue(k: string): string; getPropertyPriority(k: string): string; setProperty(k: string, v: string, p?: string): void; removeProperty(k: string): void };
                classList: { contains(c: string): boolean }; children: FN[]; previousElementSibling: null;
                querySelector(q: string): FN | null; querySelectorAll(q: string): FN[]; getClientRects(): unknown[]; contains(o: unknown): boolean;
                focus(o?: unknown): void; addEventListener(t: string, f: (e: unknown) => void): void; dispatchEvent(ev: { type: string }): boolean;
            };
            const body2: { children: FN[] } = { children: [] };
            type L2 = { t: string; fn: (e: unknown) => void; cap: boolean };
            const winLs: L2[] = [], docLs: L2[] = [];
            const doc2: Record<string, unknown> = {
                body: body2, documentElement: {}, activeElement: null, currentScript: null,
                addEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => { docLs.push({ t, fn, cap: !!cap }); },
                removeEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => { const i = docLs.findIndex((l) => l.t === t && l.fn === fn && l.cap === !!cap); if (i >= 0) docLs.splice(i, 1); },
                getElementById: (id: string) => body2.children.find((c) => c.id === id && c.isConnected) || null
            };
            let focusCalls: string[] = [];
            const mkN = (id: string, z: number, classes: string[], kids: FN[] = []): FN => {
                const props: Record<string, [string, string]> = {};
                const e: FN = {
                    id, nodeType: 1, parentElement: null, isConnected: true, display: 'block', z, tabIndex: classes.includes('stop') ? 0 : -1, kids, ls: {}, classes, rects: true,
                    style: { props, getPropertyValue: (k) => (props[k] ? props[k][0] : ''), getPropertyPriority: (k) => (props[k] ? props[k][1] : ''),
                        setProperty: (k, v, p) => { props[k] = [v, p || '']; }, removeProperty: (k) => { delete props[k]; } },
                    classList: { contains: (c: string) => e.classes.includes(c) },
                    children: kids, previousElementSibling: null,
                    querySelector: (q: string) => { const all = deep(e); const m = q.charAt(0) === '#' ? all.find((n) => n.id === q.slice(1)) : all.find((n) => n.classes.includes(q.slice(1))); return m || null; },
                    querySelectorAll: () => deep(e).filter((n) => n.classes.includes('stop')),
                    getClientRects: () => (e.rects && e.display !== 'none' ? [1] : []),
                    contains: (o: unknown) => o === e || deep(e).includes(o as FN),
                    focus: () => { focusCalls.push(e.id); doc2['activeElement'] = e; },
                    addEventListener: (t, f) => { (e.ls[t] = e.ls[t] || []).push(f); },
                    dispatchEvent: (ev) => { (e.ls[ev.type] || []).slice().forEach((f) => f(ev)); return true; }
                };
                kids.forEach((k) => { k.parentElement = e; });
                return e;
            };
            const deep = (n: FN): FN[] => n.kids.reduce((a: FN[], k) => a.concat([k], deep(k)), []);
            let mo2: ((list: unknown[]) => void) | null = null;
            const addRoot = (n: FN) => { n.parentElement = body2; n.isConnected = true; body2.children.push(n); if (mo2) mo2([{ type: 'childList', addedNodes: [n], removedNodes: [] }]); };
            const dropRoot = (n: FN) => { const i = body2.children.indexOf(n); if (i >= 0) body2.children.splice(i, 1); n.isConnected = false; deep(n).forEach((k) => { k.isConnected = false; }); if (mo2) mo2([{ type: 'childList', addedNodes: [], removedNodes: [n] }]); };
            let shopN: FN | null = null;
            const shopCloses: Array<(e: unknown) => void> = [];
            const pend2: Array<{ res: () => void; rej: (e: unknown) => void }> = [];
            const toasts2: string[] = [];
            const sjq2 = (sel: unknown): Record<string, unknown> => {
                const o: Record<string, unknown> = {
                    val: () => '', css: () => o, children: () => o, length: 0, after: () => o,
                    append: () => {
                        if (sel === 'body') {
                            const close = mkN('CloseLMShop', 0, ['stop']), tile = mkN('tile', 0, ['stop']);
                            const content = mkN('content', 1051, ['modal-content', 'lm-modal-container'], [close, tile]);
                            shopN = mkN('LMShop', 1050, ['modal'], [content]);
                            addRoot(shopN);
                        }
                        return o;
                    },
                    remove: () => { if (sel && typeof sel === 'object') dropRoot(sel as FN); return o; },
                    on: (_t: string, fn: (e: unknown) => void) => { if (sel === '#CloseLMShop') shopCloses.push(fn); return o; }
                };
                return o;
            };
            const p2: Record<string, unknown> = {
                console, Object, Array, String, JSON, Promise, encodeURIComponent, parseInt, isNaN, Math,
                $: sjq2, jQuery: sjq2, animatedskins: {}, tempAnimatedCoolArray: [],
                _lmShopInit: () => { }, _lmLoader: { load: () => new Promise<void>((res, rej) => { pend2.push({ res, rej }); }) },
                document: doc2, Event: function (this: { type: string }, t: string) { this.type = t; },
                addEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => { winLs.push({ t, fn, cap: !!cap }); },
                removeEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => { const i = winLs.findIndex((l) => l.t === t && l.fn === fn && l.cap === !!cap); if (i >= 0) winLs.splice(i, 1); },
                getComputedStyle: (n: FN) => ({ zIndex: n.style.props['z-index'] ? n.style.props['z-index'][0] : String(n.z), position: 'fixed', display: n.display, visibility: 'visible', pointerEvents: 'auto' }),
                MutationObserver: function (this: { observe(): void }, cb: (list: unknown[]) => void) { mo2 = cb; this.observe = () => { }; },
                toastr: { error: (m: string) => { toasts2.push(m); } }, lmT: (k: string) => k, OgVer: '9.9', innerWidth: 1200, innerHeight: 800
            };
            p2['window'] = p2;
            vm.createContext(p2);
            /* the older window, in the page before the stack loads (tracked first) */
            const lowerBtn = mkN('lowerBtn', 0, ['stop']), lowerBtn2 = mkN('lowerBtn2', 0, ['stop']);
            const lower = mkN('lower', 1060, ['lm-modal-container'], [lowerBtn, lowerBtn2]);
            lower._lmEsc = true;
            addRoot(lower);
            vm.runInContext(rd('LMexpress/modules/winstack.js'), p2, { filename: 'winstack.js' });
            const mcAst = sourceAst.symbols(rd('LMexpress/modules/theme/modal-chrome.js'), 'modal-chrome.js');
            /* the Tab trap, the window controller and its close route (#266 FX-UI-19: the Shop's close key and focus return) */
            vm.runInContext('var ' + mcAst.symbol('TAB_STOPS').replace(/^var\s+/, '') + ';\n' + mcAst.symbol('trapFocus') + '\n' +
                ['focusBack', 'overlayEsc', 'LmCloseRoute', 'closeRoute', 'LmWindowControl'].map((n) => mcAst.symbol(n)).join('\n') +
                '\nwindow.LM = { ui: { trapFocus: trapFocus, shield: function () { }, focusBack: focusBack, windowControl: function (o) { return new LmWindowControl(o); } } };', p2, { filename: 'modal-chrome.js#trapFocus' });
            const ws2 = p2['LMWinStack'] as { escFor(el: unknown, e?: unknown): boolean };
            let lowerEscs = 0;
            p2['addEventListener'] && (p2['addEventListener'] as (t: string, f: (e: unknown) => void, c: boolean) => void)('keydown', (e: unknown) => {
                const k = e as { key?: string };
                if (k.key === 'Escape' && lower.isConnected && ws2.escFor(lower, e)) lowerEscs++;
            }, true);
            const untrapLower = (p2['LM'] as { ui: { trapFocus(b: unknown, w: unknown): () => void } }).ui.trapFocus(lower, lower);
            /* a key press: window capture listeners, then document capture ones unless stopped (all on one target run) */
            const press = (key: string, shift?: boolean): void => {
                let stopped = false;
                const ev = { key, keyCode: key === 'Escape' ? 27 : key === 'Tab' ? 9 : 0, shiftKey: !!shift, preventDefault() { }, stopPropagation() { stopped = true; } };
                winLs.filter((l) => l.t === 'keydown' && l.cap).slice().forEach((l) => l.fn(ev));
                if (stopped) return;
                docLs.filter((l) => l.t === 'keydown' && l.cap).slice().forEach((l) => l.fn(ev));
            };
            /* the windows on the close route (#266 FX-UI-19: one key listener; a closed Shop is off the route) */
            const shopEsc = (): number => vm.runInContext('closeRoute.list.length', p2) as number;
            const baseEsc = 0;
            const open = (): FN | null => { vm.runInContext(shopJs, p2, { filename: 'shop.js' }); return shopN; };
            const f07: Record<string, boolean> = {};
            lowerBtn.focus();
            const s1 = open();
            f07['flagAtInsert'] = !!s1 && s1._lmEsc === true && pend2.length === 1;
            f07['focusIn'] = doc2['activeElement'] === (s1 && s1.querySelector('#CloseLMShop'));
            f07['shopInFront'] = !!s1 && ws2.escFor(s1) === true && ws2.escFor(lower) === false;
            focusCalls = [];
            const tileN = s1 && s1.querySelector('#tile');
            if (tileN) doc2['activeElement'] = tileN;
            press('Tab');
            f07['tabWraps'] = doc2['activeElement'] === (s1 && s1.querySelector('#CloseLMShop')) && !focusCalls.includes('lowerBtn');
            press('Tab', true);
            f07['shiftTabWraps'] = doc2['activeElement'] === tileN && !focusCalls.includes('lowerBtn2');
            press('Escape');
            f07['escShopOnly'] = lowerEscs === 0 && !!s1 && !s1.isConnected && lower.isConnected && shopEsc() === baseEsc;
            f07['focusBack'] = doc2['activeElement'] === lowerBtn;
            /* a rejected load: the Shop goes, the older window stays and gets its focus back */
            const s2 = open();
            pend2[pend2.length - 1]?.rej(new Error('offline'));
            await Promise.resolve(); await Promise.resolve();
            f07['rejected'] = !!s2 && !s2.isConnected && lower.isConnected && lowerEscs === 0 && toasts2.length === 1 && doc2['activeElement'] === lowerBtn && shopEsc() === baseEsc;
            /* a replaced load: Esc closes the newer Shop only */
            const s3 = open(), s4 = open();
            press('Escape');
            f07['replaced'] = !!s3 && !s3.isConnected && !!s4 && !s4.isConnected && lower.isConnected && lowerEscs === 0 && shopEsc() === baseEsc;
            /* a load that succeeds (shopscript.js's init would set the flag again): Esc still the Shop's */
            const s5 = open();
            pend2[pend2.length - 1]?.res();
            await Promise.resolve(); await Promise.resolve();
            press('Escape');
            f07['loaded'] = !!s5 && !s5.isConnected && lower.isConnected && lowerEscs === 0;
            /* the older window's own Esc after the Shop went: its own again */
            press('Escape');
            f07['lowerAfter'] = lowerEscs === 1;
            /* F08: a dialog opened over the pending Shop has the focus when the Shop's load fails: it keeps it */
            const s6 = open();
            const upBtn = mkN('upBtn', 0, ['stop']), upper = mkN('upper', 1070, ['lm-modal-container'], [upBtn]);
            upper._lmEsc = true; addRoot(upper); upBtn.focus();
            focusCalls = [];
            pend2[pend2.length - 1]?.rej(new Error('offline'));
            await Promise.resolve(); await Promise.resolve();
            const f08: Record<string, boolean> = { underAnother: !!s6 && !s6.isConnected && doc2['activeElement'] === upBtn && focusCalls.length === 0 };
            dropRoot(upper);
            /* a removed opener and a hidden opener get no focus */
            const gone = mkN('gone', 0, ['stop']); gone.focus();
            const s7 = open(); gone.isConnected = false; focusCalls = [];
            if (shopCloses.length) shopCloses[shopCloses.length - 1]!({ preventDefault() { } });
            f08['removedOpener'] = !!s7 && !s7.isConnected && !focusCalls.includes('gone');
            lowerBtn.rects = false; lowerBtn.focus();
            const s8 = open(); focusCalls = [];
            if (shopCloses.length) shopCloses[shopCloses.length - 1]!({ preventDefault() { } });
            f08['hiddenOpener'] = !!s8 && !s8.isConnected && !focusCalls.includes('lowerBtn');
            lowerBtn.rects = true;
            /* #209 browser check: a pointer click on the Shop button leaves the focus nowhere (every .btn blurs on
             * mouseup, app-ui-bindings.js), so shop.js saw no opener and the focus went to the page. A request of the
             * Shop button's loader tag gets that button back after a failed load and a close before shopscript.js
             * loaded; a hidden Shop button gets nothing; a script tag that is not the loader's keeps no opener */
            const shopBtn = mkN('LegendmodShop', 0, ['btn']);
            addRoot(shopBtn);
            /* the loader's tag of a request still loading (the mark goes at its load, after the run) */
            const reqTag = { id: 'lm-shop-script', isConnected: true, hasAttribute: (a: string) => a === 'data-lm-req' || a === 'data-lm-loading', getAttribute: (a: string) => (a === 'data-lm-loading' ? '1' : a === 'data-lm-req' ? '1' : null) };
            const blurredOpen = (): FN | null => { doc2['currentScript'] = reqTag; doc2['activeElement'] = body2; const s = open(); doc2['currentScript'] = null; return s; };
            const fBtn: Record<string, boolean> = {};
            const b1 = blurredOpen(); focusCalls = [];
            pend2[pend2.length - 1]?.rej(new Error('offline'));
            await Promise.resolve(); await Promise.resolve();
            fBtn['failedLoad'] = !!b1 && !b1.isConnected && doc2['activeElement'] === shopBtn;
            const b2 = blurredOpen();
            if (shopCloses.length) shopCloses[shopCloses.length - 1]!({ preventDefault() { } });
            fBtn['closedWhileLoading'] = !!b2 && !b2.isConnected && doc2['activeElement'] === shopBtn;
            shopBtn.rects = false;
            const b3 = blurredOpen(); focusCalls = [];
            if (shopCloses.length) shopCloses[shopCloses.length - 1]!({ preventDefault() { } });
            fBtn['hiddenButton'] = !!b3 && !b3.isConnected && !focusCalls.includes('LegendmodShop');
            shopBtn.rects = true;
            doc2['activeElement'] = body2;
            const b4 = open(); focusCalls = [];
            if (shopCloses.length) shopCloses[shopCloses.length - 1]!({ preventDefault() { } });
            fBtn['otherTag'] = !!b4 && !b4.isConnected && !focusCalls.includes('LegendmodShop');
            dropRoot(shopBtn);
            check('#209 browser check: a Shop opened by a pointer click on the Shop button (its focus taken by the .btn mouseup blur) gives the focus back to that button after a failed load and a close while shopscript.js loads; a hidden button or another script tag gets none',
                Object.values(fBtn).every(Boolean), fBtn);
            untrapLower();
            check('#209 review 7657326433 SHOP-F07: with an older Esc window open (its Esc listener and Tab trap first), the Shop opened while shopscript.js loads owns Esc and Tab from its insertion (the real winstack.js escFor and modal-chrome.js trapFocus): Esc closes the Shop only, Tab / Shift+Tab cycle in it, the focus goes back to the opener; the same after a rejected, a replaced and a successful load',
                Object.values(f07).every(Boolean), f07);
            check('#209 review 7657326433 SHOP-F08: a Shop load that fails under another dialog leaves that dialog\'s focus alone; a removed or hidden opener gets no focus',
                Object.values(f08).every(Boolean), f08);
        }

        /* SHOP-F06: the definitions of the free animated effects (animated-skins.js) are a blocking script of
         * play.html, run before any Shop can open: the category is complete when it is built */
        const f06 = /<script src="[^"?]*\/LMexpress\/modules\/skins\/animated-skins\.js"><\/script>/.test(rd('play.html'));
        check('#209 review 7650841371 SHOP-F06: animated-skins.js is a blocking script of play.html (no async or defer), so the Shop never opens before the definitions', f06);
    }

    /* The Shop button (BeforeLegendmodShop, shop-loader.js) runs shop.js again on every click, one request at
     * a time. jQuery's append() never lets the browser load a script element: it inserts it disabled and
     * fetches the src itself (_evalUrl, checked in the vendored jQuery below), so the element's load / error
     * handlers never ran and its loading mark stayed: every click after the first returned at once. The tag
     * is added by the DOM; its load clears the mark, its error is told and the next click asks again. */
    {
        const J = (v: unknown): string => JSON.stringify(v);
        const jq = rd('lib/jquery-3.8.0.min.js');
        interface ShopTag { id: string; type: string; src: string; attrs: Record<string, string>; onload: (() => void) | null; onerror: (() => void) | null; parentNode: unknown; setAttribute(k: string, v: string): void; getAttribute(k: string): string | null; removeAttribute(k: string): void; remove(): void }
        const added: ShopTag[] = [], jqAppended: unknown[] = [], toasts: string[] = [];
        const body = { appendChild(el: ShopTag) { el.parentNode = body; added.push(el); return el; } };
        /* timers run by hand: timers[i] is the i-th setTimeout, live until it fires or is cleared */
        const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
        const bctx: Record<string, unknown> = {
            console, Promise, LM: {}, _lmxT: (k: string) => k, OgVer: 3.5,
            setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms, live: true }),
            clearTimeout: (id: number) => { const t = timers[id - 1]; if (t) t.live = false; },
            toastr: { error: (m: string) => { toasts.push(m); } },
            $: () => ({ append: (x: unknown) => { jqAppended.push(x); } }),
            document: {
                body, documentElement: body,
                getElementById: (id: string) => added.find((t) => t.id === id && t.parentNode) || null,
                createElement: (): ShopTag => {
                    const t: ShopTag = {
                        id: '', type: '', src: '', attrs: {}, onload: null, onerror: null, parentNode: null,
                        setAttribute(k, v) { t.attrs[k] = v; },
                        getAttribute(k) { return Object.prototype.hasOwnProperty.call(t.attrs, k) ? t.attrs[k]! : null; },
                        removeAttribute(k) { delete t.attrs[k]; },
                        remove() { t.parentNode = null; }
                    };
                    return t;
                }
            }
        };
        bctx['window'] = bctx;
        vm.createContext(bctx);
        vm.runInContext(rd('LMexpress/modules/shop/shop-loader.js'), bctx, { filename: 'shop-loader.js' });
        const open = bctx['BeforeLegendmodShop'] as () => void;
        open();
        open(); /* while the first request loads: nothing more */
        const r: Record<string, boolean> = {
            jqueryEvaluatesItself: /_evalUrl\(\w+\.src/.test(jq),
            byDom: added.length === 1 && jqAppended.length === 0 && /\/LMexpress\/shop\/shop\.js$/.test(added[0]?.src || ''),
            oneAtATime: added.length === 1,
            /* review 7650841371 SHOP-F01: the request's tag carries its mark (shop.js checks it when it runs) */
            reqMark: added[0]?.getAttribute('data-lm-req') === '1' && added[0]?.getAttribute('data-lm-loading') === '1'
        };
        added[0]?.onload?.();
        open(); /* loaded: the next click runs shop.js again */
        r['againAfterLoad'] = added.length === 2 && !added[0]?.parentNode && !!added[1]?.parentNode;
        added[1]?.onerror?.();
        r['failTold'] = J(toasts) === J(['lmx.ex.shopLoadFailed']) && !added[1]?.parentNode;
        open(); /* failed: the next click asks again */
        r['againAfterError'] = added.length === 3;
        check('Shop button: shop.js is added by the DOM (jQuery append fetched it itself, so its load never cleared the loading mark and the shop opened once); one request at a time, again after a load, a failure told and asked again on the next click',
            Object.values(r).every(Boolean), r);

        /* LM-R01: a stalled shop.js request ends after 20 s (the feature loader's limit): it is told, its tag
         * goes and the next click asks again; a late load or error of the stalled tag changes nothing */
        const fire = (i: number): void => { const x = timers[i]; if (x && x.live) { x.live = false; x.fn(); } };
        const t: Record<string, boolean> = {
            oneTimerEach: timers.length === 3 && timers.every((x) => x.ms === 20000),
            settledClearTimer: !timers[0]!.live && !timers[1]!.live
        };
        fire(2); /* the third request stalls */
        const stalled = added[2]!;
        t['timeoutTold'] = J(toasts) === J(['lmx.ex.shopLoadFailed', 'lmx.ex.shopLoadFailed']) && !stalled.parentNode &&
            stalled.getAttribute('data-lm-loading') === null && stalled.onload === null && stalled.onerror === null;
        open(); /* timed out: the next click asks again */
        t['againAfterTimeout'] = added.length === 4 && added[3]!.getAttribute('data-lm-loading') === '1';
        added[3]!.onload?.();
        t['loadClearsTimer'] = !timers[3]!.live && added[3]!.getAttribute('data-lm-loading') === null;
        timers[3]!.fn(); /* an ended request's timer, had it run anyway: nothing */
        t['endedTimerNoop'] = toasts.length === 2 && !!added[3]!.parentNode;
        /* a loading tag taken out of the page by something else: the next click starts a new request, and the
         * orphan's late error or timer (an older generation) neither tells a failure nor touches the new one */
        open();
        const orphan = added[4]!, orphanErr = orphan.onerror, orphanTimer = timers[4]!;
        orphan.remove();
        open();
        orphanErr?.();
        orphanTimer.fn();
        t['supersededIgnored'] = added.length === 6 && toasts.length === 2 && added[5]!.getAttribute('data-lm-loading') === '1' && !!added[5]!.parentNode;
        fire(5);
        t['currentStillTimesOut'] = toasts.length === 3 && !added[5]!.parentNode;
        check('Shop button (LM-R01): each shop.js request has a 20 s limit; a stall is told, its tag removed and the next click asks again; an ended or superseded request\'s late error or timer changes nothing',
            Object.values(t).every(Boolean), t);
    }

    /* the Daily Deal after a logout: agar.io's offers component (#mainui-offers) keeps the old account's
     * promo_badge_create; the account reset (agar-auth.js _clearAccountDomainRuntime) empties it, so
     * openDailyDealsModal (daily-deals.js) no longer rebuilds the old account's offer from it */
    {
        const authJs = rd('LMexpress/engine/core/agar-config/agar-auth.js');
        const a = authJs.indexOf('    window._clearAccountDomainRuntime = function'), b = authJs.indexOf('\n    };', a);
        const opened: string[] = [];
        const offersVm: Record<string, unknown> = { promoId: 'old-offer', promoConfig: { id: 1 }, promoDelegate: {}, promoSystem: {},
            promoCallback: () => { opened.push('old-offer'); } };
        const offersEl = { __vue__: offersVm, parentElement: null };
        const doc = { getElementById: (id: string) => (id === 'mainui-offers' ? offersEl : null), querySelector: () => null,
            querySelectorAll: () => [], dispatchEvent() { }, addEventListener() { } };
        const pctx = vm.createContext({ document: doc, console: { log() { }, warn() { }, error() { } }, setTimeout: () => 0, clearTimeout() { },
            clearInterval() { }, localStorage: { removeItem() { } }, CustomEvent: function CustomEvent() { }, Object, Array, Date,
            lmIdentitySet() { }, toastr: { info() { }, error() { } }, _lmUE: String,
            LM: { auth: { isLoggedIn: () => true } } }) as vm.Context & Record<string, unknown>;
        pctx['window'] = pctx;
        vm.runInContext(authJs.slice(a, b + '\n    };'.length), pctx, { filename: 'agar-auth.js' });
        pctx['_lmOfficialPromotion'] = { offerId: 'old-offer', callback: () => { opened.push('captured'); } };
        (pctx['_clearAccountDomainRuntime'] as (d?: unknown) => void)('logout');
        vm.runInContext(rd('LMexpress/modules/store/daily-deals.js'), pctx, { filename: 'daily-deals.js' });
        const result = (pctx['openDailyDealsModal'] as () => boolean)();
        check('Daily Deal after a logout: the account reset empties agar.io\'s offers component, so the next account is not shown the old account\'s offer',
            a >= 0 && b > a && result === false && opened.length === 0 && offersVm['promoId'] === 0 && offersVm['promoConfig'] === null &&
            offersVm['promoCallback'] === null && pctx['_lmOfficialPromotion'] === null,
            { a, b, result, opened, promoId: offersVm['promoId'], hasCallback: typeof offersVm['promoCallback'] });
        /* #266 FX-SHOP-03: a plain Logout (the real agar-auth.js wrapper and reset) clears the account identity once,
         * through the reset, which runs once (before: the wrapper cleared the UIDs, the league responses and the UUID
         * field itself, then called the reset that clears them again) */
        const piece = (from: string) => { const s = authJs.indexOf(from), e = authJs.indexOf('\n    };', s); return s < 0 || e < 0 ? '' : authJs.slice(s, e + '\n    };'.length); };
        const idWrites: string[] = [];
        let resets = 0, origCalls = 0;
        Object.assign(pctx, {
            lmIdentitySet(p: Record<string, unknown>) { idWrites.push(Object.keys(p).join('+')); },
            logout() { origCalls++; }, _isUserManualLogout: true, _lwResetAuthState() { }, MAX_LOGIN_RETRIES: 3, legendmod: null
        });
        vm.runInContext(piece('    window._lmHasLoginSession = function') + '\n' + piece('    var _origLogout = window.logout;'), pctx, { filename: 'agar-auth.js' });
        const realReset = pctx['_clearAccountDomainRuntime'] as (d?: unknown) => void;
        pctx['_clearAccountDomainRuntime'] = (d?: unknown) => { resets++; realReset(d); };
        (pctx['logout'] as () => void)();
        const uidWrites = idWrites.filter((k) => /(^|\+)agarioUID(\+|$)/.test(k)).length;
        check('#266 FX-SHOP-03: a plain Logout clears the account identity once, through the one account reset (run once), then logs out',
            resets === 1 && uidWrites === 1 && origCalls === 1 && idWrites.indexOf('expandingLandUID') >= 0, { resets, uidWrites, origCalls, idWrites });
    }

    /* #265 MED-DEALS-TIMER: the 750 ms opening cooldown is the newest opening's: the timer of a failed
     * earlier opening does not end it early (a virtual clock; before: cleared at 1750 inside 1200's cooldown) */
    {
        let now = 0;
        const timers: Array<{ at: number, f: () => void, id: number }> = [];
        let ids = 0, fail = true, opens = 0;
        const dctx = vm.createContext({ document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
            console: { log() { }, warn() { }, error() { } }, Object, Date,
            setTimeout: (f: () => void, ms: number) => { const id = ++ids; timers.push({ at: now + ms, f, id }); return id; },
            clearTimeout: (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
            toastr: { info() { }, error() { } }, _lmUE: String, LM: { auth: { isLoggedIn: () => true } },
            _lmOfficialPromotion: { offerId: 'o', callback: () => { if (fail) throw new Error('stale'); opens++; } } }) as vm.Context & Record<string, unknown>;
        dctx['window'] = dctx;
        vm.runInContext(rd('LMexpress/modules/store/daily-deals.js'), dctx, { filename: 'daily-deals.js' });
        const open = dctx['openDailyDealsModal'] as () => boolean;
        const runTo = (t: number): void => { now = t; for (let i = 0; i < timers.length; i++) if (timers[i]!.at <= t) { const x = timers.splice(i--, 1)[0]!; x.f(); } };
        now = 1000; const first = open();
        fail = false; now = 1200; const second = open();
        runTo(1750); const heldAt1750 = dctx['_lmDailyDealOpening'] === true, third = open();
        runTo(1950); const freeAt1950 = dctx['_lmDailyDealOpening'] === false;
        check('#265 MED-DEALS-TIMER: a failed opening\'s cooldown timer does not end the next opening\'s cooldown early',
            first === false && second === true && heldAt1750 && third === false && opens === 1 && freeAt1950,
            { first, second, heldAt1750, third, opens, freeAt1950 });
    }

    /* the free coins claim of the Shop had no button since its UI was removed: claimFreeCoins, its
     * #claimFreeCoinsBtn and its _freeCoinsTimeout stay gone */
    {
        const files = ['LMexpress/modules/shop/shop-balance.js', 'LMexpress/modules/shop/shop-deals-grid.js',
            'LMexpress/modules/shop/shop-modal.js', 'LMexpress/engine/core/agar-config/agar-auth.js'];
        const left = files.filter((f) => /claimFreeCoins|_freeCoinsTimeout/.test(rd(f)));
        check('Shop: the buttonless free coins claim (claimFreeCoins, #claimFreeCoinsBtn, _freeCoinsTimeout) stays removed', left.length === 0, left);
    }

    /* #229 F5: Jelly / Liquid physics (the jelly pack's skin resolver) with no skin texture array (it failed
     * in this GPU context, _lmSkinGpuNo): a named skinned cell goes to Canvas2D or a slot of its own, as in
     * _lmCellPack (noSkins), not into the GPU batch as a body without its skin */
    {
        const packAst = sourceAst.symbols(rd('LMexpress/engine/core/render/render-pixi-cell-pack.js'), 'render-pixi-cell-pack.js');
        const jctx = vm.createContext({
            Object, String, Math,
            lmSkinsShown: () => true, LM: { gameMode: ':ffa' }, defaultmapsettings: { gifSkins: false, videoSkins: true },
            defaultSettings: { skinsAlpha: 0.7 },
            lmWorldSkinKey: (_c: unknown, k: string | null) => k,
            application: {
                customSkinsCache: { 'https://i.imgur.com/skinabc.png': {} }, customSkinKey: () => 'https://i.imgur.com/skinabc.png',
                loadSkin() { }, _lmTouchSkin() { }, _lmUrlKeys: () => null
            }
        }) as vm.Context & Record<string, unknown>;
        const dr = vm.runInContext('({' + packAst.members('_resolveWebGLJellySkin') + '})', jctx) as Record<string, unknown> & {
            _resolveWebGLJellySkin(c: unknown, party: boolean, arr: unknown): { requested: boolean; layer: number; canvasOnly: boolean; video: boolean };
        };
        Object.assign(dr, {
            glSkinArray: null, glSkinMap: {}, _glSkinFrame: 1, _lm3dOnF: 0, _lmSkinFrameNode: null,
            _lmVideoUrl: () => false, _lmSkinFrame: (u: string) => u, _lmSkinLayerOf: () => -1, _lmSkinLayerUsed() { }, _lmSkinFades: () => false
        });
        const cell = { targetNick: 'Skinned', color: '#ff0000', skin: '', isPlayerCell: false };
        const r = dr._resolveWebGLJellySkin(cell, false, null);
        const noArray = { requested: r.requested, layer: r.layer, canvasOnly: r.canvasOnly };
        dr['glSkinArray'] = {};
        const r2 = dr._resolveWebGLJellySkin(cell, false, dr['glSkinArray']);
        const loading = { requested: r2.requested, layer: r2.layer, canvasOnly: r2.canvasOnly };
        check('#229 F5: Jelly/Liquid with no skin array sends a skinned cell to Canvas2D or its own slot (canvasOnly), as the classic pack does; with the array a skin still loading stays a body in the batch',
            noArray.requested && noArray.layer < 0 && noArray.canvasOnly && loading.requested && loading.layer < 0 && !loading.canvasOnly,
            { noArray, loading });
    }

    /* #236 item 3: quest progress in the Profiles tab only (economy/quests.js, the real code): a kind the end-of-game
     * stats measure gets a labelled estimate (best finished game, its bar), any other kind unknown; the estimate
     * belongs to one quest instance of one account (a reconnect listing the same quest keeps it; a replaced quest,
     * another account, logged out, another server, an expired quest do not count or carry it); reaching the goal
     * never completes or claims anything, and a later server list that still has the quest is told; the one game
     * stats owner (_lmEmitGameStats, once per life) feeds it */
    {
        type QNode = { tag: string; cls: string; txt: string; css: Record<string, unknown>; attrs: Record<string, unknown>; kids: QNode[]; parent: QNode | null };
        const mk = (cls: string): QNode => ({ tag: 'div', cls, txt: '', css: {}, attrs: {}, kids: [], parent: null });
        const box = mk('quest-active');
        type QJ = { n: QNode; empty(): QJ; text(s: string): QJ; appendTo(p: QJ): QJ; append(c: QJ): QJ; after(c: QJ): QJ; css(o: Record<string, unknown>): QJ; attr(k: string, v: unknown): QJ };
        const wrap = (n: QNode): QJ => {
            const j: QJ = {
                n,
                empty() { n.kids = []; return j; },
                text(s: string) { n.txt = String(s); return j; },
                appendTo(p: QJ) { n.parent = p.n; p.n.kids.push(n); return j; },
                append(c: QJ) { c.n.parent = n; n.kids.push(c.n); return j; },
                after(c: QJ) { const p = n.parent!; c.n.parent = p; p.kids.splice(p.kids.indexOf(n) + 1, 0, c.n); return j; },
                css(o: Record<string, unknown>) { Object.assign(n.css, o); return j; },
                attr(k: string, v: unknown) { n.attrs[k] = v; return j; }
            };
            return j;
        };
        const $q = (sel: string): QJ => sel === '#quest-active' ? wrap(box) : wrap(mk((/class="([^"]*)"/.exec(sel) || ['', ''])[1]!));
        const timeouts: (() => void)[] = [];
        const LMq: Record<string, unknown> = { serverType: 'agario', isLegendWorld: false, _connectSeq: 4, _lmLife: 0, _lmAccountResponseEpoch: 0 };
        /* the hook bus (lib-guard.js _lmHooks): quests.js notes each spawn's account on spawnAcked */
        const hookFns: Record<string, ((d: unknown) => void)[]> = {};
        const hooks = { on: (n: string, f: (d: unknown) => void) => { (hookFns[n] = hookFns[n] || []).push(f); } };
        const spawn = () => { LMq['_lmLife'] = (LMq['_lmLife'] as number) + 1; (hookFns['spawnAcked'] || []).forEach((f) => f({ conn: LMq })); };
        const qw: Record<string, unknown> = {
            legendmod: LMq, _lmHooks: hooks, $: $q, console, loggedIn: true, agarioUID: 'acc1', Date, Math, Number, Object, String, Array, JSON,
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
            lmT: (k: string, v?: unknown) => k + (v === undefined ? '' : JSON.stringify(v)),
            document: { hidden: false, dispatchEvent() { return true; } },
            CustomEvent: function () { },
            setTimeout: (f: () => void) => { timeouts.push(f); return 1; }, setInterval: () => 2, clearInterval() { }
        };
        qw['window'] = qw;
        vm.createContext(qw);
        const qSrc = rd('LMexpress/engine/core/economy/quests.js');
        vm.runInContext(qSrc, qw, { filename: 'quests.js' });
        type QApi = { displayActiveQuests(items: unknown[]): void; lmQuestObserveGame(u: Record<string, unknown>): number; _lmQuestEst: { best: number | null; games: number }[] };
        const Q = LMq as unknown as QApi;
        const flush = () => { while (timeouts.length) timeouts.shift()!(); };
        const lines = () => box.kids.filter((k) => k.cls === 'lm-quest-progress').map((k) => k.kids.length ? k.kids.map((c) => c.kids.length ? 'bar ' + String(c.kids[0]!.css['width']) : c.txt).join(' | ') : k.txt);
        const list = (goal: number) => [{ type: 'food_eaten', goal, expiresInSeconds: 3600, productId: 'q' }, { type: 'final_level', goal: 5, expiresInSeconds: 3600 },
            { type: 'top_position', goal: 3, expiresInSeconds: 3600 }];
        Q.displayActiveQuests(list(50));
        const start = lines();
        spawn();
        const n1 = Q.lmQuestObserveGame({ foodEaten: 37, topPosition: 0 });
        spawn();
        const n2 = Q.lmQuestObserveGame({ foodEaten: 20, topPosition: 5 });
        flush();
        const after2 = lines();
        Q.displayActiveQuests(list(50)); /* a reconnect: the server lists the same quests again */
        const kept = lines();
        spawn();
        Q.lmQuestObserveGame({ foodEaten: 55, topPosition: 2 });
        flush();
        const reached = lines();
        Q.displayActiveQuests(list(50)); /* a later server list still has them */
        const stillListed = lines();
        Q.displayActiveQuests(list(80)); /* replaced: another goal */
        const replaced = lines();
        qw['agarioUID'] = 'acc2';
        Q.displayActiveQuests(list(80));
        const otherAcc = lines();
        qw['loggedIn'] = false;
        spawn();
        const loggedOut = Q.lmQuestObserveGame({ foodEaten: 99, topPosition: 1 });
        qw['loggedIn'] = true; LMq['serverType'] = 'private';
        spawn();
        const otherServer = Q.lmQuestObserveGame({ foodEaten: 99, topPosition: 1 });
        LMq['serverType'] = 'agario';
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 80, expiresInSeconds: 1, productId: 'q' }]);
        const realNow = Date.now;
        qw['Date'] = { now: () => realNow() + 5000 };
        spawn();
        const expired = Q.lmQuestObserveGame({ foodEaten: 99 });
        qw['Date'] = Date;
        Q.displayActiveQuests([]);
        const cleared = (Q._lmQuestEst || []).length;
        const J = JSON.stringify;
        const mr = rd('LMexpress/engine/core/ui/match-results.js');
        const fed = /this\._lmGameStatsSeen = \{ seq: _lmStSeq, life: _lmStLife \};[\s\S]{0,300}this\.lmQuestObserveGame\(u\)/.test(mr);
        /* the Profiles tab only: #quest-active (play.html, in the profile panel the menu moves into #profile); nothing
         * sends a request, claims or completes */
        const bStart = qSrc.indexOf('_lmQuestKind(type)'), bEnd = qSrc.indexOf('displayActiveQuests(items)');
        const block = bStart > 0 && bEnd > bStart ? qSrc.slice(bStart, bEnd) : '';
        const noClaim = block.length > 2000 && !/claim|Request|sendBuffer|\.send\(|activate|productUpdates/i.test(block.replace(/\/\*[\s\S]*?\*\//g, ''));
        const inProfiles = /\$\("\.agario-profile-panel[^"]*"\)\.appendTo\(\$\("#profile"\)\)/.test(rd('LMexpress/engine/core/app/app-menu-build.js')) &&
            (qSrc.match(/\$\('#[a-z-]+'\)/g) || []).every((s) => s === "$('#quest-active')");
        check('#236 item 3 quest progress in Profiles: estimate (best finished game) per quest, no line while unknown (owner 2026-12-15), kept per quest instance and account, never a claim, fed once per life',
            J(start) === J([]) && n1 === 2 && n2 === 2 &&
            J(after2) === J(['game2.questEstBest[37,50,2] | bar 74.0%', 'game2.questEstTop[5,3,2]']) &&
            J(kept) === J(after2) &&
            J(reached) === J(['game2.questEstBest[55,50,3] | bar 100.0% | game2.questEstReached', 'game2.questEstTop[2,3,3] | game2.questEstReached']) &&
            J(stillListed) === J(['game2.questEstBest[55,50,3] | bar 100.0%', 'game2.questEstTop[2,3,3]']) &&
            /* the food quest was replaced (new goal): a new estimate; the position quest is the same one and keeps its own */
            J(replaced) === J(['game2.questEstTop[2,3,3]']) &&
            J(otherAcc) === J([]) &&
            loggedOut === 0 && otherServer === 0 && expired === 0 && cleared === 0 && fed && noClaim && inProfiles,
            { start, n1, n2, after2, kept, reached, stillListed, replaced, otherAcc, loggedOut, otherServer, expired, cleared, fed, noClaim, inProfiles });

        /* #236 review (item 3): a quest bound to one game mode (gameType, values not published) shows no progress
         * line and counts nothing; an estimate never passes to a same-looking quest listed after its instance
         * ran out (near its expiry); a life whose account changed (another login on the same connection, the account
         * reset epoch) counts for nobody */
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 50, expiresInSeconds: 3600, productId: 'm', gameType: 2 }, { type: 'food_eaten', goal: 50, expiresInSeconds: 30, productId: 'q' }]);
        spawn();
        const modeN = Q.lmQuestObserveGame({ foodEaten: 40 });
        flush();
        const modeLines = lines();
        const realNow2 = Date.now;
        qw['Date'] = { now: () => realNow2() + 40000 };
        /* 40 s later the first instance ran out; the server lists one of the same kind, goal and product ending 20 s
         * later (its expiry within 90 s of the old one's) */
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 50, expiresInSeconds: 20, productId: 'q' }]);
        const nearExpiry = lines();
        qw['Date'] = Date;
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 50, expiresInSeconds: 3600, productId: 'q' }]);
        spawn();
        qw['agarioUID'] = 'acc3'; LMq['_lmAccountResponseEpoch'] = 1; /* another account logs in during that life */
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 50, expiresInSeconds: 3600, productId: 'q' }]);
        const switched = Q.lmQuestObserveGame({ foodEaten: 45 });
        spawn();
        const nextLife = Q.lmQuestObserveGame({ foodEaten: 12 });
        flush();
        const afterSwitch = lines();
        check('#236 review item 3: a mode-bound quest shows no progress line and counts nothing; an estimate never passes to a same-looking quest listed after its instance ran out; a life with a changed account counts for nobody, the next life of the new account counts',
            modeN === 1 && J(modeLines) === J(['game2.questEstBest[40,50,1] | bar 80.0%']) &&
            J(nearExpiry) === J([]) && switched === 0 && nextLife === 1 && J(afterSwitch) === J(['game2.questEstBest[12,50,1] | bar 24.0%']),
            { modeN, modeLines, nearExpiry, switched, nextLife, afterSwitch });

        /* #236 review ECO-R06: a quest activated during a life (listed after its spawn) counts from the next life on;
         * one listed at the spawn counts that game; one replaced before the game ends counts nothing that game */
        Q.displayActiveQuests([]);
        spawn();
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 50, expiresInSeconds: 3600, productId: 'r' }]);
        const midLife = Q.lmQuestObserveGame({ foodEaten: 30 });
        spawn();
        const atSpawn = Q.lmQuestObserveGame({ foodEaten: 20 });
        spawn();
        Q.displayActiveQuests([{ type: 'food_eaten', goal: 70, expiresInSeconds: 3600, productId: 'r' }]);
        const replacedMid = Q.lmQuestObserveGame({ foodEaten: 60 });
        flush();
        const r06Lines = lines();
        check('#236 review ECO-R06: a quest activated or replaced during a life counts nothing for that game; one listed at the spawn counts it',
            midLife === 0 && atSpawn === 1 && replacedMid === 0 && J(r06Lines) === J([]),
            { midLife, atSpawn, replacedMid, r06Lines });
        Q.displayActiveQuests([]);
        Q.displayActiveQuests([{ type: "food_eaten", goal: 50, expiresInSeconds: 3600, productId: "unknown" }]);
        const invalid = [undefined, null, "", "  ", false, NaN, Infinity, -1, [], [7], {}, { valueOf: () => 0 }, Symbol("unknown"), 0n].map(v => { spawn(); return Q.lmQuestObserveGame({ foodEaten: v }); });
        flush(); const unknown = lines();
        const qStatsCtx: Record<string, unknown> = { console };
        qStatsCtx['window'] = qStatsCtx;
        vm.createContext(qStatsCtx);
        vm.runInContext(rd('LMexpress/vendor/protobuf.min.js'), qStatsCtx);
        vm.runInContext(rd('LMexpress/proto.decoder.js'), qStatsCtx);
        const qStatsType = (qStatsCtx['_lmProtoRoot'] as { lookupType(name: string): {
            create(v: Record<string, number>): unknown;
            encode(v: unknown): { finish(): Uint8Array };
            decode(v: Uint8Array): Record<string, unknown>;
        } }).lookupType('gameSessionStats');
        const qDecode = (v: Record<string, number>) => qStatsType.decode(qStatsType.encode(qStatsType.create(v)).finish());
        spawn(); const absentProto = Q.lmQuestObserveGame(qDecode({ virusesEaten: 4 }));
        spawn(); const actualZero = Q.lmQuestObserveGame(qDecode({ foodEaten: 0 }));
        flush(); const zero = lines();
        check("#311 quest estimate: unknown values never manufacture a measured zero, genuine zero is counted",
            invalid.every(n => n === 0) && unknown.length === 0 && absentProto === 0 && actualZero === 1 && J(zero) === J(["game2.questEstBest[0,50,1] | bar 0.0%"]),
            { invalid, unknown, absentProto, actualZero, zero });
        Q.displayActiveQuests([]);
    }

    /* a player's request 2026-12-15: the custom skin uploader has its own HEX field (always shown, not behind the
     * HEX colour fields setting), the preview border starts at the chosen colour, and both the field and the picker
     * write the one uploaded value through one setter */
    {
        const m = rd('LMexpress/modules/shop/shop-modal.js');
        /* #271 SC-R06: no maxlength on the field (a paste is seen whole, never cut to a valid colour) */
        const field = /<input id="legendSkinColorHex" type="text"[^>]*value="#FFFF00"/.test(m) && !/<input id="legendSkinColorHex"[^>]*maxlength/.test(m) && !/hexColorFields/.test(m);
        const preview = /legendCanvasModal"[^>]*border: 3px solid #FFFF00/.test(m);
        const oneSetter = /var skinColorSet = function/.test(m) && /\$\('#legendSkinColorModal'\)\.val\(used\)/.test(m) &&
            /\^#\?\(\[0-9a-f\]\{3\}\|\[0-9a-f\]\{6\}\)\$/.test(m);
        check('custom skin uploader: an always shown HEX field; the preview border starts at the chosen colour; one colour setter',
            field && preview && oneSetter && m.includes('data-i18n="lmx.sd.mobileBorderNotice"'), { field, preview, oneSetter });
    }

    /* #253 A2-V03: the Special Deals window (the real SpecialDeals reopen and closeSpecialShopModal of shop-modal.js, the real
     * startShopLoginSync of shop-auth-state.js) opened and closed 3 times, the game configuration not there yet: each close
     * ends the 800 ms configuration wait, the 3 s login check and the promo refresh it started; nothing of it runs after */
    {
        const ms = sourceAst.symbols(rd('LMexpress/modules/shop/shop-modal.js'), 'shop-modal.js');
        const as = sourceAst.symbols(rd('LMexpress/modules/shop/shop-auth-state.js'), 'shop-auth-state.js');
        const live = new Map<number, () => void>();
        let tid = 0, promo = 0, ran = 0;
        const add = (fn: () => void): number => { live.set(++tid, () => { ran++; fn(); }); return tid; };
        const modal = { style: { display: 'none' }, querySelector: () => ({ options: [] }), contains: () => false };
        const jq = (sel: unknown): unknown => {
            const api: Record<string, unknown> = new Proxy({ length: 0 } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : () => api) });
            if (sel === '#specialShopModal') { api['show'] = () => { modal.style.display = ''; return api; }; api['hide'] = () => { modal.style.display = 'none'; return api; }; }
            return api;
        };
        const sc: Record<string, unknown> = {
            console, $: jq, setTimeout: add, setInterval: add, clearTimeout: (id: number) => { live.delete(id); }, clearInterval: (id: number) => { live.delete(id); },
            document: { activeElement: null, body: {}, getElementById: (id: string) => (id === 'specialShopModal' ? modal : id === 'lm-special-deals-btn' ? { focus() { } } : null) },
            LM: { shop: { stopSkinGridImages() { }, stopLibrarySearch() { } } },
            _lmStartPromoRefresh: () => { promo++; }, _lmStopPromoRefresh: () => { promo = 0; },
            _fixtureShopRefresh: () => { }
        };
        sc['window'] = sc;
        vm.createContext(sc);
        vm.runInContext('var configPopulateTimer = 0; function injectShopStyles() { } function _theme() { return {}; } function updateShopLoginState() { window._fixtureShopRefresh(); }\n' +
            ['/stopShopViewWork', '/populateShopConfigChoices', '/hideSkinColorPicker', '/closeSpecialShopModal', '/SpecialDeals'].map((n) => ms.symbol(n)).join('\n') + '\n' +
            as.symbol('/startShopLoginSync') + '\nwindow.startShopLoginSync = startShopLoginSync;', sc, { filename: 'shop-modal.js#lifecycle' });
        const seen: string[] = [];
        for (let i = 0; i < 3; i++) {
            vm.runInContext('SpecialDeals("skins")', sc);
            seen.push(live.size + '/' + promo + '/' + modal.style.display);
            vm.runInContext('closeSpecialShopModal()', sc);
            const left = Array.from(live.values());
            left.forEach((f) => f());
            seen.push(live.size + left.length + '/' + promo + '/' + modal.style.display);
        }
        check('#253 A2-V03 Special Deals window lifecycle (shop-modal.js SpecialDeals / closeSpecialShopModal, shop-auth-state.js startShopLoginSync): 3 cycles: each close ends the configuration wait, the login check and the promo refresh; nothing runs after',
            seen.every((s, i) => s === (i % 2 ? '0/0/none' : '2/1/')) && ran === 0, { seen, ran });
        /* #309 SHOP-12: an inner start owns the timer even when a refresh reopens the same modal. */
        const leaked: unknown[] = [];
        for (const mode of ['normal', 'reenter', 'close-reopen', 'close']) {
            modal.style.display = '';
            let refreshes = 0;
            sc['_fixtureShopRefresh'] = () => {
                if (++refreshes !== 1 || mode === 'normal') return;
                if (mode === 'close' || mode === 'close-reopen') vm.runInContext('closeSpecialShopModal()', sc);
                if (mode === 'close-reopen') modal.style.display = '';
                if (mode !== 'close') vm.runInContext('startShopLoginSync()', sc);
            };
            vm.runInContext('startShopLoginSync()', sc);
            const expected = mode === 'close' ? 0 : 1;
            const owner = sc['_shopLoginCheckInterval'] as number | null;
            const size = live.size, owned = expected ? live.has(owner!) : !owner;
            const callbacks = Array.from(live.values());
            vm.runInContext('closeSpecialShopModal()', sc);
            const afterClose = live.size, beforeRefreshes = refreshes;
            callbacks.forEach((f) => f());
            if (size !== expected || !owned || afterClose !== 0 || refreshes !== beforeRefreshes)
                leaked.push({ mode, size, owned, afterClose, refreshes, beforeRefreshes });
            live.clear(); /* isolate subsequent cases even when the baseline leaks */
        }
        check('#309 SHOP-12: reentrant login refresh preserves exactly one timer and close releases it', leaked.length === 0, leaked);
    }

    console.log(fail ? fail + ' FAILED' : 'all shop entry & validation checks passed');
    process.exit(fail ? 1 : 0);
}
