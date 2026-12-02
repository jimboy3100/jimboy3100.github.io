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
        const varintEncoder = require('./lib/differential').block(rd('LMexpress/engine/core/agar-config/agar-actions.js'), 'function encodeProtoVarint(');
        if (!varintEncoder) throw new Error('canonical encoder not found');
        vm.runInContext(varintEncoder, ctx, { filename: 'agar-actions.js#encodeProtoVarint' });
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
                get isConnected() { return this === modal; },
                get parentNode() { return this === modal ? ctx.document.body : null; },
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
                skinHandler: () => els['skin-confirm-buy'].on.click[0],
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

        const mStale = mkSoftEnv();
        const click = {preventDefault(){},stopPropagation(){}};
        mStale.ctx.LM.shop.buySkin('skin_test');
        const first = mStale.skinHandler();
        mStale.ctx.LM.shop.buySkin('skin_test');
        const second = mStale.skinHandler();
        first(click);
        check('shop confirmation: replacement rejects detached skin button without sending',mStale.regs.length===0&&mStale.transports.length===0);
        second(click);second(click);
        check('shop confirmation: current skin button can be consumed only once',mStale.regs.length===1&&mStale.transports.length===1);
        mStale.ctx.LM.shop.buySkin('skin_test');
        const removed = mStale.skinHandler();
        mStale.ctx.document.getElementById('skin-confirm-modal').remove();
        removed(click);
        check('shop confirmation: externally removed skin confirmation cannot execute',mStale.regs.length===1&&mStale.transports.length===1);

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

    /* ═══ 7. #69 Part A: real LoadGameConfiguration, _fetchConfigFallback, shop-config-validation & provenance ═══ */
    {
        const valSrc = rd('LMexpress/modules/shop/shop-config-validation.js');
        const gridSrc = rd('LMexpress/modules/shop/skin-grid-helpers.js');
        const loaderSrc = rd('LMexpress/modules/shop/shop-config-loader.js');
        const resSrc = rd('LMexpress/modules/shop/skin-config-resolver.js');
        const buySrc = rd('LMexpress/modules/shop/shop-buy-skin.js');
        const paySrc = rd('LMexpress/modules/shop/shop-payment.js');
        const dealsSrc = rd('LMexpress/modules/shop/shop-deals-grid.js');

        const mkCfg = (tag, bundleId, price, extraIap) => ({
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

        const mkPartAEnv = (opts) => {
            opts = opts || {};
            const ajaxCalls = [], warns = [], toasts = [], softRegs = [], softSends = [], iapSends = [];
            const renders = { sd: 0, deals: 0, skins: 0, dealsCfg: null };
            const els = {};
            let dealConfirmCb = null, modalEl = null;
            const mkEl = (id) => ({
                id, options: [], style: {}, innerHTML: '', value: '', disabled: false,
                on: {}, setAttribute() {}, remove() { if (this === modalEl) modalEl = null; delete els[id]; },
                appendChild() {}, contains: () => true, querySelectorAll() { return []; }, querySelector() { return null; },
                addEventListener(ev, fn) { (this.on[ev] = this.on[ev] || []).push(fn); }
            });
            let urlInputVal = opts.initialUrl || 'https://configs.test/v15/12000/GameConfiguration.json';
            const $ = (sel) => {
                const api = {
                    length: 0,
                    off() { return api; }, on() { return api; }, css() { return api; }, text() { return api; },
                    html() { return api; }, show() { return api; }, hide() { return api; }, append() { return api; },
                    remove() { return api; }, trigger() { return api; },
                    attr(k) { return (sel === '#specialShopModal .shop-tab.active' && k === 'data-tab') ? (opts.activeTab || 'deals') : ''; },
                    val(v) { if (v === undefined) return sel === '#GameConfigurationUrl' ? urlInputVal : ''; if (sel === '#GameConfigurationUrl') urlInputVal = String(v); return api; }
                };
                return api;
            };
            $.ajax = (req) => { ajaxCalls.push(req); };
            const ctx = {
                console: { log() {}, warn: (...a) => warns.push(a.join(' ')), error() {} },
                Array, Object, String, Number, Math, RegExp, URL, Promise, WeakMap, WeakSet, JSON,
                isFinite, setTimeout: () => 0, clearTimeout() {},
                $: $, jQuery: $,
                LM: {
                    auth: { isLoggedIn: () => true, hasValidUID: () => true },
                    shop: {
                        _lmsdT: (k) => k, _lmsdE: (k) => k, lmShopMsg: (c, k) => c + ':' + k,
                        getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa', b1: '#0af', b3: '#85e' }),
                        escHtml: (s) => String(s),
                        setSkinBuyButtonPending() {}, setDealButtonsEnabled() {},
                        updateDealsBalance() {}, updateUploadBalance() {},
                        _showDealBuyConfirmationModal: (t, p, cb) => { dealConfirmCb = cb; },
                        populateSD() { renders.sd++; },
                        populateSkins() { renders.skins++; },
                        populateDealsGrid() { renders.deals++; renders.dealsCfg = ctx.GameConfiguration; }
                    }
                },
                toastr: { error: (m) => toasts.push('err:' + m), warning: (m) => toasts.push('warn:' + m), info: (m) => toasts.push('info:' + m), success() {} },
                document: {
                    getElementById: (id) => id === 'skin-confirm-modal' ? modalEl : (els[id] = els[id] || mkEl(id)),
                    querySelectorAll: () => [],
                    createElement: (tag) => mkEl(tag),
                    body: { appendChild(e) { modalEl = e; } }
                },
                loggedIn: true,
                agarioUID: 'uid_shop_a_12345',
                agarioEncodedUID: 'enc_shop_a_12345',
                agarversion: opts.agarversion || 'v15/12000/',
                LM_CONFIG_CDN: opts.cdn || 'https://configs.test',
                LM_CDN_BASE: () => ctx.LM_CONFIG_CDN + '/' + ctx.agarversion,
                LM_CONFIG_URL: () => ctx.LM_CDN_BASE() + 'GameConfiguration.json',
                MiniclipConfigDestination: opts.initialUrl || 'https://configs.test/v15/12000/GameConfiguration.json',
                _lmShopConfigUrlChosen: !!opts.chosen,
                _lmRoomShopOff: () => false,
                master: opts.master || { authGeneration: 1 },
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
            ctx.LM.shop.populateSD = ctx.LM.shop.populateSD;
            vm.createContext(ctx);
            vm.runInContext(valSrc, ctx, { filename: 'shop-config-validation.js' });
            vm.runInContext(resSrc, ctx, { filename: 'skin-config-resolver.js' });
            vm.runInContext(buySrc, ctx, { filename: 'shop-buy-skin.js' });
            vm.runInContext(paySrc, ctx, { filename: 'shop-payment.js' });
            vm.runInContext(gridSrc, ctx, { filename: 'skin-grid-helpers.js' });
            vm.runInContext(loaderSrc, ctx, { filename: 'shop-config-loader.js' });
            /* Re-attach test render spies on LM.shop + window (after skin-grid-helpers defined its own populateSD) */
            const origDeals = ctx.LM.shop.populateDealsGrid;
            const origSD = ctx.LM.shop.populateSD;
            const origSkins = ctx.LM.shop.populateSkins;
            ctx.LM.shop.populateSD = ctx.populateSD = () => { renders.sd++; };
            ctx.LM.shop.populateDealsGrid = ctx.populateDealsGrid = () => { renders.deals++; renders.dealsCfg = ctx.GameConfiguration; };
            ctx.LM.shop.populateSkins = ctx.populateSkins = () => { renders.skins++; };
            ctx._runRealDealsGrid = dealsSrc;
            return {
                ctx, ajaxCalls, warns, toasts, softRegs, softSends, iapSends, renders, els, urlInputVal: () => urlInputVal,
                confirmDeal: () => dealConfirmCb && dealConfirmCb(),
                switchDest: (url, chosen) => {
                    ctx._lmShopConfigUrlChosen = !!chosen;
                    ctx.GameConfiguration = null;
                    ctx.LM.shop._lmInvalidateConfigLoads(url);
                    ctx.MiniclipConfigDestination = url;
                    ctx.LoadGameConfiguration();
                },
                trySoftDeal: (price) => ctx.LM.shop.buyDealSoft('com.miniclip.agar.io.deal_test', price, 'dna'),
                trySkin: () => ctx.LM.shop.buySkin('skin_test'),
                tryIAP: (id) => ctx.LM.shop.openOfficialAgarIAP(id || 'com.miniclip.agar.io.iap_shared', { riskAccepted: true })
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
            env.ctx.LoadGameConfiguration();
            /* Coalesce repeat same-dest call while A is in flight */
            env.ctx.LoadGameConfiguration();
            const ajaxAfterCoalesce = env.ajaxCalls.length;
            /* Switch to live B while A is pending */
            env.switchDest(urlLiveB, false);
            const ajaxOnB = env.ajaxCalls.length;
            /* Pending catalogue must reject both soft & IAP purchases */
            const pendSkin = env.trySkin();
            const pendIAP = env.tryIAP();
            /* B completes first */
            env.ajaxCalls[1].success(cfgB);
            const cfgAfterB = env.ctx.GameConfiguration;
            const liveMapAfterB = Object.assign({}, env.ctx._lmLiveIAPMap || {});
            const rendersAfterB = env.renders.deals;
            /* Old A arrives late (first error then invalid/success check via separate second stale test below) */
            env.ajaxCalls[0].success(cfgA);
            check(
                '#69 Part A: B completes before old A -> coalesces same dest, rejects while pending, stale A ignored (cfg/liveMap/renders preserved)',
                ajaxAfterCoalesce === 1 && ajaxOnB === 2 && !pendSkin && !pendIAP && env.iapSends.length === 0 && env.softRegs.length === 0 &&
                cfgAfterB === cfgB && env.ctx.GameConfiguration === cfgB && env.renders.dealsCfg === cfgB &&
                liveMapAfterB['com.miniclip.agar.io.live_only'] === 'live_b' &&
                env.ctx._lmLiveIAPMap['com.miniclip.agar.io.live_only'] === 'live_b' &&
                !(env.ctx._lmLiveIAPMap['com.miniclip.agar.io.old_only']) &&
                env.renders.deals === rendersAfterB && !env.ctx._isLoadingGameConfig,
                { ajaxAfterCoalesce, ajaxOnB, pendSkin, pendIAP, tag: env.ctx.GameConfiguration && env.ctx.GameConfiguration._tag, deals: env.renders.deals, liveMap: env.ctx._lmLiveIAPMap }
            );
        }

        /* 2b: Old A error while B is pending must NOT clear B loading or log stale warning */
        {
            const env = mkPartAEnv({ initialUrl: urlLiveB, chosen: false });
            const cfgB = mkCfg('B-hist', 'bundle_hist', 250);
            env.ctx.LoadGameConfiguration(); /* req 0: live B (pending) */
            env.switchDest(urlHistA, true); /* req 1: hist A (pending) */
            const warnsBefore = env.warns.length;
            const toastsBefore = env.toasts.length;
            env.ajaxCalls[0].error(new Error('old timeout'));
            const warnsAfterOldError = env.warns.length;
            const toastsAfterOldError = env.toasts.length;
            const stillLoading = env.ctx._isLoadingGameConfig;
            const pendWhileB = env.tryIAP();
            const pendBundle = env.ctx.LM.shop.buyDealBundle('offer_only_bundle', 'Offer');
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
            env.ctx.LoadGameConfiguration(); /* req 0 -> A1 */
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
            env.ctx.LoadGameConfiguration(); /* req 0 -> A async */
            env.switchDest(urlLiveB, false); /* req 1 -> B sync hit! */
            const syncHitOk = env.ctx.GameConfiguration === cfgLiveCached && env.ajaxCalls.length === 1 && !env.ctx._isLoadingGameConfig;
            env.ajaxCalls[0].success(cfgA);
            const iapAccepted = env.tryIAP('com.miniclip.agar.io.master_iap');
            check(
                '#69 Part A: old async result after new synchronous verified cache hit does not overwrite or block live IAP',
                syncHitOk && env.ctx.GameConfiguration === cfgLiveCached && env.renders.dealsCfg === cfgLiveCached &&
                env.ctx._lmLiveIAPMap['com.miniclip.agar.io.master_iap'] === 'b_live' && iapAccepted === true && env.iapSends.length === 1,
                { syncHitOk, tag: env.ctx.GameConfiguration && env.ctx.GameConfiguration._tag, iapAccepted, iapSends: env.iapSends }
            );
        }

        /* 5: Shared promise (LMGameConfigurationReady) stale resolve & stale reject */
        {
            const resolves = [], rejects = [];
            let resProm = new Promise((r, j) => { resolves.push(r); rejects.push(j); });
            const env = mkPartAEnv({ initialUrl: urlLiveB, chosen: false });
            env.ctx.LMGameConfigurationReady = resProm;
            const cfgLive = mkCfg('shared-live', 'b_live', 500);
            const cfgHist = mkCfg('hist-win', 'b_hist', 100);
            env.ctx.LoadGameConfiguration(); /* req 0 awaits shared promise */
            env.switchDest(urlHistA, true); /* req 1 -> hist fallback ajax */
            env.ajaxCalls[0].success(cfgHist);
            resolves[0](cfgLive);
            await Promise.resolve(); await Promise.resolve();
            const staleResolveIgnored = env.ctx.GameConfiguration === cfgHist && !env.ctx._lmLiveIAPMap;

            /* Now test stale reject on shared promise while req 1 fallback is pending */
            let rejProm = new Promise((r, j) => { resolves.push(r); rejects.push(j); });
            const env2 = mkPartAEnv({ initialUrl: urlLiveB, chosen: false });
            env2.ctx.LMGameConfigurationReady = rejProm;
            env2.ctx.LoadGameConfiguration(); /* req 0 awaits shared promise */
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
            env.ctx.LoadGameConfiguration();
            env.ajaxCalls[0].success(cfgHist);
            /* Move to live destination without clearing GameConfiguration manually (simulates follow-latest failure) */
            env.ctx._lmShopConfigUrlChosen = false;
            env.ctx.MiniclipConfigDestination = urlLiveB;
            env.ctx.LoadGameConfiguration(); /* req 1 -> ajaxCalls[1] */
            env.ajaxCalls[1].error(new Error('network down'));
            const afterFailLoading = env.ctx._isLoadingGameConfig;
            const failLiveCheck = env.ctx._lmShopShowsLiveConfig();
            const failSoft = env.trySoftDeal(100);
            const failIAP = env.tryIAP();
            /* Retry succeeds cleanly */
            env.ctx.LoadGameConfiguration(); /* req 2 -> ajaxCalls[2] */
            env.ajaxCalls[2].success(cfgLive);
            const retryLiveCheck = env.ctx._lmShopShowsLiveConfig();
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
            env.ctx.LoadGameConfiguration();
            env.ajaxCalls[0].success(cfgLive);
            const liveSkinOk = env.trySkin();
            env.switchDest(urlHistA, true);
            env.ajaxCalls[1].success(cfgHistMatched);
            /* Verified displayed historical: browsing ok, soft blocked, matched IAP allowed, changed/removed IAP refused */
            const histSoftSkin = env.trySkin();
            const histSoftDeal = env.trySoftDeal(100);
            const histMatchedIAP = env.tryIAP('com.miniclip.agar.io.iap_shared');
            const histChangedIAP = env.tryIAP('com.miniclip.agar.io.changed_iap');
            const histOnlyIAP = env.tryIAP('com.miniclip.agar.io.hist_only');

            /* Follow-latest version change: older/unverified master/LMGameConfiguration MUST NOT be reused as live v13k */
            env.ctx._lmShopConfigUrlChosen = false;
            env.ctx.agarversion = 'v15/13000/';
            env.ctx.master.GameConfiguration = mkCfg('untagged-master', 'b_old', 99);
            env.ctx.LMGameConfiguration = cfgLive; /* tagged for v12k, NOT v13k! */
            env.ctx.LoadGameConfiguration(); /* must fetch urlLiveV2 */
            const followDestUpdated = env.ctx.MiniclipConfigDestination === urlLiveV2 && env.urlInputVal() === urlLiveV2;
            const followFetchStarted = env.ajaxCalls.length === 3 && env.ajaxCalls[2].url === urlLiveV2 && !env.ctx._lmShopShowsLiveConfig();
            const followPendSoft = env.trySkin();
            const cfgV13 = mkCfg('live-v13k', 'b_v13k', 700, [{ id: 'com.miniclip.agar.io.iap_13k', bundleId: 'b_v13k' }]);
            env.ajaxCalls[2].success(cfgV13);
            const v13LiveOk = env.ctx._lmShopShowsLiveConfig() && env.tryIAP('com.miniclip.agar.io.iap_13k');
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
            const mAjax = [];
            const jqM = () => ({ removeAttr: () => jqM(), attr: () => jqM(), text: () => jqM(), val: () => '', show: () => jqM(), hide: () => jqM() });
            jqM.ajax = (opts) => {
                const req = { url: opts.url, doneCb: null, failCb: null };
                const p = { done(fn) { req.doneCb = fn; return p; }, fail(fn) { req.failCb = fn; return p; } };
                mAjax.push(req);
                return p;
            };
            const mcCtx = {
                console: { log() {}, warn() {}, error() {}, debug() {} },
                Promise, CustomEvent: function(n, o) { this.type = n; this.detail = o && o.detail; },
                document: { URL: 'https://www.legendmod.ml/' },
                localStorage: { getItem: () => null },
                dispatchEvent() {}, $: jqM, agarversion: 'v15/10935/'
            };
            mcCtx.window = mcCtx; mcCtx.self = mcCtx;
            vm.createContext(mcCtx);
            vm.runInContext(mcSrc, mcCtx, { filename: 'master-config.js' });
            const cdnUrl = 'https://configs-web.agario.miniclippt.com/live/v15/10935/GameConfiguration.json';
            const cfgFromPrimary = { gameConfig: {} };
            mAjax[0].doneCb(cfgFromPrimary);
            const resolved = await mcCtx.LMGameConfigurationReady;
            const envMeta = mkPartAEnv({ initialUrl: cdnUrl, chosen: false, agarversion: 'v15/10935/', cdn: 'https://configs-web.agario.miniclippt.com/live' });
            envMeta.ctx.LMGameConfigurationReady = mcCtx.LMGameConfigurationReady;
            envMeta.ctx.LMGameConfiguration = resolved;
            envMeta.ctx.LoadGameConfiguration();
            /* Switching to newer agarversion v15/14000 must NOT reuse v10935 LMGameConfiguration/LMGameConfigurationReady */
            envMeta.ctx.agarversion = 'v15/14000/';
            envMeta.ctx.LoadGameConfiguration();
            check(
                '#69 Part A: master-config.js stamps requested/resolved provenance so matching LMGameConfiguration hits fast path and newer version rejects it',
                mcCtx.LMGameConfigurationReady._lmRequestedUrl === cdnUrl &&
                mcCtx.LMGameConfigurationReady._lmResolvedUrl === cdnUrl &&
                resolved === cfgFromPrimary && resolved._lmConfigMeta && resolved._lmConfigMeta.url === cdnUrl &&
                envMeta.ajaxCalls.length === 1 &&
                envMeta.ajaxCalls[0].url === 'https://configs-web.agario.miniclippt.com/live/v15/14000/GameConfiguration.json',
                { req: mcCtx.LMGameConfigurationReady._lmRequestedUrl, res: mcCtx.LMGameConfigurationReady._lmResolvedUrl, ajax: envMeta.ajaxCalls.map((r) => r.url) }
            );
        }

        /* Cross-owner race: late master-config.js / config-economy.js / getAgarConfigIndex() must initialize gameplay
         * LMAgarGameConfiguration WITHOUT overwriting shop-owned GameConfiguration when pending, failed, or historical */
        {
            const mcSrc = rd('LMexpress/engine/master/master-config.js');
            const ceSrc = rd('LMexpress/engine/core/agar-config/config-economy.js');
            const evSrc = rd('LMexpress/engine/core/agar-config/config-evaluators.js');
            const mAjax = [];
            const listeners = {};
            const sAjax = [];
            let urlInput = 'https://configs-web.agario.miniclippt.com/live/v15/9000/GameConfiguration.json';
            const $r = (sel) => {
                const o = { length: 0, off() { return o; }, on() { return o; }, css() { return o; }, text() { return o; }, html() { return o; }, show() { return o; }, hide() { return o; }, append() { return o; }, remove() { return o; }, trigger() { return o; }, removeAttr() { return o; }, attr() { return 'deals'; }, val(v) { if (v === undefined) return sel === '#GameConfigurationUrl' ? urlInput : ''; if (sel === '#GameConfigurationUrl') urlInput = String(v); return o; } };
                return o;
            };
            $r.ajax = (req) => {
                const entry = { url: req.url, success: req.success, error: req.error, doneCb: null, failCb: null };
                const p = { done(fn) { entry.doneCb = fn; return p; }, fail(fn) { entry.failCb = fn; return p; } };
                if (/10935/.test(req.url) || /mirror/i.test(req.url)) mAjax.push(entry); else sAjax.push(entry);
                return p;
            };
            const rCtx = {
                console: { log() {}, warn() {}, error() {}, debug() {} },
                Array, Object, String, Number, Math, RegExp, URL, Promise, WeakMap, WeakSet, Map, Set, JSON, isFinite,
                setTimeout: () => 0, clearTimeout() {},
                $: $r, jQuery: $r,
                document: { URL: 'https://www.legendmod.ml/', getElementById: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} },
                localStorage: { getItem: () => null },
                CustomEvent: function(n, o) { this.type = n; this.detail = o && o.detail; },
                addEventListener(n, fn) { (listeners[n] = listeners[n] || []).push(fn); },
                dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); },
                LM: { shop: { _lmsdT: (k) => k, _lmsdE: (k) => k, lmShopMsg: (c, k) => c + ':' + k, populateSD() {}, populateDealsGrid() {}, updateDealsBalance() {} } },
                toastr: { error() {}, warning() {}, info() {}, success() {} },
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
            vm.runInContext(mcSrc, rCtx, { filename: 'master-config.js' });
            vm.runInContext(valSrc, rCtx, { filename: 'shop-config-validation.js' });
            vm.runInContext(gridSrc, rCtx, { filename: 'skin-grid-helpers.js' });
            vm.runInContext(loaderSrc, rCtx, { filename: 'shop-config-loader.js' });
            vm.runInContext(ceSrc, rCtx, { filename: 'config-economy.js' });
            vm.runInContext(evSrc, rCtx, { filename: 'config-evaluators.js' });

            const cfgMirrorOld = mkCfg('mirror-old', 'b_mir', 10);
            cfgMirrorOld.gameConfig['Gameplay - Free Skins'] = [{ id: 1 }];
            const cfgHist = mkCfg('hist-9000', 'b_hist', 50);
            cfgHist.gameConfig['Gameplay - Free Skins'] = [{ id: 2 }];

            /* 1) Shop starts historical load -> clears GameConfiguration = null; late master resolves ->
             *    LMAgarGameConfiguration & EquippableSkins initialize, while GameConfiguration stays null */
            rCtx.GameConfiguration = null;
            rCtx.LoadGameConfiguration();
            mAjax[0].doneCb(cfgMirrorOld);
            await rCtx.LMGameConfigurationReady;
            const keptNullWhilePending = rCtx.GameConfiguration === null && rCtx.LMAgarGameConfiguration === cfgMirrorOld && !!rCtx.EquippableSkins && !rCtx.LM.shop._lmShopShowsLiveConfig();

            /* 2) getAgarConfigIndex() while pending MUST NOT write GameConfiguration */
            rCtx._lmGameConfigInitSource = null;
            rCtx.getAgarConfigIndex();
            const evalPreservedNull = rCtx.GameConfiguration === null && rCtx.LMAgarGameConfiguration === cfgMirrorOld;

            /* 3) Shop historical AJAX completes -> GameConfiguration = cfgHist; late event MUST NOT clobber cfgHist */
            sAjax[0].success(cfgHist);
            rCtx.dispatchEvent(new rCtx.CustomEvent('lm-game-configuration-ready', { detail: cfgMirrorOld }));
            const histPreservedOverEvent = rCtx.GameConfiguration === cfgHist && !rCtx.LM.shop._lmShopShowsLiveConfig();

            /* 4) Failed live config MUST stay null across getAgarConfigIndex() */
            rCtx._lmShopConfigUrlChosen = false;
            rCtx.MiniclipConfigDestination = rCtx.LM_CONFIG_URL();
            rCtx.GameConfiguration = null;
            rCtx.LM.shop._lmSetConfigLoadState('failed', rCtx.MiniclipConfigDestination);
            rCtx._lmGameConfigInitSource = null;
            rCtx.getAgarConfigIndex();
            const failedStaysNull = rCtx.GameConfiguration === null && !rCtx.LM.shop._lmShopShowsLiveConfig();

            check(
                '#69 Part A cross-owner: late master/config-economy/getAgarConfigIndex never overwrites pending, failed, or historical shop GameConfiguration',
                keptNullWhilePending && evalPreservedNull && histPreservedOverEvent && failedStaysNull,
                { keptNullWhilePending, evalPreservedNull, histPreservedOverEvent, failedStaysNull }
            );
        }
    }

    /* ═══ 8. #78 C18: createOwnedSkinLookup parity with isSkinOwned across large wallet/catalogue ═══ */
    {
        const ownSrc = rd('LMexpress/modules/shop/skin-ownership.js');
        const c = { Set, Object, String, LM: { shop: {} } };
        c.window = c;
        vm.runInNewContext(ownSrc, c);
        const wallet = Object.assign(Object.create({ inherited_key: { productId: 'skin_proto' } }), {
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
        const lookup = c.LM.shop.createOwnedSkinLookup(wallet);
        const cases = [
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
        const mismatch = cases.find((s) => lookup(s) !== c.LM.shop.isSkinOwned(s, wallet));
        check('#78 C18: createOwnedSkinLookup matches isSkinOwned across 2,000+ cases & 500+ wallet entries', !mismatch, mismatch);
    }

    /* ═══ 9. #69 Part B: real application.softPurchase, window.softPurchase & core.proxyMobileData transport contract ═══ */
    {
        const coreInitSrc = rd('LMexpress/engine/core/boot/core-init.js');
        const uploadSrc = rd('LMexpress/engine/core/app/app-chat-upload.js');
        const actionsSrc = rd('LMexpress/engine/core/agar-config/agar-actions.js');
        const startAnchor = '/** @param {unknown} purchaseId @returns {string} */\nfunction normalizeSoftPurchaseId(';
        const startIdx = actionsSrc.indexOf(startAnchor);
        const afterSoft = actionsSrc.indexOf('return false;\n    };', actionsSrc.indexOf('window.softPurchase ='));
        if (startIdx < 0 || afterSoft < 0) {
            check('#69 Part B: locate softPurchase slice in agar-actions.js', false, { startIdx, afterSoft });
        } else {
            const softActionsSrc = actionsSrc.slice(startIdx, afterSoft + 'return false;\n    };'.length);

            function makeSoftEnv(opts) {
                const encodePayloads = [];
                const sends = [];
                const infoToasts = [];
                const errorToasts = [];
                const timers = [];
                let accountReady = opts && 'accountReady' in opts ? opts.accountReady : true;
                let sendReturn = opts && 'sendReturn' in opts ? opts.sendReturn : true;
                let sendThrows = opts && opts.sendThrows;
                let encodeThrows = opts && opts.encodeThrows;
                let infoThrows = opts && opts.infoThrows;
                const silentConsole = { log() {}, warn() {}, error() {}, debug() {} };
                const ctx = {
                    console: silentConsole,
                    Object, Array, String, Uint8Array, DataView, Date, RegExp, Math, Error,
                    setTimeout: (fn) => { timers.push(fn); return timers.length; },
                    clearTimeout: () => {},
                    setInterval: () => 0,
                    $: makeJq({}),
                    toastr: {
                        info: (m) => { if (infoThrows) throw new Error('toastr boom'); infoToasts.push(m); },
                        error: (m) => errorToasts.push(m),
                        warning() {}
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
                    Settings: {},
                    drawRender: {},
                    hotkeysSetup: {},
                    ogario: {},
                    defaultmapsettings: {},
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
                vm.createContext(ctx);
                vm.runInContext(coreInitSrc, ctx, { filename: 'core-init.js' });
                if (!opts || opts.loadApp !== false) {
                    vm.runInContext(uploadSrc, ctx, { filename: 'app-chat-upload.js' });
                }
                vm.runInContext(softActionsSrc, ctx, { filename: 'agar-actions-soft.js' });
                return {
                    ctx, encodePayloads, sends, infoToasts, errorToasts,
                    setAccountReady: (v) => { accountReady = v; },
                    setSendReturn: (v) => { sendReturn = v; },
                    setSendThrows: (v) => { sendThrows = v; },
                    setEncodeThrows: (v) => { encodeThrows = v; },
                    setInfoThrows: (v) => { infoThrows = v; }
                };
            }

            /* core.proxyMobileData returns boolean */
            const eCore = makeSoftEnv({});
            const pmInvalid = eCore.ctx.core.proxyMobileData(new Uint8Array([7, 8]));
            const pmFalse = (eCore.setSendReturn(false), eCore.ctx.core.proxyMobileData(new Uint8Array([8, 1, 18, 0])));
            const pmTrue = (eCore.setSendReturn(true), eCore.ctx.core.proxyMobileData(new Uint8Array([8, 1, 18, 0])));
            check('#69 Part B: core.proxyMobileData propagates boolean send result',
                pmInvalid === false && pmFalse === false && pmTrue === true &&
                eCore.sends.length === 2 &&
                JSON.stringify(eCore.sends[1]) === JSON.stringify([102, 8, 1, 18, 0]),
                { pmInvalid, pmFalse, pmTrue, sends: eCore.sends });

            /* Primary application.softPurchase + core.proxyMobileData false -> false, no retry, cleaned once */
            const eFail = makeSoftEnv({ sendReturn: false });
            let takeCallsFail = 0;
            const origTakeFail = eFail.ctx._lmTakeSoftPurchase;
            eFail.ctx._lmTakeSoftPurchase = (id) => { takeCallsFail++; return origTakeFail(id); };
            const appFailRes = eFail.ctx.window.softPurchase(' com.miniclip.agar.io.skin_x ');
            check('#69 Part B: primary proxyMobileData(false) rejects without fallback resend and cleans pending once',
                appFailRes === false &&
                eFail.encodePayloads.length === 1 &&
                eFail.sends.length === 1 &&
                takeCallsFail === 1 &&
                !eFail.ctx._lmHasPendingSoftPurchase('skin_x') &&
                eFail.infoToasts.length === 0 &&
                eFail.errorToasts.includes('game1.tag.error:game1.buy.notConnected'),
                { appFailRes, encodes: eFail.encodePayloads.length, sends: eFail.sends.length, takeCallsFail, pending: eFail.ctx._lmHasPendingSoftPurchase('skin_x'), errorToasts: eFail.errorToasts });

            /* Primary application.softPurchase accepts (proxyMobileData true) while toastr.info throws -> true, pending kept, single send */
            const eToast = makeSoftEnv({ sendReturn: true, infoThrows: true });
            const appToastRes = eToast.ctx.window.softPurchase('skin_toast_ok');
            check('#69 Part B: accepted send with throwing toastr.info still returns true, keeps pending, no duplicate send',
                appToastRes === true &&
                eToast.encodePayloads.length === 1 &&
                eToast.sends.length === 1 &&
                eToast.ctx._lmHasPendingSoftPurchase('skin_toast_ok') === true &&
                eToast.errorToasts.length === 0,
                { appToastRes, encodes: eToast.encodePayloads.length, sends: eToast.sends.length, pending: eToast.ctx._lmHasPendingSoftPurchase('skin_toast_ok'), errorToasts: eToast.errorToasts });

            /* application.softPurchase returns undefined or throws -> single clean-up, no mesega fallback */
            const eMock = makeSoftEnv({});
            let takeMock = 0;
            const origTakeMock = eMock.ctx._lmTakeSoftPurchase;
            eMock.ctx._lmTakeSoftPurchase = (id) => { takeMock++; return origTakeMock(id); };
            eMock.ctx.application.softPurchase = () => undefined;
            const rUndef = eMock.ctx.window.softPurchase('skin_undef');
            eMock.ctx.application.softPurchase = () => { throw new Error('app fail'); };
            const rThrow = eMock.ctx.window.softPurchase('skin_throw');
            check('#69 Part B: non-true or throwing application.softPurchase cleans pending once without mesega fallback',
                rUndef === false && rThrow === false &&
                eMock.encodePayloads.length === 0 && eMock.sends.length === 0 &&
                takeMock === 2 &&
                !eMock.ctx._lmHasPendingSoftPurchase('skin_undef') &&
                !eMock.ctx._lmHasPendingSoftPurchase('skin_throw'),
                { rUndef, rThrow, encodes: eMock.encodePayloads.length, takeMock });

            /* Not logged in -> refuses before registration or encode */
            const eOut = makeSoftEnv({ accountReady: false });
            const rOut = eOut.ctx.window.softPurchase('skin_logged_out');
            const rAppOut = eOut.ctx.application.softPurchase('skin_logged_out');
            check('#69 Part B: !lmAccountReady refuses in both window.softPurchase and application.softPurchase',
                rOut === false && rAppOut === false && eOut.encodePayloads.length === 0 && !eOut.ctx._lmHasPendingSoftPurchase('skin_logged_out'),
                { rOut, rAppOut, encodes: eOut.encodePayloads.length });

            /* Fallback path (application.softPurchase absent): send false / throw / encode throw / true + pending dedupe */
            const eFb = makeSoftEnv({ loadApp: false });
            eFb.setSendReturn(false);
            const fbFalse = eFb.ctx.window.softPurchase('  skin_fb  ');
            const pendingAfterFalse = eFb.ctx._lmHasPendingSoftPurchase('skin_fb');
            eFb.setSendReturn(true);
            eFb.setSendThrows(true);
            const fbThrow = eFb.ctx.window.softPurchase('skin_fb');
            const pendingAfterThrow = eFb.ctx._lmHasPendingSoftPurchase('skin_fb');
            eFb.setSendThrows(false);
            eFb.setEncodeThrows(true);
            const fbEncThrow = eFb.ctx.window.softPurchase('skin_fb');
            const pendingAfterEnc = eFb.ctx._lmHasPendingSoftPurchase('skin_fb');
            eFb.setEncodeThrows(false);
            const fbTrue = eFb.ctx.window.softPurchase('  skin_fb  ');
            const fbDup = eFb.ctx.window.softPurchase('skin_fb');
            check('#69 Part B: fallback path enforces boolean send, cleans on failure/throw, trims opcode 70 & blocks duplicate pending',
                fbFalse === false && !pendingAfterFalse &&
                fbThrow === false && !pendingAfterThrow &&
                fbEncThrow === false && !pendingAfterEnc &&
                fbTrue === true && fbDup === false &&
                eFb.ctx._lmHasPendingSoftPurchase('skin_fb') === true &&
                eFb.sends.length === 2 &&
                eFb.encodePayloads.length === 3 &&
                eFb.encodePayloads[eFb.encodePayloads.length - 1].uncompressedData.softPurchaseRequestField.purchaseId === 'skin_fb',
                { fbFalse, pendingAfterFalse, fbThrow, pendingAfterThrow, fbEncThrow, pendingAfterEnc, fbTrue, fbDup, sends: eFb.sends.length, payloads: eFb.encodePayloads });
        }
    }

    /* ═══ 10. #78 C24: skin-discovery getNewestSkins pre-sort filter, 97% cutoff & tie-break ═══ */
    {
        const discSrc = rd('LMexpress/modules/shop/skin-discovery.js');
        const store = {};
        const dCtx = {
            LM: { shop: {} },
            localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
            Number, Math, isFinite, String, Array, Object
        };
        dCtx.window = dCtx;
        vm.createContext(dCtx);
        vm.runInContext(discSrc, dCtx);
        const getNew = dCtx.LM.shop.getNewestSkins;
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
        const cutoffOk = store.lm_lastSeenMaxGameplayId === '970' && firstVisit.map((s) => s.productId).join(',') === 'skin_b2,skin_b1';
        store.lm_lastSeenMaxGameplayId = '970';
        const seenRun = getNew(sample.concat([{ productId: 'skin_new', gameplayId: 1001 }]), 2);
        const capAndTieOk = seenRun.map((s) => s.productId).join(',') === 'skin_new,skin_b2';
        store.lm_lastSeenMaxGameplayId = '0';
        const zeroMaxOk = getNew([{ productId: 'skin_zero', gameplayId: 0 }, { productId: 'skin_nan2', gameplayId: 'x' }]).length === 0;
        const refObj = { productId: 'skin_dup', gameplayId: 2000 };
        store.lm_lastSeenMaxGameplayId = '1500';
        const dupOk = getNew([refObj, refObj], 5).length === 2;
        check('#78 C24: getNewestSkins pre-filters, computes 97% cutoff, breaks ties desc idx & caps cleanly',
            cutoffOk && capAndTieOk && zeroMaxOk && dupOk,
            { cutoffOk, capAndTieOk, zeroMaxOk, dupOk, store, first: firstVisit.map((s) => s.productId), seenRun: seenRun.map((s) => s.productId) });
    }

    /* ═══ 11. #78 C25: skin-shop-core stale search timer clear & Load More prefix mismatch rebuild ═══ */
    {
        const coreSrc = rd('LMexpress/modules/shop/skin-shop-core.js');
        const timers = {};
        let nextTid = 1;
        const cleared = [];
        let cardNodes = [];
        const listeners = {};
        let customEntries = [];
        let searchVal = '';
        const makeJqCore = (sel) => {
            const o = {
                length: sel === '#skinSearchBar' ? 1 : 0,
                off() { return o; },
                on(ev, fn) { listeners[sel + '::' + ev] = fn; return o; },
                val(v) { if (v !== undefined) { searchVal = v; return o; } return searchVal; },
                attr() { return 'all'; },
                data() { return 'all'; },
                css() { return o; },
                addClass() { return o; },
                removeClass() { return o; },
                text() { return o; },
                html() { return o; },
                show() { return o; },
                hide() { return o; },
                is() { return true; },
                trigger() { return o; }
            };
            return o;
        };
        const gridEl = {
            _html: '',
            get innerHTML() { return this._html; },
            set innerHTML(v) { this._html = v; if (!v) cardNodes = []; },
            get firstChild() { return cardNodes[0] || null; },
            removeChild(c) { const idx = cardNodes.indexOf(c); if (idx >= 0) cardNodes.splice(idx, 1); },
            querySelectorAll(s) { return s === '.skin-card' ? cardNodes : []; },
            appendChild(el) { cardNodes.push(el); return el; },
            addEventListener() {}
        };
        const loadBtnEl = { disabled: false, attributes: {}, removeAttribute() {}, setAttribute() {} };
        const doc = {
            getElementById: (id) => id === 'skinGrid' ? gridEl : id === 'skinLoadMore' ? loadBtnEl : null,
            createElement: () => ({ className: '', style: {}, setAttribute() {}, addEventListener() {}, appendChild(c) { return c; }, innerHTML: '' })
        };
        const sSkins = [];
        for (let i = 1; i <= 70; i++) sSkins.push({ productId: 'skin_' + i, gameplayId: i });
        const sCtx = {
            Math, String, Array, Object, Number,
            localStorage: { getItem: () => null, setItem() {} },
            document: doc,
            $: makeJqCore,
            setTimeout: (fn) => { const id = nextTid++; timers[id] = fn; return id; },
            clearTimeout: (id) => { cleared.push(id); delete timers[id]; },
            LM: {
                shop: {
                    getShopTheme: () => ({ mc: '#fff', pc: '#111', pc2: '#222', tc: '#fff', tc2: '#aaa' }),
                    _lmsdT: (k) => k,
                    _lmsdE: (k) => k,
                    getOwnedSkinsMap: () => ({}),
                    getNewestSkins: () => [],
                    getOwnedCustomSkinEntries: () => customEntries,
                    createOwnedSkinLookup: () => () => false,
                    getSkinPurchaseInfo: (id) => ({ productId: id, purchasable: false, purchaseId: null, amount: null, currency: 'unknown', type: 'UNAVAILABLE', reason: '', shopEntry: null, purchaseEntry: null }),
                    resolveSkinAssetUrl: () => '',
                    updatePaginationUI: () => {},
                    updateEquippedSkinUI: () => {}
                }
            },
            GameConfiguration: { gameConfig: { 'Gameplay - Equippable Skins': sSkins } },
            defaultSettings: {},
            _skinSearchTimer: 999
        };
        sCtx.window = sCtx;
        sCtx.self = sCtx;
        vm.createContext(sCtx);
        vm.runInContext(coreSrc, sCtx, { filename: 'skin-shop-core.js' });
        sCtx.LM.shop.populateSkins();
        const timerCleared = cleared.includes(999) && sCtx._skinSearchTimer === null;
        /* Trim to 2 cards per page so prefix mismatch & append checks stay small */
        sCtx.LM.shop._skinShopPerPage = 2;
        sCtx._skinShopRefresh();
        const initialTwo = cardNodes.length === 2;
        /* Track rebuilds (getOwnedCustomSkinEntries) and resets (grid.innerHTML = '') */
        let rebuilds = 0;
        let resets = 0;
        const origInnerDesc = Object.getOwnPropertyDescriptor(gridEl, 'innerHTML');
        Object.defineProperty(gridEl, 'innerHTML', {
            get() { return origInnerDesc.get.call(this); },
            set(v) { if (v === '') resets++; origInnerDesc.set.call(this, v); }
        });
        sCtx.LM.shop.getOwnedCustomSkinEntries = () => { rebuilds++; return customEntries; };
        /* Higher-index push puts 'skin_inserted' at index 0 -> breaks previous prefix [skin_70, skin_69] */
        sSkins.push({ productId: 'skin_inserted', gameplayId: 999 });
        const clickHandler = listeners['#skinLoadMore::click.skinShop'];
        const ev = { preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
        clickHandler.call(loadBtnEl, ev);
        const mismatchOk = resets === 1 && rebuilds === 1 && sCtx.LM.shop._skinShopLoadedPages === 2 && cardNodes.length === 4;
        /* Unchanged prefix on next click appends page 3 (6 cards) without clearing grid */
        rebuilds = 0; resets = 0;
        clickHandler.call(loadBtnEl, ev);
        const matchAppendOk = resets === 0 && rebuilds === 1 && sCtx.LM.shop._skinShopLoadedPages === 3 && cardNodes.length === 6;
        check('#78 C25: populateSkins clears _skinSearchTimer and #skinLoadMore rebuilds once on prefix shift without card duplication',
            timerCleared && initialTwo && mismatchOk && matchAppendOk,
            { timerCleared, initialTwo, mismatchOk, matchAppendOk, cleared, pages: sCtx.LM.shop._skinShopLoadedPages, cards: cardNodes.length, resets, rebuilds });
    }

    /* Lifecycle guards for the real lazy-image module and login interval. */
    {
        const observers=[];
        const c={LM:{},IntersectionObserver:function(fn,opts){
            this.fn=fn;this.root=opts.root;this.targets=new Set();this.stopped=false;
            this.observe=e=>this.targets.add(e);
            this.unobserve=e=>this.targets.delete(e);
            this.disconnect=()=>{this.stopped=true;this.targets.clear()};
            observers.push(this);
        }};
        c.window=c;
        const shop={style:{display:'block'},getAttribute:()=>null};
        const pane={classList:{contains:()=>true}};
        const make=()=>{
            const img={src:'',source:'fixture.png',getAttribute(){return this.source},removeAttribute(){this.source=null}};
            const grid={isConnected:true,closest:s=>s==='#specialShopModal'?shop:pane,
                contains:e=>e===img,querySelectorAll:()=>img.source?[img]:[]};
            return {grid,img};
        };
        vm.createContext(c);vm.runInContext(rd('LMexpress/modules/shop/shop-image-loader.js'),c);
        const first=make(), second=make();
        c.LM.shop.observeSkinShopImages(first.grid);const old=observers[0];
        c.LM.shop.observeSkinShopImages(second.grid);const current=observers[1];
        old.fn([{target:first.img,isIntersecting:true}]);
        check('shop images: replaced observer cannot load old images',old.stopped&&first.img.source&&current.targets.size===1);
        current.fn([{target:second.img,isIntersecting:true},{target:second.img,isIntersecting:true}]);
        check('shop images: last target releases observer and duplicate delivery is harmless',
            current.stopped&&second.img.src==='fixture.png'&&c._skinShopImageObserver===null);
        const third=make();c.LM.shop.observeSkinShopImages(third.grid);
        const closing=observers.at(-1);c.LM.shop.stopSkinGridImages();
        closing.fn([{target:third.img,isIntersecting:true}]);
        check('shop images: closed grid receives no stale image load',closing.stopped&&third.img.source&&c._skinShopImageObserver===null);
        shop.style.display='none';c.LM.shop.observeSkinShopImages(third.grid);
        check('shop images: hidden shop does not allocate observer',observers.length===3);
        shop.style.display='block';c.IntersectionObserver=undefined;
        c.LM.shop.observeSkinShopImages(third.grid);
        check('shop images: browser without observer retains eager loading',third.img.src==='fixture.png'&&c._skinShopImageObserver===null);
    }
    {
        const src=rd('LMexpress/modules/shop/shop-auth-state.js');
        const a=src.indexOf('    function startShopLoginSync() {'),b=src.indexOf('    /* ---- Namespace exports',a);
        const callbacks=new Map(), cleared=[];let id=0, updates=0, shop={style:{display:'block'}};
        const c={document:{getElementById:()=>shop},updateShopLoginState:()=>updates++,
            setInterval(fn){callbacks.set(++id,fn);return id},clearInterval(i){cleared.push(i)}};
        c.window=c;vm.createContext(c);vm.runInContext(src.slice(a,b),c);
        c.startShopLoginSync();const first=id;
        c.startShopLoginSync();const next=id;
        callbacks.get(first)();
        check('shop login: stale interval cannot clear or update replacement',updates===2&&c._shopLoginCheckInterval===next&&cleared.join()===String(first));
        callbacks.get(next)();
        check('shop login: current interval updates once',updates===3);
        shop={style:{display:'block'}};callbacks.get(next)();
        check('shop login: replaced modal stops its interval without touching new UI',updates===3&&c._shopLoginCheckInterval===null&&cleared.at(-1)===next);
    }

    console.log(fail ? fail + ' FAILED' : 'all shop entry & validation checks passed');
    process.exit(fail ? 1 : 0);
}
