/* Lightweight public URL regression tests; no Chrome or network required. */
'use strict';
const assert = require('node:assert/strict');
const R = require('../audit/references');
const cfg = { own: new Set(['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io']), mirror: new Set(['jimboy3000.github.io']), ownRepo: 'jimboy3100/jimboy3100.github.io' };
const path = 'LMexpress/mobileApp/ExpandingLand-v2.apk';
const root = '/jimboy3100/jimboy3100.github.io/';
const inv = { exist: new Set([path, 'LMexpress/assets/icons/a.png', 'LMexpress/assets/icons/index.html']), dirs: new Set(['LMexpress', 'LMexpress/mobileApp', 'LMexpress/assets', 'LMexpress/assets/icons']), lower: new Map() };
let n = 0;
function check(name, fn) { fn(); n++; console.log('ok ' + name); }
for (const [host, p] of [
    ['github.com', root + 'raw/refs/heads/master/' + path],
    ['github.com', root + 'raw/master/' + path],
    ['raw.githubusercontent.com', root + 'refs/heads/master/' + path],
    ['raw.githubusercontent.com', root + 'master/' + path],
    ['cdn.jsdelivr.net', '/gh' + root.slice(0,-1) + '@master/' + path]
]) {
    check(host + p, () => {
        const c = R.classifyUrl(host, p, cfg);
        assert.equal(c.kind, 'raw'); assert.equal(c.ref, 'master'); assert.equal(c.path, '/' + path);
        const found = R.extract('outside.html', '<a href="https://' + host + p + '">APK</a>', {cfg, inv, external:true});
        assert(found.refs.some(r => r.status === 'ok' && r.target === path));
    });
}
check('pinned tag named master is not a mutable branch', () => {
    const p = root + 'refs/tags/master/' + path;
    assert.equal(R.classifyUrl('raw.githubusercontent.com', p, cfg).ref, 'refs/tags/master');
    const found = R.extract('outside.html', '<a href="https://raw.githubusercontent.com' + p + '">APK</a>', {cfg, inv, external:true});
    assert(found.refs.some(r => r.status === 'unchecked'));
});
check('similar repository name on CDN is not our repository', () => assert.equal(R.classifyUrl('cdn.jsdelivr.net', '/gh' + root.slice(0,-1) + '-other@master/a.js', cfg), null));
check('API and unrelated domains are not static aliases', () => {
    assert.equal(R.classifyUrl('api.legendmod.ml', '/stats', cfg), null);
    assert.equal(R.classifyUrl('www.join.lc', '/', cfg), null);
});
check('external dynamically constructed path is retained', () => {
    const found = R.extract('outside.js', "var x = 'https://www.legendmod.ml/LMexpress/assets/icons/' + name + '.png';", {cfg, inv, external:true});
    assert(found.patterns.some(p => p.prefix === 'LMexpress/assets/icons/' && p.suffix === '.png'));
});
check('external directory variable is retained even if it has index.html', () => {
    const found = R.extract('outside.js', "var base = 'https://www.legendmod.ml/LMexpress/assets/icons/';", {cfg, inv, external:true});
    assert(found.patterns.some(p => p.prefix === 'LMexpress/assets/icons/'));
});
check('bare origin in postMessage does not protect all files by itself', () => {
    const found = R.extract('outside.js', "var origin = 'https://www.legendmod.ml';", {cfg, inv, external:true});
    assert(!found.patterns.some(p => p.prefix === ''));
});
console.log(n + ' URL checks passed');
