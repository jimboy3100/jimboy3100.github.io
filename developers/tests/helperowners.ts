/* One owner per shared helper (owner audit "new 6", rule 18): modules take the translation,
 * escaping and shop helpers from their owner module (var name = owner;) instead of their own
 * forwarding wrappers. Every loader must load the owner before each module that takes it, and the
 * real module lists must load in a vm with the helpers resolving to the owners' functions.
 * node developers/tests/helperowners.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import jsscan = require('./lib/jsscan');

const root = path.resolve(__dirname, '../..');
const M = path.join(root, 'LMexpress', 'modules');
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const rd = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');

interface FakeModalEl {
    id?: string;
    innerHTML?: string;
    textContent?: string;
    style: Record<string, unknown>;
    attrs?: Record<string, string>;
    on: Record<string, Array<(ev: unknown) => void>>;
    isConnected: boolean;
    buttons?: FakeModalEl[];
    classList?: { add(): void; remove(): void; contains(): boolean };
    dataset?: Record<string, string>;
    children?: FakeModalEl[];
    className?: string;
    firstChild?: FakeModalEl | null;
    setAttribute(k: string, v: string): void;
    getAttribute?(k: string): string | null;
    remove(): void;
    appendChild?(c: FakeModalEl): FakeModalEl;
    removeChild?(c: FakeModalEl): FakeModalEl;
    addEventListener(t: string, f: (ev: unknown) => void): void;
    removeEventListener?(): void;
    querySelector?(sel?: string): null;
    querySelectorAll(selector: string): FakeModalEl[];
}
interface ShopCtx {
    LM: {
        shop: Record<string, (...args: unknown[]) => unknown> & {
            _lmsdT?: unknown; _lmsdEsc?: unknown; escHtml?: unknown; _skinShopFiltered?: unknown[];
        };
        utils: {
            escapeHtml?: ((s: string | null) => string) | undefined;
            escapeBasic?: ((s: string) => string) | undefined;
            rgbLuminance?: ((r: number, g: number, b: number) => number) | undefined;
            luminance?: ((hex: string) => number) | undefined;
        };
        economy: { escape?: unknown };
        i18n: { ur?: unknown; ue?: unknown };
        leagues: { _escapeLeagueHtmlText(v: unknown): string };
        ui: {
            toast(level: string, msg: string | null): void;
            LocalizedControls: new (cls: string) => {
                button(label: string | (() => string), title: string | (() => string), fn: () => void): FakeModalEl;
                register(fn: () => void): void;
                refresh(): void;
                labels: unknown[];
            };
        };
    };
    _lmsdT: unknown;
    _lmsdE(k: string, v?: unknown[]): string;
    _sdEscHtml(v: string | null): string;
    lmShopMsg: unknown;
    getShopTheme: unknown;
    loadSkinShopImage: unknown;
    observeSkinShopImages: unknown;
    resumeSkinGridImages: unknown;
    populateLibConfig: unknown;
    _showDealBuyConfirmationModal: unknown;
    document: {
        getElementById: (id: string) => unknown;
        createElement: (tag?: string) => FakeModalEl;
        body: { appendChild: (e: FakeModalEl) => void };
    };
    toastr: Record<string, (...args: unknown[]) => void>;
    validateShopIntegrity?: (() => boolean) | undefined;
    softPurchase?: ((id: string) => boolean) | undefined;
    buyDealSoft(id: string, price: number, cur: string): void;
    buySkin(id: string): void;
    LM_CONFIG_CDN?: string | undefined;
    agarversion?: string | undefined;
    LM_CDN_BASE?: (() => string) | undefined;
    LM_CONFIG_URL?: (() => string) | undefined;
    GameConfiguration?: unknown;
    _lmRememberLiveIAPs(c: unknown): void;
    _lmPurchaseAllowedForShownConfig(id: string): boolean;
    _lmShopShowsLiveConfig(): boolean;
    MiniclipConfigDestination?: string | undefined;
    _lmShopConfigUrlChosen?: boolean | undefined;
    $: unknown;
    jQuery: unknown;
    LoadGameConfiguration?: unknown;
    core?: { proxyMobileData(): void } | undefined;
    application?: Record<string, unknown> | undefined;
    useConfiguredBoost?: ((id: string) => boolean) | undefined;
    activateBoost(id: string): void;
    _lmSkinEncodeJobId?: number | undefined;
    agarioEncodedUID?: string | undefined;
    SpecialDeals(tab: string): void;
    loggedIn?: boolean | undefined;
    _lmHasPendingSoftPurchase?: ((id: string) => boolean) | undefined;
    localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
    populateSkins(): void;
    _skinShopRefresh(): void;
    setTimeout: unknown;
    clearTimeout: unknown;
    legendmod?: unknown;
    _lmUE(k: string): string;
    _lmUR(k: string, v?: unknown[]): string;
    _lmxE(k: string): string;
    _lmxT(k: string): string;
    _lmEscLang: ((s: string) => string) | undefined;
}

const OWNERS: Record<string, string> = {
    'window._lmxT': 'i18n/i18n-bridge.js', 'window._lmxE': 'i18n/i18n-bridge.js',
    'window._lmUR': 'i18n/i18n-bridge.js', 'window._lmUE': 'i18n/i18n-bridge.js',
    'LM.theme.getModalTheme': 'theme/modal-chrome.js', 'LM.ui.ensureModalCSS': 'theme/modal-chrome.js',
    'LM.utils.escapeHtml': 'utils/html-escape.js', 'LM.utils.escapeBasic': 'utils/html-escape.js',
    'LM.shop._lmsdT': 'shop/shop-i18n.js', 'LM.shop._lmsdE': 'shop/shop-i18n.js', 'LM.shop.lmShopMsg': 'shop/shop-i18n.js',
    'LM.shop.getShopTheme': 'shop/shop-theme.js', 'LM.shop.escHtml': 'shop/deal-utils.js',
    'LM.ui.ensureOverlayCanvas': 'theme/ui-kit.js', 'LM.ui.prepareOverlayCanvas': 'theme/ui-kit.js'
};
const loaders: Record<string, string[]> = {
    'LMexpress.js': [...rd('LMexpress/LMexpress.js').matchAll(/^\s+'([a-z0-9]+\/[a-z0-9_-]+\.js)',?\s*$/gm)].map(m => m[1]),
    'lm_extended_ui.js': [...rd('LMexpress/lm_extended_ui.js').matchAll(/'modules\/([a-z0-9/_-]+\.js)'/g)].map(m => m[1]),
    'skinsAndDeals.js': [...rd('LMexpress/skinsAndDeals.js').matchAll(/\['([a-z0-9/_-]+\.js)',/g)].map(m => m[1]),
    'legend.sniff2.js': [...rd('LMexpress/legend.sniff2.js').matchAll(/\['([a-z0-9/_-]+\.js)',/g)].map(m => m[1]),
    'LMexpress.html': [...rd('LMexpress/LMexpress.html').replace(/<!--[\s\S]*?-->/g, '').matchAll(/LMexpress\/modules\/([a-z0-9/_-]+\.js)/g)].map(m => m[1])
};
for (const [ldr, list] of Object.entries(loaders)) {
    check(ldr + ': module list read (' + list.length + ')', list.length > 3);
    for (const mod of list) {
        const src = fs.readFileSync(path.join(M, mod), 'utf8');
        for (const m of src.matchAll(/^\s+var [\w$]+ = (?:\/\*\*[^*]*\*\/ )?\(?([\w.$]+)([^;\n]*);\s*$/gm)) {
            /* a typed alias of an owner that must be there: var x = ... (LM.utils && LM.utils.escapeHtml); */
            const and = /^ && ([\w.$]+)\)$/.exec(m[2]);
            const owner = OWNERS[and ? and[1] : m[1]];
            if (!owner || owner === mod) continue;
            const a = list.indexOf(owner), b = list.indexOf(mod);
            if (!(a >= 0 && a < b)) check(ldr + ': ' + owner + ' loads before ' + mod + ' (' + m[1] + ')', false);
        }
    }
}
/* the one dynamic page-global access (window.lmWinGet / lmWinSet, WF-5a): every loader, the thin public
 * ones and play.html too, loads utils/_namespace.js before each module that calls it */
const winLoaders: Record<string, string[]> = Object.assign({}, loaders, {
    'LMexpress.sniff.js': [...rd('LMexpress/LMexpress.sniff.js').matchAll(/\['([a-z0-9/_-]+\.js)',/g)].map(m => m[1]),
    'LMexpress.sniff2.js': [...rd('LMexpress/LMexpress.sniff2.js').matchAll(/\['([a-z0-9/_-]+\.js)',/g)].map(m => m[1]),
    'LMexpress.sniff3.js': [...rd('LMexpress/LMexpress.sniff3.js').matchAll(/\['([a-z0-9/_-]+\.js)',/g)].map(m => m[1]),
    'play.html': [...rd('play.html').replace(/<!--[\s\S]*?-->/g, '').matchAll(/LMexpress\/modules\/([a-z0-9/_-]+\.js)/g)].map(m => m[1])
});
const winUsers: string[] = [];
for (const [ldr, list] of Object.entries(winLoaders)) {
    const ns = list.indexOf('utils/_namespace.js');
    for (const mod of list) {
        if (mod === 'utils/_namespace.js' || !/\blmWin(?:Get|Set)\s*\(/.test(fs.readFileSync(path.join(M, mod), 'utf8'))) continue;
        winUsers.push(ldr + ' ' + mod);
        if (!(ns >= 0 && ns < list.indexOf(mod))) check(ldr + ': utils/_namespace.js loads before ' + mod + ' (window.lmWinGet / lmWinSet)', false);
    }
}
check('lmWinGet / lmWinSet: _namespace.js loads first wherever a module list takes them (' + winUsers.length + ' loads)',
    winUsers.some(u => u === 'LMexpress.sniff2.js userscripts/userscripts.js') && winUsers.some(u => u === 'play.html userscripts/userscripts.js'));

function page() {
    const el = () => ({ style: {}, classList: { add() {}, remove() {}, contains() { return false; } }, appendChild() {}, setAttribute() {}, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
    const jq = Object.assign(function () {
        const o: Record<string, unknown> = { length: 0 };
        for (const k of ['on', 'off', 'find', 'text', 'ready', 'each', 'css', 'hide', 'show', 'append', 'remove']) o[k] = () => o;
        return o;
    }, { fn: {}, extend: Object.assign });
    const c: Record<string, unknown> = { console: { log() {}, warn() {}, error() {}, info() {} }, setTimeout() {}, setInterval() {}, clearInterval() {}, clearTimeout() {},
        localStorage: { getItem() { return null; }, setItem() {} }, $: jq, jQuery: jq, navigator: { userAgent: '' }, location: { href: '', search: '', hostname: '' },
        document: { readyState: 'complete', head: el(), body: el(), documentElement: el(), createElement: el, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {} },
        addEventListener() {}, MutationObserver: function (this: { observe(): void }) { this.observe = () => {}; } };
    c.window = c; c.self = c;
    c.lmT = (k: string, v?: unknown) => 'T[' + k + (v ? ':' + JSON.stringify(v) : '') + ']<&>"\'';
    vm.createContext(c);
    return c as unknown as ShopCtx;
}
function load(ldr: string): ShopCtx {
    const c = page();
    let bad = 0;
    for (const m of loaders[ldr]) {
        try { vm.runInContext(fs.readFileSync(path.join(M, m), 'utf8'), c, { filename: m }); } catch (e: unknown) { bad++; console.log('  ' + m + ': ' + (e instanceof Error ? e.message : String(e))); }
    }
    check(ldr + ': all modules load', bad === 0);
    return c;
}
const shop = load('skinsAndDeals.js');
for (const name of ['loadSkinShopImage', 'observeSkinShopImages', 'resumeSkinGridImages', 'populateLibConfig'] as const) {
    const sh = shop as unknown as Record<string, unknown>;
    check('shop: one owner for ' + name, typeof shop.LM.shop[name] === 'function' && shop.LM.shop[name] === sh[name]);
}
check('shop: one translate owner (LM.shop._lmsdT === window._lmsdT)', typeof shop.LM.shop._lmsdT === 'function' && shop.LM.shop._lmsdT === shop._lmsdT);
check('shop: lmShopMsg / getShopTheme / _sdEscHtml are the owners on window too', shop.LM.shop.lmShopMsg === shop.lmShopMsg &&
    shop.LM.shop.getShopTheme === shop.getShopTheme && shop.LM.shop.escHtml === shop._sdEscHtml);
check('shop: LM.shop.escHtml and _lmsdEsc are the one escaper (LM.utils.escapeHtml)', typeof shop.LM.utils.escapeHtml === 'function' &&
    shop.LM.shop.escHtml === shop.LM.utils.escapeHtml && shop.LM.shop._lmsdEsc === shop.LM.utils.escapeHtml);
check('shop: _lmsdE escapes & < > " \'', shop._lmsdE('k', [1]) === 'T[k:[1]]&lt;&amp;&gt;&quot;&#39;');
check('shop: _sdEscHtml escapes & < > " \' `', shop._sdEscHtml('<a href="x">\'&`') === '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#96;' && shop._sdEscHtml(null) === '');
function bindShopModalFixture(sh: ShopCtx, getEls: () => Record<string, FakeModalEl>, made: FakeModalEl[] = []): void {
    const mk = (): FakeModalEl => ({ style: {}, on: {}, isConnected: false, setAttribute() {},
        remove() { this.isConnected = false; if (this.id && getEls()[this.id] === this) delete getEls()[this.id]; },
        addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); },
        querySelectorAll(selector) { return selector === 'button[id]' ? (this.buttons || []) : []; }
    });
    sh.document.getElementById = id => getEls()[id] || null;
    sh.document.createElement = () => { const e = mk(); made.push(e); return e; };
    sh.document.body.appendChild = e => {
        e.isConnected = true;
        if (e.id) getEls()[e.id] = e;
        e.buttons = [...String(e.innerHTML || '').matchAll(/<button id="([^"]+)"/g)].map(m => {
            const b = mk(); b.id = m[1]; getEls()[b.id] = b; return b;
        });
    };
}
/* the deal buy confirmation (lost in the skinsAndDeals.js split): one owner, and buyDealSoft spends nothing
 * until the modal's Confirm button (Cancel spends nothing); the server-given texts are escaped */
{
    let els: Record<string, FakeModalEl> = {};
    const made: FakeModalEl[] = [], bought: string[] = [], ev = { preventDefault() {}, stopPropagation() {} };
    bindShopModalFixture(shop, () => els, made);
    shop.toastr = { info() {}, error() {}, success() {} };
    shop.validateShopIntegrity = () => true; /* logged in and connected */
    shop.softPurchase = (id) => { bought.push(id); return true; };
    const press = (id: string): void => { const h = els[id] && els[id].on.click; if (h) h[0](ev); };
    check('shop: _showDealBuyConfirmationModal owned by deal-utils.js (LM.shop === window)', typeof shop.LM.shop._showDealBuyConfirmationModal === 'function' &&
        shop.LM.shop._showDealBuyConfirmationModal === shop._showDealBuyConfirmationModal);
    shop.buyDealSoft('com.miniclip.agar.io.x<b>_y', 1000, 'dna');
    const html = String((made[made.length - 1] || {}).innerHTML);
    check('shop: buyDealSoft opens the confirmation, nothing bought yet', bought.length === 0 && html.indexOf('deal-buy-confirm-modal-buy') !== -1);
    check('shop: confirmation escapes the title and the texts', html.indexOf('x&lt;b&gt; y') !== -1 && html.indexOf('<b>') === -1 && html.indexOf('<&>') === -1);
    press('deal-buy-confirm-modal-cancel');
    check('shop: Cancel buys nothing', bought.length === 0);
    els = {};
    shop.buyDealSoft('com.miniclip.agar.io.z', 5, 'coins');
    press('deal-buy-confirm-modal-buy');
    check('shop: Confirm buys once', bought.length === 1 && bought[0] === 'com.miniclip.agar.io.z');
    press('deal-buy-confirm-modal-buy');
    check('shop: duplicate confirmation event is consumed', bought.length === 1);
    let actions = 0;
    shop.LM.shop.confirmModal('fixture-confirm', { title: 'first', onConfirm: () => actions++ });
    const old = els['fixture-confirm-buy'].on.click[0];
    shop.LM.shop.confirmModal('fixture-confirm', { title: 'second', onConfirm: () => actions++ });
    const active = els['fixture-confirm-buy'];
    old(ev);
    check('shop: old shared confirmation cannot execute after replacement', actions === 0);
    active.on.touchstart[0](ev); active.on.click[0](ev);
    check('shop: touch followed by click consumes shared confirmation once', actions === 1);
}
/* Esc in the shop closes its open sub-window first (shop-modal.js _lmShopSubEsc): the skin packs list
 * and both Buy confirmations; the skin's was missing, so Esc closed the shop and left it open */
{
    const sel = /_lmShopSubEsc[\s\S]*?\$\('([^']+)'\)\.last\(\)/.exec(rd('LMexpress/modules/shop/shop-modal.js'));
    const subs: Record<string, string> = { 'skin-packs-modal': 'skin-grid-helpers.js', 'deal-buy-confirm-modal': 'deal-utils.js', 'skin-confirm-modal': 'shop-buy-skin.js' };
    const listed = sel ? sel[1].split(/\s*,\s*/) : [];
    check('shop: Esc closes each sub-window first (' + listed.join(' ') + ')', Object.keys(subs).every(id =>
        listed.indexOf('#' + id) !== -1 && rd('LMexpress/modules/shop/' + subs[id]).indexOf("'" + id + "'") !== -1));
}
/* an older library version stays guarded after the shop is closed and opened again: initShopEnvironment
 * (shop-loader.js, every reopen) reset only the config URL, so the older catalogue still shown passed
 * as live and its real-money purchases skipped the live IAP check */
{
    const live = { gameConfig: { 'Wallet - In-App Purchases': [{ id: 'com.miniclip.agar.io.pack_a', bundleId: 'live_bundle' }] } };
    const old = { gameConfig: { 'Wallet - In-App Purchases': [{ id: 'com.miniclip.agar.io.pack_a', bundleId: 'old_bundle' }, { id: 'com.miniclip.agar.io.old_only', bundleId: 'x' }] } };
    shop.LM_CONFIG_CDN = 'https://cdn.test/live'; shop.agarversion = 'v15/12000/';
    shop.LM_CDN_BASE = () => shop.LM_CONFIG_CDN + '/' + shop.agarversion;
    shop.LM_CONFIG_URL = () => shop.LM_CDN_BASE!() + 'GameConfiguration.json';
    shop.LM.shop.initShopEnvironment();
    shop.GameConfiguration = live; shop._lmRememberLiveIAPs(live);
    const allowed = (): boolean => shop._lmPurchaseAllowedForShownConfig('com.miniclip.agar.io.pack_a') || shop._lmPurchaseAllowedForShownConfig('com.miniclip.agar.io.old_only');
    check('shop: the live config allows its purchases', shop._lmShopShowsLiveConfig() && shop._lmPurchaseAllowedForShownConfig('com.miniclip.agar.io.pack_a'));
    const chosen = shop.LM_CONFIG_CDN + '/v15/9000/GameConfiguration.json';
    shop.MiniclipConfigDestination = chosen; shop._lmShopConfigUrlChosen = true; shop.GameConfiguration = old; /* shop-modal.js version select */
    check('shop: an older version refuses its changed and removed purchases', !allowed());
    shop.LM.shop.initShopEnvironment(); /* closed and opened again */
    check('shop: after a reopen the older version is still the destination and still refused', shop.MiniclipConfigDestination === chosen && !shop._lmShopShowsLiveConfig() && !allowed());
    shop._lmShopConfigUrlChosen = false; shop.GameConfiguration = live;
    shop.LM.shop.initShopEnvironment();
    check('shop: without a chosen version the reopen follows the live config', shop.MiniclipConfigDestination === shop.LM_CONFIG_URL());
    shop.MiniclipConfigDestination = undefined; shop.LM_CONFIG_URL = undefined; shop.agarversion = undefined;
}
/* picking the live version again (version select or URL field) is no longer a chosen version: after an
 * older version and back, a later agarversion change followed agar.io's config no more and every
 * coins/DNA purchase was refused (_lmShopShowsLiveConfig false) */
{
    const src = rd('LMexpress/modules/shop/shop-modal.js').replace(/\r/g, '');
    const mark = /        function _lmShopMarkConfigChoice\(url\) \{[\s\S]*?\n        \}\n/.exec(src);
    const sel = /\$\('#ss-select-agarVersionDestinations'\)\.change\((function \(\) \{[\s\S]*?\n        \})\);/.exec(src);
    const blur = /\$\('#GameConfigurationUrl'\)\.blur\((function \(\) \{[\s\S]*?\n        \})\);/.exec(src);
    check('shop: the version select and the URL field handlers found', !!mark && !!sel && !!blur);
    if (mark && sel && blur) {
        let picked = '';
        const old$ = shop.$, oldGet = shop.document.getElementById, oldLoad = shop.LoadGameConfiguration;
        shop.LoadGameConfiguration = undefined;
        shop.$ = () => ({ val: (v?: string) => v === undefined ? picked : undefined });
        shop.document.getElementById = () => null;
        const h = vm.runInContext('(function () {\n' + mark[0] + 'return [' + sel[1] + ', ' + blur[1] + '];\n})()', shop) as [() => void, () => void];
        shop.LM_CONFIG_CDN = 'https://cdn.test/live'; shop.agarversion = 'v15/12000/';
        shop.LM_CDN_BASE = () => shop.LM_CONFIG_CDN + '/' + shop.agarversion;
        shop.LM_CONFIG_URL = () => shop.LM_CDN_BASE!() + 'GameConfiguration.json';
        const isChosen = (): boolean | undefined => shop._lmShopConfigUrlChosen;
        picked = 'v15/9000/'; h[0]();
        check('shop: picking an older version keeps it chosen', isChosen() === true && !shop._lmShopShowsLiveConfig());
        picked = 'v15/12000/'; h[0]();
        check('shop: picking the live version again is no chosen version', isChosen() === false && shop._lmShopShowsLiveConfig());
        shop.agarversion = 'v15/12100/'; shop.LM.shop.initShopEnvironment();
        check('shop: then a new agarversion is followed (live config, purchases allowed)', shop.MiniclipConfigDestination === shop.LM_CONFIG_URL() && shop._lmShopShowsLiveConfig());
        picked = shop.LM_CONFIG_CDN + '/v15/9000/GameConfiguration.json'; h[1]();
        check('shop: an older URL typed in the URL field is chosen', isChosen() === true);
        picked = shop.LM_CONFIG_URL(); h[1]();
        check('shop: the live URL typed in the URL field is no chosen version', isChosen() === false);
        shop.$ = old$; shop.document.getElementById = oldGet; shop.LoadGameConfiguration = oldLoad;
        shop._lmShopConfigUrlChosen = false; shop.MiniclipConfigDestination = undefined; shop.LM_CONFIG_URL = undefined; shop.agarversion = undefined;
    }
}
/* the Deals tab's Activate goes through the one boost owner (agar-actions.js useConfiguredBoost, which
 * refuses a second activation while the first waits for the server), not application.activateBoost */
{
    const els: Record<string, FakeModalEl> = {};
    bindShopModalFixture(shop, () => els);
    const press = (id: string): void => { const h = els[id] && els[id].on.click; if (h) h[0]({ preventDefault() {}, stopPropagation() {} }); };
    const used: string[] = [], direct: string[] = [];
    shop.core = { proxyMobileData() {} };
    shop.application = { activateBoost: (id: string) => { direct.push(id); return true; } };
    shop.useConfiguredBoost = (id) => { used.push(id); return true; };
    shop.activateBoost('xp_boost_2x_1h');
    press('deal-buy-confirm-modal-buy');
    check('shop: Activate uses the boost owner once, never application.activateBoost directly', used.length === 1 && used[0] === 'xp_boost_2x_1h' && direct.length === 0);
    shop.core = undefined; shop.application = undefined; shop.useConfiguredBoost = undefined;
}
/* an owned boost that the shown config (window.GameConfiguration) does not list activates again by its
 * own id, with the 10 s double-use guard keyed by that id; each refusal gives one message (the owner's) */
{
    const src = rd('LMexpress/engine/core/agar-config/agar-actions.js');
    const fn = /\nfunction useBoost\([\s\S]*?\n\}\r?\n/.exec(src);
    const bridge = /window\.useConfiguredBoost =[\s\S]*?\};/.exec(src);
    check('boost owner: useBoost and its bridge found', !!fn && !!bridge);
    if (fn && bridge) {
        const toasts: string[] = [], sent: string[] = [];
        let answer = true;
        const c: {
            console: { error(): void; log(): void; warn(): void }; Date: DateConstructor;
            toastr: { error(m: string): void; info(m: string): void };
            _lmG1tag(t: unknown, k: string): string;
            getAgarBoostInfo(id: string): { productId: string } | null;
            application: { activateBoost(id: string): boolean };
            window?: unknown;
            useConfiguredBoost?: (id: string) => boolean;
            _lmBoostPending?: { old_boost?: number };
        } = { console: { error() {}, log() {}, warn() {} }, Date,
            toastr: { error: (m) => toasts.push('E:' + m), info: (m) => toasts.push('I:' + m) },
            _lmG1tag: (_t, k) => k, getAgarBoostInfo: (id) => id === 'listed_boost' ? { productId: 'listed_boost' } : null,
            application: { activateBoost: (id) => { sent.push(id); return answer; } } };
        c.window = c; vm.createContext(c);
        vm.runInContext(fn[0] + bridge[0], c);
        c.useConfiguredBoost!('old_boost');
        check('boost owner: an unlisted id from elsewhere is still refused (one message)', sent.length === 0 && toasts.join() === 'E:game1.boost.unknown');
        toasts.length = 0;
        shop.useConfiguredBoost = c.useConfiguredBoost; shop.core = { proxyMobileData() {} }; shop.application = c.application;
        shop.validateShopIntegrity = () => true; shop.toastr = c.toastr as unknown as Record<string, (...args: unknown[]) => void>;
        let els: Record<string, FakeModalEl> = {};
        bindShopModalFixture(shop, () => els);
        const activate = (id: string): void => { els = {}; shop.activateBoost(id); const h = els['deal-buy-confirm-modal-buy'] && els['deal-buy-confirm-modal-buy'].on.click; if (h) h[0]({ preventDefault() {}, stopPropagation() {} }); };
        activate('old_boost');
        check('shop: an owned boost the shown config does not list is activated by its own id', sent.join() === 'old_boost' && toasts.length === 0 && !!c._lmBoostPending && (c._lmBoostPending.old_boost || 0) > 0);
        activate('old_boost');
        check('shop: a second Activate within 10 s is refused once (pending, keyed by the raw id)', sent.length === 1 && toasts.join() === 'I:game1.boost.pending');
        toasts.length = 0; (c._lmBoostPending = c._lmBoostPending || {}).old_boost = Date.now() - 20000; answer = false;
        activate('old_boost');
        check('shop: a request that was not sent shows one failure message, also with a stale pending entry', sent.length === 2 && toasts.length === 1 && /^E:.*boostFailed/.test(toasts[0]));
        shop.core = undefined; shop.application = undefined; shop.useConfiguredBoost = undefined; shop.validateShopIntegrity = undefined;
    }
}
/* a refused activation shows one refusal: the room notice (private-rooms.js _lmRoomShopOff) or the
 * protocol / connection error (app-skin-upload.js sendProto) is not followed by the owner's failMsg;
 * the real useBoost, application.activateBoost and sendProto */
{
    const src = rd('LMexpress/engine/core/agar-config/agar-actions.js');
    const fn = /\nfunction useBoost\([\s\S]*?\n\}\r?\n/.exec(src);
    const app = rd('LMexpress/engine/core/app/app-skin-upload.js');
    const act = /\n        activateBoost\(productId\) \{[\s\S]*?\n        \},/.exec(app);
    const sp = /\n        sendProto\(type, payload\) \{[\s\S]*?\n        \},/.exec(app);
    const room = /window\._lmRoomShopOff = function \(\) \{[\s\S]*?\n\};/.exec(rd('LMexpress/engine/core/rooms/private-rooms.js'));
    check('boost refusals: useBoost, activateBoost, sendProto and _lmRoomShopOff found', !!(fn && act && sp && room));
    if (fn && act && sp && room) {
        const toasts: string[] = [];
        let inRoom = false, ready = true;
        const c: {
            console: { error(): void; log(): void; warn(): void }; Date: DateConstructor; Object: ObjectConstructor;
            toastr: { error(m: string): void; info(m: string): void };
            _lmG1tag(t: unknown, k: string): string; _lmG1e(x: unknown): unknown; lmT(k: string): string; _lmTH(k: string): string;
            getAgarBoostInfo(id: string): { productId: string };
            _lmInPrivateRoom(): boolean; lmAccountReady(): boolean;
            window?: unknown;
            _lmBoostPending?: Record<string, number>;
            useBoost?: (id: string, opts: { failMsg: string }) => boolean;
            mesega?: { encode(): { finish(): Uint8Array } };
            core?: { proxyMobileData(): void };
        } = { console: { error() {}, log() {}, warn() {} }, Date, Object,
            toastr: { error: (m) => toasts.push('E:' + m), info: (m) => toasts.push('I:' + m) },
            _lmG1tag: (_t, k) => k, _lmG1e: (x) => x, lmT: (k) => k, _lmTH: (k) => k,
            getAgarBoostInfo: (id) => ({ productId: id }),
            _lmInPrivateRoom: () => inRoom, lmAccountReady: () => ready };
        c.window = c; vm.createContext(c);
        vm.runInContext('var _lmRoomShopNoteAt = 0;\n' + room[0] + '\nwindow.application = {' + act[0] + sp[0] + '\n};\n' + fn[0], c);
        const run = (): boolean => { toasts.length = 0; c._lmBoostPending = {}; return c.useBoost!('xp', { failMsg: 'boostFailed' }); };
        const activating = 'I:<b>[game1.tag.server]:</b> activatingBoost';
        inRoom = true;
        check('boost refusals: in a private room, one notice (the room\'s) and no failMsg', run() === false && toasts.join() === 'I:roomShopOff');
        inRoom = false;
        check('boost refusals: no protocol (mesega), its error and no failMsg', run() === false && toasts.join() === activating + ',E:game1.buy.protocol');
        c.mesega = { encode: () => ({ finish: () => new Uint8Array(1) }) };
        check('boost refusals: no connection, its error and no failMsg', run() === false && toasts.join() === activating + ',E:game1.buy.notConnected');
        ready = false;
        check('boost refusals: login not confirmed (sendProto is silent), failMsg says it', run() === false && toasts.join() === activating + ',E:boostFailed');
        ready = true; c.core = { proxyMobileData() {} };
        check('boost refusals: sent, no failure message', run() === true && toasts.join() === activating);
    }
}
/* a new shop modal (after a logout or server switch removed the old one) starts without the old upload
 * image: Upload & Buy sent the previous account's encoded image from a blank canvas */
{
    shop.document.getElementById = () => null;
    shop.LM.shop.setProcessedSkinBuffer(new Uint8Array(4));
    shop._lmSkinEncodeJobId = 7; shop.toastr = { info() {}, error() {}, success() {}, warning() {} }; shop.agarioEncodedUID = '';
    shop.SpecialDeals('upload');
    check('shop: a new modal drops the old encoded upload image and its running encode', shop.LM.shop.getProcessedSkinBuffer() === null && shop._lmSkinEncodeJobId === 8);
    const reset = /window\._clearAccountDomainRuntime = function[\s\S]*?\n    \};/.exec(rd('LMexpress/engine/core/agar-config/agar-auth.js'));
    check('auth: the account-domain reset drops the encoded upload image too', !!reset && /_lmSkinEncodeJobId = \(window\._lmSkinEncodeJobId \|\| 0\) \+ 1/.test(reset[0]) &&
        /setProcessedSkinBuffer\(null\)/.test(reset[0]));
    check('auth: the account-domain reset closes the shop Buy confirmations and forgets the promotion', !!reset &&
        ['skin-confirm-modal', 'deal-buy-confirm-modal', 'iap-beta-risk-modal'].every((id) => reset[0].indexOf("'" + id + "'") !== -1) &&
        /window\._lmOfficialPromotion = null;/.test(reset[0]));
}
/* coins/DNA purchases need the live config: an older library version or a custom config shows its own
 * price and purchase id, the server charges today's price */
{
    const errors: string[] = [], opened: unknown[] = [];
    shop.toastr = { info() {}, warning() {}, success() {}, error: (m) => errors.push(String(m)) };
    shop.document.getElementById = () => null;
    shop.document.createElement = () => { const e = { style: {}, on: {}, isConnected: false, setAttribute() {}, addEventListener() {}, remove() {}, querySelectorAll: () => [] }; opened.push(e); return e; };
    shop.validateShopIntegrity = () => true; shop.softPurchase = () => true;
    shop.loggedIn = true; shop.agarioEncodedUID = 'x'.repeat(12); shop.core = { proxyMobileData() {} };
    shop.LM_CONFIG_URL = () => 'https://cdn.test/live/v15/12000/GameConfiguration.json';
    shop.MiniclipConfigDestination = 'https://cdn.test/live/v15/9000/GameConfiguration.json';
    shop.buyDealSoft('com.miniclip.agar.io.z', 5, 'coins');
    shop.buySkin('skin_x');
    check('shop: an older version or custom config buys no deal or skin with coins/DNA (no confirmation, one reason each)',
        opened.length === 0 && errors.length === 2 && errors.every((m) => m.indexOf('lmx.sd.liveConfigOnly') !== -1));
    shop.MiniclipConfigDestination = undefined; shop.LM_CONFIG_URL = undefined; shop.loggedIn = undefined; shop.agarioEncodedUID = undefined; shop.core = undefined;
    /* a deal that waits for the server's answer is not sent again (as buySkin, boost-store, potions) */
    const infos: string[] = [];
    shop.toastr.info = (m) => infos.push(String(m));
    shop._lmHasPendingSoftPurchase = (id) => id === 'com.miniclip.agar.io.z';
    shop.buyDealSoft('com.miniclip.agar.io.z', 5, 'coins');
    check('shop: a pending deal opens no confirmation and says it is pending', opened.length === 0 && infos.length === 1 && infos[0].indexOf('lmx.ui.purchasePending') !== -1);
    shop._lmHasPendingSoftPurchase = undefined;
}
/* a purchase reply (opcode 71) no request waits for shows the server's purchase id through the one escaper */
{
    const pd = rd('LMexpress/engine/core/world/proto-skins.js');
    const i = pd.indexOf("lmT('game2.purchaseOk')");
    check('proto-skins: the purchase-OK toast escapes the server purchase id (_lmG1e)', i !== -1 && pd.slice(i, i + 160).indexOf('_lmG1e(spId') !== -1);
}
/* New Skins: the default All view marks the skins as seen, so the New list is taken before it (New
 * always said up to date); the Owned (N) label follows a refresh (purchase, wallet update) */
{
    const store: Record<string, string> = {}, labels: Record<string, string> = {};
    shop.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
    const $ = (sel: string) => {
        const p: (...args: unknown[]) => unknown = new Proxy(function () {}, { get(_t, k) {
            if (k === 'length') return 0; if (k === 'attr') return (...a: unknown[]) => (a.length > 1 ? p : 'all'); if (k === 'val') return () => '';
            return (...a: unknown[]) => {
                if ((k === 'html' || k === 'text') && /data-filter/.test(sel)) {
                    const m = /data-filter="(\w+)"/.exec(sel);
                    if (m) labels[m[1]] = String(a[0]);
                }
                return p;
            };
        } });
        return p;
    };
    const saved: [unknown, unknown] = [shop.$, shop.jQuery];
    shop.$ = shop.jQuery = $;
    const node = (): FakeModalEl => ({ style: {}, on: {}, isConnected: false, dataset: {}, classList: { add() {}, remove() {}, contains: () => false }, appendChild(c) { return c; }, setAttribute() {}, addEventListener() {}, remove() {}, querySelector() { return null; }, querySelectorAll: () => [] });
    shop.document.createElement = node;
    shop.application = { user: { skins: { skin_5: { amount: 1 } } } };
    const grid = { style: {}, innerHTML: '', appendChild() {}, querySelectorAll() { return []; }, querySelector() { return null; }, classList: { add() {}, remove() {} },
        addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; }, dataset: {} };
    shop.document.getElementById = (id) => (id === 'skinGrid' ? grid : null);
    const skins: Array<{ productId: string; gameplayId: number }> = [];
    for (let n = 1; n <= 1000; n++) skins.push({ productId: 'skin_' + n, gameplayId: n });
    store.lm_lastSeenMaxGameplayId = '990';
    shop.GameConfiguration = { gameConfig: { 'Gameplay - Equippable Skins': skins } };
    shop.populateSkins();
    check('shop: New Skins counts the skins added since the last visit although the All view marks them seen',
        /newSkinsN:\[10\]/.test(labels.new || '') && store.lm_lastSeenMaxGameplayId === '1000');
    /* the New list takes skin-discovery.js's cap (300): skin-shop-core.js's own cap of 50 cut 200 new skins to 50 */
    store.lm_lastSeenMaxGameplayId = '800';
    shop.populateSkins();
    check('shop: New Skins shows more than 50 new skins (200 of 1000, cap 300)', /newSkinsN:\[200\]/.test(labels.new || ''));
    const before = labels.owned;
    (shop.application.user as { skins: Record<string, unknown> }).skins.skin_6 = { amount: 1 }; /* bought */
    shop._skinShopRefresh();
    check('shop: a refresh updates the Owned (N) label', before !== labels.owned && /ownedSkinsN:\[2\]/.test(labels.owned || ''));
    [shop.$, shop.jQuery] = saved; shop.application = undefined; shop.GameConfiguration = undefined;
}
/* paging: updatePaginationUI reads skin-shop-core.js's list (LM.shop._skinShopFiltered); it read
 * window.skinShopFiltered, which nothing sets: "60 of 0", Load More hidden, only the first 60 skins */
{
    const seen: string[] = [];
    const $ = (sel: string) => {
        const p: (...args: unknown[]) => unknown = new Proxy(function () {}, { get(_t, k) {
            if (k === 'length') return 0;
            return (...a: unknown[]) => { if (k === 'text' || k === 'show' || k === 'hide') seen.push(sel + ' ' + String(k) + (a.length ? ' ' + a[0] : '')); return p; };
        } });
        return p;
    };
    const saved: [unknown, unknown, (id: string) => unknown] = [shop.$, shop.jQuery, shop.document.getElementById];
    shop.$ = shop.jQuery = $;
    const cards = new Array(60).fill({});
    shop.document.getElementById = (id) => (id === 'skinGrid' ? { querySelectorAll: () => cards } : null);
    shop.LM.shop._skinShopFiltered = new Array(100).fill({ productId: 'skin_x' });
    shop.LM.shop.updatePaginationUI();
    check('shop: paging counts skin-shop-core\'s list (60 of 100) and shows Load More',
        seen.indexOf('#skinCount text 60') !== -1 && seen.indexOf('#skinTotal text 100') !== -1 && seen.indexOf('#skinLoadMore show') !== -1);
    shop.LM.shop._skinShopFiltered = [];
    [shop.$, shop.jQuery, shop.document.getElementById] = saved;
}
/* skin-shop-core (#78 C25): Load More appends only on unchanged prefix, rebuilds once on changed prefix,
 * flushes pending debounced search, and stale search callbacks cannot replace a newly populated catalogue */
{
    const handlers: Record<string, (this: unknown, ev?: unknown) => void> = {}, timers: Array<{ id: number; fn: () => void; cleared: boolean }> = [];
    let nextTimer = 1, searchVal = '', clearCount = 0;
    const savedSetTimeout = shop.setTimeout, savedClearTimeout = shop.clearTimeout;
    const savedDocCreate = shop.document.createElement, savedDocGet = shop.document.getElementById;
    const savedJq: [unknown, unknown] = [shop.$, shop.jQuery], savedApp = shop.application, savedCfg = shop.GameConfiguration;
    const makeNode = (): FakeModalEl => {
        const ch: FakeModalEl[] = [], attrs: Record<string, string> = {};
        return {
            style: {}, on: {}, isConnected: false, dataset: {}, attrs, children: ch, className: '',
            classList: { add() {}, remove() {}, contains: () => false },
            get firstChild() { return ch[0] || null; },
            appendChild(c) { ch.push(c); return c; },
            removeChild(c) { const idx = ch.indexOf(c); if (idx !== -1) ch.splice(idx, 1); return c; },
            setAttribute(k, v) { attrs[k] = String(v); },
            getAttribute(k) { return k in attrs ? attrs[k] : null; },
            addEventListener() {}, removeEventListener() {}, remove() {},
            querySelector() { return null; },
            querySelectorAll() { return ch.slice(); }
        };
    };
    const grid = makeNode();
    Object.defineProperty(grid, 'innerHTML', {
        get() { return ''; },
        set(v: unknown) { if (v === '') { clearCount++; grid.children!.length = 0; } },
        configurable: true
    });
    const fakeBtn = Object.assign(makeNode(), { disabled: false, removeAttribute() {} });
    const $ = (sel: string) => {
        const p: (...args: unknown[]) => unknown = new Proxy(function () {}, {
            get(_t, k) {
                if (k === 'length') return sel === '#skinSearchBar' ? 1 : 0;
                if (k === 'attr') return (...a: unknown[]) => (a.length > 1 ? p : a[0] === 'data-filter' ? 'all' : '');
                if (k === 'val') return () => searchVal;
                if (k === 'on') return (ev: string, fn: (this: unknown, ev?: unknown) => void) => { handlers[sel + ':' + ev] = fn; return p; };
                if (k === 'off') return () => p;
                return () => p;
            }
        });
        return p;
    };
    shop.setTimeout = (fn: () => void) => { const id = nextTimer++; timers.push({ id, fn, cleared: false }); return id; };
    shop.clearTimeout = (id: number) => { const t = timers.find((x) => x.id === id); if (t) t.cleared = true; };
    shop.$ = shop.jQuery = $;
    shop.document.createElement = makeNode;
    shop.document.getElementById = (id) => (id === 'skinGrid' ? grid : id === 'skinLoadMore' ? fakeBtn : null);
    shop.application = { user: { skins: {} } };
    const cfg: Array<{ productId: string; gameplayId: number }> = [];
    for (let i = 1; i <= 130; i++) cfg.push({ productId: 'skin_' + i, gameplayId: i });
    shop.GameConfiguration = { gameConfig: { 'Gameplay - Equippable Skins': cfg } };
    shop.populateSkins();
    const firstCard = grid.children![0];
    const loadMore = (): void => handlers['#skinLoadMore:click.skinShop'].call(fakeBtn, {
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
    });
    loadMore();
    const idsAfterAppend = grid.children!.map((c) => c.attrs!['data-product-id']);
    check('shop (#78 C25): unchanged prefix appends next page without clearing existing cards',
        clearCount === 1 && grid.children!.length === 120 && grid.children![0] === firstCard &&
        new Set(idsAfterAppend).size === 120);

    cfg.push({ productId: 'skin_999', gameplayId: 999 });
    loadMore();
    const idsAfterRebuild = grid.children!.map((c) => c.attrs!['data-product-id']);
    check('shop (#78 C25): changed prefix rebuilds once with deduplicated updated cards',
        clearCount === 2 && grid.children!.length === 131 && grid.children![0].attrs!['data-product-id'] === 'skin_999' &&
        new Set(idsAfterRebuild).size === 131);

    searchVal = 'skin_999';
    handlers['#skinSearchBar:input.skinShop']();
    const pendingSearch = timers[timers.length - 1];
    loadMore();
    const idsAfterFlush = grid.children!.map((c) => c.attrs!['data-product-id']);
    check('shop (#78 C25): Load More with pending search flushes the filter cleanly',
        pendingSearch.cleared && idsAfterFlush.length === 1 && idsAfterFlush[0] === 'skin_999');

    searchVal = 'skin_10';
    handlers['#skinSearchBar:input.skinShop']();
    const staleTimer = timers[timers.length - 1];
    searchVal = '';
    const nextCfg = [{ productId: 'skin_fresh_1', gameplayId: 1 }, { productId: 'skin_fresh_2', gameplayId: 2 }];
    shop.GameConfiguration = { gameConfig: { 'Gameplay - Equippable Skins': nextCfg } };
    shop.populateSkins();
    const countBeforeStale = clearCount;
    staleTimer.fn();
    const idsAfterStale = grid.children!.map((c) => c.attrs!['data-product-id']);
    check('shop (#78 C25): stale search callback cannot replace a newly populated catalogue',
        staleTimer.cleared && clearCount === countBeforeStale &&
        idsAfterStale.join(',') === 'skin_fresh_2,skin_fresh_1');

    shop.setTimeout = savedSetTimeout; shop.clearTimeout = savedClearTimeout;
    shop.document.createElement = savedDocCreate; shop.document.getElementById = savedDocGet;
    [shop.$, shop.jQuery] = savedJq; shop.application = savedApp; shop.GameConfiguration = savedCfg;
}
/* phones: a skin card's buttons are seen where they can be tapped (no hover); a tap on an unseen Delete
 * asked to delete the custom skin */
{
    const made: FakeModalEl[] = [], savedCreate = shop.document.createElement, savedGet = shop.document.getElementById;
    shop.document.getElementById = () => null;
    shop.document.createElement = () => { const e: FakeModalEl = { style: {}, on: {}, isConnected: false, setAttribute() {}, addEventListener() {}, appendChild(c) { return c; }, remove() {}, querySelectorAll: () => [] }; made.push(e); return e; };
    shop.agarioEncodedUID = 'x'.repeat(12);
    try { shop.SpecialDeals('skins'); } catch (_e) { /* the rest of the modal needs a page; the styles come first */ }
    shop.agarioEncodedUID = undefined;
    const css = (made.find((e) => e.id === 'skinShopStyles') || { textContent: '' }).textContent || '';
    check('shop: on a touch screen (hover: none) the skin card buttons are shown', /@media \(hover: none\) \{ \.skin-card-actions \{ opacity: 1; \} \}/.test(css));
    shop.document.createElement = savedCreate; shop.document.getElementById = savedGet;
}
/* not on official agar.io the Skins tab goes and the Upload tab opens by its own click (its title; the
 * header said SKINS); that click's updateShopLoginState call does not click again */
{
    const active: Record<string, boolean> = { '.shop-tabs [data-tab="skins"]': true }, clicks: string[] = [];
    const $ = (sel: string) => {
        const p: (...args: unknown[]) => unknown = new Proxy(function () {}, { get(_t, k) {
            if (k === 'length') return 0;
            if (k === 'hasClass') return () => !!active[sel];
            if (k === 'removeClass') return () => { if (typeof sel === 'string') active[sel] = false; return p; };
            if (k === 'trigger') return (ev: string) => { clicks.push(sel + ' ' + ev); if (clicks.length < 5) shop.LM.shop.updateShopLoginState(); return p; };
            return () => p;
        } });
        return p;
    };
    const saved: [unknown, unknown, unknown] = [shop.$, shop.jQuery, shop.legendmod];
    shop.$ = shop.jQuery = $; shop.legendmod = undefined;
    shop.LM.shop.updateShopLoginState();
    check('shop: off official agar.io the Upload tab is opened by its own click, once',
        clicks.length === 1 && clicks[0] === '#specialShopModal .shop-tab[data-tab="upload"] click');
    [shop.$, shop.jQuery, shop.legendmod] = saved;
}
/* the pinned encoder libraries (url + SRI) the worker source embeds (SEC-03) */
const png8Pins = (src: string): string => ['LM_AGAR_PAKO', 'LM_AGAR_UPNG']
    .map((n) => (new RegExp('\\n    var ' + n + ' = \\{[^}]*\\};').exec(src) || [''])[0]).join('');
/* the upload encoder's worker restarts after 30 s idle on one blob URL (a new never revoked URL per restart) */
{
    const src = rd('LMexpress/modules/shop/shop-uploader.js');
    const fns = ['terminatePNG8Worker', 'getOrCreatePNG8Worker'].map((n) => (new RegExp('\\n    function ' + n + '\\(\\) \\{[\\s\\S]*?\\n    \\}\\r?\\n').exec(src) || [''])[0]);
    const urls: number[] = [], workers: string[] = [];
    const c = { setTimeout() {}, clearTimeout() {}, Blob: function () {}, URL: { createObjectURL: () => { urls.push(1); return 'blob:' + urls.length; } },
        Worker: function (this: { terminate(): void }, u: string) { workers.push(u); this.terminate = () => {}; }, rejectAllPNG8Pending() {}, _lmPNG8Pending: {} };
    vm.createContext(c);
    vm.runInContext('var _lmPNG8Worker = null, _lmPNG8WorkerUrl = "", _lmPNG8WorkerIdleTimer = null;' + png8Pins(src) + fns.join('') +
        'getOrCreatePNG8Worker(); terminatePNG8Worker(); getOrCreatePNG8Worker(); terminatePNG8Worker(); getOrCreatePNG8Worker();', c);
    check('shop upload: the encoder worker restarts on one blob URL', fns.every(Boolean) && workers.length === 3 && urls.length === 1 && workers.every((u) => u === 'blob:1'));
}
/* PNG8 resource ownership: no external encoder scripts or actual worker traffic. */
{
    interface FakeWorker {
        url: string; dead: boolean; messages: Array<{ id: number }>; failSend?: boolean;
        onmessage: ((ev: { data: { id: number; png: Uint8Array } }) => void) | null;
        onerror: ((ev: { message: string }) => void) | null;
        onmessageerror: () => void;
        terminate(): void;
        postMessage(m: { id: number }): void;
    }
    const src = rd('LMexpress/modules/shop/shop-uploader.js').replace(/\r\n/g, '\n');
    const start = src.indexOf('    function rejectAllPNG8Pending(');
    const end = src.indexOf('    function lmSkinMaxPngBytes(', start);
    if (start < 0 || end < 0) throw new Error('PNG8 worker lifecycle source missing');
    const timers = new Map<number, number>(), callbacks = new Map<number, () => void>(), workers: FakeWorker[] = [];
    let seq = 0, urlCount = 0;
    const c: {
        Blob: () => void; URL: { createObjectURL(): string };
        setTimeout(fn: () => void, delay: number): number; clearTimeout(id: number): void;
        Worker: new (url: string) => FakeWorker;
        encodePNG8InWorker?: (buf: ArrayBuffer) => Promise<unknown>;
        _lmPNG8WorkerIdleTimer?: number | null;
        _lmPNG8Worker?: FakeWorker | null;
        _lmPNG8Pending?: Record<number, { timeout: number }>;
        terminatePNG8Worker?: () => void;
    } = { Blob: function () {}, URL: { createObjectURL() { return 'blob:' + (++urlCount); } },
        setTimeout(fn, delay) { timers.set(++seq, delay); callbacks.set(seq, fn); return seq; },
        clearTimeout(id) { timers.delete(id); },
        Worker: function (this: FakeWorker, url: string) {
            this.url = url; this.dead = false; this.messages = [];
            this.onmessage = null; this.onerror = null; this.onmessageerror = () => {};
            this.terminate = () => { this.dead = true; };
            this.postMessage = m => { if (this.failSend) throw new Error('send fixture'); this.messages.push(m); };
            workers.push(this);
        } as unknown as new (url: string) => FakeWorker
    };
    vm.createContext(c);
    vm.runInContext('var _lmPNG8Worker = null, _lmPNG8WorkerUrl = "", _lmPNG8WorkerIdleTimer = null, _lmPNG8Seq = 0, _lmPNG8Pending = {};\n' +
        png8Pins(src) + src.slice(start, end), c);
    const submit = (): FakeWorker => {
        const promise = c.encodePNG8InWorker!(new ArrayBuffer(4));
        promise.catch(() => {});
        return workers[workers.length - 1];
    };
    const finish = (w: FakeWorker): void => w.onmessage!({ data: { id: w.messages[w.messages.length - 1].id, png: new Uint8Array(1) } });
    const first = submit(); finish(first);
    const idle = c._lmPNG8WorkerIdleTimer!;
    check('PNG8 worker: completed job releases timeout and schedules 30s idle shutdown',
        Object.keys(c._lmPNG8Pending!).length === 0 && timers.size === 1 && timers.get(idle) === 30000);
    submit(); callbacks.get(idle)!();
    check('PNG8 worker: new job cancels idle timer and superseded callback is inert',
        !first.dead && c._lmPNG8Worker === first && c._lmPNG8WorkerIdleTimer === null && Object.keys(c._lmPNG8Pending!).length === 1);
    finish(first);
    const oldError = first.onerror!, oldMessage = first.onmessage!, oldIdle = c._lmPNG8WorkerIdleTimer!;
    c.terminatePNG8Worker!();
    const second = submit();
    oldError({ message: 'stale' }); oldMessage({ data: { id: second.messages[0].id, png: new Uint8Array(1) } }); callbacks.get(oldIdle)!();
    check('PNG8 worker: old events and idle timer cannot terminate replacement or settle its job',
        first.dead && first.onmessage === null && first.onerror === null && !second.dead &&
        c._lmPNG8Worker === second && Object.keys(c._lmPNG8Pending!).length === 1 && urlCount === 1);
    second.onmessageerror();
    check('PNG8 worker: undecodable response rejects pending jobs and releases timers',
        second.dead && !c._lmPNG8Worker && Object.keys(c._lmPNG8Pending!).length === 0 && timers.size === 0);
    const third = submit(); third.failSend = true; submit();
    check('PNG8 worker: synchronous send failure releases all pending job references and timers',
        third.dead && !c._lmPNG8Worker && Object.keys(c._lmPNG8Pending!).length === 0 && timers.size === 0);
    const fourth = submit(), oldTimeout = fourth.messages[0].id;
    const timeout = c._lmPNG8Pending![oldTimeout].timeout;
    callbacks.get(timeout)!(); timers.delete(timeout);
    const fifth = submit(); callbacks.get(timeout)!();
    check('PNG8 worker: timed-out job cannot affect later worker; one blob URL retained',
        fourth.dead && !fifth.dead && c._lmPNG8Worker === fifth &&
        Object.keys(c._lmPNG8Pending!).length === 1 && urlCount === 1);
    fifth.onmessageerror();
}
const ext = load('lm_extended_ui.js');
check('extended UI: _lmUE escapes & < > " \'', ext._lmUE('k') === 'T[k]&lt;&amp;&gt;&quot;&#39;' && ext._lmUR('k', [2]) === 'T[k:[2]]<&>"\'');
check('extended UI: economy.escape is LM.utils.escapeHtml and leagues guards non-string',
    ext.LM.economy.escape === ext.LM.utils.escapeHtml && ext.LM.leagues._escapeLeagueHtmlText(123) === '123' && ext.LM.leagues._escapeLeagueHtmlText({}) === '');
const core = load('LMexpress.js');
check('core: utils.rgbLuminance matches utils.luminance on pure primaries',
    typeof core.LM.utils.rgbLuminance === 'function' && Math.abs(core.LM.utils.rgbLuminance(255, 0, 0) - core.LM.utils.luminance!('#ff0000')) < 1e-12);
check('core: _lmxE escapes & < > " \' with the one escaper', core._lmxE('k') === core.LM.utils.escapeHtml!(core._lmxT('k')) &&
    core._lmxE('k') === 'T[k]&lt;&amp;&gt;&quot;&#39;' && core._lmxT('k') === 'T[k]<&>"\'');
check('core: _lmEscLang is LM.utils.escapeBasic (& < >)', core._lmEscLang === core.LM.utils.escapeBasic && core._lmEscLang!('<a>"&') === '&lt;a&gt;"&amp;');
/* _lmUR / _lmUE (dependency management D4): one owner, i18n/i18n-bridge.js, where they are _lmxT / _lmxE
 * under a second name (also LM.i18n.ur / ue). No other module creates them; modules take them by name
 * (var x = window._lmUR ...), after the owner in every list (the order check above). */
for (const [name, c] of [['core', core], ['extended UI', ext]] as const)
    check(name + ': _lmUR / _lmUE are the owner\'s _lmxT / _lmxE (LM.i18n.ur / ue)', typeof c._lmxT === 'function' && typeof c._lmxE === 'function' &&
        c._lmUR === c._lmxT && c._lmUE === c._lmxE && c.LM.i18n.ur === c._lmxT && c.LM.i18n.ue === c._lmxE);
{
    const makers: string[] = [];
    for (const rel of jsscan.listJs(root, 'LMexpress/modules')) {
        if (rel === 'LMexpress/modules/i18n/i18n-bridge.js') continue;
        const r = jsscan.scan(rd(rel));
        for (const a of jsscan.windowAssignments(r)) if (a.name === '_lmUR' || a.name === '_lmUE') makers.push(rel + ':' + jsscan.lineAt(r.code, a.index) + ' window.' + a.name);
        for (const m of r.code.matchAll(/(?:^|[^.\w$])LM\.i18n\.(ur|ue)\s*=(?![=>])/g)) makers.push(rel + ':' + jsscan.lineAt(r.code, m.index ?? 0) + ' LM.i18n.' + m[1]);
    }
    check('modules: only i18n/i18n-bridge.js creates _lmUR / _lmUE (LM.i18n.ur / ue)' + (makers.length ? ': ' + makers.join(', ') : ''), makers.length === 0);
}
{
    const shown: string[] = [];
    core.toastr = { info(m: unknown) { shown.push(String(m)); } };
    core.LM.ui.toast('info', '<b>&"');
    core.LM.ui.toast('info', null);
    const ce = core.document.createElement;
    core.document.createElement = function (this: unknown, tag?: string): FakeModalEl {
        const el = ce.call(this, tag);
        el.attrs = {};
        el.setAttribute = (k: string, v: string) => { el.attrs![k] = String(v); };
        return el;
    };
    const a = new core.LM.ui.LocalizedControls('cls-a');
    const b = new core.LM.ui.LocalizedControls('cls-b');
    let label = 'A1', bad = false;
    const btnA = a.button(() => label, () => label + '!', () => {});
    const btnStatic = b.button('Static', '', () => {});
    a.register(() => { if (bad) throw new Error('isolated'); });
    bad = true;
    label = 'A2';
    a.refresh();
    core.document.createElement = ce;
    check('core: LM.ui.toast escapes & < > and preserves "null" text', shown[0] === '&lt;b&gt;&amp;"' && shown[1] === 'null');
    const savedEscBasic = core.LM.utils.escapeBasic;
    core.LM.utils.escapeBasic = undefined;
    core.LM.ui.toast('info', '<img src=x onerror=alert(1)>');
    core.LM.utils.escapeBasic = savedEscBasic;
    check('core: LM.ui.toast fails closed (suppressed) when LM.utils.escapeBasic is missing', shown.length === 2);
    check('core: LM.ui.LocalizedControls isolates instances, static buttons and failing updaters',
        btnA.attrs!.class === 'cls-a' && btnA.attrs!.type === 'button' && btnA.attrs!.title === 'A2!' && btnA.textContent === 'A2' &&
        btnStatic.attrs!.class === 'cls-b' && b.labels.length === 0 && a.labels.length === 2);
    /* #78 Item F: director's fail-closed fallback source contract; #80 F6: practice and replaystudio
     * (their windows are built with LM.ui) keep no copy of the toastr fallback, only LM.ui.toast */
    const modToastsFailClosed = ['director.js'].every((mf) => {
        const ms = rd('LMexpress/modules/' + mf);
        return /if\s*\([^)]*&&\s*esc\)/.test(ms) && !/\besc\s*\?\s*esc\(String\(/.test(ms);
    });
    const modToastsOwnerOnly = ['practice.js', 'replaystudio.js'].every((mf) => {
        const ms = rd('LMexpress/modules/' + mf);
        return /u\.toast\(kind, text\)/.test(ms) && !/\btoastr\s*\[\s*kind\s*\]/.test(ms) && !/escapeBasic/.test(ms);
    });
    const uiKitFailClosed = /if\s*\(!esc\)\s*return\s*;/.test(rd('LMexpress/modules/theme/ui-kit.js'));
    check('modules: ui-kit / director plain-text toast fails closed without escaper; practice / replaystudio take LM.ui.toast only',
        modToastsFailClosed && modToastsOwnerOnly && uiKitFailClosed);
}

/* No new local HTML escaper: a line with an '&amp;' literal is an escaper, and so is one that escapes
 * through the DOM ($('<div>').text(s).html(), or el.textContent = s then el.innerHTML read within two
 * lines). Scanned: LMexpress/modules, engine, utils, the scripts at the top of LMexpress/, and LMmobile/.
 * Allowed: the owner, a one-line fallback marked "owner: <file>.js" (a script that can run before its
 * owner, with the owner's output) and the ones below that are still to be moved (lower a count when one
 * goes; never raise it). The engine has _lmG1e (stats/history-badges.js), LM.utils.escapeHtml with
 * the owner's fallback. Listed when the scan was widened: the userscript (LMexpress.user.js runs before
 * any module), the standalone utils pages (LcHistoryBanner, legendhelper) that load
 * no module, and the phone script (& < > only, the escapeBasic output). The jQuery
 * escapers of the engine's toasts (app-menu.js, config-party.js / config-products.js, hotkeys-setup.js) take _lmG1e now
 * (hotkeysautosave.js and importlive.js load it from the rebuilt source). A replace callback that
 * builds numeric entities ('&#' + c.charCodeAt(0) + ';') is an escaper too; the plain-text toasts of
 * the modules take LM.ui.toast (DUP-04). */
{
    const KNOWN: Record<string, number> = {
        'LMexpress.user.js': 1, 'utils/LcHistory/LcHistoryBanner.js': 1, 'utils/legendhelper.js': 1,
        'engine/core/boot/lib-guard.js': 1, 'engine/core/stats/history-badges.js': 1,
        'LMmobile/LMmobile.js': 1
    };
    const OWNER = 'modules/utils/html-escape.js';
    const walk = (d: string, out: string[]): string[] => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/\.js$/.test(e.name)) out.push(p); } return out; };
    const LMX = path.join(root, 'LMexpress');
    /* named from LMexpress/ (modules/..., engine/..., utils/..., LMexpress.js); the phone script from the repository (LMmobile/...) */
    const name = (f: string): string => path.relative(f.indexOf(LMX + path.sep) === 0 ? LMX : root, f).replace(/\\/g, '/');
    const tops = fs.readdirSync(LMX, { withFileTypes: true }).filter((e) => e.isFile() && /\.js$/.test(e.name)).map((e) => path.join(LMX, e.name));
    const files = walk(path.join(root, 'LMmobile'), walk(path.join(LMX, 'utils'), walk(M, walk(path.join(LMX, 'engine'), tops)))).map(name).filter((f) => !/\.min\.js$|^engine\/skinregistry\.js$/.test(f));
    /* $(...).text(s).html() and el.textContent = s; ... el.innerHTML (read) */
    const JQ = /\.text\s*\((?:[^()\n]|\([^()\n]*\))*\)\s*\.html\s*\(\s*\)/;
    const DOM = /\b([\w$]+)\.(?:textContent|innerText)\s*=(?!=)[^\n]*(?:\n[^\n]*){0,2}?\b\1\.innerHTML\b(?!\s*[+]?=(?!=))/g;
    /* '&#' + c.charCodeAt(0) + ';' (or '&#x' + ... codePointAt, or `&#${c.charCodeAt(0)};`) */
    const CHARCODE = /['"`]&#x?['"`]\s*\+[^\n]*?\.(?:charCodeAt|codePointAt)\s*\(|`[^`\n]*&#x?\$\{[^}\n]*\.(?:charCodeAt|codePointAt)\s*\(/;
    const escapers = (source: string): number => {
        const text = source.replace(/\r\n/g, '\n');
        const hit = new Set<number>();
        text.split('\n').forEach((l, i) => { if ((/['"]&amp;['"]/.test(l) || CHARCODE.test(l) || JQ.test(l)) && !/owner: [\w/.-]+\.js/.test(l)) hit.add(i); });
        for (const m of text.matchAll(DOM)) hit.add(text.slice(0, (m.index ?? 0) + m[0].length).split('\n').length - 1);
        return hit.size;
    };
    const extra: string[] = [];
    for (const f of files) {
        if (f === OWNER) continue;
        const n = escapers(fs.readFileSync(path.join(/^LMmobile\//.test(f) ? root : LMX, f), 'utf8'));
        if (n > (KNOWN[f] || 0)) extra.push(f + ' (' + n + ')');
        else if (n < (KNOWN[f] || 0)) console.log('     fewer local escapers in ' + f + ' (' + n + '): lower KNOWN');
    }
    check('no new local HTML escaper (take LM.utils.escapeHtml, utils/html-escape.js)' + (extra.length ? ': ' + extra.join(', ') : ''), extra.length === 0);
    /* self-test: a charCode-entity escaper added to a module that has none is caught, as is a second one in
     * a listed file; the owner-marked fallback and the owner's call are not escapers */
    const clean = fs.readFileSync(path.join(M, 'utils', 'object.js'), 'utf8');
    const injected = '\n    function esc(s) { return String(s).replace(/[&<>"\']/g, function (c) { return \'&#\' + c.charCodeAt(0) + \';\'; }); }\n';
    const hexed = '\n    var e = function (c) { return "&#x" + c.codePointAt(0).toString(16) + ";"; };\n';
    const templated = '\n    var t = function (c) { return `&#${c.charCodeAt(0)};`; };\n';
    const listed = fs.readFileSync(path.join(LMX, 'engine', 'core', 'boot', 'lib-guard.js'), 'utf8');
    check('escaper detector self-test: an injected charCode escaper fails the check (object.js 0 -> 1, lib-guard.js 1 -> 2, hex and template forms too)',
        escapers(clean) === (KNOWN['modules/utils/object.js'] || 0) && escapers(clean + injected) > (KNOWN['modules/utils/object.js'] || 0) &&
        escapers(clean + hexed) === 1 && escapers(clean + templated) === 1 && escapers(listed + injected) > (KNOWN['engine/core/boot/lib-guard.js'] || 0) &&
        escapers(clean + injected.replace('\n', '').replace(/\n$/, ' /* owner: modules/utils/html-escape.js */\n')) === 0 &&
        escapers(clean + '\n    var t = LM.utils.escapeHtml(s);\n') === 0);
}

/* Owner gates over the sources of LMexpress/engine, LMexpress/modules and LMmobile (the .ts files; a .js
 * without a .ts is its own source; no .min.js, no .d.ts; uses in comments do not count). Each has
 * today's uses as a baseline that only goes down: more uses in a file than its baseline fail, fewer
 * print "lower ...".
 * - <script> elements: createElement('script') only in the loader (engine/core/loader/feature-loaders.ts),
 *   the boot inline scripts (modules/boot/inline/*) or a file listed with its count and a reason in
 *   fixtures/script-injectors.json (an on-demand script goes through window._lmLoader.load).
 * - the clipboard: navigator.clipboard.writeText(...) and execCommand('copy') only in its owner
 *   modules/utils/clipboard.ts (take LM.utils.copyText); none left elsewhere (the engine copies moved: DUP-05).
 * - toasts: no local `function toast(` in LMexpress/modules or LMmobile unless it calls LM.ui.toast
 *   (theme/ui-kit.js: escaped plain text, fails closed); TOASTS lists the ones still to move. */
{
    const sources: Record<string, string> = {};
    const walkSrc = (d: string): void => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walkSrc(p);
            else if ((/\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name)) || (/\.js$/.test(e.name) && !/\.min\.js$/.test(e.name) && !fs.existsSync(p.replace(/\.js$/, '.ts'))))
                sources[path.relative(root, p).replace(/\\/g, '/')] = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
        }
    };
    for (const d of ['LMexpress/engine', 'LMexpress/modules', 'LMmobile']) walkSrc(path.join(root, d));
    check('owner gates: sources read (' + Object.keys(sources).length + ')', Object.keys(sources).length > 100 &&
        'LMexpress/modules/utils/clipboard.ts' in sources && 'LMmobile/LMmobile-editor.ts' in sources);
    /* lib/jsscan.js: the source and its code (comments, strings and regex literals blanked, same offsets) */
    const scans = new Map<string, { src: string; code: string }>();
    const scanned = (text: string): { src: string; code: string } => {
        let r = scans.get(text);
        if (!r) { r = jsscan.scan(text); scans.set(text, r); }
        return r;
    };
    /* the matches that start in code (not in a comment) */
    const occurrences = (re: RegExp) => (text: string): number => {
        const r = scanned(text);
        let n = 0;
        for (const m of r.src.matchAll(re)) { const i = m.index ?? 0; if (r.code.slice(i, i + 4) === r.src.slice(i, i + 4)) n++; }
        return n;
    };
    interface Gate { name: string; scope(f: string): boolean; measure(text: string): number; known: Record<string, number> }
    /* the files over their baseline, and those under it */
    const run = (g: Gate, src: Record<string, string>): { over: string[]; under: string[] } => {
        const over: string[] = [], under: string[] = [];
        for (const [f, text] of Object.entries(src)) {
            if (!g.scope(f)) continue;
            const n = g.measure(text), max = g.known[f] || 0;
            if (n > max) over.push(f + ' (' + n + (max ? ' > ' + max : '') + ')');
            else if (n < max) under.push(f + ' (' + n + ' < ' + max + ')');
        }
        for (const f of Object.keys(g.known)) if (!(f in src)) under.push(f + ' (gone)');
        return { over, under };
    };

    const LOADER = 'LMexpress/engine/core/loader/feature-loaders.ts', INLINE = 'LMexpress/modules/boot/inline/';
    const injectors = JSON.parse(rd('developers/tests/fixtures/script-injectors.json')) as {
        files: Record<string, { count: number; reason: string; permanent?: boolean }>;
    };
    const listedInjectors: Record<string, number> = {};
    for (const [f, e] of Object.entries(injectors.files)) listedInjectors[f] = e.count;
    check('script injectors: each listed file has a count and a reason; skinresolver.ts and master-oauth.ts are permanent',
        Object.values(injectors.files).every((e) => e.count > 0 && typeof e.reason === 'string' && e.reason.length > 10) &&
        ['LMexpress/engine/skinresolver.ts', 'LMexpress/engine/master/master-oauth.ts'].every((f) => !!injectors.files[f] && injectors.files[f].permanent === true));
    const SCRIPTS: Gate = { name: 'script injectors', known: listedInjectors,
        scope: (f) => f !== LOADER && f.indexOf(INLINE) !== 0, measure: occurrences(/\bcreateElement\s*\(\s*(['"`])script\1\s*\)/gi) };
    const CLIPBOARD: Gate = { name: 'clipboard writes', scope: (f) => f !== 'LMexpress/modules/utils/clipboard.ts',
        measure: occurrences(/\bclipboard\s*\.\s*writeText\s*\(|\bexecCommand\s*\(\s*(['"`])copy\1/gi),
        known: {} };
    /* a local toast() that does not call LM.ui.toast (its body: from the parameter list's end to the matching
     * brace, counted in the code, where strings, regex literals and comments hold no bracket) */
    const localToasts = (text: string): number => {
        const c = scanned(text).code;
        let n = 0;
        for (const m of c.matchAll(/\bfunction toast\s*\(/g)) {
            let i = (m.index ?? 0) + m[0].length, depth = 1;
            for (; i < c.length && depth; i++) { if (c[i] === '(') depth++; else if (c[i] === ')') depth--; }
            const open = c.indexOf('{', i);
            let end = open;
            for (depth = 0; end >= 0 && end < c.length; end++) { if (c[end] === '{') depth++; else if (c[end] === '}' && --depth === 0) break; }
            const body = open < 0 ? '' : c.slice(open, end + 1);
            if (!(/\bLM\.ui\b/.test(body) && /\.toast\s*\(/.test(body))) n++;
        }
        return n;
    };
    const TOASTS: Gate = { name: 'local toasts', scope: (f) => /^(?:LMexpress\/modules|LMmobile)\//.test(f), measure: localToasts,
        known: { 'LMexpress/modules/analytics.ts': 1, 'LMexpress/modules/themeworkshop.ts': 1 } };
    const how: Record<string, string> = {
        'script injectors': 'load it through window._lmLoader.load, or list the file with a reason in developers/tests/fixtures/script-injectors.json',
        'clipboard writes': 'take LM.utils.copyText (modules/utils/clipboard.ts)',
        'local toasts': 'take LM.ui.toast (theme/ui-kit.js)'
    };
    for (const g of [SCRIPTS, CLIPBOARD, TOASTS]) {
        const r = run(g, sources);
        for (const u of r.under) console.log('     fewer ' + g.name + ': ' + u + ': lower the baseline');
        check('no new ' + g.name + (r.over.length ? ': ' + r.over.join(', ') + ' (' + how[g.name] + ')' : ''), r.over.length === 0);
    }
    /* self-tests: each gate fails on a new use added to a copy of the sources, and passes the owners' own */
    const added = (f: string, line: string): Record<string, string> => Object.assign({}, sources, { [f]: (sources[f] || '') + '\n' + line + '\n' });
    const fails = (g: Gate, f: string, line: string): boolean => run(g, added(f, line)).over.some((o) => o.indexOf(f + ' (') === 0);
    const MOD = 'LMexpress/modules/utils/object.ts', ENG = 'LMexpress/engine/core/world/ws-client.ts';
    check('owner gates self-test: an added createElement(\'script\') fails (new file, listed file), the loader and boot/inline do not, a comment does not',
        fails(SCRIPTS, MOD, "    var s = document.createElement('script');") && fails(SCRIPTS, ENG, '    var s = document.createElement("SCRIPT");') &&
        fails(SCRIPTS, 'LMmobile/LMmobile.ts', '    var s = document.createElement(`script`);') &&
        !fails(SCRIPTS, LOADER, "    var s = document.createElement('script');") && !fails(SCRIPTS, INLINE + 'boot-screen.ts', "    var s = document.createElement('script');") &&
        !fails(SCRIPTS, MOD, "    // var s = document.createElement('script');"));
    check('owner gates self-test: an added execCommand(\'copy\') or clipboard.writeText fails outside clipboard.ts',
        fails(CLIPBOARD, MOD, "    try { document.execCommand('copy'); } catch (e) { }") && fails(CLIPBOARD, 'LMexpress/engine/core/ui/match-results.ts', '    document.execCommand("copy");') &&
        fails(CLIPBOARD, 'LMmobile/LMmobile.ts', '    navigator.clipboard.writeText(text);') &&
        !fails(CLIPBOARD, 'LMexpress/modules/utils/clipboard.ts', "    document.execCommand('copy');") &&
        !fails(CLIPBOARD, MOD, "    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') LM.utils.copyText(t);"));
    check('owner gates self-test: a new local toast fails in modules and LMmobile; one that calls LM.ui.toast, or one in the engine, does not',
        fails(TOASTS, MOD, '    function toast(kind: string, text: unknown) { if (window.toastr) window.toastr[kind](String(text)); }') &&
        fails(TOASTS, 'LMexpress/modules/analytics.ts', '    function toast(k, t) { try { window.toastr[k](t); } catch (e) { } }') &&
        fails(TOASTS, 'LMmobile/LMmobile.ts', '    function toast(k: string, t: string) {\n        if (W.toastr) W.toastr[k](t);\n    }') &&
        !fails(TOASTS, MOD, '    function toast(kind: string, text: unknown, opts?: { timeOut: number }) {\n        var u = window.LM && window.LM.ui;\n        if (u && typeof u.toast === \'function\') u.toast(kind, text, opts);\n    }') &&
        !fails(TOASTS, ENG, '    function toast(k, t) { window.toastr[k](t); }'));
}

/* One object test (#80 F2): LM.utils.isObject (utils/object.js). The three local isObj copies stay
 * only where the file can run before or without that owner (smalltools.js: loaded at boot by
 * feature-loaders.js, before LMexpress.js runs the utils modules; themeworkshop.js: a feature script
 * that can run before them; LMmobile-editor.js: loaded by the phone script by itself). Each must give
 * the owner's answer for every kind of value, and no other file adds a copy. */
{
    const COPIES = ['LMexpress/modules/smalltools.js', 'LMexpress/modules/themeworkshop.js', 'LMmobile/LMmobile-editor.js'];
    const oc: { window?: unknown; LM?: { utils?: { isObject?: (v: unknown) => boolean } } } = {};
    oc.window = oc;
    vm.createContext(oc);
    vm.runInContext(rd('LMexpress/modules/utils/object.js'), oc);
    const owner = oc.LM && oc.LM.utils && oc.LM.utils.isObject;
    const values = vm.runInContext('[null, undefined, 0, -0, 1, NaN, true, false, "", "x", [], [1], {}, Object.create(null), new Date(0), new Map(), new Set(), /x/, function () {}, Symbol("s"), BigInt(1), new Uint8Array(1), Object.freeze({}), new Number(1), { length: 0 }]', oc) as unknown[];
    const bad: string[] = [];
    for (const f of COPIES) {
        const fn = /\n\s*function isObj\([ov]\) \{[^\n]*\}\r?\n/.exec(rd(f));
        if (!fn || typeof owner !== 'function') { bad.push(f + ' (isObj not found)'); continue; }
        const copy = vm.runInContext('(' + fn[0].trim() + ')', oc) as (v: unknown) => boolean;
        const diff = values.filter((v) => copy(v) !== owner(v));
        if (diff.length) bad.push(f + ' (' + diff.length + ' values differ)');
    }
    check('one object test: the kept isObj copies answer as LM.utils.isObject (' + values.length + ' values x ' + COPIES.length + ')' + (bad.length ? ': ' + bad.join(', ') : ''), bad.length === 0);
    const others: string[] = [];
    const walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name) && !/\.min\.js$/.test(e.name)) { const rel = path.relative(root, p).replace(/\\/g, '/'); if (COPIES.indexOf(rel) < 0 && /\bfunction isObj\(/.test(fs.readFileSync(p, 'utf8'))) others.push(rel); } } };
    walk(path.join(root, 'LMexpress')); walk(path.join(root, 'LMmobile'));
    check('one object test: no new local isObj (take LM.utils.isObject)' + (others.length ? ': ' + others.join(', ') : ''), others.length === 0);
}
/* One checked DOM cast (TYPE-CASTS): LM.utils.asType (utils/object.js) gives the node when it is
 * an instance of the type, else null (also for a missing type: no DOM, an old WebView). The phone
 * script runs by itself and keeps a copy, mmAsType (LMmobile/LMmobile.js): it must answer as the
 * owner for every kind of value and type. */
{
    const ac: { window?: unknown; LM?: { utils?: { asType?: (n: unknown, t: unknown) => unknown } } } = {};
    ac.window = ac;
    vm.createContext(ac);
    vm.runInContext(rd('LMexpress/modules/utils/object.js'), ac);
    const owner = ac.LM && ac.LM.utils && ac.LM.utils.asType;
    const fn = /\n( *)function mmAsType\(node, type\) \{\n[\s\S]*?\n\1\}\n/.exec(rd('LMmobile/LMmobile.js'));
    const copy: ((n: unknown, t: unknown) => unknown) | null = fn ? vm.runInContext('(' + fn[0].trim() + ')', ac) : null;
    const cases: { a: unknown; b: unknown; A: unknown; B: unknown; values: unknown[]; types: unknown[] } = vm.runInContext('(function () { class A {} class B extends A {} var a = new A(), b = new B();' +
        ' return { a: a, b: b, A: A, B: B, values: [null, undefined, 0, "x", {}, [], a, b, Object.create(B.prototype), function () {}],' +
        ' types: [A, B, Object, Array, Function, undefined, null, 1] }; })()', ac);
    let n = 0, diff = 0;
    if (typeof owner === 'function' && copy) for (const t of cases.types) for (const v of cases.values) { n++; if (copy(v, t) !== owner(v, t)) diff++; }
    check('one checked DOM cast: LM.utils.asType gives the node of the type (or a subtype), else null', typeof owner === 'function' &&
        owner(cases.a, cases.A) === cases.a && owner(cases.b, cases.A) === cases.b && owner(cases.a, cases.B) === null &&
        owner({}, cases.A) === null && owner(cases.a, undefined) === null && owner(null, cases.A) === null);
    check('one checked DOM cast: the phone script\'s copy (mmAsType) answers as LM.utils.asType (' + n + ' cases)', !!copy && n > 0 && diff === 0);
}
/* LM.utils.joint (utils/object.js, #114 AI1): typed without `any`, it keeps the legacy behaviour:
 * it consumes its input array, the result is callable and constructible, constructors run before
 * the receivers' apply (custom apply kept, no forwarded arguments), a too-short array fails only
 * when the result is called, and a page's own window.joint is not replaced. */
{
    const oc: Record<string, unknown> = {};
    oc.window = oc;
    vm.createContext(oc);
    vm.runInContext('window.joint = function own() {};', oc);
    vm.runInContext(rd('LMexpress/modules/utils/object.js'), oc);
    vm.runInContext(rd('LMexpress/modules/utils/object.js'), oc);
    const r = JSON.parse(vm.runInContext(`(function () {
        var trace = [], fns = [], joint = window.LM.utils.joint;
        for (var i = 0; i < 3; i++) (function (k) {
            var f = function () { trace.push(['new', k, arguments.length]); this.k = k; };
            if (k) f.apply = function (receiver) { trace.push(['apply', k, receiver.k, arguments.length]); };
            fns.push(f);
        })(i);
        var j = joint(fns);
        j(); var made = new j();
        var short = [joint([]), joint([function () {}])].map(function (g) { try { g(); return 'none'; } catch (e) { return e.name; } });
        return JSON.stringify({ trace: trace, left: fns.length, length: j.length, made: typeof made, short: short,
            own: window.joint.name, ok: window.LM.utils.isEquivalent({ x: 1 }, { x: 1 }) && !window.LM.utils.isEquivalent({ x: 1 }, { x: 2 }) });
    })()`, oc) as string) as { trace: unknown[]; left: number; length: number; made: string; short: string[]; own: string; ok: boolean };
    const once = [['new', 0, 0], ['apply', 1, 0, 1], ['apply', 2, null, 1]];
    check('joint: the legacy order (new, then apply on the receiver, no arguments), consumed input, callable and constructible',
        JSON.stringify(r.trace) === JSON.stringify(once.concat(once)) && r.left === 1 && r.length === 0 && r.made === 'object');
    check('joint: a too-short array fails only when called; the page\'s own window.joint stays; isEquivalent unchanged',
        r.short.join() === 'TypeError,TypeError' && r.own === 'own' && r.ok);
}
/* Hook 2 of store/promo-capture.js (#114 AI2): typed without `any`, the showPromoBadge wrapper keeps
 * its schedule (3000 ms, then 2000 ms, 30 attempts), wraps once, passes its receiver, arguments,
 * result and exception through, captures the offer, and its callback looks executeCallback up late. */
{
    type Timer = [() => void, number];
    const promo = (arrival: number, setup: string): { delays: number[]; out: Record<string, unknown> } => {
        const queue: Timer[] = [], delays: number[] = [];
        const pc: Record<string, unknown> = {
            setTimeout: (fn: () => void, ms: number) => { queue.push([fn, ms]); delays.push(ms); },
            console: { log() {}, warn() {} }, Date: { now: () => 1700000000000 }
        };
        pc.window = pc;
        vm.createContext(pc);
        vm.runInContext(`var trace = [], result = { r: 1 }, receiver = { me: 1 }, badge = null, mode = '';
            var mainUI = { showPromoBadge: function () { trace.push(['original', this === receiver, arguments[0] === badge, arguments.length]);
                if (mode === 'throws') throw new RangeError('original'); return result; } };` + setup, pc);
        vm.runInContext(rd('LMexpress/modules/store/promo-capture.js'), pc);
        vm.runInContext(rd('LMexpress/modules/store/promo-capture.js'), pc);
        for (let n = 1; queue.length; n++) {
            if (n === arrival) vm.runInContext('var Core = { ui: { mainUI: mainUI } };', pc);
            (queue.shift() as Timer)[0]();
        }
        const out = JSON.parse(vm.runInContext(`(function () {
            var o = { hooked: !!mainUI._lmShowPromoBadgeHooked, length: mainUI.showPromoBadge.length };
            if (typeof Core === 'undefined') return JSON.stringify(o);
            badge = { get_offerId: function () { return 'offer'; }, getBadgeConfiguration: function () { return { badgeConfiguration: { n: 1 } }; },
                executeCallback: function () { trace.push(['callback', this === badge]); }, system: { s: 1 } };
            o.same = mainUI.showPromoBadge.call(receiver, badge, 42) === result;
            var p = window._lmOfficialPromotion;
            o.promo = p && [p.offerId, p.config, p.delegate, p.system, typeof p.callback, p.receivedAt];
            if (p && p.callback) { p.callback(); badge.executeCallback = function () { trace.push(['late', this === badge]); }; p.callback(); }
            badge = { get get_offerId() { throw new TypeError('getter'); } }; mode = 'throws';
            try { mainUI.showPromoBadge.call(receiver, badge); o.thrown = 'none'; } catch (e) { o.thrown = e.name; }
            o.trace = trace;
            return JSON.stringify(o);
        })()`, pc) as string) as Record<string, unknown>;
        return { delays, out };
    };
    const never = promo(999, '');
    check('promo hook: 3000 ms, then 2000 ms retries, 30 attempts in all, nothing wrapped without Core',
        never.delays.length === 30 && never.delays[0] === 3000 && never.delays.slice(1).every((d) => d === 2000) && never.out.hooked === false && never.out.length === 0);
    const late = promo(30, '');
    const t = JSON.stringify(late.out.trace);
    check('promo hook: wrapped once at the last attempt, one-argument wrapper, receiver/arguments/result kept',
        late.delays.length === 30 && late.out.hooked === true && late.out.length === 1 && late.out.same === true &&
        t.indexOf('[["original",true,true,2]') === 0);
    check('promo hook: the offer is captured (config, system, callback, time) and the callback looks executeCallback up when it runs',
        JSON.stringify(late.out.promo) === JSON.stringify(['offer', { n: 1 }, null, { s: 1 }, 'function', 1700000000000]) &&
        t.indexOf('["callback",true],["late",true]') !== -1);
    check('promo hook: a failing badge does not stop the original, whose exception passes through',
        late.out.thrown === 'RangeError' && t.indexOf('["original",true,true,1]') !== -1);
    const pre = promo(1, 'mainUI._lmShowPromoBadgeHooked = true;');
    check('promo hook: an already hooked showPromoBadge is not wrapped again', pre.delays.length === 1 && pre.out.length === 0);
}
/* store/daily-deals.js (#114 AJ): typed without `any`, it keeps its recovery order (login, 750 ms cooldown,
 * stored callback, preserved Vue promoCallback, Core.ui.mainUI._badgeButton from the global Core or
 * window.Core, Core.services.promo with canShowOfferBadge/isOfferActive, Vue child, DOM button), the
 * receivers of the official callbacks, the promotion it records and its load-once window/LM.store API. */
{
    const fixture = `var trace = [], timers = [], nodes = {};
        var W = { LM: { auth: { isLoggedIn: function () { return mode !== 'logout'; } }, store: {} }, toastr: {},
            agarApp: { API: { playSound: function (s) { trace.push(['sound', s]); } } } };
        function call(label, self, fail) { return function () { var a = [label, this === self];
            for (var i = 0; i < arguments.length; i++) a.push(typeof arguments[i] === 'object' ? 'object' : arguments[i]);
            trace.push(a); if (fail) throw Error(label); }; }
        var stored = { offerId: 'prior' }; stored.callback = call('stored', stored, mode === 'stored-fails');
        var vue = { promoId: 'vue', promoConfig: {} }; vue.promoCallback = call('vue', vue, mode === 'vue-fails');
        var child = { promoId: 'child', promoConfig: {} }; child.promoCallback = call('child', child);
        child.onPromoClick = choice ? call('clickVue', child) : undefined;
        var button = { id: 'button_fixture', parentElement: { id: 'parent' }, dispatchEvent: call('dom', null, mode === 'dom-fails') };
        var badge = { get_offerId: function () { return 'badge'; }, system: { isOfferActive: function () { return choice; } },
            getBadgeConfiguration: function () { return { badgeConfiguration: { marker: 1 } }; } };
        badge.executeCallback = call('badge', badge, mode === 'badge-fails');
        var system = { getActiveOffers: function () { return [null, { offerName: '' }, { offerName: 'denied' }, { offerName: 'allowed' }]; },
            isOfferActive: function (id) { trace.push(['active', id, this === system]); return mode !== 'inactive'; } };
        var delegate = { canShowOfferBadge: function (id, s) { trace.push(['canShow', id, s === system, this === delegate]); return id !== 'denied'; } };
        delegate.badgeButtonPressed = call('delegate', delegate, mode === 'delegate-fails');
        var client = { get_gameDelegate: function () { return delegate; },
            getNextShowableBadgeOfferId: function () { return choice ? 'direct' : null; } };
        var service = { getActivePromotionSystem: function () { if (mode === 'lookup-fails') throw Error('lookup'); return system; },
            getActivePromotionClient: function () { return client; } };
        var core = null;
        if (mode === 'stored' || mode === 'stored-fails') W._lmOfficialPromotion = stored;
        if (mode === 'cooldown') W._lmDailyDealOpening = true;
        if (mode === 'vue' || mode === 'vue-fails') nodes['mainui-offers'] = { __vue__: vue };
        if (mode === 'child' || mode === 'parent') { var host = { __vue__: { $children: [child] }, parentElement: null };
            nodes['mainui-offers'] = mode === 'child' ? host : { parentElement: host }; }
        if (['badge', 'badge-fails', 'badge-window'].indexOf(mode) !== -1) core = { ui: { mainUI: { _badgeButton: badge } } };
        if (['delegate', 'delegate-fails', 'inactive', 'lookup-fails', 'badge-fails'].indexOf(mode) !== -1) {
            core = core || {}; core.services = { promo: service }; }
        if (mode === 'badge-window') W.Core = core; else this.Core = core;
        if (['badge-fails', 'delegate-fails', 'dom', 'dom-fails'].indexOf(mode) !== -1) nodes.prefix = button;
        this.window = W;
        this.document = { getElementById: function (id) { return nodes[id] || null; }, querySelectorAll: function () { return []; },
            querySelector: function (s) { return s.indexOf('button[id^=') !== -1 ? nodes.prefix || null : null; } };
        this.console = { log: function (m) { trace.push(['log', m]); }, warn: function (m) { trace.push(['warn', m]); },
            error: function (m) { trace.push(['error', m]); } };
        this.toastr = { error: function (s) { trace.push(['toastError', s]); }, info: function (s) { trace.push(['toastInfo', s]); } };
        this.setTimeout = function (fn, ms) { trace.push(['timer', ms]); timers.push(fn); };
        this.Date = { now: function () { return 1700000000000; } };
        this.MouseEvent = function (type, opts) { this.type = type; this.opts = opts; };`;
    interface DealRun { trace: unknown[][]; outcome: Array<boolean | string>; cooldown: boolean; aliases: boolean; once: boolean;
        p: { id: unknown; config: unknown; source?: string; callback: string } | null; }
    const deals = (mode: string, choice: boolean, repeat: boolean): DealRun => {
        const dc: Record<string, unknown> = { mode, choice, repeat };
        vm.createContext(dc);
        vm.runInContext(fixture, dc);
        const code = rd('LMexpress/modules/store/daily-deals.js');
        vm.runInContext(code, dc);
        vm.runInContext('var first = window.openDailyDealsModal;', dc);
        vm.runInContext(code, dc);
        return JSON.parse(vm.runInContext(`(function () {
            var outcome = [];
            function open() { try { outcome.push(W.openDailyDealsModal()); } catch (e) { outcome.push(e.name); } }
            open(); if (repeat) { open(); while (timers.length) timers.shift()(); open(); }
            var p = W._lmOfficialPromotion;
            return JSON.stringify({ trace: trace, outcome: outcome, cooldown: W._lmDailyDealOpening, once: W.openDailyDealsModal === first,
                aliases: W.LM.store.openDailyDealsModal === first && W.showDailyDealsCarouselModal === W.LM.store.showDailyDealsCarouselModal,
                p: p ? { id: p.offerId, config: p.config, source: p.source, callback: typeof p.callback } : null });
        })()`, dc) as string) as DealRun;
    };
    const has = (r: DealRun, entry: unknown[]): boolean => r.trace.some((t) => JSON.stringify(t) === JSON.stringify(entry));
    const want: Record<string, boolean> = { logout: false, cooldown: false, stored: true, 'stored-fails': false, vue: true, 'vue-fails': false,
        delegate: true, 'delegate-fails': true, inactive: false, 'lookup-fails': false, child: true, parent: true, dom: true, 'dom-fails': false, none: false };
    const wrong: string[] = [];
    for (const mode of Object.keys(want)) if (deals(mode, true, false).outcome[0] !== want[mode]) wrong.push(mode);
    for (const mode of ['badge', 'badge-window']) for (const choice of [false, true]) if (deals(mode, choice, false).outcome[0] !== choice) wrong.push(mode + '/' + choice);
    check('daily deals: each recovery path opens or refuses as before' + (wrong.length ? ': ' + wrong.join(', ') : ''), wrong.length === 0);
    const stored = deals('stored', false, true);
    check('daily deals: loads once (window and LM.store API), the stored callback runs on its receiver, 750 ms cooldown blocks a second open',
        stored.once && stored.aliases && JSON.stringify(stored.outcome) === '[true,false,true]' && has(stored, ['stored', true]) &&
        has(stored, ['timer', 750]) && has(stored, ['sound', 'sfxClick']) && stored.cooldown === true);
    const vue = deals('vue', false, false);
    check('daily deals: the preserved Vue promoCallback is recovered into _lmOfficialPromotion and called on the component',
        has(vue, ['vue', true]) && vue.p !== null && vue.p.id === 'vue' && vue.p.callback === 'function' && vue.p.source === undefined);
    const badge = deals('badge-window', true, false);
    check('daily deals: window.Core badge runs executeCallback on the badge and records its offer, config and source',
        has(badge, ['badge', true]) && JSON.stringify(badge.p) === JSON.stringify({ id: 'badge', config: { marker: 1 }, source: 'Core.ui.mainUI._badgeButton', callback: 'function' }));
    const scan = deals('badge-fails', false, false), direct = deals('delegate', true, false);
    check('daily deals: a failing badge falls to the promotion client, which skips empty and refused offers and keeps the delegate receiver',
        scan.outcome[0] === true && has(scan, ['canShow', 'denied', true, true]) && has(scan, ['active', 'allowed', true]) &&
        has(scan, ['delegate', true, 'allowed', 'object']) && scan.p !== null && scan.p.source === 'Core.services.promo' &&
        has(direct, ['delegate', true, 'direct', 'object']) && !has(direct, ['canShow', 'denied', true, true]));
    const domFall = deals('delegate-fails', false, false), clickVue = deals('child', true, false), childCb = deals('parent', false, false);
    check('daily deals: a failing delegate falls to the DOM button; the Vue child takes onPromoClick, else promoCallback',
        has(domFall, ['dom', false, 'object']) && has(clickVue, ['clickVue', true]) && !has(clickVue, ['child', true]) && has(childCb, ['child', true]));
}
process.exit(fail ? 1 : 0);
