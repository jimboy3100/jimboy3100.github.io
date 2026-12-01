/* Regression tests for shop entry points & validation hardening:
 *   1. LMexpress/modules/store/shop-hub.js openSpecialDeals(tab) preserves 'deals' when
 *      BeforeSpecialDeals is called before SpecialDeals loads (Coins / DNA tiles & openShop);
 *      once the shop is loaded, Coins / DNA / deals open it as it is (logged out too: no login
 *      gate), Skins always goes through BeforeSpecialDeals.
 *   2. LMexpress/engine/core/app/app-chat-upload.js .quick-custom-skin opens the loaded shop
 *      (SpecialDeals('upload')), else loads it through BeforeSpecialDeals('upload'), else the
 *      missing-uploader error toast.
 *   3. LMexpress/modules/shop/shop-payment.js fails closed when the config validator is missing
 *      and LMexpress/modules/shop/shop-buy-skin.js no longer carries the dead 0-arg bridge.
 * node developers/tests/shopentry.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '../..');
const rd = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

let fail = 0;
function check(name, ok, info) {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : ' -> ' + JSON.stringify(info)));
    if (!ok) fail++;
}

function makeJq(handlers) {
    const $ = (sel) => {
        const api = {
            length: 0,
            off() { return api; },
            on(ev, fn) {
                if (typeof fn === 'function') handlers[sel + '::' + ev] = fn;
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

    function makeHubCtx(opts) {
        const modals = {};
        const ctx = {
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
    const beforeCalls = [];
    const ctx1 = makeHubCtx({ BeforeSpecialDeals: (tab) => { beforeCalls.push(tab); } });
    ctx1.showShopModal();
    ctx1.onShopCategoryClick('coins');
    ctx1.showShopModal();
    ctx1.onShopCategoryClick('dna');
    ctx1.showShopModal();
    ctx1.onShopCategoryClick('skins');
    ctx1.openShop('coins');
    ctx1.openShop('dna');
    ctx1.openShop('deals');
    ctx1.openShop('skins');
    check(
        'shop-hub before SpecialDeals loads: Coins/DNA/deals pass "deals" (not undefined/skins) and Skins passes "skins"',
        JSON.stringify(beforeCalls) === JSON.stringify(['deals', 'deals', 'skins', 'deals', 'deals', 'deals', 'skins']),
        beforeCalls
    );

    /* Shop loaded and BeforeSpecialDeals there: Coins / DNA / deals open SpecialDeals directly
     * (no login gate), Skins goes through BeforeSpecialDeals */
    const both = [];
    const ctxB = makeHubCtx({ BeforeSpecialDeals: (tab) => { both.push('before:' + tab); }, SpecialDeals: (tab) => { both.push('deals:' + tab); } });
    ctxB.openShop('coins');
    ctxB.openShop('dna');
    ctxB.openShop('deals');
    ctxB.openShop('skins');
    ctxB.showShopModal();
    ctxB.onShopCategoryClick('coins');
    check(
        'shop-hub with the shop loaded: Coins/DNA/deals call SpecialDeals("deals"), Skins calls BeforeSpecialDeals("skins")',
        JSON.stringify(both) === JSON.stringify(['deals:deals', 'deals:deals', 'deals:deals', 'before:skins', 'deals:deals']),
        both
    );

    /* Fallback when BeforeSpecialDeals is absent and SpecialDeals is loaded */
    const directCalls = [];
    const ctx2 = makeHubCtx({ SpecialDeals: (tab) => { directCalls.push(tab); } });
    ctx2.openShop('coins');
    ctx2.openShop('skins');
    check(
        'shop-hub without BeforeSpecialDeals: falls back to SpecialDeals(tab)',
        JSON.stringify(directCalls) === JSON.stringify(['deals', 'skins']),
        directCalls
    );

    /* Integration with real shop-loader.js BeforeSpecialDeals(tab) lazy-load flow */
    const loadedCalls = [];
    const loaderErrors = [];
    const loadRequests = [];
    let loggedIn = true;
    const ctx3 = {
        console,
        Promise,
        $: makeJq({}),
        _lmxT: (k) => k,
        _lmUE: (k) => k,
        toastr: { error: (m) => loaderErrors.push(m) },
        document: {
            getElementById: () => null,
            createElement: () => ({}),
            body: { appendChild() {} }
        },
        LM: {
            auth: { isLoggedIn: () => loggedIn, hasValidUID: () => loggedIn },
            theme: {
                getModalTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa' }),
                getWalletBalances: () => ({ dna: 10, coins: 20, trophies: 0 })
            },
            ui: { createModalOverlay: (id) => ({ id, innerHTML: '', remove() {} }) }
        },
        _lmLoader: {
            isLoaded: () => false,
            load: (name) => {
                loadRequests.push(name);
                return new Promise((resolve) => {
                    ctx3.SpecialDeals = (tab) => loadedCalls.push(tab);
                    ctx3.LM.shop._modalReady = true;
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

    ctx3.showShopModal();
    ctx3.onShopCategoryClick('coins');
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
        ctx3.openShop('dna');
        check(
            'shop-hub + shop-loader after load: openShop("dna") passes "deals" to SpecialDeals',
            JSON.stringify(loadedCalls) === JSON.stringify(['deals', 'deals']),
            loadedCalls
        );

        /* Logged out with the shop loaded: Coins / DNA / Deals open the shop in its logged-out
         * state (SpecialDeals > startShopLoginSync), no login toast; Skins is still gated */
        loggedIn = false;
        ctx3.openShop('deals');
        ctx3.openShop('coins');
        ctx3.openShop('dna');
        check(
            'shop-hub + shop-loader logged out, shop loaded: Deals/Coins/DNA call SpecialDeals("deals"), no login toast',
            loaderErrors.length === 0 && JSON.stringify(loadedCalls) === JSON.stringify(['deals', 'deals', 'deals', 'deals', 'deals']),
            { loaderErrors, loadedCalls }
        );
        ctx3.openShop('skins');
        check(
            'shop-hub + shop-loader logged out: Skins goes through the BeforeSpecialDeals login gate (toast, no SpecialDeals)',
            loaderErrors.length === 1 && loaderErrors[0] === 'lmx.ex.shopNeedLogin' && loadedCalls.length === 5,
            { loaderErrors, loadedCalls }
        );

        runRest();
    });
}

async function runRest() {
    /* ═══ 2. app-chat-upload.js .quick-custom-skin click handler ═══ */
    {
        const uploadSrc = rd('LMexpress/engine/core/app/app-chat-upload.js');

        function runQuickCustomSkin(setup) {
            const handlers = {};
            const errors = [];
            const calls = [];
            const ctx = {
                console,
                Object,
                setInterval: () => 0,
                $: makeJq(handlers),
                toastr: { error: (m) => errors.push(m), warning() {}, info() {} },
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
            ctx.window = ctx;
            ctx.self = ctx;
            vm.createContext(ctx);
            vm.runInContext(uploadSrc, ctx, { filename: 'app-chat-upload.js' });
            if (setup) setup(ctx, calls);
            ctx.application.setupSkinUploadInterface();
            const clickHandler = handlers['.quick-custom-skin::click.lmCustomSkinUploader'];
            let prevented = false;
            if (clickHandler) clickHandler({ preventDefault() { prevented = true; } });
            return { hasHandler: typeof clickHandler === 'function', prevented, calls, errors };
        }

        const r1 = runQuickCustomSkin((ctx, calls) => {
            ctx.BeforeSpecialDeals = (tab) => calls.push('BeforeSpecialDeals:' + tab);
        });
        check(
            '.quick-custom-skin before shop load: calls BeforeSpecialDeals("upload") with no error toast',
            r1.hasHandler && r1.prevented && JSON.stringify(r1.calls) === JSON.stringify(['BeforeSpecialDeals:upload']) && r1.errors.length === 0,
            r1
        );

        const r1b = runQuickCustomSkin((ctx, calls) => {
            ctx.BeforeSpecialDeals = (tab) => calls.push('BeforeSpecialDeals:' + tab);
            ctx.SpecialDeals = (tab) => calls.push('window.SpecialDeals:' + tab);
        });
        check(
            '.quick-custom-skin with the shop loaded: calls SpecialDeals("upload"), not BeforeSpecialDeals',
            r1b.hasHandler && r1b.prevented && JSON.stringify(r1b.calls) === JSON.stringify(['window.SpecialDeals:upload']) && r1b.errors.length === 0,
            r1b
        );

        const r2 = runQuickCustomSkin((ctx, calls) => {
            ctx.SpecialDeals = (tab) => calls.push('window.SpecialDeals:' + tab);
        });
        check(
            '.quick-custom-skin without BeforeSpecialDeals: falls back to window.SpecialDeals("upload")',
            r2.hasHandler && r2.prevented && JSON.stringify(r2.calls) === JSON.stringify(['window.SpecialDeals:upload']) && r2.errors.length === 0,
            r2
        );

        const r3 = runQuickCustomSkin((ctx, calls) => {
            ctx.window = {};
            vm.runInContext('function SpecialDeals(tab) { __record("bare.SpecialDeals:" + tab); }', ctx);
            ctx.__record = (s) => calls.push(s);
        });
        check(
            '.quick-custom-skin with bare SpecialDeals only: calls SpecialDeals("upload")',
            r3.hasHandler && r3.prevented && JSON.stringify(r3.calls) === JSON.stringify(['bare.SpecialDeals:upload']) && r3.errors.length === 0,
            r3
        );

        const r4 = runQuickCustomSkin();
        check(
            '.quick-custom-skin with neither loader nor SpecialDeals: shows noUploader error toast',
            r4.hasHandler && r4.prevented && r4.calls.length === 0 && JSON.stringify(r4.errors) === JSON.stringify(['game1.tag.skin:game1.skin.noUploader']),
            r4
        );
    }

    /* ═══ 3. shop-payment.js fail-closed validator & shop-buy-skin.js dead bridge removal ═══ */
    {
        const paySrc = rd('LMexpress/modules/shop/shop-payment.js');
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const buySkinSrc = rd('LMexpress/modules/shop/shop-buy-skin.js');

        function makePayCtx(withValidation, configLive) {
            const toasts = [];
            const warns = [];
            const ctx = {
                console: { log() {}, warn: (...a) => warns.push(a.join(' ')), error() {} },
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
                toastr: { error: (m) => toasts.push(m), info() {}, warning() {}, success() {} }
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
        const okMissing = pMissing.ctx.LM.shop.openOfficialAgarIAP('com.miniclip.agar.io.coins_100', { riskAccepted: true });
        check(
            'shop-payment missing validator fallback fails closed (blocks IAP with oldVersionItem)',
            okMissing === false &&
            pMissing.toasts.length === 1 && pMissing.toasts[0] === 'shop:lmx.sd.oldVersionItem' &&
            pMissing.warns.some((w) => w.indexOf('Blocked purchase from a non-live config:') !== -1),
            { okMissing, toasts: pMissing.toasts, warns: pMissing.warns }
        );

        /* Non-live config with validator loaded also blocks with oldVersionItem */
        const pOld = makePayCtx(true, false);
        const okOld = pOld.ctx.LM.shop.openOfficialAgarIAP('com.miniclip.agar.io.coins_100', { riskAccepted: true });
        check(
            'shop-payment with non-live config blocks IAP before token check',
            okOld === false && pOld.toasts[0] === 'shop:lmx.sd.oldVersionItem',
            { okOld, toasts: pOld.toasts }
        );

        /* Live config with validator passes the config check (reaches noPayToken check instead of oldVersionItem) */
        const pLive = makePayCtx(true, true);
        const okLive = pLive.ctx.LM.shop.openOfficialAgarIAP('com.miniclip.agar.io.coins_100', { riskAccepted: true });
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
        const buyCtx = {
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
            toastr: { error() {}, info() {}, warning() {}, success() {} }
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
        const uploadSrcFooter = rd('LMexpress/engine/core/app/app-chat-upload.js');
        const ctx = {
            console, Object, Number, String, Array, TextEncoder, setInterval: () => 0,
            $: makeJq({}),
            toastr: { error() {}, warning() {}, info() {} },
            _lmG1tag: (t, k) => t + ':' + k,
            _lmG1e: (s) => String(s),
            _lmTH: (k, d) => d || k,
            _lmMergeDescriptors: (t, s) => { Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)); return t; },
            Settings: {}, drawRender: {}, hotkeysSetup: {}, core: {}, ogario: {}, defaultmapsettings: {}
        };
        ctx.window = ctx; ctx.self = ctx;
        vm.createContext(ctx);
        vm.runInContext(uploadSrcFooter, ctx, { filename: 'app-chat-upload.js' });
        const decodeFooter = (arr) => {
            let i = 1, len = 0, shift = 0;
            while (i < arr.length) { const b = arr[i++]; len |= (b & 127) << shift; shift += 7; if (!(b & 128)) break; }
            const payload = arr.slice(i);
            return { tag: arr[0], len, payloadLen: payload.length, xml: Buffer.from(payload).toString('utf8') };
        };
        const fOrd = decodeFooter(ctx.application.generateStrictFooter('Normal', '#E05A00'));
        const fBlk = decodeFooter(ctx.application.generateStrictFooter('Black', '#000000'));
        const fEsc = decodeFooter(ctx.application.generateStrictFooter('A&B<c>"\'', '000000'));
        const fBad = decodeFooter(ctx.application.generateStrictFooter('   ', 'zzzzzz'));
        check(
            '#65 generateStrictFooter: preserves #000000 as 0, escapes XML entities, matches varint byte length',
            fOrd.tag === 18 && fOrd.len === fOrd.payloadLen && fOrd.xml.includes('<string>Normal</string>') && fOrd.xml.includes('<integer>14703104</integer>') &&
            fBlk.len === fBlk.payloadLen && fBlk.xml.includes('<integer>0</integer>') &&
            fEsc.len === fEsc.payloadLen && fEsc.xml.includes('<string>A&amp;B&lt;c&gt;&quot;&apos;</string>') && fEsc.xml.includes('<integer>0</integer>') &&
            fBad.len === fBad.payloadLen && fBad.xml.includes('<string>test</string>') && fBad.xml.includes('<integer>14703104</integer>'),
            { fOrd, fBlk, fEsc, fBad }
        );
    }

    /* ═══ 5. #69 real shop-loader + shop-modal bootstrap cold-load gates (rapid clicks, reject/retry, room/auth change) ═══ */
    {
        const loaderSrc = rd('LMexpress/modules/shop/shop-loader.js');
        const modalSrc = rd('LMexpress/modules/shop/shop-modal.js');
        const authSrc = rd('LMexpress/modules/auth/auth.js');
        const mkColdEnv = () => {
            let roomOff = false, loggedIn = true, uid = '1234567890';
            let reqs = 0, defers = [], modalsBuilt = 0, tabsClicked = [];
            const errors = [];
            const modalEls = {};
            const mkEl = (id) => ({ id, style: {}, className: '', innerHTML: '', appendChild() {}, addEventListener() {}, remove() { delete modalEls[id]; }, querySelectorAll() { return []; }, querySelector() { return null; }, focus() {}, classList: { remove() {}, add() {} } });
            const $ = (sel) => {
                const raw = {
                    length: typeof sel === 'string' && modalEls[sel.replace(/^#/, '')] ? 1 : 0,
                    val: () => '',
                    after(html) {
                        if (typeof html === 'string' && html.indexOf('id="specialShopModal"') !== -1) {
                            modalsBuilt++;
                            modalEls['specialShopModal'] = mkEl('specialShopModal');
                            const m = /class="shop-tab active"\s+data-tab="([^"]+)"/.exec(html);
                            if (m) tabsClicked.push(m[1]);
                        }
                        return api;
                    },
                    remove() { if (typeof sel === 'string') delete modalEls[sel.replace(/^#/, '')]; return api; },
                    trigger(ev) {
                        if (ev === 'click' && typeof sel === 'string') {
                            const m = /data-tab="([^"]+)"/.exec(sel);
                            if (m) tabsClicked.push(m[1]);
                        }
                        return api;
                    }
                };
                const api = new Proxy(raw, { get(t, k) { return k in t ? t[k] : () => api; } });
                return api;
            };
            $.fn = {};
            const ctx = {
                console: { log() {}, warn() {}, error() {} },
                Promise, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
                $: $, jQuery: $, addEventListener() {},
                Premadeletter114: '', Premadeletter116: '', Premadeletter117: '',
                localStorage: { getItem: () => null, setItem() {} },
                toastr: { error: (m) => errors.push(m), warning() {}, info() {} },
                _lmxT: (k) => k,
                _lmRoomShopOff: () => roomOff,
                agarioEncodedUID: 'enc_cold_12345',
                get agarioUID() { return uid; },
                set agarioUID(v) { uid = v; },
                get loggedIn() { return loggedIn; },
                set loggedIn(v) { loggedIn = v; },
                document: {
                    getElementById: (id) => modalEls[id] || null,
                    createElement: (tag) => mkEl(tag),
                    querySelector: () => null,
                    querySelectorAll: () => [],
                    head: { appendChild() {} },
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
                        return new Promise((resolve, reject) => defers.push({ resolve, reject }));
                    }
                }
            };
            ctx.window = ctx; ctx.self = ctx;
            vm.createContext(ctx);
            vm.runInContext(authSrc, ctx, { filename: 'auth.js' });
            vm.runInContext(loaderSrc, ctx, { filename: 'shop-loader.js' });
            const finishLoad = () => {
                ctx._lmShopAutoOpenOnLoad = true;
                vm.runInContext(modalSrc, ctx, { filename: 'shop-modal.js' });
            };
            return {
                ctx, errors, tabsClicked, getReqs: () => reqs, defers, finishLoad,
                setRoomOff: (v) => { roomOff = v; }, setAuth: (l, u) => { loggedIn = l; uid = u; },
                hasModal: () => !!modalEls['specialShopModal'], clearModal: () => { delete modalEls['specialShopModal']; }
            };
        };

        /* Rapid clicks + rejected load -> retry succeeds -> last clicked tab wins via real bootstrap */
        const e1 = mkColdEnv();
        e1.ctx.BeforeSpecialDeals('deals');
        e1.ctx.BeforeSpecialDeals('skins');
        e1.ctx.BeforeSpecialDeals('upload');
        const rapidReqs = e1.getReqs();
        e1.defers[0].reject(new Error('net err'));
        await Promise.resolve();
        await Promise.resolve();
        const afterRejectLoading = e1.ctx._specialDealsScriptLoading;
        e1.ctx.BeforeSpecialDeals('skins');
        e1.ctx.BeforeSpecialDeals('upload');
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

        /* Room changes to shop-off during async load: real bootstrap + .then must NOT open and must clear _pendingShopTab */
        const e2 = mkColdEnv();
        e2.ctx.BeforeSpecialDeals('upload');
        e2.setRoomOff(true);
        e2.finishLoad();
        e2.defers[0].resolve();
        await Promise.resolve();
        await Promise.resolve();
        e2.setRoomOff(false);
        e2.ctx.SpecialDeals(); /* no explicit tab: must NOT resurrect stale 'upload' */
        check(
            '#69 room off during async cold load blocks real bootstrap & clears stale _pendingShopTab',
            !e2.tabsClicked.includes('upload') && e2.ctx._pendingShopTab === null,
            { tabsClicked: e2.tabsClicked, pending: e2.ctx._pendingShopTab }
        );

        /* Auth drops during async load: real bootstrap + .then must NOT open and clears _pendingShopTab */
        const e3 = mkColdEnv();
        e3.ctx.BeforeSpecialDeals('skins');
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
    }

    /* ═══ 6. #69 soft purchase confirmation revalidation (skin & deal): fail closed, changed price/config/UID/gen ═══ */
    {
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const resSrc = rd('LMexpress/modules/shop/skin-config-resolver.js');
        const buySrc = rd('LMexpress/modules/shop/shop-buy-skin.js');
        const paySrc = rd('LMexpress/modules/shop/shop-payment.js');

        const mkSoftEnv = (o) => {
            o = o || {};
            const els = {}, toasts = [], transports = [], regs = [];
            let modal = null, dealConfirmCb = null;
            const mkEl = (id) => ({
                id, style: {}, className: '', innerHTML: '', textContent: '', src: '', disabled: false,
                on: {}, setAttribute() {}, remove() { if (this === modal) modal = null; delete els[id]; },
                appendChild() {}, querySelectorAll() { return []; }, querySelector() { return null; },
                addEventListener(ev, fn) { (this.on[ev] = this.on[ev] || []).push(fn); }
            });
            const cfgA = {
                gameConfig: {
                    'Gameplay - Equippable Skins': [{ productId: 'skin_test', image: 'skin_test.png', cellColor: '#f00' }],
                    'Shop - Skins': [{ productId: 'skin_test', referenceValue: 'com.miniclip.agar.io.skin_test' }],
                    'Wallet - Soft Purchases': [
                        { id: 'com.miniclip.agar.io.skin_test', currencyProductId: 'coins', currencyAmount: 500 },
                        { id: 'com.miniclip.agar.io.deal_test', currencyProductId: 'dna', currencyAmount: 200 }
                    ]
                }
            };
            const ctx = {
                console: { log() {}, warn() {}, error() {} },
                Array, Object, String, Number, Math, RegExp, URL,
                setTimeout: () => 0, clearTimeout() {},
                $: makeJq({}),
                LM: {
                    auth: { isLoggedIn: () => !!ctx.loggedIn, hasValidUID: () => !!ctx.loggedIn && String(ctx.agarioUID || '').length >= 8 },
                    shop: {
                        _lmsdT: (k) => k, _lmsdE: (k) => k, lmShopMsg: (c, k) => c + ':' + k,
                        getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa', b1: '#0af', b3: '#85e' }),
                        escHtml: (s) => String(s),
                        setSkinBuyButtonPending() {}, setDealButtonsEnabled() {}, updateDealsBalance() {},
                        _showDealBuyConfirmationModal: (t, p, cb) => { dealConfirmCb = cb; }
                    }
                },
                toastr: { error: (m) => toasts.push('err:' + m), warning: (m) => toasts.push('warn:' + m), info: (m) => toasts.push('info:' + m), success() {} },
                document: {
                    getElementById: (id) => id === 'skin-confirm-modal' ? modal : (els[id] = els[id] || mkEl(id)),
                    querySelectorAll: () => [],
                    createElement: (tag) => { const e = mkEl(tag); return e; },
                    body: { appendChild(e) { modal = e; } }
                },
                loggedIn: true,
                agarioUID: 'uid_initial_12345',
                agarioEncodedUID: 'enc_initial_12345',
                master: { authGeneration: 1 },
                legendmod: { _connectSeq: 1, connectionOpened: true, isSocketOpen: () => true },
                core: { proxyMobileData: (buf) => transports.push(buf) },
                application: { user: { coins: 9999, dna: 9999 }, softPurchase: (id) => { transports.push('app:' + id); return true; } },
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
            if (o.withValidator !== false) vm.runInContext(valSrc, ctx, { filename: 'shop-config-validation.js' });
            vm.runInContext(resSrc, ctx, { filename: 'skin-config-resolver.js' });
            vm.runInContext(buySrc, ctx, { filename: 'shop-buy-skin.js' });
            vm.runInContext(paySrc, ctx, { filename: 'shop-payment.js' });
            return {
                ctx, toasts, transports, regs, cfgA,
                confirmSkin: () => els['skin-confirm-buy'].on.click[0]({ preventDefault() {}, stopPropagation() {} }),
                confirmDeal: () => dealConfirmCb && dealConfirmCb()
            };
        };

        /* 1. Missing validator fails closed on soft skin & deal purchases */
        const m0 = mkSoftEnv({ withValidator: false });
        const b0 = m0.ctx.LM.shop.buySkin('skin_test');
        m0.ctx.LM.shop.buyDealSoft('com.miniclip.agar.io.deal_test', 200, 'dna');
        check(
            '#69 soft skin & deal purchases fail closed when _lmShopShowsLiveConfig validator is missing',
            b0 === false && m0.regs.length === 0 && m0.transports.length === 0 &&
            m0.toasts.filter((t) => t === 'err:shop:lmx.sd.liveConfigOnly').length === 2,
            { b0, regs: m0.regs, transports: m0.transports, toasts: m0.toasts }
        );

        /* 2. Historical config rejected upfront */
        const mHist = mkSoftEnv({ oldCfg: true });
        const bHist = mHist.ctx.LM.shop.buySkin('skin_test');
        mHist.ctx.LM.shop.buyDealSoft('com.miniclip.agar.io.deal_test', 200, 'dna');
        check(
            '#69 historical config rejected upfront for soft skin & deal purchases',
            bHist === false && mHist.regs.length === 0 && mHist.transports.length === 0 &&
            mHist.toasts.filter((t) => t === 'err:shop:lmx.sd.liveConfigOnly').length === 2,
            { bHist, toasts: mHist.toasts }
        );

        /* 3. Valid live offer sends correlated purchase */
        const mOk = mkSoftEnv();
        const bOk = mOk.ctx.LM.shop.buySkin('skin_test');
        mOk.confirmSkin();
        mOk.ctx.LM.shop.buyDealSoft('com.miniclip.agar.io.deal_test', 200, 'dna');
        mOk.confirmDeal();
        check(
            '#69 valid live skin & deal confirmation executes and sends correlated softPurchase once each',
            bOk === true && mOk.regs.join() === 'com.miniclip.agar.io.skin_test,com.miniclip.agar.io.deal_test' &&
            mOk.transports.join() === 'app:com.miniclip.agar.io.skin_test,app:com.miniclip.agar.io.deal_test',
            { bOk, regs: mOk.regs, transports: mOk.transports, toasts: mOk.toasts }
        );

        /* 4. Changed price, GameConfiguration object, UID, authGeneration, or _connectSeq between confirm and send:
         * rejected before _lmRegisterSoftPurchase or transport */
        for (const [label, mutate] of [
            ['changed price in live config', (c) => {
                c.GameConfiguration.gameConfig['Wallet - Soft Purchases'][0].currencyAmount = 9999;
                c.GameConfiguration.gameConfig['Wallet - Soft Purchases'][1].currencyAmount = 9999;
            }],
            ['replaced GameConfiguration', (c) => {
                c.GameConfiguration = JSON.parse(JSON.stringify(c.GameConfiguration));
            }],
            ['switched to historical config', (c) => {
                c.MiniclipConfigDestination = 'https://configs.test/v15/9000/GameConfiguration.json';
            }],
            ['UID changed', (c) => { c.agarioUID = 'uid_other_account'; }],
            ['authGeneration changed', (c) => { c.master.authGeneration = 2; }],
            ['connectionGeneration changed', (c) => { c.legendmod._connectSeq = 2; }],
            ['room shop disabled', (c) => { c._lmRoomShopOff = () => true; }]
        ]) {
            const mCh = mkSoftEnv();
            mCh.ctx.LM.shop.buySkin('skin_test');
            mCh.ctx.LM.shop.buyDealSoft('com.miniclip.agar.io.deal_test', 200, 'dna');
            mutate(mCh.ctx);
            mCh.confirmSkin();
            mCh.confirmDeal();
            check(
                '#69 ' + label + ' between confirm and send rejects both skin & deal (no pending reg, no transport)',
                mCh.regs.length === 0 && mCh.transports.length === 0,
                { regs: mCh.regs, transports: mCh.transports, toasts: mCh.toasts }
            );
        }
    }

    console.log(fail ? fail + ' FAILED' : 'all shop entry & validation checks passed');
    process.exit(fail ? 1 : 0);
}
