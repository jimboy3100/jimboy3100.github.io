/* One owner per shared helper (owner audit "new 6", rule 18): modules take the translation,
 * escaping and shop helpers from their owner module (var name = owner;) instead of their own
 * forwarding wrappers. Every loader must load the owner before each module that takes it, and the
 * real module lists must load in a vm with the helpers resolving to the owners' functions.
 * node developers/tests/helperowners.js */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '../..');
const M = path.join(root, 'LMexpress', 'modules');
let fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const OWNERS = {
    'window._lmxT': 'i18n/i18n-bridge.js', 'window._lmxE': 'i18n/i18n-bridge.js',
    'window._lmUR': 'theme/modal-chrome.js', 'window._lmUE': 'theme/modal-chrome.js',
    'LM.utils.escapeHtml': 'utils/html-escape.js',
    'LM.shop._lmsdT': 'shop/shop-i18n.js', 'LM.shop._lmsdE': 'shop/shop-i18n.js', 'LM.shop.lmShopMsg': 'shop/shop-i18n.js',
    'LM.shop.getShopTheme': 'shop/shop-theme.js', 'LM.shop.escHtml': 'shop/deal-utils.js'
};
const loaders = {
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
        for (const m of src.matchAll(/^\s+var [\w$]+ = \(?([\w.$]+)[^;\n]*;\s*$/gm)) {
            const owner = OWNERS[m[1]];
            if (!owner || owner === mod) continue;
            const a = list.indexOf(owner), b = list.indexOf(mod);
            if (!(a >= 0 && a < b)) check(ldr + ': ' + owner + ' loads before ' + mod + ' (' + m[1] + ')', false);
        }
    }
}

function page() {
    const el = () => ({ style: {}, classList: { add() {}, remove() {}, contains() { return false; } }, appendChild() {}, setAttribute() {}, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
    const jq = function () { const o = { length: 0 }; for (const k of ['on', 'off', 'find', 'text', 'ready', 'each', 'css', 'hide', 'show', 'append', 'remove']) o[k] = () => o; return o; };
    jq.fn = {}; jq.extend = Object.assign;
    const c = { console: { log() {}, warn() {}, error() {}, info() {} }, setTimeout() {}, setInterval() {}, clearInterval() {}, clearTimeout() {},
        localStorage: { getItem() { return null; }, setItem() {} }, $: jq, jQuery: jq, navigator: { userAgent: '' }, location: { href: '', search: '', hostname: '' },
        document: { readyState: 'complete', head: el(), body: el(), documentElement: el(), createElement: el, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {} },
        addEventListener() {}, MutationObserver: function () { this.observe = () => {}; } };
    c.window = c; c.self = c;
    c.lmT = (k, v) => 'T[' + k + (v ? ':' + JSON.stringify(v) : '') + ']<&>"\'';
    vm.createContext(c);
    return c;
}
function load(ldr) {
    const c = page();
    let bad = 0;
    for (const m of loaders[ldr]) {
        try { vm.runInContext(fs.readFileSync(path.join(M, m), 'utf8'), c, { filename: m }); } catch (e) { bad++; console.log('  ' + m + ': ' + e.message); }
    }
    check(ldr + ': all modules load', bad === 0);
    return c;
}
const shop = load('skinsAndDeals.js');
check('shop: one translate owner (LM.shop._lmsdT === window._lmsdT)', typeof shop.LM.shop._lmsdT === 'function' && shop.LM.shop._lmsdT === shop._lmsdT);
check('shop: lmShopMsg / getShopTheme / _sdEscHtml are the owners on window too', shop.LM.shop.lmShopMsg === shop.lmShopMsg &&
    shop.LM.shop.getShopTheme === shop.getShopTheme && shop.LM.shop.escHtml === shop._sdEscHtml);
check('shop: _lmsdE escapes & < > " (not \')', shop._lmsdE('k', [1]) === 'T[k:[1]]&lt;&amp;&gt;&quot;\'');
check('shop: _sdEscHtml escapes & < > " \'', shop._sdEscHtml('<a href="x">\'&') === '&lt;a href=&quot;x&quot;&gt;&#039;&amp;' && shop._sdEscHtml(null) === '');
/* the deal buy confirmation (lost in the skinsAndDeals.js split): one owner, and buyDealSoft spends nothing
 * until the modal's Confirm button (Cancel spends nothing); the server-given texts are escaped */
{
    let els = {};
    const made = [], bought = [], ev = { preventDefault() {}, stopPropagation() {} };
    const mk = () => ({ style: {}, on: {}, setAttribute() {}, remove() {}, addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); } });
    shop.document.getElementById = (id) => (els[id] = els[id] || mk());
    shop.document.createElement = () => { const e = mk(); made.push(e); return e; };
    shop.toastr = { info() {}, error() {}, success() {} };
    shop.validateShopIntegrity = () => true; /* logged in and connected */
    shop.softPurchase = (id) => { bought.push(id); return true; };
    const press = (id) => { const h = els[id] && els[id].on.click; if (h) h[0](ev); };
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
}
const ext = load('lm_extended_ui.js');
check('extended UI: _lmUE escapes & < > " \'', ext._lmUE('k') === 'T[k]&lt;&amp;&gt;&quot;&#39;' && ext._lmUR('k', [2]) === 'T[k:[2]]<&>"\'');
const core = load('LMexpress.js');
check('core: _lmxE escapes & < > " (not \')', core._lmxE('k') === 'T[k]&lt;&amp;&gt;&quot;\'' && core._lmxT('k') === 'T[k]<&>"\'');
process.exit(fail ? 1 : 0);
