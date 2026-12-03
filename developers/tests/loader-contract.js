/* Old LMexpress.html must keep the mandatory script order of play.html.
 * No browser or external API calls: this tests the committed markup, not live captcha service. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
function verify(html, name) {
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    const tags = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*(['"])(.*?)\2[^>]*>/gi)].map(m => ({ attrs: m[0], src: m[3] }));
    function index(suffix) {
        const hits = tags.map((t,i) => t.src.split('?')[0].endsWith(suffix) ? i : -1).filter(i => i >= 0);
        assert.equal(hits.length, 1, name + ': exactly one ' + suffix);
        return hits[0];
    }
    const order = ['/LMexpress/engine/skinregistry.js','/LMexpress/engine/skinresolver.js','/LMexpress/engine/ogario.v4.js','/LMexpress/engine/captcha.js','/LMexpress/LMexpress.js'].map(index);
    assert(order.every((x,i) => i === 0 || x > order[i-1]), name + ': mandatory script order');
    for (const i of order) assert(!/\s(?:async|defer)(?:\s|=|>)/i.test(tags[i].attrs), name + ': ordered script became async');
    const api = tags.filter(t => t.src.startsWith('https://www.google.com/recaptcha/api.js?'));
    assert.equal(api.length, 1, name + ': single captcha API request');
    assert(api[0].src.includes('onload=onloadRecaptcha'), name + ': combined callback');
    const cb = /function onloadRecaptcha\(\)\s*\{([^}]+)\}/.exec(html);
    assert(cb && cb.index < html.indexOf(api[0].attrs), name + ': callback defined before API');
    const calls = [];
    new Function('onloadCallback','onloadCallbackV3',cb[1])(() => calls.push('v2'), () => calls.push('v3'));
    assert.deepEqual(calls, ['v2','v3'], name + ': both callbacks invoked once in order');
    console.log('ok ' + name + ': ordered skin resolver and single captcha loader');
}
/* The script-loader bootstrap is one block, copied unchanged into every public loader (each can be
 * the first Legend Mod file a page loads); the feature loader loads each feature file once. */
function verifyLoaders() {
    const vm = require('node:vm');
    const files = ['LMexpress.js', 'LMexpress.sniff.js', 'LMexpress.sniff2.js', 'LMexpress.sniff3.js', 'legend.sniff2.js', 'lm_extended_ui.js', 'engine/ogario.v4.js', 'engine/core/loader/feature-loaders.js'];
    const read = (f) => fs.readFileSync(path.join(root, 'LMexpress', f), 'utf8').replace(/\r\n/g, '\n');
    const block = (f) => { const m = /\n {4}\/\* lm-loader bootstrap \(begin\)[\s\S]*?lm-loader bootstrap \(end\) \*\/\n/.exec(read(f)); assert(m, f + ': has the loader bootstrap'); return m[0]; };
    const first = block(files[0]);
    for (const f of files) assert.equal(block(f), first, f + ': bootstrap identical to LMexpress.js');
    const added = [];
    const el = (src) => ({ src, remove() { added.splice(added.indexOf(this), 1); } });
    const win = { OgVer: '9.1', location: { href: 'https://example.test/play.html' }, URL, Promise };
    win.window = win;
    win.document = { currentScript: el('https://mirror.test/LMexpress/LMexpress.sniff2.js'), scripts: [], createElement: () => el(''), head: { appendChild: (s) => added.push(s) } };
    vm.runInNewContext('(function(){' + first + 'window.me = L.self(/\\/LMexpress\\.sniff2\\.js(?:[?#]|$)/i, "https://www.legendmod.ml/LMexpress/LMexpress.sniff2.js"); window.skip = 1; L.add(me.dir + "modules/", [["a.js", "skip"], "b.js"], me.ver);})()', win);
    assert.equal(win.me.dir, 'https://mirror.test/LMexpress/'); assert.equal(win.me.ver, '?v=9.1');
    assert.deepEqual(added.map(s => s.src + ':' + s.async), ['https://mirror.test/LMexpress/modules/b.js?v=9.1:false'], 'flagged module skipped, ordered');
    const api = /\n {4}if \(!L\.load\)[\s\S]*?\n {4,8}\}\)\(\);\n/.exec(read('engine/core/loader/feature-loaders.js'));
    assert(api, 'feature loader API found');
    added.length = 0;
    vm.runInNewContext('var L = window._lmLoader;' + api[0], win);
    const L = win._lmLoader, p1 = L.load('x', 'x.js');
    assert.equal(L.load('x', 'x.js'), p1, 'concurrent load shares one promise'); assert.equal(added.length, 1, 'one script for two loads');
    const oldLoad = added[0].onload, oldError = added[0].onerror;
    oldError(); oldLoad();
    assert.equal(added[0].onload, null, 'settled feature detaches handlers');
    assert.equal(L.isLoaded('x'), false, 'late load cannot reverse failure');
    return p1.then(() => assert.fail('should fail'), () => {
        assert.equal(L.isLoaded('x'), false);
        const p3 = L.retry('x'); assert.notEqual(p3, p1); assert.equal(added.length, 1, 'retry replaces the failed script');
        const currentLoad = added[0].onload, currentError = added[0].onerror;
        oldLoad(); oldError();
        assert.equal(L.isLoaded('x'), false, 'obsolete callbacks cannot settle retry');
        currentLoad(); currentError();
        assert.equal(added[0].onerror, null, 'successful feature detaches handlers');
        return p3.then(() => {
            assert.equal(L.isLoaded('x'), true); assert.equal(L.load('x'), p3, 'loaded: same promise'); assert.equal(added.length, 1);
            return L.load('x', 'other.js').then(() => assert.fail('conflicting URL must reject'), () => {
                assert.equal(L.load('x'), p3, 'conflicting request leaves loaded record intact');
                const before = added.length;
                return L.load('no-url').then(() => assert.fail('missing URL must reject'), () => {
                    assert.equal(added.length, before, 'missing URL never inserts script');
                    assert.equal(L.isLoaded('no-url'), false);
                    const recovered = L.load('no-url', 'valid.js');
                    assert.equal(added.length, before + 1);
                    added.at(-1).onload();
                    return recovered;
                }).then(() => console.log('ok loaders: one bootstrap in ' + files.length + ' files, dedupe, retry, terminal-state ownership and missing URL'));
            });
        });
    });
}
/* play.html loads LMmobile.js on phones with the page's own ?v= (it stayed at 3.697 while the page was
 * at 3.702: a phone could keep an old LMmobile.js from its cache next to new files). Was mobileprefs.js. */
function verifyPhoneLoader() {
    const vm = require('node:vm');
    const page = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const loader = /<script>\s*(\/\* A touch-only device[\s\S]*?)<\/script>/.exec(page);
    const core = /src="([^"]*\/LMexpress\/engine\/ogario\.v4\.js\?v=[^"]+)"/.exec(page);
    assert(loader && core, 'play.html: the phone loader and the ogario.v4.js tag found');
    const added = [];
    const doc = { querySelector: (sel) => (sel === 'script[src*="/LMexpress/engine/ogario.v4.js"]' ? { src: core[1] } : null),
        createElement: () => ({}), body: { appendChild: (el) => added.push(el) } };
    const mm = (q) => ({ matches: q === '(pointer: coarse)' });
    const toasts = [], w0 = { matchMedia: mm, toastr: { error: (m) => toasts.push(m) } };
    vm.runInNewContext(loader[1], { document: doc, window: w0, matchMedia: mm, toastr: w0.toastr, lmT: (k) => k });
    const v = /\?v=[^&#"]+/.exec(core[1])[0];
    assert(added.length === 1 && added[0].src === 'https://www.legendmod.ml/LMmobile/LMmobile.js' + v, 'play.html: a phone loads LMmobile.js with the page\'s version ' + v);
    /* no feature loader (an older page world): the tag says so when it fails */
    added[0].onerror();
    assert(toasts.join() === 'misc.mobile.loadFailed', 'play.html: LMmobile.js failing (no feature loader): the player is told');
    console.log('ok play.html: a phone loads LMmobile.js with the page\'s version (' + v + ')');
    /* through the one feature loader: a failed download is tried once more, then the player is told */
    return (async () => {
        for (const fails of [0, 1, 2]) {
            const calls = [], told = [];
            let n = 0;
            const L = { load: (id, url) => { calls.push(['load', id, url]); return ++n <= fails ? Promise.reject(new Error('x')) : Promise.resolve(); },
                retry: (id) => { calls.push(['retry', id]); return ++n <= fails ? Promise.reject(new Error('x')) : Promise.resolve(); } };
            const win = { matchMedia: mm, _lmLoader: L, toastr: { error: (m) => told.push(m) } };
            vm.runInNewContext(loader[1], { document: doc, window: win, matchMedia: mm, toastr: win.toastr, lmT: (k) => k });
            await new Promise((r) => setTimeout(r, 0));
            const want = fails === 0 ? 'load' : 'load,retry';
            assert(calls.map((c) => c[0]).join() === want && calls[0][1] === 'mobile' && calls[0][2] === 'https://www.legendmod.ml/LMmobile/LMmobile.js' + v &&
                told.join() === (fails === 2 ? 'misc.mobile.loadFailed' : '') && added.length === 1,
                'play.html: LMmobile.js through _lmLoader, ' + fails + ' failure(s): ' + JSON.stringify([calls, told]));
        }
        console.log('ok play.html: LMmobile.js through the feature loader, one more try, then the player is told');
    })();
}
/* Features loaded on first use (feature-loaders.js lazy): none of them is downloaded at boot; the
 * calls made while the file loads run once, in order, after it; a failed download drops them, says
 * so, and the next call loads it again. */
function verifyLazy() {
    const vm = require('node:vm');
    const src = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8').replace(/\r\n/g, '\n');
    for (const id of ['replayStudio', 'practiceSim', 'practice', 'discovery', 'themeWorkshop']) {
        assert(src.indexOf("\n    L.load('" + id + "'") < 0, id + ': not loaded at boot');
        assert(src.indexOf("L.load('" + id + "'") > 0, id + ': still loaded by the feature loader');
    }
    const fn = /\n {4}function lazy\([\s\S]*?\n {4}\}\n/.exec(src);
    assert(fn, 'lazy() found');
    const errors = [], ran = [], loads = [];
    const ctx = { toastr: { error: (m) => errors.push(m) }, lmT: (k) => k };
    ctx.window = ctx;
    const lazy = vm.runInNewContext(fn[0] + 'lazy', ctx);
    let ready = false;
    const stub = lazy(() => new Promise((res, rej) => loads.push({ res, rej })), () => ready, (a, b) => ran.push(a + ':' + b), 'x.failed');
    const tick = () => new Promise((r) => setTimeout(r));
    stub('open'); stub('view', 'dash');
    assert.equal(loads.length, 1, 'one download for the calls made while it loads');
    loads[0].rej();
    return tick().then(() => {
        assert.deepEqual(errors, ['x.failed'], 'a failed download says so'); assert.equal(ran.length, 0, 'and drops the calls');
        stub('open');
        assert.equal(loads.length, 2, 'the next call loads it again');
        stub('view', 'dash');
        ready = true; loads[1].res();
        return tick();
    }).then(() => {
        assert.deepEqual(ran, ['open:undefined', 'view:dash'], 'queued calls run once, in order, after the load');
        stub('close');
        assert.equal(loads.length, 2, 'loaded: no new download'); assert.equal(ran[2], 'close:undefined', 'loaded: runs at once');
        ready = false;
        stub('missing-api'); loads[2].res();
        return tick();
    }).then(() => {
        assert.deepEqual(errors, ['x.failed', 'x.failed'], 'load without initialized API reports failure');
        stub('retry-ready');
        ready = true;
        stub('after-ready');
        assert.equal(ran.length, 3, 'new action does not overtake queued actions');
        loads[3].res();
        return tick();
    }).then(() => {
        assert.deepEqual(ran.slice(3), ['retry-ready:undefined', 'after-ready:undefined']);
        let attempts = 0;
        const throws = lazy(() => { attempts++; throw new Error('fixture'); }, () => false, () => {}, 'x.sync');
        throws('open'); throws('open');
        assert.equal(attempts, 2, 'synchronous loader failure clears queue');
        assert.deepEqual(errors.slice(-2), ['x.sync', 'x.sync']);
        const rejects = lazy(() => Promise.resolve(), () => attempts > 2, () => { throw new Error('fixture action'); }, 'x.action');
        rejects('open'); attempts++;
        return tick();
    }).then(() => {
        assert.equal(errors.at(-1), 'x.action', 'throwing deferred action reports error');
        console.log('ok lazy features: ordered queue, missing API, synchronous loader failure, action failure and retry');
    });
}
/* Update notice: version.js, formerly a separate test process. */
function verifyUpdateNotice() {
    const vm = require('node:vm');
    const src = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/version.js'), 'utf8').replace(/\r\n/g, '\n');
    const check = (name, ok, info) => assert(ok, name + (info === undefined ? '' : ': ' + info));
    const a = src.indexOf('var LMX_LATEST = '), b = src.indexOf('LM.boot.LMX_LATEST');
    assert(a >= 0 && b > a, 'update notice owner found');

    /* one page load: owner is the single-owner record, ls agar.io's localStorage */
    function notice(version, loaderName, owner, ls) {
        const shown = [], ss = {}, store = Object.assign({}, ls || {});
        const ctx = {
            performance: { timeOrigin: 1700000000123.5 },
            sessionStorage: { getItem: (k) => (k === 'lm-loader-owner' ? owner || null : k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); } },
            localStorage: { getItem: (k) => (k in store ? store[k] : null) },
            document: { documentElement: { getAttribute: () => null } },
            _lmOnLegendWebsite: () => false, _lmEscHtml: (s) => String(s), _lmxT: (k) => k, _lmxE: (k) => k,
            toastr: { info: (html) => { shown.push(html); return { css() { } }; } }
        };
        vm.createContext(ctx);
        vm.runInContext(src.slice(a, b) + '\nvar __kind = _lmxUpdateNotice(' + JSON.stringify(version) + ', ' + JSON.stringify(loaderName) + ');', ctx);
        return { kind: ctx.__kind, html: shown.join('') };
    }

    const us = notice('1.8.7', undefined, null);
    check('an old userscript (1.8.7) is told about 1.9', us.kind === 'userscript' && /LMexpress\.user\.js/.test(us.html), JSON.stringify(us));
    check('userscript 1.9 gets no notice', notice('1.9', 'userscript', 'userscript:1700000000123.5').kind === '');
    check('newer userscript gets no downgrade notice', notice('1.9.1', 'userscript', 'userscript:1700000000123.5').kind === '');
    const ext = notice('1.8.1', 'extension', null);
    check('the actual published store extension gets no premature notice', ext.kind === '' && ext.html === '', JSON.stringify(ext));
    const oldExt = notice('1.8.0', 'extension', null);
    check('an older extension is sent to its existing store listing, not a sideload', oldExt.kind === 'extension' && /chromewebstore\.google\.com\/detail\//.test(oldExt.html) && !/\.zip|lmx\.ex\.updateExtension/.test(oldExt.html));
    check('extension 1.9.0 (the zip) gets no notice', notice('1.9.0', 'extension', 'extension:1700000000123.5').kind === '');
    check('newer unpacked extensions never get a downgrade notice', ['1.8.3','1.8.5','1.9.1'].every(v => notice(v, 'extension', null).kind === ''));
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'knowledge/extension.json'), 'utf8'));
    check('published extension metadata and notification threshold agree', src.includes("extension: '" + meta.publishedChromeVersion + "'"));
    check('website visitors get no notice', notice('1.8', 'website', null).kind === '');
    console.log('ok loader update notices');
}
/* CE-08 / CE-03: required module failure survives stub replacement via LM.boot; play.html boot screen ignores
 * optional outages, keeps error state when #main-menu is missing even at failed === 0, and guards host mount. */
function verifyBootBarrier() {
    const vm = require('node:vm');
    const loaderSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8');
    const tags = {};
    const makeTag = (src) => {
        const listeners = {};
        return {
            src, charset: '', async: false,
            addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
            removeEventListener(t, fn) { if (listeners[t]) listeners[t] = listeners[t].filter((f) => f !== fn); },
            fire(t) { (listeners[t] || []).slice().forEach((f) => f()); }
        };
    };
    const lctx = {
        location: { href: 'https://www.legendmod.ml/play.html' }, URL,
        document: {
            currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=3.709' },
            scripts: [], head: { appendChild(el) { tags[el.src] = el; } },
            createElement() { return makeTag(''); }
        }
    };
    lctx.window = lctx;
    vm.runInNewContext(loaderSrc, lctx);
    const reqTag = tags['https://www.legendmod.ml/LMexpress/modules/utils/html-escape.js?v=3.709'];
    const optTag = tags['https://www.legendmod.ml/LMexpress/modules/ui/promo.js?v=3.709'];
    assert(reqTag && optTag, 'LMexpress.js scheduled required and optional modules');
    optTag.fire('error');
    assert(!lctx.LM || !lctx.LM.boot || !lctx.LM.boot.requiredFailed, 'optional module failure does not block boot');
    reqTag.fire('error');
    assert.equal(lctx.LM.boot.requiredFailed, 'utils/html-escape.js');
    assert.equal(lctx.LM.boot.initState, 'failed');
    assert.equal(lctx.init._lmStubFailed, true);

    const html = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const bootCode = /<!-- Loading screen[\s\S]*?<script>([\s\S]*?)<\/script>/.exec(html);
    assert(bootCode, 'play.html boot screen script found');
    function runPlayBoot(opts) {
        opts = opts || {};
        let gone = false, mainMenu = !!opts.mainMenu, intervals = [], timeouts = [], appended = 0, button, reloads = 0;
        const session = {}, tags = [], windowListeners = {}; let clock = 0;
        const listeners = {}, textEl = { textContent: '' }, barEl = { style: {} }, fileEl = { textContent: '', parentNode: opts.detached ? null : { appendChild(el) { appended++; button = el; } } };
        const bootEl = {
            id: 'lm-boot', style: {}, isConnected: !opts.disconnected, parentNode: { removeChild() { gone = true; } },
            contains: (n) => !opts.notContained && n === fileEl,
            querySelector: (s) => (s === '#lm-boot-bar' ? barEl : s === '#lm-boot-text' ? textEl : s === '#lm-boot-file' ? fileEl : null)
        };
        const pctx = {
            URL, Math, JSON, String, Number, localStorage: { getItem: () => null, setItem() { } },
            navigator: { language: 'en-US' }, location: { href: 'https://www.legendmod.ml/play.html', reload() { reloads++; } },
            sessionStorage: { setItem(k,v) { session[k] = v; }, removeItem(k) { delete session[k]; } },
            performance: { now: () => clock },
            addEventListener(t,fn) { windowListeners[t] = fn; }, removeEventListener(t,fn) { if (windowListeners[t] === fn) delete windowListeners[t]; },
            setInterval(fn) { const h = { fn }; intervals.push(h); return h; }, clearInterval(h) { if (h) h.fn = null; },
            setTimeout(fn) { const h = { fn }; timeouts.push(h); return h; }, clearTimeout(h) { if (h) h.fn = null; },
            lmT: (k, v) => k + (v !== undefined ? ':' + v : ''),
            document: {
                scripts: tags,
                documentElement: { appendChild() { } },
                createElement: (t) => (t === 'button' ? { style: {}, onclick: null, textContent: '' } : bootEl),
                addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
                removeEventListener(t, fn) { if (listeners[t]) listeners[t] = listeners[t].filter((f) => f !== fn); },
                getElementById: (id) => (id === 'main-menu' && mainMenu ? {} : null)
            }
        };
        pctx.LM = { boot: { initState: opts.mainMenu ? 'ready' : 'idle' } };
        pctx.window = pctx;
        vm.runInNewContext(bootCode[1], pctx);
        return {
            pctx, bootEl, textEl, barEl, fileEl, session, button: () => button, reloads: () => reloads,
            appended: () => appended, gone: () => gone,
            add(src, isAsync, optional) { const t = { tagName: 'SCRIPT', src, async: !!isAsync, hasAttribute: k => k === 'data-optional' && !!optional }; tags.push(t); return t; },
            fire(type, src, isAsync, optional) { const target = typeof src === 'string' ? this.add(src, isAsync, optional) : src; (listeners[type] || []).slice().forEach(fn => fn({ type, target })); },
            executionError(filename) { if (windowListeners.error) windowListeners.error({ filename }); },
            tickInterval(ms) { clock += ms || 0; intervals.forEach(t => { if (t.fn) t.fn(); }); },
            dcl() { (listeners.DOMContentLoaded || []).slice().forEach(fn => fn()); },
            tickTimeout() { timeouts.slice().forEach((t) => { if (t.fn) { const f = t.fn; t.fn = null; f(); } }); }
        };
    }
    const optErr = runPlayBoot({ mainMenu: true });
    optErr.fire('error', 'https://delt.io/v7/js/P2PWebSocket.js', false);
    optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/notifications.js?v=3.709', true);
    optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/profile/profile-sync.js?v=3.709', false, true);
    for (const optEng of ['skinregistry.js', 'skinresolver.js', 'quadtree.js', 'wasm_quadtree.js', 'mergetimer.js']) {
        optErr.fire('error', 'https://www.legendmod.ml/LMexpress/engine/' + optEng + '?v=3.7091', false);
    }
    optErr.tickTimeout();
    assert.equal(optErr.bootEl.style.opacity, '0', 'optional outage does not block boot hide when main-menu exists');
    const lookalikeErr = runPlayBoot({ mainMenu: true });
    lookalikeErr.fire('error', 'https://www.legendmod.ml/LMexpress/engine/fake/skinresolver.js?v=3.7091', false);
    lookalikeErr.tickTimeout();
    assert.equal(lookalikeErr.fileEl.textContent, 'skinresolver.js', 'lookalike sub-path remains blocking');
    const noMenu = runPlayBoot({ mainMenu: false });
    noMenu.tickTimeout();
    assert.equal(noMenu.textEl.textContent, 'boot.stalled', 'missing menu with 0 resource failures stays visible with stalled notice');
    assert.equal(noMenu.appended(), 1);
    assert.equal(noMenu.button().type, 'button');
    let prevented = 0, stopped = 0;
    const ev = { preventDefault() { prevented++; }, stopPropagation() { stopped++; } };
    noMenu.button().onclick(ev); noMenu.button().onclick(ev);
    assert.equal(noMenu.reloads(), 1, 'Reload cannot run twice');
    assert.equal(prevented, 2); assert.equal(stopped, 2);
    assert.equal(noMenu.session['lmx-boot-retry'], '1');
    const errors = runPlayBoot();
    errors.fire('error', 'https://www.legendmod.ml/LMexpress/modules/boot/init.js?v=3.709', false);
    errors.fire('error', 'https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js?v=3.709', false);
    errors.fire('load', 'https://www.legendmod.ml/LMexpress/modules/profile/profile-sync.js?v=3.709', false);
    errors.tickTimeout();
    assert.equal(errors.fileEl.textContent, 'init.js, dom-setup.js');
    const progress = runPlayBoot({ mainMenu: true });
    progress.pctx.LM.boot.initState = 'running';
    const first = progress.add('https://www.legendmod.ml/LMexpress/engine/a.js?v=1');
    const second = progress.add('https://www.legendmod.ml/LMexpress/engine/b.js?v=1');
    progress.fire('load', first); progress.fire('load', first);
    assert.equal(progress.pctx._lmBootStatus.loaded, 1, 'same tag event counted once');
    assert.equal(progress.pctx._lmBootStatus.pending, 1);
    progress.tickInterval(); assert.notEqual(progress.bootEl.style.opacity, '0', 'menu alone is not ready');
    progress.pctx.LM.boot.initState = 'ready'; progress.tickInterval();
    assert.notEqual(progress.bootEl.style.opacity, '0', 'ready state cannot hide pending required script');
    progress.fire('load', second); progress.tickInterval();
    assert.equal(progress.pctx._lmBootStatus.stage, 'ready');
    assert.equal(progress.barEl.style.width, '100%');
    assert.equal(progress.pctx._lmBootStatus.loaded, 2);
    assert.equal(JSON.parse(progress.session['lmx-boot-resources']).stage, 'ready');
    const slow = runPlayBoot();
    const a = slow.add('https://www.legendmod.ml/LMexpress/engine/slow.js?v=1');
    slow.dcl(); slow.tickInterval(20000);
    assert.equal(slow.appended(), 0, 'not stalled while inside inactivity budget');
    slow.fire('load', a); slow.tickInterval(20000);
    assert.equal(slow.appended(), 0, 'new required completion extends inactivity budget');
    slow.tickInterval(10000); assert.equal(slow.appended(), 1);
    const timed = runPlayBoot(); timed.add('https://www.legendmod.ml/LMexpress/engine/pending.js?secret=hidden'); timed.tickTimeout();
    assert.equal(timed.pctx._lmBootStatus.stage, 'stalled');
    assert.equal(timed.pctx._lmBootStatus.pending, 1);
    assert(!timed.session['lmx-boot-resources'].includes('secret=hidden'));
    const runtime = runPlayBoot({ mainMenu: true });
    const broken = runtime.add('https://www.legendmod.ml/LMexpress/engine/broken.js?v=1');
    runtime.executionError(broken.src); runtime.fire('load', broken); runtime.dcl(); runtime.tickInterval();
    assert.equal(runtime.pctx._lmBootStatus.stage, 'failed');
    assert.equal(runtime.pctx._lmBootStatus.executionFailed, 1);
    assert.equal(runtime.pctx._lmBootStatus.failed, 0, 'execution failure is not a network failure');
    assert.equal(runtime.pctx._lmBootStatus.reason, 'required-script-execution-failed');
    assert.equal(runtime.fileEl.textContent, 'JS: broken.js');
    const unrelated = runPlayBoot({ mainMenu: true });
    const loaded = unrelated.add('https://www.legendmod.ml/LMexpress/engine/ok.js?v=1');
    unrelated.fire('load', loaded); unrelated.executionError(loaded.src); unrelated.executionError(''); unrelated.executionError('https://other.example/x.js'); unrelated.tickInterval();
    assert.equal(unrelated.pctx._lmBootStatus.stage, 'ready', 'unattributed and post-load errors do not block boot');
    const detached = runPlayBoot({ mainMenu: false, detached: true });
    detached.tickTimeout();
    assert.equal(detached.appended(), 0, 'detached host guard avoids null appendChild throw');
    console.log('ok boot: required-module barrier and play.html giveUp/DOM guards');
}
/* AE / AG / AH2: core inventory readiness, degraded skinresolver preservation, and coordinated engine/master startup */
function verifyStartupCoordination() {
    const vm = require('node:vm');
    const flSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8').replace(/\r\n/g, '\n');
    const engSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.js'), 'utf8').replace(/\r\n/g, '\n');
    const mSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.master.js'), 'utf8').replace(/\r\n/g, '\n');
    const stSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.static.js'), 'utf8').replace(/\r\n/g, '\n');
    const ciSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/core-init.js'), 'utf8').replace(/\r\n/g, '\n');

    /* Extract MODULES flags cleanly from ogario.v4.js */
    const flags = [...engSrc.matchAll(/\['(_lmCore_[a-z0-9_]+)', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g)].map((m) => [m[1], m[2]]);
    assert(flags.length >= 50, 'ogario.v4.js MODULES parsed');
    const preceding = flags.slice(0, -1);

    function baseCtx() {
        const scripts = [], tags = [];
        const makeTag = () => {
            const ls = {};
            return {
                src: '', charset: '', async: false, attrs: {},
                setAttribute(k, v) { this.attrs[k] = v; },
                removeAttribute(k) { delete this.attrs[k]; },
                hasAttribute(k) { return k in this.attrs; },
                addEventListener(t, fn) { (ls[t] = ls[t] || []).push(fn); },
                removeEventListener(t, fn) { if (ls[t]) ls[t] = ls[t].filter((f) => f !== fn); },
                fire(t) { (ls[t] || []).slice().forEach((f) => f({ type: t })); }
            };
        };
        const ctx = {
            URL, location: { href: 'https://www.legendmod.ml/play.html' },
            document: {
                currentScript: null, scripts,
                head: { appendChild(el) { tags.push(el); scripts.push(el); } },
                createElement: makeTag,
                documentElement: {}, querySelectorAll: () => []
            },
            localStorage: { removeItem() { } },
            LM: { boot: { initState: 'waiting' } }
        };
        ctx.window = ctx;
        ctx._tags = tags;
        return ctx;
    }

    /* Missing core module fails closed in feature-loaders.js */
    const failCore = baseCtx();
    for (const [f] of preceding) if (f !== '_lmCore_map_settings') failCore[f] = true;
    vm.runInNewContext(flSrc, failCore);
    assert.equal(failCore._lmEngineBootReady, false);
    assert.equal(failCore.LM.boot.requiredFailed, 'core/settings/map-settings.js');
    assert.equal(failCore.LM.boot.initState, 'failed');

    /* AE4: missing LMSkinResolver in ogario.v4.js does NOT mark requiredFailed when core flags succeed */
    const resCtx = baseCtx();
    for (const [f] of flags) resCtx[f] = true;
    vm.runInNewContext(engSrc, resCtx);
    const skinTag = resCtx._tags.find((t) => /skinresolver\.js/.test(t.src));
    if (skinTag) { skinTag.fire('error'); skinTag.fire('load'); }
    assert.equal(resCtx.LM.boot.requiredFailed, undefined, 'skinresolver failure stays non-fatal in ogario.v4.js');

    /* AH2 + AL1: late modular master arrival runs coordinated project startup once after both core and master succeed */
    const prefixEnd = ciSrc.indexOf('/* Optional steps log and continue');
    assert(prefixEnd > 0, 'core-init boundary found');
    const ciGuard = ciSrc.slice(ciSrc.indexOf('window.thelegendmodproject = function'), prefixEnd) +
        '\ntry {\nwindow._startedCalls = (window._startedCalls || 0) + 1;\n} finally { settleRequest(); }\n};';
    const coord = baseCtx();
    coord.Event = function Event(name) { this.type = name; };
    coord.document.dispatchEvent = function () {};
    for (const [f] of preceding) coord[f] = true;
    let projectStarts = 0;
    vm.runInNewContext(ciGuard.replace('window._lmEngineProjectStarted = true;', 'window._lmEngineProjectStarted = true; window._realStarts = (window._realStarts || 0) + 1;'), coord);
    /* Core completes, master modular requested but incomplete (_lmMaster_config only) */
    coord._lmMaster_config = true;
    vm.runInNewContext(flSrc, coord);
    vm.runInNewContext(stSrc, coord);
    assert.equal(coord._lmStaticInitPending, true, 'static init stays pending until master finishes');
    assert.equal(coord._realStarts, undefined, 'engine does not start prematurely before modular master');
    vm.runInNewContext(mSrc, coord);
    const clientTag = coord._tags.find((t) => /master-client\.js/.test(t.src));
    const oauthTag = coord._tags.find((t) => /master-oauth\.js/.test(t.src));
    assert(clientTag && oauthTag, 'master bootloader queued missing suffix only');
    coord._lmMaster_client = true; clientTag.fire('load');
    assert.equal(coord._realStarts, undefined, 'still waits for master-oauth');
    coord._lmMaster_oauth = true; oauthTag.fire('load');
    assert.equal(coord._lmMasterBootReady, true);
    assert.equal(coord._lmStaticInitPending, false);
    assert.equal(coord._realStarts, 1, 'coordinated engine startup ran exactly once');

    /* Legacy caller without modular master markers still starts on engine readiness */
    const legacy = baseCtx();
    legacy.Event = function Event(name) { this.type = name; };
    legacy.document.dispatchEvent = function () {};
    for (const [f] of preceding) legacy[f] = true;
    vm.runInNewContext(ciGuard.replace('window._lmEngineProjectStarted = true;', 'window._lmEngineProjectStarted = true; window._realStarts = (window._realStarts || 0) + 1;'), legacy);
    vm.runInNewContext(flSrc, legacy);
    vm.runInNewContext(stSrc, legacy);
    assert.equal(legacy._realStarts, 1, 'legacy master-less startup preserved');

    /* #81 c13: loaders and master-oauth honor _lmBootStatus failure/stall while preserving optional failures and legacy callers */
    const lmxSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8').replace(/\r\n/g, '\n');
    const moSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/master/master-oauth.js'), 'utf8').replace(/\r\n/g, '\n');
    const bootCases = [
        ['executionFailed=1', { stage: 'loading', failed: 0, executionFailed: 1, optionalFailed: 0 }, false],
        ['failed=1', { stage: 'loading', failed: 1, executionFailed: 0, optionalFailed: 0 }, false],
        ['stage=stalled', { stage: 'stalled', failed: 0, executionFailed: 0, optionalFailed: 0 }, false],
        ['stage=failed', { stage: 'failed', failed: 0, executionFailed: 0, optionalFailed: 0 }, false],
        ['optionalFailed=1', { stage: 'loading', failed: 0, executionFailed: 0, optionalFailed: 1 }, true],
        ['no _lmBootStatus', undefined, true]
    ];
    for (const [label, bs, shouldAllow] of bootCases) {
        for (const [fname, fsrc] of [['LMexpress.js', lmxSrc], ['ogario.v4.js', engSrc], ['ogario.v4.master.js', mSrc], ['feature-loaders.js', flSrc]]) {
            const c = baseCtx();
            c.console = { error() {}, warn() {}, log() {} };
            c._lmBootStatus = bs;
            c.init = Object.assign(function () {}, { _lmStub: true });
            if (fname === 'feature-loaders.js') for (const [f] of preceding) c[f] = true;
            vm.runInNewContext(fsrc, c);
            if (shouldAllow) {
                assert.equal(c.LM.boot.initState, 'waiting', 'c13 ' + fname + ' ' + label + ' keeps waiting');
                if (fname === 'feature-loaders.js') assert.equal(c._lmEngineBootReady, true, 'c13 feature-loaders ' + label + ' ready');
                else assert(c._tags.length > 0, 'c13 ' + fname + ' ' + label + ' loads scripts');
            } else {
                assert.equal(c._tags.length, 0, 'c13 ' + fname + ' ' + label + ' blocks script insertion');
                assert.equal(c.LM.boot.initState, 'failed', 'c13 ' + fname + ' ' + label + ' sets failed');
                assert.equal(c.init._lmStubFailed, true, 'c13 ' + fname + ' ' + label + ' flags stub failed');
                if (fname === 'feature-loaders.js') assert.notEqual(c._lmEngineBootReady, true, 'c13 feature-loaders ' + label + ' not ready');
            }
        }
        let moRestores = 0;
        const jqEl = { attr() { return jqEl; }, val() { return jqEl; }, html() { return jqEl; }, text() { return jqEl; }, width() { return jqEl; } };
        const moCtx = {
            window: null, console: { error() {}, warn() {}, log() {} },
            _lmMaster_config: true, _lmMaster_client: true, _lmBootStatus: bs,
            LM: { boot: { initState: 'waiting' } },
            LMagarioheaders: {},
            localStorage: { getItem: (k) => { if (k === 'storeObjectInfo') moRestores++; return null; }, setItem() {} },
            options: { loginIntent: '1', context: 'facebook' },
            setLevelProgressBar() {}, _lmSetProfileName() {}, _lmRememberMonitorProfile() {}, _lmLoginSdkMissing() {}, _lmUseGis: () => false,
            $: () => jqEl,
            setTimeout: () => 1, clearTimeout() {},
            document: { readyState: 'complete', addEventListener() {} }
        };
        moCtx.window = moCtx;
        vm.runInNewContext(moSrc, moCtx);
        if (shouldAllow) {
            assert.equal(moCtx._lmMasterBootReady, true, 'c13 master-oauth ' + label + ' sets _lmMasterBootReady');
            assert.equal(moRestores, 1, 'c13 master-oauth ' + label + ' runs earlyRestore');
        } else {
            assert.equal(moCtx._lmMasterBootReady, false, 'c13 master-oauth ' + label + ' clears _lmMasterBootReady');
            assert.equal(moRestores, 0, 'c13 master-oauth ' + label + ' skips earlyRestore');
            assert.equal(moCtx.LM.boot.initState, 'failed', 'c13 master-oauth ' + label + ' sets failed');
        }
    }

    /* #80 AI/AJ/AK/AL: functional startup invariants, essential short-circuit, and init.js settlement wait */
    const ast = require('./lib/source-ast.js');
    const ts = ast.loadCompiler();
    const { compileClassic } = require('../tools/build-typescript.js');
    const initSrc = compileClassic(ts, fs.readFileSync(path.join(root, 'LMexpress/modules/boot/init.ts'), 'utf8'), 'LMexpress/modules/boot/init.ts').replace(/\r\n/g, '\n');
    const ovSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8').replace(/\r\n/g, '\n');
    const wgSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-webgl-init.js'), 'utf8').replace(/\r\n/g, '\n');
    const inSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/input-handlers.js'), 'utf8').replace(/\r\n/g, '\n');
    const wcSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/world-cell-updates.js'), 'utf8').replace(/\r\n/g, '\n');

    /* 1) AJ: setCanvas null 2D ctx guard + drawRender.init state machine */
    const sfWg = ast.sourceAst(ts, wgSrc, 'render-webgl-init.js');
    const setCanvasText = ast.slice(sfWg, ast.unique(ast.all(ts, sfWg, n => ts.isMethodDeclaration(n) && ast.ident(ts, n.name, 'setCanvas')), 'setCanvas'));
    const sfOv = ast.sourceAst(ts, ovSrc, 'render-2d-overlays.js');
    const drInitText = ast.slice(sfOv, ast.unique(ast.all(ts, sfOv, n => ts.isMethodDeclaration(n) && ast.ident(ts, n.name, 'init')), 'drawRender.init'));
    let wgGlCalls = 0, rafCalls = 0, visCalls = 0, warns = 0;
    const renderEnv = {
        window: null, console: { warn() { warns++; } },
        document: {
            getElementById: () => ({ getContext: () => null }),
            addEventListener: () => { visCalls++; }
        },
        drawRender: null
    };
    renderEnv.window = renderEnv;
    renderEnv.requestAnimationFrame = () => { rafCalls++; };
    const drObj = vm.runInNewContext('({' + setCanvasText + ',\n' + drInitText + ', initWebGL(){}, resizeCanvas(){}, preDrawPellet(){ this.pellet = {ok:1}; }, preDrawIndicator(){ this.indicator = {ok:1}; } })', renderEnv);
    drObj.initWebGL = () => { wgGlCalls++; };
    renderEnv.drawRender = drObj;
    assert.throws(() => drObj.init(), /Missing game canvas or 2D context/);
    assert.equal(wgGlCalls, 0, 'AJ: null 2D ctx skips initWebGL');
    assert.equal(drObj._lmRenderInitState, 'failed');
    assert.equal(rafCalls, 0);
    assert.throws(() => drObj.init(), /already failed/);
    /* Optional pellet/indicator/visibility failures still schedule RAF once */
    drObj._lmRenderInitState = undefined;
    drObj.setCanvas = function () { this.canvas = {}; this.ctx = {}; };
    drObj.preDrawPellet = function () { this.pellet = { stale: true }; throw new Error('img'); };
    drObj.preDrawIndicator = function () { this.indicator = { stale: true }; throw new Error('ind'); };
    renderEnv.document.addEventListener = () => { throw new Error('vis'); };
    drObj.init();
    assert.equal(drObj._lmRenderInitState, 'scheduled');
    assert.equal(drObj.pellet, null, 'AJ: failed preDrawPellet clears stale pellet');
    assert.equal(drObj.indicator, null, 'AJ: failed preDrawIndicator clears stale indicator');
    assert.equal(rafCalls, 1);
    drObj.init();
    assert.equal(rafCalls, 1, 'AJ: repeated init does not schedule duplicate RAF');

    /* 2) AK1 + AK2: _lmInitInputHandlers & LM.init failure/reentry ownership */
    const inCtx = {
        window: null,
        addEventListener() {}, location: { pathname: '/' },
        document: { addEventListener() {} },
        _lmReleaseHeldInputs() {}, _lmNoNav: () => false, _lmIsHkField: () => false, _lmMouseHeld: {},
        spectateBlind() { throw new Error('blind boom'); },
        changeUrl() {}, drawRender: { resizeCanvas() {} }, ogarhusettings() {}
    };
    inCtx.window = inCtx;
    const inInitBlock = inSrc.slice(inSrc.indexOf("    /** @type {'idle'"), inSrc.indexOf('\n    window.changeHistory'));
    vm.runInNewContext(inInitBlock, inCtx);
    assert.throws(() => inCtx._lmInitInputHandlers(), /blind boom/);
    assert(!inCtx._lmInputHandlersBound, 'AK1: failed _lmInitInputHandlers leaves bound flag false');
    assert.throws(() => inCtx._lmInitInputHandlers(), /already failed/);

    const sfWc = ast.sourceAst(ts, wcSrc, 'world-cell-updates.js');
    const wcInitText = ast.slice(sfWc, ast.unique(ast.all(ts, sfWc, n => ts.isMethodDeclaration(n) && ast.ident(ts, n.name, 'init')), 'LM.init'));
    let nextTimerId = 1;
    const clearedTimers = [];
    const wcEnv = {
        window: null, addEventListener() {}, navigator: { userAgent: 'Chrome' },
        document: { body: {}, addEventListener() {} },
        setInterval: () => nextTimerId++,
        clearInterval: (id) => { clearedTimers.push(id); }
    };
    wcEnv.window = wcEnv;
    wcEnv.master = { clientVersion: 1 };
    const wcObj = vm.runInNewContext('({' + wcInitText + ', setZoom(){}, setClientVersion(){ throw new Error("ver boom"); } })', wcEnv);
    assert.throws(() => wcObj.init(), /ver boom/);
    assert.equal(wcObj._lmCursorInitState, 'failed');
    assert.equal(clearedTimers.join(','), '1', 'AK2: failed LM.init cleans its newly allocated 40ms timer');
    assert.throws(() => wcObj.init(), /already failed/);

    /* 3) AI + AK3 + AL1 + AL3: core-init essential short-circuit & modules/boot/init.js coordination */
    const pipeLogs = [];
    const pipeCtx = {
        window: null, console: { error() {}, warn() {} },
        Event: function Event(name) { this.type = name; },
        LM: { boot: { initState: 'waiting' }, init() { pipeLogs.push('LM'); this._lmCursorInitState = 'bound'; } },
        Settings: { init() { pipeLogs.push('Settings'); } },
        application: { init() { pipeLogs.push('appInit'); }, getDefaultSettings() { pipeLogs.push('appDef'); }, connect() { pipeLogs.push('appConn'); } },
        hotkeysSetup: { init() { pipeLogs.push('hk'); } },
        drawRender: { init() { pipeLogs.push('draw'); } }, /* omits _lmRenderInitState -> fails postcondition */
        ogarhusettings() { pipeLogs.push('after'); },
        document: {
            documentElement: {}, listeners: {},
            getElementById: (id) => (id === 'message-box' ? {} : null),
            addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
            removeEventListener(t, fn) { if (this.listeners[t]) this.listeners[t] = this.listeners[t].filter(f => f !== fn); },
            dispatchEvent(ev) { (this.listeners[ev.type] || []).slice().forEach(f => f(ev)); }
        },
        setTimeout() { return 1; }, clearTimeout() {}, setInterval() { return 1; },
        $: () => ({ val: () => '', change() {}, hide() {}, children: () => ({ show() {} }), text() {}, blur() {}, click() {}, css() {}, tooltip() {} }),
        jQuery: {}, localStorage: { getItem: () => null, setItem() {} }
    };
    pipeCtx.window = pipeCtx;
    pipeCtx.legendmod = pipeCtx.LM;
    pipeCtx._lmEngineBootReady = true;
    pipeCtx._lmStaticInitPending = true;
    pipeCtx._lmInitInputHandlers = () => { pipeLogs.push('input'); pipeCtx._lmInputHandlersBound = true; };
    const domBuilds = [];
    pipeCtx.LM.boot.buildDom = () => { domBuilds.push('dom'); };
    pipeCtx.LM.boot.bindEvents = () => { domBuilds.push('bind'); };
    vm.runInNewContext(initSrc, pipeCtx);
    pipeCtx.init('1.9');
    assert.equal(pipeCtx.LM.boot.initState, 'waiting', 'AI: init waits while _lmStaticInitPending is true');
    assert.equal(domBuilds.length, 0);
    vm.runInNewContext(ciSrc.slice(ciSrc.indexOf('window.thelegendmodproject = function'), ciSrc.lastIndexOf('window._lmCore_core_init')), pipeCtx);
    pipeCtx.thelegendmodproject();
    assert.equal(pipeCtx._lmStaticInitPending, false, 'AL1: finally settles _lmStaticInitPending on essential failure');
    assert.equal(pipeCtx.LM.boot.initState, 'failed', 'AK3/AL1: essential drawRender marker failure sets boot.initState=failed');
    assert(/drawRender\.init/.test(pipeCtx.LM.boot.initError || ''), 'diagnostic names failed essential step');
    assert(!pipeLogs.includes('after'), 'AL1: essential failure short-circuits later pipeline steps');
    assert.equal(domBuilds.length, 0, 'AK4: settled failed engine never runs initializeLM');
    pipeCtx.runImmediateStartup = pipeCtx.LM.boot.runImmediateStartup;
    pipeCtx.loadericon = () => { pipeLogs.push('immed'); };
    pipeCtx.runImmediateStartup();
    assert(!pipeLogs.includes('immed'), 'AL3: runImmediateStartup aborts when engineFailed()');

    /* 4) AM2/AO3: application.init one-shot guard, atomic timer rollback, uploader/sound isolation */
    const chatUploadSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-chat-upload.js'), 'utf8').replace(/\r\n/g, '\n');
    let nextAppTid = 10;
    const clearedAppTids = [];
    const appCtx = {
        window: null, console: { warn() { } }, document: { hidden: false }, ogario: {}, defaultmapsettings: {}, Settings: { setTheme() { } },
        $: () => ({ show() { } }),
        setInterval(fn, ms) {
            if (ms === 1000) throw new Error('timer 3 boom');
            return nextAppTid++;
        },
        clearInterval(id) { clearedAppTids.push(id); }
    };
    appCtx.window = appCtx;
    const initSliceStart = chatUploadSrc.indexOf('        preloadChatSounds() {');
    const preEnd = chatUploadSrc.indexOf('        _lmOptSoundUrls:', initSliceStart);
    const initFnAt = chatUploadSrc.indexOf('        init() {', preEnd);
    const initFnEnd = chatUploadSrc.indexOf('\n    });\n    Object.defineProperty(application', initFnAt);
    const appObj = vm.runInNewContext('({' + chatUploadSrc.slice(initSliceStart, preEnd) + '\n' + chatUploadSrc.slice(initFnAt, initFnEnd) +
        ', updateInterval: 1000, setupSkinUploadInterface() { throw new Error("up"); }, setMessageSound() { throw new Error("m"); }, setCommandSound() { this.cs = 1; }, setvirusSound() {}, _lmLoadOptSounds() {}, setChatSoundsBtn() { throw new Error("btn"); }' +
        ', loadSettings() {}, loadProfiles() {}, setLang() {}, setMenu() {}, setUI() {}, setShowQuickMenu() {}, syncQuickPanels() {}, setShowSkinsPanel() {}, setProfile() {}, setMainButtons() {}, setStreamMode() {}, setHideSkinUrl() {}, setMiniMap() {}, setAutoResp() {}, setDisableChat() {}, setShowChatBox() {}, setTop5() {}, setTargetingHUD() {}, displayTime() {}, setCenteredLb() {}, setVanillaSkins() {}, setTweenMaxEffect() {}, displayStats() {}, setBlockPopups() {}, setFBIDs() {}, updateTeamPlayers() {} })', appCtx);
    assert.throws(() => appObj.init(), /timer 3 boom/);
    assert.equal(appObj._lmAppInitState, 'failed');
    assert.equal(appObj.cs, 1, 'AO3: preloadChatSounds continues after setMessageSound error');
    assert.equal(!appObj._lmIntervalsSet, true, 'AM2: _lmIntervalsSet remains unset after timer failure');
    assert.equal(clearedAppTids.join(','), '10,11', 'AM2: partial interval allocation cleaned up');
    assert.throws(() => appObj.init(), /already failed/);

    /* 5) AM4 + AP + AQ + AR5: hotkeysSetup.init load/menu split, server-search explicit empty token, auto-join & init cancel */
    const hkSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/hotkeys-setup.js'), 'utf8').replace(/\r\n/g, '\n');
    const hkInitAt = hkSrc.indexOf('        init() {'), hkInitEnd = hkSrc.indexOf('\n    });\n    window._lmCore_hotkeys_setup', hkInitAt);
    const hkObj = vm.runInNewContext('({' + hkSrc.slice(hkInitAt, hkInitEnd) + ', loadHotkeys() { this.loads = (this.loads || 0) + 1; }, setHotkeysMenu() { this.menus = (this.menus || 0) + 1; throw new Error("menu err"); } })');
    assert.throws(() => hkObj.init(), /menu err/);
    assert.equal(hkObj._lmHotkeysInitState, 'loaded');
    hkObj.init();
    assert.equal(hkObj.loads, 1);
    assert.equal(hkObj.menus, 1, 'AM4: hotkeysSetup.init skips replay once loaded');

    const srvHandlers = {};
    let curDomTok = 'USER_TYPING';
    const histWrites = [];
    const srvClients = [];
    const srvCtx = {
        window: null, console: { warn() { } },
        document: { documentElement: {}, URL: 'https://www.legendmod.ml/play.html' },
        history: { replaceState: (_a, _b, u) => histWrites.push(u), pushState: (_a, _b, u) => histWrites.push(u) },
        location: { pathname: '/', href: 'https://legendmod.ml/' },
        LM: {},
        toastr: { info: () => ({ css() { } }) }, _lmxE: (k) => k, xE: (k) => k,
        _lmOnLegendWebsite: () => false,
        setTimeout: () => 1, clearTimeout() { },
        $: (sel) => ({
            val: (v) => v === undefined ? (sel === '#server-token' ? curDomTok : (sel === '#gamemode' ? ':ffa' : (sel === '#region' ? 'EU-London' : ''))) : undefined,
            on(ev, fn) { srvHandlers[ev] = fn; },
            off(ev) { delete srvHandlers[ev]; },
            option() { }
        }),
        getSNEZServers: (m, t) => {
            const cl = { connect() { }, disconnect() { this.disc = true; }, onDataReady: null };
            srvClients.push(cl);
            return cl;
        }
    };
    srvCtx.window = srvCtx;
    Object.assign(srvCtx, { getParameterByName: () => null, deleteGamemode() { }, legendmod: { _connectSeq: 1, integrity: true } });
    vm.runInNewContext(fs.readFileSync(path.join(root, 'LMexpress/modules/server/server-search.js'), 'utf8'), srvCtx);
    curDomTok = '';
    const waitTokens = [];
    const cancelManualWait = srvCtx.LM.server.whenServerTokenReady((tok) => waitTokens.push(tok));
    curDomTok = 'TYPED_TEXT';
    const readyEv = Object.keys(srvHandlers).find((k) => k.startsWith('lm:serverTokenReady'));
    assert(readyEv, 'AP: token waiter subscribed');
    srvHandlers[readyEv]({}, ''); /* explicit empty emitted token must NOT consume wait with typed DOM text */
    assert.equal(waitTokens.length, 0, 'AP: explicit empty token preserves wait instead of reading typed DOM');
    curDomTok = '';
    srvCtx.LM.server.urlIpWhenOpened();
    assert.equal(Object.keys(srvHandlers).filter((k) => k.startsWith('lm:serverTokenReady')).length, 2, 'AP: opening wait subscribed independently');
    srvCtx.LM.server.cancelAddressWaits();
    assert.equal(Object.keys(srvHandlers).filter((k) => k.startsWith('lm:serverTokenReady')).length, 1, 'AP: cancelAddressWaits unsubscribes opening wait without touching unrelated subscribers');
    cancelManualWait();
    assert(!Object.keys(srvHandlers).some((k) => k.startsWith('lm:serverTokenReady')), 'AP: manual wait cancel leaves zero listeners');

    vm.runInNewContext(fs.readFileSync(path.join(root, 'LMexpress/modules/server/auto-join.js'), 'utf8'), srvCtx);
    curDomTok = 'wss://host.test:8080';
    srvCtx.LM.server.joinSERVERfindinfo();
    curDomTok = 'host.test:8080'; /* codec canonicalization must NOT abort valid lookup (AR5) */
    srvCtx._lmSelectHasValue = () => true;
    srvCtx.$ = (sel) => ({ val: () => sel === '#server-token' ? curDomTok : (sel === '#nick' ? '' : (sel === '#region' ? 'US-Atlanta' : ':ffa')), length: 0 });
    srvClients[0].onDataReady(1, [{ nickname: 'other', region: 'EU-London', mode: ':ffa' }]);
    assert(histWrites.some((u) => /r=EU-London&m=:ffa/.test(u)), 'AR5: canonicalized token retains valid SNEZ info write');

    console.log('ok boot: core readiness inventory, degraded skinresolver, master/engine coordination, and AI-AR invariants');
}
/* #80 AU3/AU4/AV1/AV4/AW2/AW3: overlapping core batch ownership, feature-loader idempotence,
 * LMexpress batch/export checks, PracticeSim readiness gate, and immediate/wait resource cleanup. */
async function verifyBootHardening() {
    const vm = require('node:vm');
    const ast = require('./lib/source-ast.js');
    const ts = ast.loadCompiler();
    const { compileClassic } = require('../tools/build-typescript.js');

    const engSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.js'), 'utf8').replace(/\r\n/g, '\n');
    const flSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8').replace(/\r\n/g, '\n');
    const lmxSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8').replace(/\r\n/g, '\n');
    const loaderDts = fs.readFileSync(path.join(root, 'developers/types/loader.d.ts'), 'utf8').replace(/\r\n/g, '\n');
    const initSrc = compileClassic(ts, fs.readFileSync(path.join(root, 'LMexpress/modules/boot/init.ts'), 'utf8'), 'LMexpress/modules/boot/init.ts').replace(/\r\n/g, '\n');

    /* AU3: loader.d.ts type + ogario.v4.js L.coreBatchPending batch ownership and error isolation */
    assert(/coreBatchPending\?:\s*boolean/.test(loaderDts), 'AU3: loader.d.ts declares coreBatchPending');
    const coreFlags = [...engSrc.matchAll(/\['(_lmCore_[a-z0-9_]+)', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g)].map((m) => [m[1], m[2]]);
    assert.equal(coreFlags.length, 56, 'AU3: parsed 56 core flags');

    function makeTagFactory(tags, throwOnSrc) {
        return function makeTag() {
            const listeners = {};
            return {
                _src: '', charset: '', async: false,
                get src() { return this._src; },
                set src(v) { this._src = v; },
                addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
                removeEventListener(t, fn) { if (listeners[t]) listeners[t] = listeners[t].filter((f) => f !== fn); },
                fire(t) { (listeners[t] || []).slice().forEach((f) => f({ type: t })); },
                listenerCount(t) { return (listeners[t] || []).length; },
                remove() { const i = tags.indexOf(this); if (i >= 0) tags.splice(i, 1); },
                _throwOnSrc: throwOnSrc
            };
        };
    }

    {
        const tags = [], warns = [], errors = [];
        const ctx = {
            URL, location: { href: 'https://www.legendmod.ml/play.html' },
            console: { warn(...a) { warns.push(a.join(' ')); }, error(...a) { errors.push(a.join(' ')); } },
            document: {
                currentScript: null, scripts: [],
                head: { appendChild(el) { tags.push(el); } },
                createElement: makeTagFactory(tags)
            }
        };
        ctx.window = ctx;
        vm.runInNewContext(engSrc, ctx);
        assert.equal(tags.length, 57, 'AU3: first call schedules skinresolver + 56 core tags');
        assert.equal(ctx._lmLoader.coreBatchPending, true, 'AU3: coreBatchPending claimed while batch pending');
        vm.runInNewContext(engSrc, ctx);
        assert.equal(tags.length, 57, 'AU3: overlapping core invocation schedules 0 duplicate tags');
        assert.equal(ctx._lmLoader.coreBatchPending, true);

        const coreTags = tags.filter((t) => /\/core\//.test(t.src));
        assert.equal(coreTags.length, 56);
        for (let i = 0; i < 55; i++) {
            ctx[coreFlags[i][0]] = true;
            coreTags[i].fire('load');
        }
        coreTags[0].fire('load'); /* duplicate settlement on already-settled tag must not decrement remaining again */
        assert.equal(ctx._lmLoader.coreBatchPending, true, 'AU3: batch stays pending until final tag settles');
        ctx[coreFlags[55][0]] = true;
        coreTags[55].fire('load');
        assert.equal(ctx._lmLoader.coreBatchPending, false, 'AU3: coreBatchPending clears after all 56 tags settle');
        assert.equal(coreTags.every((t) => t.listenerCount('load') === 0 && t.listenerCount('error') === 0), true, 'AU3: all core listeners detached');

        /* Mid-batch append failure marks requiredFailed, releases coreBatchPending, and blocks replay */
        const throwTags = [], throwErrors = [];
        const throwCtx = {
            URL, location: { href: 'https://www.legendmod.ml/play.html' },
            console: { warn() { }, error(...a) { throwErrors.push(a.join(' ')); } },
            document: {
                currentScript: null, scripts: [],
                head: {
                    appendChild(el) {
                        if (throwTags.length >= 3) throw new Error('append boom');
                        throwTags.push(el);
                    }
                },
                createElement: makeTagFactory(throwTags)
            }
        };
        throwCtx.window = throwCtx;
        vm.runInNewContext(engSrc, throwCtx);
        assert.equal(throwCtx._lmEngineBootReady, false);
        assert.equal(throwCtx.LM.boot.requiredFailed, 'engine/ogario.v4.js');
        assert.equal(throwCtx.LM.boot.initState, 'failed');
        assert.equal(throwCtx._lmLoader.coreBatchPending, false);
        assert(throwErrors.length >= 1);
        vm.runInNewContext(engSrc, throwCtx);
        assert.equal(throwTags.length, 3, 'AU3: failed mid-batch never replays');

        /* Optional skinresolver append failure warns and continues with core batch */
        const optTags = [], optWarns = [];
        const optCtx = {
            URL, location: { href: 'https://www.legendmod.ml/play.html' },
            console: { warn(...a) { optWarns.push(a.join(' ')); }, error() { } },
            document: {
                currentScript: null, scripts: [],
                head: {
                    appendChild(el) {
                        if (/skinresolver\.js/.test(el.src)) throw new Error('skinresolver blocked');
                        optTags.push(el);
                    }
                },
                createElement: makeTagFactory(optTags)
            }
        };
        optCtx.window = optCtx;
        vm.runInNewContext(engSrc, optCtx);
        assert.equal(optWarns.length, 1);
        assert.equal(optTags.length, 56, 'AU3: skinresolver scheduling throw still schedules 56 core modules');
        assert.equal(optCtx.LM && optCtx.LM.boot && optCtx.LM.boot.requiredFailed, undefined);
    }

    /* AV1: LMexpress.js pre-add requiredFailed check, L.add try/catch, and mandatory export validation */
    {
        const preTags = [];
        const preCtx = {
            URL, location: { href: 'https://www.legendmod.ml/play.html' },
            LM: { boot: { requiredFailed: 'earlier.js', initState: 'failed' } },
            document: {
                currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=1' },
                scripts: [], head: { appendChild(el) { preTags.push(el); } },
                createElement: makeTagFactory(preTags)
            }
        };
        preCtx.window = preCtx;
        vm.runInNewContext(lmxSrc, preCtx);
        assert.equal(preTags.length, 0, 'AV1: pre-existing requiredFailed blocks LMexpress.js batch');

        const errTags = [], errLogs = [];
        const errCtx = {
            URL, location: { href: 'https://www.legendmod.ml/play.html' },
            console: { error(...a) { errLogs.push(a.join(' ')); } },
            document: {
                currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=1' },
                scripts: [],
                head: { appendChild(el) { if (errTags.length >= 2) throw new Error('app append boom'); errTags.push(el); } },
                createElement: makeTagFactory(errTags)
            }
        };
        errCtx.window = errCtx;
        vm.runInNewContext(lmxSrc, errCtx);
        assert.equal(errCtx.LM.boot.requiredFailed, 'LMexpress.js');
        assert.equal(errCtx.LM.boot.initState, 'failed');
        assert.equal(errCtx.init._lmStubFailed, true);
        assert(errLogs.length >= 1);
        vm.runInNewContext(lmxSrc, errCtx);
        assert.equal(errTags.length, 2, 'AV1: failed application batch scheduling never replays');

        const runExportCheck = (setupFn) => {
            const tags = {};
            const ctx = {
                URL, location: { href: 'https://www.legendmod.ml/play.html' },
                document: {
                    currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js?v=1' },
                    scripts: [],
                    head: { appendChild(el) { tags[el.src] = el; } },
                    createElement: makeTagFactory([])
                }
            };
            ctx.window = ctx;
            vm.runInNewContext(lmxSrc, ctx);
            setupFn(ctx, tags);
            return ctx;
        };

        const missDom = runExportCheck((ctx, tags) => {
            tags['https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js?v=1'].fire('load');
        });
        assert.equal(missDom.LM.boot.requiredFailed, 'boot/dom-setup.js', 'AV1: missing boot.buildDom on load fails');

        const missBind = runExportCheck((ctx, tags) => {
            ctx.LM = { boot: { buildDom() {} } };
            tags['https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js?v=1'].fire('load');
            tags['https://www.legendmod.ml/LMexpress/modules/boot/event-bindings.js?v=1'].fire('load');
        });
        assert.equal(missBind.LM.boot.requiredFailed, 'boot/event-bindings.js', 'AV1: missing boot.bindEvents on load fails');

        const badInitIdentity = runExportCheck((ctx, tags) => {
            const realInit = () => {};
            ctx.LM = { boot: { buildDom() {}, bindEvents() {}, init: realInit, runImmediateStartup() {} } };
            ctx.init = () => {}; /* mismatch with boot.init */
            tags['https://www.legendmod.ml/LMexpress/modules/boot/init.js?v=1'].fire('load');
        });
        assert.equal(badInitIdentity.LM.boot.requiredFailed, 'boot/init.js', 'AV1: mismatched window.init vs boot.init fails');

        const missRunImmed = runExportCheck((ctx, tags) => {
            const realInit = () => {};
            ctx.LM = { boot: { buildDom() {}, bindEvents() {}, init: realInit } };
            ctx.init = realInit;
            tags['https://www.legendmod.ml/LMexpress/modules/boot/init.js?v=1'].fire('load');
        });
        assert.equal(missRunImmed.LM.boot.requiredFailed, 'boot/init.js', 'AV1: missing boot.runImmediateStartup fails');

        const allValid = runExportCheck((ctx, tags) => {
            const realInit = () => {};
            ctx.LM = { boot: { buildDom() {}, bindEvents() {}, init: realInit, runImmediateStartup() {} } };
            ctx.init = realInit;
            tags['https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js?v=1'].fire('load');
            tags['https://www.legendmod.ml/LMexpress/modules/boot/event-bindings.js?v=1'].fire('load');
            tags['https://www.legendmod.ml/LMexpress/modules/boot/init.js?v=1'].fire('load');
        });
        assert.equal(allValid.LM.boot.requiredFailed, undefined, 'AV1: valid mandatory exports pass load check');
    }

    /* AW2 & AW3: init.ts waitPagehide cleanup + runImmediateStartup optional isolation & fatal boundaries */
    {
        function makeInitEnv(opts) {
            opts = opts || {};
            const winListeners = {}, docListeners = {}, observers = [], timers = [], warns = [], errors = [], cancels = [], modeChanges = [], initCalls = [];
            let msgBox = !!opts.msgBox;
            let regionVal = '';
            const jqEls = {
                '#region': {
                    val(v) { if (v !== undefined) { regionVal = v; return this; } return regionVal; },
                    change() { if (opts.throwRegion) throw new Error('region boom'); return this; },
                    hide() { if (opts.throwHideRegion) throw new Error('hide region boom'); return this; }
                },
                '.btn.btn-warning.btn-spectate.btn-needs-server': {
                    children() {
                        if (opts.throwSpecIcon) throw new Error('spec icon boom');
                        return [{ className: '' }];
                    }
                },
                '#gamemode': {
                    change(fn) {
                        if (opts.throwGameMode) throw new Error('gamemode boom');
                        if (fn) modeChanges.push(fn);
                        return this;
                    }
                },
                '.btn.btn-play-guest.btn-success.btn-needs-server': {
                    text() { if (opts.throwWebsiteMenu) throw new Error('menu boom'); return this; }
                },
                '#ogario-party': { hide() { return this; } },
                '.quick.quick-bots.ogicon-trophy': { hide() { return this; } },
                '#hotkeys-cfg': { children() { return { show() { } }; } }
            };
            const root = { id: 'root' };
            const ctx = {
                console: { warn(...a) { warns.push(a.join(' ')); }, error(...a) { errors.push(a.join(' ')); }, log() { } },
                localStorage: { getItem: () => null, setItem() { } },
                setTimeout(fn, ms) {
                    if (opts.throwTimer) throw new Error('timer boom');
                    const t = { fn, ms, cleared: false };
                    timers.push(t);
                    return t;
                },
                clearTimeout(t) { if (t) { t.fn = null; t.cleared = true; } },
                MutationObserver: function (cb) {
                    const obs = {
                        cb, disconnected: false,
                        observe() { if (opts.throwObserve) throw new Error('observe boom'); },
                        disconnect() { this.disconnected = true; }
                    };
                    observers.push(obs);
                    return obs;
                },
                $: (sel) => jqEls[sel] || { val: () => '', change() { return this; }, hide() { return this; }, text() { return this; }, blur() { }, click() { }, css() { }, tooltip() { }, children: () => ({ show() { } }) },
                _lmxT: (k) => k,
                legendmod: { gameMode: '' },
                document: {
                    documentElement: root,
                    getElementById: (id) => (id === 'message-box' && msgBox ? {} : null),
                    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
                    removeEventListener(t, fn) { if (docListeners[t]) docListeners[t] = docListeners[t].filter((f) => f !== fn); }
                },
                LM: {
                    boot: {
                        buildDom(v) { initCalls.push('buildDom:' + v); },
                        bindEvents() { initCalls.push('bindEvents'); },
                        snapshotThemeInputs: opts.throwSnapshot ? () => { throw new Error('snapshot boom'); } : () => { initCalls.push('snapshot'); }
                    },
                    server: {
                        cancelAddressWaits() { cancels.push('addr'); },
                        cancelLaunchWork() { cancels.push('launch'); }
                    }
                },
                _lmOnLegendWebsite: opts.throwSitePred ? () => { throw new Error('site pred boom'); } : () => !!opts.website,
                loadericon: opts.throwIcon ? () => { throw new Error('icon boom'); } : () => { initCalls.push('loadericon'); },
                findUserLang: opts.throwLang ? () => { throw new Error('lang boom'); } : () => { ctx.userLanguage = 'fr'; initCalls.push('findUserLang'); },
                startTranslating: opts.throwTranslate ? () => { throw new Error('tr boom'); } : () => { initCalls.push('startTranslating'); },
                loadersettings: opts.throwSettings ? () => { throw new Error('settings boom'); } : () => {
                    initCalls.push('loadersettings');
                    if (opts.failDuringSettings) { ctx.LM.boot.requiredFailed = 'late.js'; ctx.LM.boot.initState = 'failed'; }
                },
                urlIpWhenOpened: opts.throwUrlIp ? () => { throw new Error('urlIp boom'); } : () => { initCalls.push('urlIpWhenOpened'); }
            };
            ctx.window = ctx;
            if (!opts.noAddListener) {
                ctx.addEventListener = (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); };
            }
            if (!opts.noRemoveListener) {
                ctx.removeEventListener = (t, fn) => { if (winListeners[t]) winListeners[t] = winListeners[t].filter((f) => f !== fn); };
            }
            vm.createContext(ctx);
            vm.runInContext(initSrc, ctx);
            return {
                ctx, winListeners, docListeners, observers, timers, warns, errors, cancels, modeChanges, initCalls,
                setMsgBox(v) { msgBox = v; },
                firePagehide() { (winListeners.pagehide || []).slice().forEach((fn) => { winListeners.pagehide = (winListeners.pagehide || []).filter((f) => f !== fn); fn(); }); }
            };
        }

        /* AW2: pagehide cleaned on successful wait completion, timeout/error, pagehide, and skipped without removeEventListener */
        const awOk = makeInitEnv({ msgBox: false });
        awOk.ctx.init('1.9');
        assert.equal(awOk.ctx.LM.boot.initState, 'waiting');
        assert.equal((awOk.winListeners.pagehide || []).length, 1, 'AW2: pagehide attached while waiting');
        awOk.setMsgBox(true);
        awOk.observers[0].cb();
        assert.equal(awOk.ctx.LM.boot.initState, 'ready');
        assert.equal((awOk.winListeners.pagehide || []).length, 0, 'AW2: stopInitWait removes pagehide listener on ready');
        assert.equal((awOk.docListeners['lm-engine-startup-settled'] || []).length, 0);
        assert.equal(awOk.observers[0].disconnected, true);
        assert.equal(awOk.timers[0].cleared, true);

        const awObsErr = makeInitEnv({ msgBox: false, throwObserve: true });
        awObsErr.ctx.init('1.9');
        assert.equal(awObsErr.ctx.LM.boot.initState, 'failed');
        assert(/observe boom/.test(awObsErr.ctx.LM.boot.initError));
        assert.equal((awObsErr.winListeners.pagehide || []).length, 0, 'AW2: failed wait acquisition leaks 0 listeners');
        assert.equal((awObsErr.docListeners['lm-engine-startup-settled'] || []).length, 0);

        const awNoRemove = makeInitEnv({ msgBox: false, noRemoveListener: true });
        awNoRemove.ctx.init('1.9');
        assert.equal((awNoRemove.winListeners.pagehide || []).length, 0, 'AW2: skips pagehide without removeEventListener');

        const awHide = makeInitEnv({ msgBox: false });
        awHide.ctx.init('1.9');
        awHide.firePagehide();
        assert.equal((awHide.winListeners.pagehide || []).length, 0);
        assert.equal(awHide.observers[0].disconnected, true);
        assert.equal(awHide.timers[0].cleared, true);
        assert.deepEqual(awHide.cancels, ['addr', 'launch'], 'AW2: pagehide cancels wait and server startup work');

        /* AW3: optional immediate startup exceptions isolated; functional failures remain fatal */
        const awOpt = makeInitEnv({
            msgBox: true, website: true,
            throwIcon: true, throwLang: true, throwTranslate: true,
            throwHideRegion: true, throwSpecIcon: true, throwWebsiteMenu: true,
            throwSettings: true, throwUrlIp: true
        });
        awOpt.ctx.userLanguage = 'fr';
        awOpt.ctx.LM.boot.runImmediateStartup();
        assert.equal(awOpt.ctx.LM.boot.initState, 'ready', 'AW3: optional failures do not fail main boot');
        assert.equal(awOpt.warns.length, 8, 'AW3: all 8 optional failures warned once each');
        assert.equal(awOpt.modeChanges.length, 1, 'AW3: #gamemode binding still registered');
        awOpt.ctx.legendmod.gameMode = ':ffa';
        awOpt.modeChanges[0]();
        assert.equal(awOpt.ctx.legendmod.gameMode, ':party');

        const awPending = makeInitEnv({ msgBox: true, website: false, throwIcon: true, throwSettings: true, throwUrlIp: true });
        awPending.ctx._lmPendingInitArgs = ['1.9', 'userscript'];
        awPending.ctx.LM.boot.runImmediateStartup();
        assert.equal(awPending.ctx.LM.boot.initState, 'ready', 'AW3: non-website optional errors still drain _lmPendingInitArgs');
        assert.equal(awPending.ctx._lmPendingInitArgs, null);

        for (const [label, flag] of [
            ['snapshotThemeInputs', 'throwSnapshot'],
            ['_lmOnLegendWebsite', 'throwSitePred'],
            ['#region change', 'throwRegion'],
            ['#gamemode change', 'throwGameMode']
        ]) {
            const awFatal = makeInitEnv({ msgBox: false, website: true, [flag]: true });
            awFatal.ctx.LM.boot.runImmediateStartup();
            assert.equal(awFatal.ctx.LM.boot.initState, 'failed', 'AW3: ' + label + ' error is fatal');
            assert.equal((awFatal.winListeners.pagehide || []).length, 0, 'AW3: ' + label + ' failure cleans wait listeners');
            assert(awFatal.cancels.length >= 2, 'AW3: ' + label + ' failure cancels server startup work');
        }

        const awLateFail = makeInitEnv({ msgBox: false, website: true, failDuringSettings: true });
        awLateFail.ctx.LM.boot.runImmediateStartup();
        assert.equal(awLateFail.ctx.LM.boot.initState, 'failed');
        assert.equal((awLateFail.winListeners.pagehide || []).length, 0, 'AW3: finally cleans wait when late requiredFailed occurs');
        assert.equal(awLateFail.observers[0].disconnected, true);
        assert.equal(awLateFail.timers[0].cleared, true);
    }

    /* AU4 + AV4: feature-loaders idempotence guard, guard ordering, and PracticeSim readiness gate */
    const tick = () => new Promise((r) => setTimeout(r, 0));

    function makeFeatureCtx(opts) {
        opts = opts || {};
        const tags = [], observers = [], removedKeys = [], toasts = [], ran = [];
        let qsaCalls = 0;
        const ctx = {
            URL, Promise, Error, Object,
            location: { href: 'https://www.legendmod.ml/play.html' },
            localStorage: { removeItem(k) { removedKeys.push(k); } },
            lmT: (k) => k,
            toastr: { error(m) { toasts.push(m); } },
            document: {
                currentScript: null, scripts: [],
                documentElement: { querySelectorAll() { return []; } },
                head: { appendChild(el) { tags.push(el); } },
                createElement: makeTagFactory(tags),
                querySelectorAll() { qsaCalls++; return []; }
            },
            MutationObserver: function (cb) {
                const obs = { cb, observe() { }, disconnect() { } };
                observers.push(obs);
                return obs;
            }
        };
        ctx.window = ctx;
        for (const [flag] of coreFlags.slice(0, -1)) ctx[flag] = true;
        if (opts.missingCoreFlag) ctx[opts.missingCoreFlag] = false;
        return { ctx, tags, observers, removedKeys, toasts, ran, getQsa: () => qsaCalls };
    }

    const au4 = makeFeatureCtx();
    vm.runInNewContext(flSrc, au4.ctx);
    assert.equal(au4.observers.length, 1, 'AU4: first run registers one observer');
    assert.equal(au4.getQsa(), 1);
    assert.equal(au4.removedKeys.length, 11);
    assert.equal(au4.ctx._lmCore_feature_loaders, true);
    assert.equal(au4.ctx._lmEngineBootReady, true);

    const origReplay = au4.ctx.lmReplayStudio;
    const origDisc = au4.ctx.LMDiscovery;
    const origTw = au4.ctx.LMThemeWorkshop;
    au4.ctx.lmReplayStudio('open');

    vm.runInNewContext(flSrc, au4.ctx);
    assert.equal(au4.observers.length, 1, 'AU4: repeat execution does not duplicate MutationObserver');
    assert.equal(au4.getQsa(), 1, 'AU4: repeat execution does not rerun link rewrite pass');
    assert.equal(au4.removedKeys.length, 11, 'AU4: repeat execution does not repeat storage cleanup');
    assert.equal(au4.ctx.lmReplayStudio, origReplay, 'AU4: repeat execution preserves lazy wrapper identity');
    assert.equal(au4.ctx.LMDiscovery, origDisc);
    assert.equal(au4.ctx.LMThemeWorkshop, origTw);

    au4.ctx.lmReplayStudio('view', 'dash');
    au4.ctx.LMReplayStudio = { run(a, b) { au4.ran.push(a + ':' + b); } };
    au4.tags.find((t) => /replaystudio\.js/.test(t.src)).onload();
    await tick();
    assert.deepEqual(au4.ran, ['open:undefined', 'view:dash'], 'AU4: pending lazy queue survives repeated feature-loader');

    /* AU4 guard order: missing requiredCore / requiredFailed still fails after healthy first run */
    au4.ctx._lmCore_map_settings = false;
    vm.runInNewContext(flSrc, au4.ctx);
    assert.equal(au4.ctx._lmEngineBootReady, false);
    assert.equal(au4.ctx.LM.boot.requiredFailed, 'core/settings/map-settings.js', 'AU4: requiredCore check runs before idempotence guard');
    assert.equal(au4.observers.length, 1);

    /* AV4: missing LMPracticeSim (or .step) blocks practice.js scheduling and surfaces error toast */
    for (const simVal of [undefined, { createWorld() {} }]) {
        const av4Bad = makeFeatureCtx();
        vm.runInNewContext(flSrc, av4Bad.ctx);
        av4Bad.ctx.lmPractice('open');
        const simTag = av4Bad.tags.find((t) => /practice-sim\.js/.test(t.src));
        assert(simTag, 'AV4: practice-sim.js requested');
        if (simVal) av4Bad.ctx.LMPracticeSim = simVal;
        simTag.onload();
        await tick();
        assert.equal(av4Bad.tags.some((t) => /\/practice\.js/.test(t.src)), false, 'AV4: missing LMPracticeSim.createWorld/.step prevents practice.js load');
        assert.deepEqual(av4Bad.toasts, ['game2.practiceFailed']);
        av4Bad.ctx.lmPractice('open');
        await tick();
        assert.equal(av4Bad.tags.some((t) => /\/practice\.js/.test(t.src)), false);
        assert.deepEqual(av4Bad.toasts, ['game2.practiceFailed', 'game2.practiceFailed']);
    }

    const av4Ok = makeFeatureCtx();
    vm.runInNewContext(flSrc, av4Ok.ctx);
    av4Ok.ctx.lmPractice('open');
    av4Ok.ctx.LMPracticeSim = { createWorld() {}, step() {} };
    av4Ok.tags.find((t) => /practice-sim\.js/.test(t.src)).onload();
    await tick();
    const prTag = av4Ok.tags.find((t) => /\/practice\.js/.test(t.src));
    assert(prTag, 'AV4: valid LMPracticeSim allows practice.js load');
    av4Ok.ctx.LMPractice = { run(a) { av4Ok.ran.push(a); } };
    prTag.onload();
    await tick();
    assert.deepEqual(av4Ok.ran, ['open']);
    assert.equal(av4Ok.toasts.length, 0);

    /* #81 c14: core-init terminalFailure() + init.ts engineFailed() block startup on _lmBootStatus required/stalled failures while allowing optional failures */
    const ciBootSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/core-init.js'), 'utf8').replace(/\r\n/g, '\n');
    const ciFnBlock = ciBootSrc.slice(ciBootSrc.indexOf('window.thelegendmodproject = function'), ciBootSrc.lastIndexOf('window._lmCore_core_init'));
    for (const [label, bs, shouldStart] of [
        ['executionFailed=1 during loading', { stage: 'loading', failed: 0, executionFailed: 1, optionalFailed: 0 }, false],
        ['failed=1 during loading', { stage: 'loading', failed: 1, executionFailed: 0, optionalFailed: 0 }, false],
        ['stage=stalled', { stage: 'stalled', failed: 0, executionFailed: 0, optionalFailed: 0 }, false],
        ['optionalFailed=1 during loading', { stage: 'loading', failed: 0, executionFailed: 0, optionalFailed: 1 }, true]
    ]) {
        const calls = [];
        const bCtx = {
            window: null, console: { error() {}, warn() {} },
            Event: function Event(t) { this.type = t; },
            document: { dispatchEvent(ev) { calls.push('ev:' + ev.type); } },
            LM: { boot: { initState: 'waiting' }, init() { calls.push('LM'); this._lmCursorInitState = 'bound'; } },
            Settings: { init() { calls.push('Settings'); } },
            application: { init() { calls.push('app.init'); }, getDefaultSettings() {}, connect() { calls.push('app.connect'); } },
            hotkeysSetup: { init() {}, _lmHotkeysInitState: 'loaded' },
            drawRender: { init() { calls.push('drawRender'); this._lmRenderInitState = 'scheduled'; } },
            ogarhusettings() {}, setInterval() { return 1; }, clearInterval() {}
        };
        bCtx.window = bCtx;
        bCtx.legendmod = bCtx.LM;
        bCtx._lmEngineBootReady = true;
        bCtx._lmStaticInitPending = true;
        bCtx._lmBootStatus = bs;
        bCtx._lmInitInputHandlers = () => { bCtx._lmInputHandlersBound = true; };
        vm.runInNewContext(ciFnBlock, bCtx);
        bCtx.thelegendmodproject();
        if (shouldStart) {
            assert(calls.includes('app.connect') && calls.includes('drawRender'), 'c14 ' + label + ' allows startup');
        } else {
            assert(!calls.includes('app.connect') && !calls.includes('drawRender'), 'c14 ' + label + ' blocks startup');
            assert.equal(bCtx._lmStaticInitPending, false, 'c14 ' + label + ' settles static pending');
            assert.equal(bCtx.LM.boot.initState, 'failed', 'c14 ' + label + ' marks LM.boot.initState failed');
        }
    }

    console.log('ok boot hardening: AU3 coreBatchPending, AU4 feature idempotence, AV1 batch/export checks, AV4 PracticeSim gate, AW wait/startup isolation');
}
if (require.main === module) {
    verifyUpdateNotice();
    verifyBootBarrier();
    verifyStartupCoordination();
    verifyPhoneLoader().then(verifyLoaders).then(verifyLazy).then(verifyBootHardening).catch((e) => { console.error(e); process.exitCode = 1; });
    for (const name of ['play.html','LMexpress/LMexpress.html']) verify(fs.readFileSync(path.join(root,name),'utf8'),name);
}
module.exports = verify;
