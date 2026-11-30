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
    const api = /\n {4}if \(!L\.load\)[\s\S]*?\n {4}\}\)\(\);\n/.exec(read('engine/core/loader/feature-loaders.js'));
    assert(api, 'feature loader API found');
    added.length = 0;
    vm.runInNewContext('var L = window._lmLoader;' + api[0], win);
    const L = win._lmLoader, p1 = L.load('x', 'x.js');
    assert.equal(L.load('x', 'x.js'), p1, 'concurrent load shares one promise'); assert.equal(added.length, 1, 'one script for two loads');
    added[0].onerror();
    return p1.then(() => assert.fail('should fail'), () => {
        assert.equal(L.isLoaded('x'), false);
        const p3 = L.retry('x'); assert.notEqual(p3, p1); assert.equal(added.length, 1, 'retry replaces the failed script');
        added[0].onload();
        return p3.then(() => {
            assert.equal(L.isLoaded('x'), true); assert.equal(L.load('x'), p3, 'loaded: same promise'); assert.equal(added.length, 1);
            console.log('ok loaders: one bootstrap in ' + files.length + ' files, feature load dedupe and retry');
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
    vm.runInNewContext(loader[1], { document: doc, window: { matchMedia: mm }, matchMedia: mm });
    const v = /\?v=[^&#"]+/.exec(core[1])[0];
    assert(added.length === 1 && added[0].src === 'https://www.legendmod.ml/LMmobile/LMmobile.js' + v, 'play.html: a phone loads LMmobile.js with the page\'s version ' + v);
    console.log('ok play.html: a phone loads LMmobile.js with the page\'s version (' + v + ')');
}
if (require.main === module) {
    verifyPhoneLoader();
    verifyLoaders().catch((e) => { console.error(e); process.exitCode = 1; });
    for (const name of ['play.html','LMexpress/LMexpress.html']) verify(fs.readFileSync(path.join(root,name),'utf8'),name);
}
module.exports = verify;
