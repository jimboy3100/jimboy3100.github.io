/* Lightweight public URL regression tests; no Chrome or network required. */
'use strict';
import assert = require('node:assert/strict');

interface ClassifiedUrl {
    kind: string;
    ref: string;
    path: string;
}
interface ExtractResult {
    refs: Array<{ status: string; target: string }>;
    patterns: Array<{ prefix: string; suffix?: string }>;
}
interface ReferencesMod {
    classifyUrl(host: string, pathname: string, cfg: unknown): ClassifiedUrl | null;
    extract(file: string, content: string, opts: { cfg: unknown; inv: unknown; external: boolean }): ExtractResult;
}
const R = require('../audit/references') as ReferencesMod;
const cfg = { own: new Set(['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io']), mirror: new Set(['jimboy3000.github.io']), ownRepo: 'jimboy3100/jimboy3100.github.io' };
const targetPath = 'LMexpress/mobileApp/ExpandingLand-v2.apk';
const root = '/jimboy3100/jimboy3100.github.io/';
const inv = { exist: new Set([targetPath, 'LMexpress/assets/icons/a.png', 'LMexpress/assets/icons/index.html']), dirs: new Set(['LMexpress', 'LMexpress/mobileApp', 'LMexpress/assets', 'LMexpress/assets/icons']), lower: new Map<string, string>() };
let n = 0;
function check(name: string, fn: () => void): void { fn(); n++; console.log('ok ' + name); }
for (const [host, p] of [
    ['github.com', root + 'raw/refs/heads/master/' + targetPath],
    ['github.com', root + 'raw/master/' + targetPath],
    ['raw.githubusercontent.com', root + 'refs/heads/master/' + targetPath],
    ['raw.githubusercontent.com', root + 'master/' + targetPath],
    ['cdn.jsdelivr.net', '/gh' + root.slice(0, -1) + '@master/' + targetPath]
]) {
    check(host + p, () => {
        const c = R.classifyUrl(host, p, cfg);
        assert.equal(c?.kind, 'raw'); assert.equal(c?.ref, 'master'); assert.equal(c?.path, '/' + targetPath);
        const found = R.extract('outside.html', '<a href="https://' + host + p + '">APK</a>', { cfg, inv, external: true });
        assert(found.refs.some(r => r.status === 'ok' && r.target === targetPath));
    });
}
check('pinned tag named master is not a mutable branch', () => {
    const p = root + 'refs/tags/master/' + targetPath;
    assert.equal(R.classifyUrl('raw.githubusercontent.com', p, cfg)?.ref, 'refs/tags/master');
    const found = R.extract('outside.html', '<a href="https://raw.githubusercontent.com' + p + '">APK</a>', { cfg, inv, external: true });
    assert(found.refs.some(r => r.status === 'unchecked'));
});
check('similar repository name on CDN is not our repository', () => assert.equal(R.classifyUrl('cdn.jsdelivr.net', '/gh' + root.slice(0, -1) + '-other@master/a.js', cfg), null));
check('API and unrelated domains are not static aliases', () => {
    assert.equal(R.classifyUrl('api.legendmod.ml', '/stats', cfg), null);
    assert.equal(R.classifyUrl('www.join.lc', '/', cfg), null);
});
check('external dynamically constructed path is retained', () => {
    const found = R.extract('outside.js', "var x = 'https://www.legendmod.ml/LMexpress/assets/icons/' + name + '.png';", { cfg, inv, external: true });
    assert(found.patterns.some(p => p.prefix === 'LMexpress/assets/icons/' && p.suffix === '.png'));
});
check('external directory variable is retained even if it has index.html', () => {
    const found = R.extract('outside.js', "var base = 'https://www.legendmod.ml/LMexpress/assets/icons/';", { cfg, inv, external: true });
    assert(found.patterns.some(p => p.prefix === 'LMexpress/assets/icons/'));
});
check('bare origin in postMessage does not protect all files by itself', () => {
    const found = R.extract('outside.js', "var origin = 'https://www.legendmod.ml';", { cfg, inv, external: true });
    assert(!found.patterns.some(p => p.prefix === ''));
});
console.log(n + ' URL checks passed');
