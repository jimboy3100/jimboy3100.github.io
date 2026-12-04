/* Lightweight public URL regression tests; no Chrome or network required. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');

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
interface HtmlExecutionMod {
    scanHtmlExecution(source: string): Array<{ kind: string; start: number; end: number; line: number; context: string }>;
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

const redirectRoot = path.resolve(__dirname, '../..');
type RedirectFixtureRoute = 'home' | 'skins' | 'clan' | 'features' | 'developers' | 'faq';
const redirectOld: Record<RedirectFixtureRoute, string> = {
    features: "var target=new URL('/',location.origin);target.search=location.search;target.searchParams.delete('nav');var parts=location.hash.slice(1).split('&').filter(function(part){return part.indexOf('lm=')===0;});target.hash=['Features'].concat(parts).join('&');location.replace(target.href);",
    developers: "var target=new URL('/',location.origin);target.search=location.search;target.searchParams.delete('nav');var parts=location.hash.slice(1).split('&').filter(function(part){return part.indexOf('lm=')===0;});target.hash=['Developers'].concat(parts).join('&');location.replace(target.href);",
    faq: "var target=new URL('/',location.origin);target.search=location.search;target.searchParams.delete('nav');var parts=location.hash.slice(1).split('&');var anchors={controls:'lm-faq-gameplay',macros:'lm-faq-gameplay',skins:'lm-faq-howDoIAdd',troubleshooting:'lm-faq-setup',servers:'lm-faq-doesLegendModWork'};var anchor=Object.prototype.hasOwnProperty.call(anchors,parts[0])?anchors[parts[0]]:'lm-faq-setup';target.hash=[anchor].concat(parts.filter(function(part){return part.indexOf('lm=')===0;})).join('&');location.replace(target.href);",
    home: "location.replace('https://www.legendmod.ml/'+(location.hash||''));",
    skins: "location.replace('https://www.legendmod.ml/skins/'+(location.hash||''));",
    clan: "window.location.replace('https://www.legendmod.ml/Lc/Lc.html');"
};
function executeRedirect(src: string, route: string | null, href: string, hasScript = true): string[] {
    const u = new URL(href);
    const calls: string[] = [];
    const location = { origin: u.origin, search: u.search, hash: u.hash, replace: (target: string): void => { calls.push(target); } };
    vm.runInNewContext(src, { URL, location, window: { location }, document: { currentScript: hasScript ? { getAttribute: () => route } : null } }, { timeout: 1000 });
    return calls;
}
check('native redirect compatibility with old URLs, theme payloads, and FAQ anchors', () => {
    const redirectJs = fs.readFileSync(path.join(redirectRoot, 'lib/lm-public-redirects.js'), 'utf8');
    const hashes = ['', '#controls', '#macros', '#skins', '#troubleshooting', '#servers', '#constructor', '#__proto__', '#lm=abc%26def', '#controls&lm=%7B%22x%22%3A1%7D&ignore=yes&lm=2', '#unknown&LM=abc&lm=', '#%63ontrols', '#a%20b'];
    const queries = ['', '?nav=foo&lang=el&x=%2B&nav=bar', '?x=1&x=2&lm=foo', '?q=a%20b&nav=&empty='];
    const routes: RedirectFixtureRoute[] = ['features', 'developers', 'faq', 'home', 'skins', 'clan'];
    for (const route of routes)
        for (const host of ['https://www.legendmod.ml', 'https://jimboy3100.github.io', 'https://legendmod.ml'])
            for (const q of queries) for (const h of hashes) {
                const href = host + '/old.html' + q + h;
                assert.deepEqual(executeRedirect(redirectJs, route, href), executeRedirect(redirectOld[route], route, href), route + ' ' + href);
            }
    for (const bad of ['unknown', 'https://evil.example', null])
        assert.deepEqual(executeRedirect(redirectJs, bad, 'https://www.legendmod.ml/old.html'), []);
    assert.deepEqual(executeRedirect(redirectJs, 'home', 'https://www.legendmod.ml/old.html', false), []);
});
check('all ten redirect pages embed only their assigned generated classic region', () => {
    const redirectJs = fs.readFileSync(path.join(redirectRoot, 'lib/lm-public-redirects.js'), 'utf8');
    const pages: readonly [string, RedirectFixtureRoute][] = [
        ['features.html', 'features'], ['developers/index.html', 'developers'], ['faq.html', 'faq'],
        ['extras/website/index.html', 'home'], ['extras/website/index2.html', 'home'], ['extras/website/index3.html', 'home'],
        ['skins/skins.html', 'skins'], ['skins/skins3.html', 'skins'], ['skins/skinsworking.html', 'skins'], ['Lc/index.html', 'clan']
    ];
    const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    for (const [file, route] of pages) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        const a = '<!-- lm-redirect:start -->', b = '<!-- lm-redirect:end -->';
        const start = html.indexOf(startMarker(a)), end = html.indexOf(b);
        function startMarker(m: string): string { return m; }
        assert(start >= 0 && end > start, file);
        assert.equal(html.lastIndexOf(a), start, file);
        assert.equal(html.lastIndexOf(b), end, file);
        const block = norm(html.slice(start + a.length, end));
        const open = '<script data-lm-redirect="' + route + '">';
        assert(block.startsWith(open) && block.endsWith('</script>'), file);
        const embedded = norm(block.slice(open.length, -'</script>'.length));
        assert.equal(embedded, norm(redirectJs), file);
        const href = 'https://jimboy3100.github.io/' + file + '?nav=x&lang=el#controls&lm=abc';
        assert.deepEqual(executeRedirect(embedded, route, href), executeRedirect(redirectOld[route], route, href), file);
    }
});
check('nickname generator regions retain shared native source ownership and mode behavior', () => {
    const nickJs = fs.readFileSync(path.join(redirectRoot, 'nicks/nick-generator.js'), 'utf8');
    const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    assert(nickJs.startsWith('// GENERATED by developers/tools/build-typescript.js from nicks/nick-generator.ts\n'));
    assert.doesNotThrow(() => new vm.Script(nickJs, { filename: 'nicks/nick-generator.js' }));
    for (const [file, mode] of [['nicks/index.html', 'modern'], ['nicks/nicknamechars.html', 'legacy']] as const) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        const a = '<!-- lm-nick-generator:start -->', b = '<!-- lm-nick-generator:end -->';
        const start = html.indexOf(a), end = html.indexOf(b);
        assert(start >= 0 && end > start, file);
        assert.equal(html.lastIndexOf(a), start, file);
        assert.equal(html.lastIndexOf(b), end, file);
        const block = norm(html.slice(start + a.length, end));
        const open = '<script type="text/javascript" charset="utf-8" data-lm-nick-mode="' + mode + '">';
        assert(block.startsWith(open) && block.endsWith('</script>'), file);
        assert.equal(norm(block.slice(open.length, -'</script>'.length)), norm(nickJs), file);
    }
    const runMode = (mode: 'modern' | 'legacy', value: string): string[] => {
        class FakeInput {
            value = ''; storedValue?: string; selectionStart: number | null = 0; selectionEnd: number | null = 0;
            handlers: Record<string, (ev?: unknown) => void> = {};
            addEventListener(type: string, fn: (ev?: unknown) => void): void { this.handlers[type] = fn; }
            dispatchEvent(ev: { type: string }): void { if (this.handlers[ev.type]) this.handlers[ev.type](ev); }
        }
        class FakeEl {
            tagName: string; children: FakeEl[] = []; textContent = ''; innerHTML = '';
            className = ''; dir = ''; type = ''; dataset: Record<string, string> = {};
            constructor(tag: string) { this.tagName = tag; }
            append(...nodes: FakeEl[]): void { this.children.push(...nodes); }
            appendChild(node: FakeEl): FakeEl { this.children.push(node); return node; }
            replaceChildren(...nodes: FakeEl[]): void { this.children = [...nodes]; }
        }
        const input = new FakeInput();
        const result = new FakeEl('div');
        const win: Record<string, unknown> = {
            lmT: (k: string) => k === 'site.nicks.copy' ? 'Copy' : k,
            Math: Object.assign(Object.create(Math), { random: () => 0 })
        };
        const sandbox: Record<string, unknown> = {
            window: win, HTMLInputElement: FakeInput, Event: class { type: string; constructor(t: string) { this.type = t; } },
            lmT: win.lmT, Math: win.Math, AbortController,
            DOMException: class extends Error { constructor(m: string, name: string) { super(m); this.name = name; } },
            setTimeout, clearTimeout,
            document: {
                currentScript: { getAttribute: (k: string) => k === 'data-lm-nick-mode' ? mode : null },
                getElementById: (id: string) => id === 'nick_generator' ? input : id === 'nick_generator_result' ? result : null,
                createElement: (tag: string) => new FakeEl(tag),
                querySelectorAll: () => [],
                querySelector: () => null,
                referrer: ''
            }
        };
        vm.runInNewContext(nickJs, sandbox, { timeout: 1000 });
        (win.generateNick as (v: string) => boolean)(value);
        return result.children.map(p => p.children.length ? p.children[0].textContent : p.textContent);
    };
    const modAbc = runMode('modern', 'Abc');
    const legAbc = runMode('legacy', 'Abc');
    assert(modAbc.length > 0 && legAbc.length > modAbc.length && modAbc.every(r => r.length > 0));
    const modCyr = runMode('modern', 'Абв');
    const legCyr = runMode('legacy', 'Абв');
    assert(modCyr.some(r => r.includes('Абв')));
    assert(legCyr.filter(Boolean).length === 5 && legCyr.some(r => r === ''));
});

check('skin checker generated region retains source ownership and controls', () => {
    const page = 'skins/skinchecker.html';
    const html = fs.readFileSync(path.join(redirectRoot, page), 'utf8');
    const js = fs.readFileSync(path.join(redirectRoot, 'skins/skinchecker-page.js'), 'utf8');
    const begin = '<!-- lm-skinchecker:start -->';
    const end = '<!-- lm-skinchecker:end -->';
    const a = html.indexOf(begin), b = html.indexOf(end);
    assert(a >= 0 && b > a, page);
    assert.equal(html.lastIndexOf(begin), a, page);
    assert.equal(html.lastIndexOf(end), b, page);
    const body = html.slice(a + begin.length, b).trim();
    assert(body.startsWith('<script>') && body.endsWith('</script>'), page);
    const normalize = (text: string): string => text.replace(/\r\n/g, '\n').trim();
    assert.equal(normalize(body.slice('<script>'.length, -'</script>'.length)), normalize(js));
    assert(js.startsWith('// GENERATED by developers/tools/build-typescript.js from skins/skinchecker-page.ts\n'));
    const controls = ['editor-canvas', 'preview-canvas', 'status', 'url-input', 'name-input',
        'color-select', 'zoom-range', 'rot-range', 'file-input', 'saved-list', 'download-btn',
        'keep-btn', 'copy-btn', 'lm-zoom-value', 'lm-rotation-value', 'load-btn', 'file-btn',
        'rot-left', 'rot-right', 'reset-btn'];
    const markup = html.slice(0, a) + html.slice(b + end.length);
    for (const id of controls) {
        const occurrences = [...markup.matchAll(new RegExp('\\bid=["\\x27]' + id + '["\\x27]', 'g'))];
        assert.equal(occurrences.length, 1, page + ' ' + id);
    }
    assert.doesNotThrow(() => new vm.Script(js, { filename: 'skinchecker-page.js' }));
});

check('skinrotator has two exact generated regions and one HTML owner', () => {
    const html = fs.readFileSync(path.join(redirectRoot, 'skinrotator.html'), 'utf8');
    const regions = [
        ['lm-skinrotator', 'skins/skinrotator-page.js'],
        ['lm-skinrotator-year', 'skins/skinrotator-year.js']
    ] as const;
    const intervals: [number, number][] = [];
    for (const [id, file] of regions) {
        const start = '<!-- ' + id + ':start -->', end = '<!-- ' + id + ':end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a >= 0 && b > a, id);
        assert.equal(html.lastIndexOf(start), a, id);
        assert.equal(html.lastIndexOf(end), b, id);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), id);
        const normalize = (text: string): string => text.replace(/\r\n/g, '\n').trim();
        const js = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        assert.equal(normalize(block.slice('<script>'.length, -'</script>'.length)), normalize(js), id);
        assert.doesNotThrow(() => new vm.Script(js, { filename: file }));
        intervals.push([a, b + end.length]);
    }
    assert(intervals[0][1] < intervals[1][0], 'preserve main then year order');
    const fixture = JSON.parse(fs.readFileSync(path.join(redirectRoot, 'developers/tests/fixtures/generated.json'), 'utf8')) as unknown;
    assert(typeof fixture === 'object' && fixture !== null && 'generators' in fixture);
    const entries: unknown = fixture.generators;
    assert(Array.isArray(entries));
    const owners = entries.filter((entry: unknown) => {
        if (typeof entry !== 'object' || entry === null || !('outputs' in entry)) return false;
        const outputs: unknown = entry.outputs;
        return Array.isArray(outputs) && outputs.includes('skinrotator.html');
    });
    assert.equal(owners.length, 1, 'one final owner, two regions');
});

check('shared monitor helpers preserve pagination and duration boundaries', () => {
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/lm-monitor-common.js'), 'utf8');
    const win: {
        LMMonitorCommon?: {
            pages(n: number, c: number): number[];
            formatDuration(n: number): string;
            countryCode(v: unknown): string;
            parseServer(v: string): { id: string; region: string; mode: string };
        };
    } = {};
    vm.runInNewContext(js, { window: win, URL }, { timeout: 1000 });
    const api = win.LMMonitorCommon;
    assert(api);
    const normalize = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
    assert.deepEqual(normalize(api.pages(0, 0)), []);
    assert.deepEqual(normalize(api.pages(1, 0)), [0]);
    assert.deepEqual(normalize(api.pages(7, 3)), [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(normalize(api.pages(20, 0)), [0, 1, 2, 3, 4, 5, -1, 19]);
    assert.deepEqual(normalize(api.pages(20, 10)), [0, -1, 8, 9, 10, 11, 12, -1, 19]);
    assert.deepEqual(normalize(api.pages(20, 19)), [0, -1, 14, 15, 16, 17, 18, 19]);
    assert.equal(api.formatDuration(0), '0s');
    assert.equal(api.formatDuration(59), '59s');
    assert.equal(api.formatDuration(60), '1m 0s');
    assert.equal(api.formatDuration(3599), '59m 59s');
    assert.equal(api.formatDuration(3600), '1h 0m');
    assert.equal(api.countryCode('GR'), 'gr');
    assert.equal(api.countryCode('<invalid>'), 'un');
    const server = api.parseServer('live-arena-demo.agar.io&r=EU&m=:ffa');
    assert.equal(server.id, 'demo');
    assert.equal(server.region, 'EU');
    assert.equal(server.mode, 'ffa');
    for (const file of ['monitor/index.html', 'monitor/history.html']) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        const start = '<!-- lm-monitor-common:start -->', end = '<!-- lm-monitor-common:end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a >= 0 && b > a, file);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), file);
        assert.equal(block.slice('<script>'.length, -'</script>'.length).replace(/\r\n/g, '\n').trim(), js.replace(/\r\n/g, '\n').trim(), file);
    }
});

check('home manifest and embed preserve existing startup contract', () => {
    const read = (name: string): string => fs.readFileSync(path.join(redirectRoot, 'lib/home/lm-home-' + name + '.js'), 'utf8');
    for (const hostname of ['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io', 'localhost']) {
        const appended: Array<{ rel: string; href: string }> = [];
        const doc = {
            createElement: () => ({ rel: '', href: '' }),
            head: { appendChild: (node: { rel: string; href: string }) => appended.push(node) }
        };
        vm.runInNewContext(read('manifest'), { location: { hostname }, document: doc });
        assert.equal(appended.length, hostname.includes('legendmod.ml') ? 1 : 0);
        if (appended.length) assert.deepEqual(appended[0], { rel: 'manifest', href: '/manifest.json' });
    }
    for (const search of ['', '?type=embed', '?TYPE=EMBED', '?x=type=embed', '?type=full']) {
        const sent: unknown[][] = [];
        vm.runInNewContext(read('embed'), {
            document: { location: { search } },
            window: { parent: { postMessage: (...args: unknown[]) => sent.push(args) } }
        });
        assert.deepEqual(sent, /type=embed/i.test(search) ? [['resize', '*']] : []);
    }
});

check('home analytics compatibility never overwrites existing owners', () => {
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/home/lm-home-analytics-compat.js'), 'utf8');
    const original = (): number => 42;
    const win: { ga?: () => unknown; gtag?: () => unknown } = { ga: original };
    vm.runInNewContext(js, { window: win });
    assert.equal(win.ga, original);
    assert.equal(typeof win.gtag, 'function');
    assert.equal(win.gtag?.(), undefined);
    const stub = win.gtag;
    vm.runInNewContext(js, { window: win });
    assert.equal(win.gtag, stub);
});

check('homepage retains all ten generated regions in original order', () => {
    const html = fs.readFileSync(path.join(redirectRoot, 'index.html'), 'utf8');
    const names = ['manifest', 'embed', 'theme-body', 'presentation', 'motion', 'replay',
        'analytics-compat', 'navigation', 'status', 'referral'];
    const normalize = (text: string): string => text.replace(/\r\n/g, '\n').trim();
    let previousEnd = -1;
    for (const name of names) {
        const start = '<!-- lm-home-' + name + ':start -->';
        const end = '<!-- lm-home-' + name + ':end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a > previousEnd && b > a, name);
        assert.equal(html.lastIndexOf(start), a, name);
        assert.equal(html.lastIndexOf(end), b, name);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), name);
        const artifact = 'lib/home/lm-home-' + name + '.js';
        const js = fs.readFileSync(path.join(redirectRoot, artifact), 'utf8');
        assert.equal(normalize(block.slice(8, -9)), normalize(js), name);
        assert(js.startsWith('// GENERATED by developers/tools/build-typescript.js from ' +
            artifact.replace(/\.js$/, '.ts') + '\n'), name);
        assert.doesNotThrow(() => new vm.Script(js, { filename: artifact }));
        previousEnd = b + end.length;
    }
    function before(needle: string, region: string): void {
        const dep = html.indexOf(needle);
        const consumer = html.indexOf('<!-- lm-home-' + region + ':start -->');
        assert(dep >= 0 && dep < consumer, needle + ' before ' + region);
    }
    before('/lib/lm-public-site.js', 'theme-body');
    before('/lib/lm-public-media.js', 'replay');
    before('/lib/lm-server-status.js', 'status');
});

check('conservative HTML execution source inventory', () => {
    const { scanHtmlExecution } = require('../audit/html-execution.js') as HtmlExecutionMod;
    const cases: ReadonlyArray<readonly [string, readonly string[]]> = [
        ['<!-- <script>x()</script> --><script type="application/ld+json">{"x":1}</script><script>start()</script>', ['inline-script']],
        ['<script src="/lib/a.js?v=1"></script><button onclick="go(\'x>y\')">a</button>', ['script-src', 'handler']],
        ['<textarea><script>x()</script></textarea><style>.x{content:"<button onclick=x()>"}</style>', []],
        ['<a href="java&#x73;cript&#58;go()">x</a><iframe srcdoc="&lt;script&gt;x()&lt;/script&gt;"></iframe>', ['script-url', 'srcdoc']],
        ['<script type="application/custom">x()</script>', ['review', 'inline-script']],
        ['<template><button onclick=go()>x</button></template>', ['handler']],
        ['<script src="a.js">ignored()</script>', ['script-src', 'inline-script']],
        ['<script>var x="<script>";</script>', ['inline-script', 'review']],
        ['<script>x()', ['inline-script', 'review']],
        ['<!-- x', ['review']],
        ['<button onclick="x()" onclick="y()">', ['handler', 'review', 'handler']],
        ['<a href="java&Tab;script:go()">x</a>', ['script-url']],
        ['<iframe src="data:text/html,test"></iframe>', ['review']],
        ['<script type=module>export {};</script>', ['inline-script']],
        ['<script type="importmap">{}</script>', []],
        ['<script type="text/javascript1.5">x()</script>', ['inline-script']],
        ['<noscript><button onclick=x()>X</button></noscript>', ['handler']],
        ['<button onclick="unfinished', ['review']],
        ['<script>  </script>', []],
        ['<a href="/normal">a</a>', []]
    ];
    for (const [html, expected] of cases)
        assert.deepEqual(scanHtmlExecution(html).map(r => r.kind), expected, html);
    assert.equal(scanHtmlExecution('\n\n<button onclick=x()>')[0].line, 3);
    assert.equal(scanHtmlExecution('<template><button onclick=x()>')[0].context, 'template-or-noscript');
    const page = '<p>a</p><script>\nrun();\n</script>';
    const body = scanHtmlExecution(page)[0];
    assert.equal(page.slice(body.start, body.end), '\nrun();\n');
});

console.log(n + ' URL checks passed');
